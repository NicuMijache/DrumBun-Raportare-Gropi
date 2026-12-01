import {
  CONFIRMABLE,
  type BBox,
  type ConfirmationState,
  type CreateReportInput,
  type Report,
  type ReportFeatureCollection,
  type ReportStatus,
} from '../types'
import { ApiError, toFeatureCollection, type Api } from '../shared'
import { distanceMeters } from '@/lib/geo'
import { currentUserId, mockAuth, requireUserId } from './auth'
import { createMockReports, type StoredReport } from './data'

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

/** Raportul așa cum îl vede utilizatorul care face cererea (confirmat de mine? e al meu?). */
function view(r: StoredReport, userId: string | null): Report {
  const set = confirmedBy.get(r.id) ?? new Set<string>()
  return {
    ...r,
    confirmations: set.size,
    confirmedByMe: userId !== null && set.has(userId),
    isMine: userId !== null && authorOf.get(r.id) === userId,
  }
}

function findOr404(id: string): StoredReport {
  const r = reports.find((x) => x.id === id)
  if (!r) throw new ApiError(404, 'Raportul nu a fost găsit.')
  return r
}

/** Întârziere realistă de rețea + procesare (implicit 1–2 s). */
const delay = (min = 1000, max = 2000) =>
  new Promise((resolve) => setTimeout(resolve, min + Math.random() * (max - min)))

const inBBox = (r: StoredReport, [minLng, minLat, maxLng, maxLat]: BBox) =>
  r.lng >= minLng && r.lng <= maxLng && r.lat >= minLat && r.lat <= maxLat

// Pragurile cu care simulăm decizia backend-ului pe baza scorului YOLO.
// ATENȚIE: în mock scorul e ALEATORIU (nu există încă detector), deci o poză bună
// poate fi „respinsă”. Cu VITE_MOCK_SCORE=0.9 forțezi un anumit scor.
const APPROVE_AT = 0.75
const REJECT_BELOW = 0.4
const FIXED_SCORE = Number.parseFloat(import.meta.env.VITE_MOCK_SCORE ?? '')

export const mockApi: Api = {
  async getReports(bbox): Promise<ReportFeatureCollection> {
    await delay(400, 900) // harta cere date des, la fiecare mutare, deci răspundem mai repede
    const userId = requireUserId() // harta e disponibilă doar utilizatorilor logați
    return toFeatureCollection(reports.filter((r) => inBBox(r, bbox)).map((r) => view(r, userId)))
  },

  async getReport(id) {
    await delay()
    return view(findOr404(id), requireUserId())
  },

  async getMyReports() {
    await delay(400, 900)
    const userId = requireUserId()
    return reports
      .filter((r) => authorOf.get(r.id) === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => view(r, userId))
  },

  async getNearby(lat, lng, radiusM) {
    await delay(300, 600)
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
    const r = findOr404(id)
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
    findOr404(id)
    const set = confirmedBy.get(id) ?? new Set<string>()
    set.delete(userId)
    return { confirmations: set.size, confirmedByMe: false }
  },

  async createReport(input: CreateReportInput) {
    await delay()
    const userId = requireUserId()
    const confidence = Number.isFinite(FIXED_SCORE) ? FIXED_SCORE : Math.random()
    const status: ReportStatus =
      confidence >= APPROVE_AT ? 'verificat' : confidence < REJECT_BELOW ? 'respins' : 'in_verificare'
    const now = new Date().toISOString()
    const report: StoredReport = {
      id: `mock-${crypto.randomUUID()}`,
      lat: input.lat,
      lng: input.lng,
      description: input.description || null,
      photoUrl: URL.createObjectURL(input.photo),
      status,
      confidence,
      createdAt: now,
      statusHistory:
        status === 'in_verificare'
          ? [{ status, at: now }]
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
}
