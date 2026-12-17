import type { Feature, FeatureCollection, Point } from 'geojson'

// Contractul cu backend-ul .NET. Orice modificare aici trebuie făcută și pe server.

export type ReportStatus = 'in_verificare' | 'verificat' | 'in_reparatie' | 'reparat' | 'respins'

export interface StatusChange {
  status: ReportStatus
  at: string // ISO 8601
  /**
   * Nota moderatorului la schimbarea statusului (opțională, max. 300 de caractere), sau nota automată
   * a serverului când detectorul n-a dat scor (de ce raportul a ajuns la moderator).
   */
  note?: string | null
}

/**
 * Schimbările de status pe care le poate face un moderator (din statusul curent → în care).
 * Aceeași regulă pe server: orice altă trecere primește 409 InvalidTransition.
 */
export const STATUS_TRANSITIONS: Record<ReportStatus, ReportStatus[]> = {
  in_verificare: ['verificat', 'respins'],
  verificat: ['in_reparatie', 'respins'],
  in_reparatie: ['reparat'],
  reparat: [],
  respins: ['verificat'], // moderatorul poate anula o respingere greșită a detectorului
}

/** Adresa aproximativă a gropii, obținută din coordonate (geocodare inversă). */
export interface Address {
  /** Strada (cu număr, dacă există), ex. „Strada Olteț 7”. null dacă punctul nu e lângă o stradă. */
  street: string | null
  /** Cartier / localitate, ex. „Centru, Craiova”. */
  area: string | null
}

export interface Report {
  id: string
  lat: number
  lng: number
  /** Completată de server la creare; null dacă geocodarea n-a reușit. */
  address: Address | null
  description: string | null
  photoUrl: string
  status: ReportStatus
  confidence: number | null // scorul detectorului YOLO, 0..1
  createdAt: string // ISO 8601
  statusHistory: StatusChange[]
  // ---- confirmări („Am văzut-o și eu”) ----
  /** Câți utilizatori (în afară de autor) au confirmat groapa = impactul ei. */
  confirmations: number
  /** A confirmat-o utilizatorul logat? (calculat pentru cel care face cererea) */
  confirmedByMe: boolean
  /** E raportul utilizatorului logat? Autorul nu își poate confirma propria groapă. */
  isMine: boolean
}

/** Statusurile la care o groapă mai poate fi confirmată (nu și reparat / respins). */
export const CONFIRMABLE: ReportStatus[] = ['in_verificare', 'verificat', 'in_reparatie']

/**
 * Un raport respins se șterge automat după atâtea ore de la respingere (decis cu autorul,
 * 2026-12-01). Până atunci autorul îl vede (în „Rapoartele mele” și pe hartă, când îl deschide),
 * ca să afle că a fost respins; moderatorul îl mai poate aproba în acest interval.
 */
export const REJECTED_TTL_HOURS = 24

/** Răspunsul la confirmare / retragerea confirmării. */
export interface ConfirmationState {
  confirmations: number
  confirmedByMe: boolean
}

// ---- GeoJSON pentru GET /api/reports?bbox=... ----

/** Proprietățile unui feature = Report fără lat/lng (care stau în geometrie). */
export type ReportProperties = Omit<Report, 'lat' | 'lng'>
export type ReportFeature = Feature<Point, ReportProperties>
export type ReportFeatureCollection = FeatureCollection<Point, ReportProperties>

/** [minLng, minLat, maxLng, maxLat], aceeași ordine ca în query string. */
export type BBox = [number, number, number, number]

// ---- Moderare (doar rolul Moderator; altfel 403 NotModerator) ----
//
// GET  /api/moderation/reports?status=        -> ModerationReport[] (toate, inclusiv respinse;
//                                                 sortate după prioritate, apoi cele mai noi primele)
// POST /api/moderation/reports/{id}/status ChangeStatusInput -> Report (409 InvalidTransition, 404)

/** Un raport văzut de moderator: în plus, prioritatea calculată de server (vezi lib/priority.ts). */
export interface ModerationReport extends Report {
  /** 0–100: 50 × încrederea detectorului + 50 × min(confirmări, 20) / 20. */
  priority: number
}

export interface ChangeStatusInput {
  status: ReportStatus
  /** Opțională, max. 300 de caractere; apare în istoricul raportului. */
  note?: string
}

/** Lungimea maximă a notei moderatorului. */
export const MAX_NOTE = 300

export interface CreateReportInput {
  photo: Blob
  lat: number
  lng: number
  description?: string
}

// ---- Conturi (ASP.NET Core Identity, autentificare prin cookie HttpOnly) ----
//
// GET  /api/auth/me                     -> User  (401 dacă nu e nimeni logat)
// POST /api/auth/register  RegisterInput -> User  (+ setează cookie-ul de sesiune)
// POST /api/auth/login     LoginInput    -> User  (+ cookie; 401 la date greșite, 403 AccountLocked la cont blocat)
// POST /api/auth/logout                  -> 204   (șterge cookie-ul)
// PUT  /api/auth/me        ProfileInput  -> User  (completarea / editarea profilului)
// POST /api/auth/password  ChangePasswordInput -> 204 (400 PasswordMismatch dacă parola actuală e greșită)
// GET  /api/auth/google?returnUrl=...    -> redirect către Google și înapoi
// GET  /api/reports/mine                 -> Report[] (inclusiv cele respinse; necesită login)
// GET  /api/reports/nearby?lat=&lng=&radius=30 -> Report[] (cele mai apropiate primele; pentru „E aceeași groapă?”)
// POST   /api/reports/{id}/confirm      -> ConfirmationState (403 OwnReport, 409 StatusNotConfirmable)
// DELETE /api/reports/{id}/confirm      -> ConfirmationState
// POST /api/reports                      -> necesită login (401 altfel)

export interface User {
  id: string
  email: string
  // null cât timp profilul nu e completat (ex. imediat după primul login cu Google)
  firstName: string | null
  lastName: string | null
  city: string | null
  /** false = cont creat doar prin Google (nu are parolă de schimbat) */
  hasPassword: boolean
  /** Are rolul Moderator (Identity): vede panoul de moderare și poate schimba statusul rapoartelor. */
  isModerator: boolean
  /** Are rolul Admin: vede panoul de administrare (conturi, roluri, blocare). */
  isAdmin: boolean
}

export interface LoginInput {
  email: string
  password: string
}

export interface ProfileInput {
  firstName: string
  lastName: string
  city: string
}

export type RegisterInput = LoginInput & ProfileInput

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
}

export const isProfileComplete = (u: User) => Boolean(u.firstName && u.lastName && u.city)

/**
 * O sesiune durează 4 ore fixe de la logare, fără prelungire (decis 2026-12-06). După aceea serverul
 * răspunde 401 la orice cerere, iar aplicația revine la fereastra de logare.
 */
export const SESSION_LIFETIME_HOURS = 4

// ---- Administrare (doar rolul Admin; altfel 403 NotAdmin) ----
//
// GET    /api/admin/users                 -> AdminUser[] (administratorii, apoi moderatorii, apoi restul, după email)
// POST   /api/admin/users/{id}/moderator  -> AdminUser (îi dă rolul Moderator; 404 dacă nu există)
// DELETE /api/admin/users/{id}/moderator  -> AdminUser (îi ia rolul Moderator)
// POST   /api/admin/users/{id}/lock       -> AdminUser (blochează contul; 409 ProtectedAccount pentru un administrator)
// DELETE /api/admin/users/{id}/lock       -> AdminUser (deblochează contul)
//
// Rolul și blocarea contează imediat, și în sesiunea deja deschisă a acelui utilizator:
// serverul verifică contul la fiecare cerere (un cont blocat primește 401, deci revine la logare).

/** Un cont, așa cum îl vede administratorul. */
export interface AdminUser extends User {
  /** Blocat de un administrator: nu se mai poate loga. Contul și rapoartele lui rămân. */
  isLocked: boolean
  /** Câte rapoarte a creat. */
  reports: number
  /** Câte gropi ale altora a confirmat. */
  confirmations: number
}
