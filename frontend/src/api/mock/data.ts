import type { Report, ReportStatus, StatusChange } from '../types'

/** Raportul așa cum e „stocat” în mock; câmpurile legate de utilizatorul logat se calculează la cerere. */
export type StoredReport = Omit<Report, 'confirmations' | 'confirmedByMe' | 'isMine'>

/*
  ~30 de rapoarte false în Craiova, generate determinist (același seed → aceleași
  date la fiecare pornire), ca demo-ul și capturile de ecran să fie reproductibile.
*/

// Generator pseudo-aleator simplu (mulberry32) cu seed fix.
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const DESCRIPTIONS = [
  'Groapă adâncă pe banda din dreapta, lângă stația de autobuz.',
  'Asfalt surpat pe o porțiune de aproximativ un metru.',
  'Mai multe gropi una după alta, greu de ocolit.',
  'Groapă plină cu apă după ploaie, nu se vede adâncimea.',
  'Capac de canal scufundat, cu asfalt rupt în jur.',
  'Fisuri mari care s-au transformat în groapă.',
  null,
  null,
]

// Ordinea normală prin care trece un raport aprobat.
const FLOW: ReportStatus[] = ['in_verificare', 'verificat', 'in_reparatie', 'reparat']
const WEIGHTS: [ReportStatus, number][] = [
  ['in_verificare', 0.25],
  ['verificat', 0.3],
  ['in_reparatie', 0.2],
  ['reparat', 0.18],
  ['respins', 0.07],
]

const DAY = 86_400_000
const NOW = Date.parse('2026-11-18T12:00:00Z')

function pickStatus(r: number): ReportStatus {
  let acc = 0
  for (const [status, w] of WEIGHTS) {
    acc += w
    if (r < acc) return status
  }
  return 'verificat'
}

function historyFor(status: ReportStatus, created: number, rand: () => number): StatusChange[] {
  const at = (t: number) => new Date(Math.min(t, NOW)).toISOString()
  if (status === 'respins') {
    return [
      { status: 'in_verificare', at: at(created) },
      { status: 'respins', at: at(created + rand() * DAY) },
    ]
  }
  const steps = FLOW.slice(0, FLOW.indexOf(status) + 1)
  let t = created
  return steps.map((s, i) => {
    if (i > 0) t += (0.2 + rand() * 4) * DAY
    return { status: s, at: at(t) }
  })
}

export function createMockReports(count = 30): StoredReport[] {
  const rand = rng(2026)
  return Array.from({ length: count }, (_, i) => {
    const status = pickStatus(rand())
    const created = NOW - rand() * 40 * DAY
    const history = historyFor(status, created, rand)
    return {
      id: `mock-${i + 1}`,
      // zona urbană a Craiovei, aproximativ
      lat: 44.3 + rand() * 0.036,
      lng: 23.77 + rand() * 0.06,
      description: DESCRIPTIONS[Math.floor(rand() * DESCRIPTIONS.length)],
      photoUrl: `/mock/groapa-${(i % 6) + 1}.jpg`,
      status,
      confidence: status === 'respins' ? 0.1 + rand() * 0.25 : 0.55 + rand() * 0.44,
      createdAt: history[0].at,
      statusHistory: history,
    }
  })
}
