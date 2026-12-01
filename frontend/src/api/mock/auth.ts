import type { ChangePasswordInput, LoginInput, ProfileInput, RegisterInput, User } from '../types'
import { ApiError } from '../shared'

/*
  Conturi false pentru dezvoltare. Imită comportamentul ASP.NET Core Identity:
  aceleași coduri de eroare (DuplicateEmail, PasswordTooShort, ...) și o „sesiune”
  păstrată în localStorage, ca să supraviețuiască reîncărcării paginii, ca un cookie.

  Cont demo (doar pentru mock): demo@gropi.ro / Demo1234!
*/

interface StoredUser extends Omit<User, 'hasPassword'> {
  password: string | null // null = cont creat doar prin Google
}

const DEMO_USER: StoredUser = {
  id: 'user-demo',
  email: 'demo@gropi.ro',
  password: 'Demo1234!',
  firstName: 'Ana',
  lastName: 'Ionescu',
  city: 'Craiova',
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
}

function load(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch {
    /* stocare indisponibilă: pornim de la zero */
  }
  return { users: [DEMO_USER], sessionUserId: null }
}

const store = load()

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    /* nu e grav în mock */
  }
}

const publicUser = ({ password, ...u }: StoredUser): User => ({ ...u, hasPassword: password !== null })

export function currentUserId(): string | null {
  return store.sessionUserId
}

export function requireUserId(): string {
  if (!store.sessionUserId) throw new ApiError(401, 'Trebuie să fii logat.')
  return store.sessionUserId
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
    const u = store.users.find((x) => x.id === store.sessionUserId)
    return u ? publicUser(u) : null
  },

  login({ email, password }: LoginInput): User {
    const u = findByEmail(email)
    if (!u || u.password === null || u.password !== password) throw new ApiError(401, 'Date de autentificare greșite.')
    store.sessionUserId = u.id
    save()
    return publicUser(u)
  },

  register(input: RegisterInput): User {
    const errors = passwordErrors(input.password)
    if (findByEmail(input.email)) errors.DuplicateEmail = ['']
    if (Object.keys(errors).length) throw new ApiError(400, 'Date invalide.', errors)
    const u: StoredUser = { ...input, email: input.email.trim(), id: `user-${crypto.randomUUID()}` }
    store.users.push(u)
    store.sessionUserId = u.id
    save()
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

  /** În mock, „Google” loghează direct un cont fără localitate, ca să testăm completarea profilului. */
  loginWithGoogle(): User {
    let u = findByEmail(GOOGLE_USER.email)
    if (!u) {
      u = { ...GOOGLE_USER }
      store.users.push(u)
    }
    store.sessionUserId = u.id
    save()
    return publicUser(u)
  },
}
