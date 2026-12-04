import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BBox } from '../types'
import type { Api } from '../shared'
import { priorityOf } from '@/lib/priority'

/*
  Regulile de business din mock (aceleași pe care le va respecta backend-ul .NET, vezi docs/CONTEXT.md).
  Fiecare test pornește cu un mock „proaspăt” (date și sesiune de la zero), iar întârzierile de rețea
  simulate de mock (setTimeout de 1–2 s) le „derulăm” instantaneu cu un ceas fals.
*/

const NOW = new Date('2026-12-02T12:00:00Z')
const CRAIOVA_LARG: BBox = [23.5, 44.1, 24.1, 44.5]
const DEMO = { email: 'demo@gropi.ro', password: 'Demo1234!' }
const MODERATOR = { email: 'moderator@gropi.ro', password: 'Moderator1!' }

let api: Api

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  vi.resetModules() // date și sesiune noi pentru fiecare test
  api = (await import('./index')).mockApi
})

afterEach(() => vi.useRealTimers())

/** Rulează o cerere către mock, derulând instantaneu întârzierea simulată. */
async function call<T>(request: Promise<T>): Promise<T> {
  const settled = request.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  )
  await vi.runAllTimersAsync()
  const result = await settled
  if (!result.ok) throw result.error
  return result.value
}

/** Cererea trebuie să eșueze cu statusul HTTP și codul de eroare date (ca ValidationProblem din ASP.NET). */
async function expectError(request: Promise<unknown>, status: number, code?: string) {
  const error = await call(request).then(
    () => null,
    (e: { status?: number; errors?: Record<string, string[]> }) => e,
  )
  expect(error, 'cererea trebuia să eșueze').not.toBeNull()
  expect(error?.status).toBe(status)
  if (code) expect(Object.keys(error?.errors ?? {})).toContain(code)
}

/** Toate rapoartele din Craiova, așa cum le vede utilizatorul logat. */
async function allReports() {
  const fc = await call(api.getReports(CRAIOVA_LARG))
  return fc.features.map((f) => f.properties)
}

describe('autentificare', () => {
  it('fără logare, harta nu primește date (401)', async () => {
    await expectError(api.getReports(CRAIOVA_LARG), 401)
  })

  it('date greșite → 401; date corecte → utilizatorul, fără parolă în răspuns', async () => {
    await expectError(api.login({ ...DEMO, password: 'gresita' }), 401)
    const user = await call(api.login(DEMO))
    expect(user.email).toBe(DEMO.email)
    expect(user.isModerator).toBe(false)
    expect(user).not.toHaveProperty('password')
  })
})

describe('confirmări („Am văzut-o și eu”)', () => {
  beforeEach(async () => {
    await call(api.login(DEMO))
  })

  it('autorul nu își poate confirma propria groapă (403 OwnReport)', async () => {
    const mine = (await allReports()).find((r) => r.isMine)!
    await expectError(api.confirmReport(mine.id), 403, 'OwnReport')
  })

  it('o groapă reparată nu se mai confirmă (409 StatusNotConfirmable)', async () => {
    const repaired = (await allReports()).find((r) => r.status === 'reparat' && !r.isMine)!
    await expectError(api.confirmReport(repaired.id), 409, 'StatusNotConfirmable')
  })

  it('o persoană confirmă o singură dată și își poate retrage confirmarea', async () => {
    const target = (await allReports()).find((r) => r.status === 'verificat' && !r.isMine)!
    const first = await call(api.confirmReport(target.id))
    expect(first).toEqual({ confirmations: target.confirmations + 1, confirmedByMe: true })
    const again = await call(api.confirmReport(target.id))
    expect(again.confirmations).toBe(target.confirmations + 1) // a doua oară nu mai crește
    const undone = await call(api.unconfirmReport(target.id))
    expect(undone).toEqual({ confirmations: target.confirmations, confirmedByMe: false })
  })
})

describe('moderare', () => {
  it('un cetățean nu are acces la lista moderatorului (403 NotModerator)', async () => {
    await call(api.login(DEMO))
    await expectError(api.getModerationReports(), 403, 'NotModerator')
  })

  it('moderatorul primește toate rapoartele, sortate după prioritate, calculată corect', async () => {
    await call(api.login(MODERATOR))
    const list = await call(api.getModerationReports())
    expect(list.length).toBeGreaterThan(20)
    list.forEach((r, i) => {
      expect(r.priority).toBe(priorityOf(r.confidence, r.confirmations))
      if (i > 0) expect(list[i - 1].priority).toBeGreaterThanOrEqual(r.priority)
    })
  })

  it('filtrul după status întoarce doar acel status', async () => {
    await call(api.login(MODERATOR))
    const pending = await call(api.getModerationReports('in_verificare'))
    expect(pending.length).toBeGreaterThan(0)
    expect(pending.every((r) => r.status === 'in_verificare')).toBe(true)
  })

  it('schimbarea statusului: doar trecerile permise, iar nota rămâne în istoric', async () => {
    await call(api.login(MODERATOR))
    const [target] = await call(api.getModerationReports('in_verificare'))
    await expectError(api.changeStatus(target.id, { status: 'reparat' }), 409, 'InvalidTransition')

    const updated = await call(api.changeStatus(target.id, { status: 'verificat', note: '  Verificată pe teren.  ' }))
    expect(updated.status).toBe('verificat')
    expect(updated.statusHistory.at(-1)).toMatchObject({ status: 'verificat', note: 'Verificată pe teren.' })
  })
})

describe('vizibilitate (decis 2026-12-02)', () => {
  it('un respins al altcuiva nu se poate nici confirma, nici retrage: 404 (decis 2026-12-04)', async () => {
    await call(api.login(MODERATOR))
    const rejected = await call(api.getModerationReports('respins'))
    await call(api.login(DEMO))
    const mine = new Set((await call(api.getMyReports())).map((r) => r.id))
    const others = rejected.find((r) => !mine.has(r.id))!
    await expectError(api.confirmReport(others.id), 404)
    await expectError(api.unconfirmReport(others.id), 404)
  })

  it('harta nu primește rapoarte respinse; un respins al altcuiva dă 404', async () => {
    await call(api.login(DEMO))
    expect((await allReports()).some((r) => r.status === 'respins')).toBe(false)

    await call(api.login(MODERATOR))
    const othersRejected = (await call(api.getModerationReports('respins'))).find((r) => !r.isMine)!
    await call(api.login(DEMO))
    const mine = await call(api.getMyReports())
    if (!mine.some((r) => r.id === othersRejected.id)) await expectError(api.getReport(othersRejected.id), 404)
  })

  it('nota moderatorului o văd autorul și moderatorii, ceilalți primesc null', async () => {
    await call(api.login(MODERATOR))
    const [target] = await call(api.getModerationReports('in_verificare'))
    await call(api.changeStatus(target.id, { status: 'verificat', note: 'Verificată pe teren.' }))
    expect((await call(api.getReport(target.id))).statusHistory.at(-1)?.note).toBe('Verificată pe teren.')

    // un cetățean nou, care nu e autorul raportului
    await call(api.register({ email: 'altcineva@example.com', password: 'Parola123!', firstName: 'Ion', lastName: 'Pop', city: 'Craiova' }))
    const seen = await call(api.getReport(target.id))
    expect(seen.isMine).toBe(false)
    expect(seen.statusHistory.every((h) => h.note == null)).toBe(true)
  })
})

describe('rapoartele respinse se șterg după 24 h', () => {
  it('autorul își vede raportul respins, apoi acesta dispare după 24 h de la respingere', async () => {
    await call(api.login(DEMO))
    const before = await call(api.getMyReports())
    expect(before.some((r) => r.status === 'respins')).toBe(true)

    vi.setSystemTime(NOW.getTime() + 25 * 3_600_000) // „peste” 25 de ore
    const after = await call(api.getMyReports())
    expect(after.some((r) => r.status === 'respins')).toBe(false)
    expect(after.length).toBe(before.length - before.filter((r) => r.status === 'respins').length)
  })
})
