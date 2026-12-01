import type { Feature, FeatureCollection, Point } from 'geojson'

// Contractul cu backend-ul .NET. Orice modificare aici trebuie făcută și pe server.

export type ReportStatus = 'in_verificare' | 'verificat' | 'in_reparatie' | 'reparat' | 'respins'

export interface StatusChange {
  status: ReportStatus
  at: string // ISO 8601
}

export interface Report {
  id: string
  lat: number
  lng: number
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
// POST /api/auth/login     LoginInput    -> User  (+ cookie; 401 la date greșite)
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
