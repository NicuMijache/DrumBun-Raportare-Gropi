// Generează instantaneul demo-reports.expected.json din frontend/src/api/mock/data.ts (Node 24+).
// Din folderul backend:
//   node DrumBun.Api.Tests/Data/dump-demo-reports.mjs ../frontend/src/api/mock/data.ts > DrumBun.Api.Tests/Data/demo-reports.expected.json
// Scrie cele 30 de rapoarte demo, fără orele care depind de „acum” (ale celor respinse).
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const dataTs = pathToFileURL(resolve(process.argv[2])).href
const { createMockReports } = await import(dataTs)

const rows = createMockReports().map((r) => ({
  id: r.id,
  lat: r.lat,
  lng: r.lng,
  status: r.status,
  confidence: r.confidence,
  description: r.description,
  photoUrl: r.photoUrl,
  street: r.address?.street ?? null,
  area: r.address?.area ?? null,
  history: r.statusHistory.map((h) => h.status),
  // pentru respinse, orele depind de Date.now(): le comparăm doar pe cele fixe
  createdAt: r.status === 'respins' ? null : r.createdAt,
  historyAt: r.status === 'respins' ? null : r.statusHistory.map((h) => h.at),
}))
process.stdout.write(JSON.stringify(rows, null, 2))
