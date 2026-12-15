import {
  SESSION_LIFETIME_HOURS,
  type AdminUser,
  type ChangePasswordInput,
  type LoginInput,
  type ProfileInput,
  type RegisterInput,
  type User,
} from '../types'
import { ApiError } from '../shared'

/*
  Conturi false pentru dezvoltare. Imită comportamentul ASP.NET Core Identity:
  aceleași coduri de eroare (DuplicateEmail, PasswordTooShort, ...) și o „sesiune”
  păstrată în localStorage, ca să supraviețuiască reîncărcării paginii, ca un cookie.

  Cont demo (doar pentru mock): demo@gropi.ro / Demo1234!
  Cont demo de moderator:      moderator@gropi.ro / Moderator1!
  Cont demo de administrator:  admin@gropi.ro / Admin1234!
*/

interface StoredUser extends Omit<User, 'hasPassword' | 'isModerator' | 'isAdmin'> {
  password: string | null // null = cont creat doar prin Google
  /** Rolul Moderator (pe server: tabelul AspNetUserRoles). Lipsă = cetățean obișnuit. */
  isModerator?: boolean
  /** Rolul Admin. */
  isAdmin?: boolean
  /** Blocat de un administrator (pe server: LockoutEnd în viitor). */
  locked?: boolean
}

const DEMO_USER: StoredUser = {
  id: 'user-demo',
  email: 'demo@gropi.ro',
  password: 'Demo1234!',
  firstName: 'Ana',
  lastName: 'Ionescu',
  city: 'Craiova',
}

const MODERATOR_USER: StoredUser = {
  id: 'user-moderator',
  email: 'moderator@gropi.ro',
  password: 'Moderator1!',
  firstName: 'Elena',
  lastName: 'Dumitrescu',
  city: 'Craiova',
  isModerator: true,
}

const ADMIN_USER: StoredUser = {
  id: 'user-admin',
  email: 'admin@gropi.ro',
  password: 'Admin1234!',
  firstName: 'Andrei',
  lastName: 'Marin',
  city: 'Craiova',
  isAdmin: true,
}

const GOOGLE_USER: StoredUser = {
  id: 'user-google',
  email: 'cont.google@example.com',
  password: null,
  firstName: 'Mihai',
  lastName: 'Popescu',
  city: null, // Google nu ne dă localitatea → profilul trebuie completat
}

const STORAGE_KEY = 'mock-auth'

interface Store {
  users: StoredUser[]
  sessionUserId: string | null
  /** Momentul logării (ms); sesiunea expiră la SESSION_LIFETIME_HOURS după el, ca pe server. */
  sessionStartedAt?: number
}

/** Conturile care există mereu în mock (și în datele salvate înainte să fie adăugate). */
const SEED_USERS = [DEMO_USER, MODERATOR_USER, ADMIN_USER]

function load(): Store {
  let stored: Store = { users: [], sessionUserId: null }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) stored = JSON.parse(raw) as Store
  } catch {
    /* stocare indisponibilă: pornim de la zero */
  }
  for (const seed of SEED_USERS) {
    if (!stored.users.some((u) => u.id === seed.id)) stored.users.push({ ...seed })
  }
  return stored
}

const store = load()

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    /* nu e grav în mock */
  }
}

const publicUser = ({ password, isModerator, isAdmin, locked: _locked, ...u }: StoredUser): User => ({
  ...u,
  hasPassword: password !== null,
  isModerator: isModerator ?? false,
  isAdmin: isAdmin ?? false,
})

/** Ca serverul: sesiunea expiră la 4 ore de la logare, oricât ar fi folosită. */
const sessionExpired = () => Date.now() - (store.sessionStartedAt ?? 0) >= SESSION_LIFETIME_HOURS * 3_600_000

/**
 * Cel logat; un cont blocat între timp sau o sesiune expirată nu mai au sesiune
 * (ca pe server, unde primesc 401).
 */
export function currentUserId(): string | null {
  const u = store.users.find((x) => x.id === store.sessionUserId)
  return u && !u.locked && !sessionExpired() ? u.id : null
}

/** Pornește o sesiune nouă pentru cont (logare, cont nou, Google). */
function startSession(id: string) {
  store.sessionUserId = id
  store.sessionStartedAt = Date.now()
  save()
}

export function requireUserId(): string {
  const id = currentUserId()
  if (!id) throw new ApiError(401, 'Trebuie să fii logat.')
  return id
}

/** Are utilizatorul rolul Moderator? (fără excepții; pentru reguli de vizibilitate) */
export const isModerator = (id: string | null) => id !== null && store.users.some((u) => u.id === id && u.isModerator)

/** Ca [Authorize(Roles = "Moderator")] pe server: 401 dacă nu e logat, 403 dacă nu e moderator. */
export function requireModeratorId(): string {
  const id = requireUserId()
  if (!store.users.find((u) => u.id === id)?.isModerator)
    throw new ApiError(403, 'Doar moderatorii au acces.', { NotModerator: [''] })
  return id
}

/** Ca [Authorize(Roles = "Admin")] pe server: 401 dacă nu e logat, 403 NotAdmin dacă nu e administrator. */
function requireAdminId(): string {
  const id = requireUserId()
  if (!store.users.find((u) => u.id === id)?.isAdmin)
    throw new ApiError(403, 'Doar administratorii au acces.', { NotAdmin: [''] })
  return id
}

/** Câte rapoarte și confirmări are un cont (le știe index.ts, unde stau rapoartele). */
export type ActivityOf = (userId: string) => { reports: number; confirmations: number }

const adminView = (u: StoredUser, activityOf: ActivityOf): AdminUser => ({
  ...publicUser(u),
  isLocked: u.locked ?? false,
  ...activityOf(u.id),
})

function findOr404(id: string): StoredUser {
  const u = store.users.find((x) => x.id === id)
  if (!u) throw new ApiError(404, 'Contul nu există.')
  return u
}

// Aceleași reguli ca opțiunile de parolă configurate în Identity pe backend.
function passwordErrors(p: string): Record<string, string[]> {
  const errors: Record<string, string[]> = {}
  if (p.length < 8) errors.PasswordTooShort = ['']
  if (!/[A-Z]/.test(p)) errors.PasswordRequiresUpper = ['']
  if (!/[a-z]/.test(p)) errors.PasswordRequiresLower = ['']
  if (!/[0-9]/.test(p)) errors.PasswordRequiresDigit = ['']
  if (!/[^A-Za-z0-9]/.test(p)) errors.PasswordRequiresNonAlphanumeric = ['']
  return errors
}

const findByEmail = (email: string) => store.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase())

export const mockAuth = {
  me(): User | null {
    const u = store.users.find((x) => x.id === currentUserId())
    return u ? publicUser(u) : null
  },

  login({ email, password }: LoginInput): User {
    const u = findByEmail(email)
    if (!u || u.password === null || u.password !== password) throw new ApiError(401, 'Date de autentificare greșite.')
    // Ca pe server: blocarea se spune doar cui știe parola.
    if (u.locked) throw new ApiError(403, 'Contul a fost blocat.', { AccountLocked: [''] })
    startSession(u.id)
    return publicUser(u)
  },

  register(input: RegisterInput): User {
    const errors = passwordErrors(input.password)
    if (findByEmail(input.email)) errors.DuplicateEmail = ['']
    if (Object.keys(errors).length) throw new ApiError(400, 'Date invalide.', errors)
    const u: StoredUser = { ...input, email: input.email.trim(), id: `user-${crypto.randomUUID()}` }
    store.users.push(u)
    startSession(u.id)
    return publicUser(u)
  },

  logout() {
    store.sessionUserId = null
    save()
  },

  changePassword({ currentPassword, newPassword }: ChangePasswordInput) {
    const u = store.users.find((x) => x.id === requireUserId())!
    const errors = passwordErrors(newPassword)
    // Același cod de eroare ca Identity când parola actuală e greșită.
    if (u.password !== currentPassword) errors.PasswordMismatch = ['']
    if (Object.keys(errors).length) throw new ApiError(400, 'Date invalide.', errors)
    u.password = newPassword
    save()
  },

  updateProfile(input: ProfileInput): User {
    const u = store.users.find((x) => x.id === requireUserId())!
    Object.assign(u, input)
    save()
    return publicUser(u)
  },

  // ---- administrare ----

  /** Ca pe server: administratorii, apoi moderatorii, apoi restul, fiecare grupă după email. */
  adminUsers(activityOf: ActivityOf): AdminUser[] {
    requireAdminId()
    const rank = (u: StoredUser) => (u.isAdmin ? 0 : u.isModerator ? 1 : 2)
    return [...store.users]
      .sort((a, b) => rank(a) - rank(b) || a.email.toLowerCase().localeCompare(b.email.toLowerCase()))
      .map((u) => adminView(u, activityOf))
  },

  setModerator(id: string, isModerator: boolean, activityOf: ActivityOf): AdminUser {
    requireAdminId()
    const u = findOr404(id)
    u.isModerator = isModerator
    save()
    return adminView(u, activityOf)
  },

  setLocked(id: string, locked: boolean, activityOf: ActivityOf): AdminUser {
    requireAdminId()
    const u = findOr404(id)
    if (locked && u.isAdmin)
      throw new ApiError(409, 'Contul unui administrator nu poate fi blocat.', { ProtectedAccount: [''] })
    u.locked = locked
    save()
    return adminView(u, activityOf)
  },

  /** În mock, „Google” loghează direct un cont fără localitate, ca să testăm completarea profilului. */
  loginWithGoogle(): User {
    let u = findByEmail(GOOGLE_USER.email)
    if (!u) {
      u = { ...GOOGLE_USER }
      store.users.push(u)
    }
    startSession(u.id)
    return publicUser(u)
  },
}
