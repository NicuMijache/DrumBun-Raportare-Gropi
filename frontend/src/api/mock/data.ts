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
const HOUR = 3_600_000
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
    // Respins aproape imediat (decizia automată), la ora reală, nu la NOW-ul fix al demo-ului.
    const iso = (t: number) => new Date(t).toISOString()
    return [
      { status: 'in_verificare', at: iso(created) },
      { status: 'respins', at: iso(created + rand() * HOUR) },
    ]
  }
  const steps = FLOW.slice(0, FLOW.indexOf(status) + 1)
  let t = created
  return steps.map((s, i) => {
    if (i > 0) t += (0.2 + rand() * 4) * DAY
    return { status: s, at: at(t) }
  })
}

/*
  Adresele reale ale celor 30 de puncte de mai jos (în aceeași ordine), aflate o singură dată
  prin Nominatim (geocodare inversă) și scrise aici, ca demo-ul să nu facă 30 de cereri la pornire.
  Serverul real află adresa la crearea raportului și o păstrează în baza de date.
*/
const ADDRESSES: [street: string | null, area: string][] = [
  ['Strada Brestei', 'Brestei, Craiova'],
  ['Strada Țărăncuței', 'Fața Luncii, Craiova'],
  ['Strada Dobrogea', 'Catargiu, Craiova'],
  [null, 'Catargiu, Craiova'],
  ['Strada Vișeu', 'Catargiu, Craiova'],
  ['Strada Filantropiei 1', 'Centru, Craiova'],
  ['Strada George Enescu', 'George Enescu, Craiova'],
  ['Strada General Constantin Argetoianu 24A', 'Brazda lui Novac, Craiova'],
  ['Strada Fața Luncii', 'Fața Luncii, Craiova'],
  ['Aleea Voinicului', 'Ungureni, Craiova'],
  ['Aleea 1 Depoului', 'Brazda lui Novac, Craiova'],
  ['Aleea 1 Teilor', 'Bariera Vâlcii, Craiova'],
  ['Strada Dorobanților', 'Nisipuri Dorobănția, Craiova'],
  [null, 'Bariera Vâlcii, Craiova'],
  ['Strada Toporași 45', 'Severinului, Craiova'],
  ['Bulevardul Ilie Balaci', 'Fața Luncii, Craiova'],
  ['Calea București 126', 'Sărari, Craiova'],
  ['Strada Crângului', 'Fața Luncii, Craiova'],
  ['Strada Aristizza Romanescu', 'Craiovița Nouă, Craiova'],
  ['Bulevardul Ilie Balaci', 'Fața Luncii, Craiova'],
  ['Strada Vasile Alecsandri 74', 'Rovine, Craiova'],
  ['Strada Tabaci 1', '1 Mai, Craiova'],
  ['Aleea 1 Drumul Fabricii', 'Fața Luncii, Craiova'],
  ['Strada General Dragalina 60A', 'Siloz, Craiova'],
  ['Aleea 4 Teilor', 'Bariera Vâlcii, Craiova'],
  ['Calea București', 'Lăpuș - Argeș, Craiova'],
  ['Strada George Fotino 10', 'Rovine, Craiova'],
  ['Strada Lăstăriș', 'Fața Luncii, Craiova'],
  ['Strada Drumului Jiului 10', 'Fața Luncii, Craiova'],
  ['Strada Alexandru Macedonski 51', 'Ungureni, Craiova'],
]

/**
 * Scorul detectorului, coerent cu statusul (aceleași praguri ca decizia automată, 0,20 și 0,75):
 * respinse sub 0,20, „în verificare” (trimise la moderator) între 0,20 și 0,75, restul peste 0,75.
 */
function confidenceFor(status: ReportStatus, r: number): number {
  if (status === 'respins') return 0.02 + r * 0.17
  if (status === 'in_verificare') return 0.2 + r * 0.54
  return 0.75 + r * 0.24
}

export function createMockReports(count = 30): StoredReport[] {
  const rand = rng(2026)
  return Array.from({ length: count }, (_, i) => {
    const status = pickStatus(rand())
    // Respinsele se șterg la 24 h după respingere, deci în demo le facem recente (acum 3–21 h),
    // ca să existe și să se vadă cât timp mai au. Restul: în ultimele 40 de zile.
    const created = status === 'respins' ? Date.now() - (3 + rand() * 18) * HOUR : NOW - rand() * 40 * DAY
    const history = historyFor(status, created, rand)
    return {
      id: `mock-${i + 1}`,
      // zona urbană a Craiovei, aproximativ
      lat: 44.3 + rand() * 0.036,
      lng: 23.77 + rand() * 0.06,
      address: ADDRESSES[i] ? { street: ADDRESSES[i][0], area: ADDRESSES[i][1] } : null,
      description: DESCRIPTIONS[Math.floor(rand() * DESCRIPTIONS.length)],
      photoUrl: `/mock/groapa-${(i % 6) + 1}.jpg`,
      status,
      confidence: confidenceFor(status, rand()),
      createdAt: history[0].at,
      statusHistory: history,
    }
  })
}
