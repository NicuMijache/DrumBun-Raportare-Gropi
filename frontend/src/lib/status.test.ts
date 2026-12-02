import { afterEach, describe, expect, it, vi } from 'vitest'
import { REJECTED_TTL_HOURS, STATUS_TRANSITIONS, type ReportStatus } from '@/api/types'
import { deletionLabel, deletionTime, STATUS_META } from './status'

const HOUR = 3_600_000
const REJECTED_AT = '2026-12-01T10:00:00.000Z'
const rejected = {
  status: 'respins' as ReportStatus,
  statusHistory: [
    { status: 'in_verificare' as ReportStatus, at: '2026-12-01T09:59:00.000Z' },
    { status: 'respins' as ReportStatus, at: REJECTED_AT },
  ],
}

describe('ștergerea rapoartelor respinse după 24 h', () => {
  afterEach(() => vi.useRealTimers())

  it('momentul ștergerii = respingerea + 24 h', () => {
    expect(REJECTED_TTL_HOURS).toBe(24)
    expect(deletionTime(rejected)?.toISOString()).toBe(new Date(Date.parse(REJECTED_AT) + 24 * HOUR).toISOString())
  })

  it('rapoartele care nu sunt respinse nu se șterg', () => {
    expect(deletionTime({ ...rejected, status: 'verificat' })).toBeNull()
    expect(deletionLabel({ ...rejected, status: 'verificat' })).toBe('')
  })

  it('folosește ULTIMA respingere (ex. respins, aprobat de moderator, apoi respins iar)', () => {
    const again = '2026-12-01T20:00:00.000Z'
    const r = { ...rejected, statusHistory: [...rejected.statusHistory, { status: 'verificat' as ReportStatus, at: '2026-12-01T12:00:00.000Z' }, { status: 'respins' as ReportStatus, at: again }] }
    expect(deletionTime(r)?.getTime()).toBe(Date.parse(again) + 24 * HOUR)
  })

  it('textul arată orele rămase, rotunjite în sus', () => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.parse(REJECTED_AT) + 19.5 * HOUR) // mai sunt 4,5 h
    expect(deletionLabel(rejected)).toBe('Se șterge automat în 5 ore')
    vi.setSystemTime(Date.parse(REJECTED_AT) + 23.8 * HOUR)
    expect(deletionLabel(rejected)).toBe('Se șterge automat în mai puțin de o oră')
  })
})

describe('trecerile de status permise moderatorului', () => {
  it('urmează fluxul: în verificare → verificat → în reparație → reparat', () => {
    expect(STATUS_TRANSITIONS.in_verificare).toContain('verificat')
    expect(STATUS_TRANSITIONS.verificat).toContain('in_reparatie')
    expect(STATUS_TRANSITIONS.in_reparatie).toEqual(['reparat'])
  })

  it('„reparat” e final, iar o respingere se poate anula', () => {
    expect(STATUS_TRANSITIONS.reparat).toEqual([])
    expect(STATUS_TRANSITIONS.respins).toEqual(['verificat'])
  })

  it('nu se poate sări direct la „reparat”', () => {
    expect(STATUS_TRANSITIONS.in_verificare).not.toContain('reparat')
    expect(STATUS_TRANSITIONS.verificat).not.toContain('reparat')
  })

  it('fiecare status are etichetă, culoare și iconiță', () => {
    for (const s of Object.keys(STATUS_TRANSITIONS) as ReportStatus[]) {
      expect(STATUS_META[s].label).toBeTruthy()
      expect(STATUS_META[s].color).toMatch(/^#[0-9A-F]{6}$/i)
      expect(STATUS_META[s].icon).toBeTruthy()
    }
  })
})
