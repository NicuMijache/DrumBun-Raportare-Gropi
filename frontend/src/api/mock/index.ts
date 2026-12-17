import {
  CONFIRMABLE,
  STATUS_TRANSITIONS,
  type BBox,
  type ConfirmationState,
  type ModerationReport,
  type CreateReportInput,
  type Report,
  type ReportFeatureCollection,
  type ReportStatus,
} from '../types'
import { ApiError, toFeatureCollection, type Api } from '../shared'
import { distanceMeters } from '@/lib/geo'
import { priorityOf } from '@/lib/priority'
import { deletionTime } from '@/lib/status'
import { currentUserId, isModerator, mockAuth, requireModeratorId, requireUserId, type ActivityOf } from './auth'
import { createMockReports, type StoredReport } from './data'
import { reverseGeocode } from '../geocode'

/*
  Implementare falsă a API-ului, folosită cât timp backend-ul .NET nu există.
  Respectă exact același contract ca varianta HTTP (interfața Api).
*/

const reports: StoredReport[] = createMockReports()

// Cine a creat fiecare raport. Pe server va fi o coloană (AuthorId) în tabelul de rapoarte;
// nu face parte din răspunsul public, ca să nu expunem cine a raportat ce.
const authorOf = new Map<string, string>()
// Contul demo „deține” câteva rapoarte, inclusiv unul respins, ca lista să nu fie goală.
reports.slice(0, 4).forEach((r) => authorOf.set(r.id, 'user-demo'))
const rejected = reports.find((r) => r.status === 'respins')
if (rejected) authorOf.set(rejected.id, 'user-demo')

// Cine a confirmat fiecare groapă. Pe server: tabelul ReportConfirmations (ReportId, UserId),
// cu cheie primară pe pereche, deci aceeași persoană nu poate confirma de două ori.
const confirmedBy = new Map<string, Set<string>>()
// Confirmări inițiale deterministe (unele gropi peste 10, ca să se vadă și insigna de pe hartă).
reports.forEach((r, i) => {
  const n = CONFIRMABLE.includes(r.status) ? (i * 7) % 23 : (i * 3) % 6
  confirmedBy.set(r.id, new Set(Array.from({ length: n }, (_, k) => `cetatean-${k}`)))
})

/** Pentru panoul de administrare: câte rapoarte a creat contul și câte gropi ale altora a confirmat. */
const activityOf: ActivityOf = (userId) => ({
  reports: reports.filter((r) => authorOf.get(r.id) === userId).length,
  confirmations: reports.filter((r) => confirmedBy.get(r.id)?.has(userId)).length,
})

/** Raportul așa cum îl vede utilizatorul care face cererea (confirmat de mine? e al meu?). */
function view(r: StoredReport, userId: string | null): Report {
  const set = confirmedBy.get(r.id) ?? new Set<string>()
  const isMine = userId !== null && authorOf.get(r.id) === userId
  // Nota moderatorului o văd doar autorul raportului și moderatorii; pentru ceilalți vine null.
  const seesNotes = isMine || isModerator(userId)
  return {
    ...r,
    statusHistory: seesNotes ? r.statusHistory : r.statusHistory.map((h) => ({ ...h, note: null })),
    confirmations: set.size,
    confirmedByMe: userId !== null && set.has(userId),
    isMine,
  }
}

/** Un raport respins îl văd doar autorul și moderatorii (pentru ceilalți „nu există”: 404). */
const canSee = (r: StoredReport, userId: string) =>
  r.status !== 'respins' || authorOf.get(r.id) === userId || isModerator(userId)

function findOr404(id: string): StoredReport {
  const r = reports.find((x) => x.id === id)
  if (!r) throw new ApiError(404, 'Raportul nu a fost găsit.')
  return r
}

/** Raportul, dacă există și utilizatorul are voie să-l vadă; altfel 404 (ca pe server). */
function findVisibleOr404(id: string, userId: string): StoredReport {
  const r = findOr404(id)
  if (!canSee(r, userId)) throw new ApiError(404, 'Raportul nu a fost găsit.')
  return r
}

/**
 * Ca job-ul periodic de pe server: rapoartele respinse de peste 24 h se șterg, cu tot cu confirmările.
 * În mock rulează la fiecare citire, nu la oră fixă (efectul e același pentru cine folosește aplicația).
 */
function purgeExpiredRejected() {
  const now = Date.now()
  for (let i = reports.length - 1; i >= 0; i--) {
    const t = deletionTime(reports[i])
    if (t && t.getTime() <= now) {
      authorOf.delete(reports[i].id)
      confirmedBy.delete(reports[i].id)
      reports.splice(i, 1)
    }
  }
}

/** Întârziere realistă de rețea + procesare (implicit 1–2 s). */
const delay = (min = 1000, max = 2000) =>
  new Promise((resolve) => setTimeout(resolve, min + Math.random() * (max - min)))

const inBBox = (r: StoredReport, [minLng, minLat, maxLng, maxLat]: BBox) =>
  r.lng >= minLng && r.lng <= maxLng && r.lat >= minLat && r.lat <= maxLat

// Pragurile cu care simulăm decizia backend-ului pe baza scorului YOLO.
// Mock-ul nu are modelul, deci APROBĂ ORICE POZĂ (scor între 0,80 și 0,97), ca să se
// poată vedea animația de publicare. Pentru celelalte rezultate: VITE_MOCK_SCORE=0.5
// (moderator), 0.1 (respins) sau fara (ml-service oprit: la moderator, fără scor, cu motivul în istoric).
const APPROVE_AT = 0.75
const REJECT_BELOW = 0.2
const DETECTOR_DOWN = import.meta.env.VITE_MOCK_SCORE === 'fara'
const DETECTOR_DOWN_NOTE =
  'Detectorul automat nu poate fi contactat (ml-service e oprit). Raportul a fost trimis la moderator fără scor.'
const FIXED_SCORE = Number.parseFloat(import.meta.env.VITE_MOCK_SCORE ?? '')
const approvedScore = () => 0.8 + Math.random() * 0.17

export const mockApi: Api = {
  async getReports(bbox): Promise<ReportFeatureCollection> {
    await delay(400, 900) // harta cere date des, la fiecare mutare, deci răspundem mai repede
    purgeExpiredRejected()
    const userId = requireUserId() // harta e disponibilă doar utilizatorilor logați
    // Rapoartele respinse nu apar pe hartă (autorul și le vede în „Rapoartele mele”).
    return toFeatureCollection(
      reports.filter((r) => r.status !== 'respins' && inBBox(r, bbox)).map((r) => view(r, userId)),
    )
  },

  async getReport(id) {
    await delay()
    purgeExpiredRejected()
    const userId = requireUserId()
    return view(findVisibleOr404(id, userId), userId)
  },

  async getMyReports() {
    await delay(400, 900)
    purgeExpiredRejected()
    const userId = requireUserId()
    return reports
      .filter((r) => authorOf.get(r.id) === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => view(r, userId))
  },

  async getNearby(lat, lng, radiusM) {
    await delay(300, 600)
    purgeExpiredRejected()
    const userId = requireUserId()
    // Pe server: PostGIS, ST_DWithin(location, punct, raza) + ORDER BY distanță.
    return reports
      .map((r) => ({ r, d: distanceMeters({ lat, lng }, r) }))
      .filter((x) => x.d <= radiusM && x.r.status !== 'respins')
      .sort((a, b) => a.d - b.d)
      .map((x) => view(x.r, userId))
  },

  async confirmReport(id): Promise<ConfirmationState> {
    await delay(300, 700)
    const userId = requireUserId()
    const r = findVisibleOr404(id, userId)
    // Aceleași reguli ca pe server: nu-ți confirmi propria groapă; doar statusuri „active”.
    if (authorOf.get(id) === userId) throw new ApiError(403, 'Nu îți poți confirma propria groapă.', { OwnReport: [''] })
    if (!CONFIRMABLE.includes(r.status))
      throw new ApiError(409, 'Groapa nu mai poate fi confirmată.', { StatusNotConfirmable: [''] })
    const set = confirmedBy.get(id) ?? new Set<string>()
    set.add(userId) // e un Set: a doua confirmare a aceleiași persoane nu schimbă nimic
    confirmedBy.set(id, set)
    return { confirmations: set.size, confirmedByMe: true }
  },

  async unconfirmReport(id): Promise<ConfirmationState> {
    await delay(300, 700)
    const userId = requireUserId()
    findVisibleOr404(id, userId)
    const set = confirmedBy.get(id) ?? new Set<string>()
    set.delete(userId)
    return { confirmations: set.size, confirmedByMe: false }
  },

  async getModerationReports(status): Promise<ModerationReport[]> {
    await delay(400, 900)
    purgeExpiredRejected()
    const userId = requireModeratorId()
    return reports
      .filter((r) => !status || r.status === status)
      .map((r) => view(r, userId))
      .map((r) => ({ ...r, priority: priorityOf(r.confidence, r.confirmations) }))
      .sort((a, b) => b.priority - a.priority || b.createdAt.localeCompare(a.createdAt))
  },

  async changeStatus(id, { status, note }) {
    await delay(400, 800)
    const userId = requireModeratorId()
    const r = findOr404(id)
    // Aceeași regulă ca pe server: doar trecerile din STATUS_TRANSITIONS sunt permise.
    if (!STATUS_TRANSITIONS[r.status].includes(status))
      throw new ApiError(409, 'Schimbarea de status nu este permisă.', { InvalidTransition: [''] })
    r.status = status
    r.statusHistory = [...r.statusHistory, { status, at: new Date().toISOString(), note: note?.trim() || null }]
    return view(r, userId)
  },

  async createReport(input: CreateReportInput) {
    await delay()
    const userId = requireUserId()
    const confidence = DETECTOR_DOWN ? null : Number.isFinite(FIXED_SCORE) ? FIXED_SCORE : approvedScore()
    // Ca serverul: fără scor, raportul merge la moderator.
    const status: ReportStatus =
      confidence === null
        ? 'in_verificare'
        : confidence >= APPROVE_AT
          ? 'verificat'
          : confidence < REJECT_BELOW
            ? 'respins'
            : 'in_verificare'
    const now = new Date().toISOString()
    // Ca serverul: adresa se află o singură dată, la creare, și se păstrează în raport.
    const address = await reverseGeocode(input.lat, input.lng).catch(() => null)
    const report: StoredReport = {
      id: `mock-${crypto.randomUUID()}`,
      lat: input.lat,
      lng: input.lng,
      address,
      description: input.description || null,
      photoUrl: URL.createObjectURL(input.photo),
      status,
      confidence,
      createdAt: now,
      statusHistory:
        status === 'in_verificare'
          ? [{ status, at: now, note: DETECTOR_DOWN ? DETECTOR_DOWN_NOTE : null }]
          : [{ status: 'in_verificare', at: now }, { status, at: now }],
    }
    reports.push(report)
    authorOf.set(report.id, userId)
    confirmedBy.set(report.id, new Set())
    return view(report, userId)
  },

  async getMe() {
    await delay(150, 300)
    return currentUserId() ? mockAuth.me() : null
  },
  async login(input) {
    await delay(500, 900)
    return mockAuth.login(input)
  },
  async register(input) {
    await delay(500, 900)
    return mockAuth.register(input)
  },
  async logout() {
    await delay(200, 400)
    mockAuth.logout()
  },
  async changePassword(input) {
    await delay(500, 900)
    mockAuth.changePassword(input)
  },
  async updateProfile(input) {
    await delay(400, 700)
    return mockAuth.updateProfile(input)
  },
  async loginWithGoogle() {
    await delay(600, 900)
    mockAuth.loginWithGoogle()
  },

  async getAdminUsers() {
    await delay(300, 600)
    purgeExpiredRejected()
    return mockAuth.adminUsers(activityOf)
  },
  async setModerator(id, on) {
    await delay(300, 600)
    return mockAuth.setModerator(id, on, activityOf)
  },
  async setLocked(id, on) {
    await delay(300, 600)
    return mockAuth.setLocked(id, on, activityOf)
  },
}
