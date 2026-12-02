import { describe, expect, it } from 'vitest'
import { PRIORITY_MAX_CONFIRMATIONS, priorityOf } from './priority'

// prioritate = 50 × încredere + 50 × min(confirmări, 20) / 20, rotunjit
describe('priorityOf', () => {
  it('combină încrederea și confirmările, câte 50 de puncte fiecare', () => {
    expect(priorityOf(1, 20)).toBe(100)
    expect(priorityOf(0, 0)).toBe(0)
    expect(priorityOf(0.62, 20)).toBe(81) // 31 + 50 (exemplul din Dashboard)
    expect(priorityOf(0.99, 12)).toBe(80) // 49,5 + 30 = 79,5 → 80
  })

  it('plafonează confirmările la 20', () => {
    expect(PRIORITY_MAX_CONFIRMATIONS).toBe(20)
    expect(priorityOf(0.5, 20)).toBe(priorityOf(0.5, 500))
  })

  it('tratează lipsa scorului ca încredere 0', () => {
    expect(priorityOf(null, 10)).toBe(25)
  })

  it('rămâne între 0 și 100 chiar și cu valori greșite', () => {
    expect(priorityOf(1.7, 40)).toBe(100)
    expect(priorityOf(-0.3, -5)).toBe(0)
  })

  it('o groapă confirmată de mulți poate trece înaintea uneia sigure, dar ignorate', () => {
    expect(priorityOf(0.62, 20)).toBeGreaterThan(priorityOf(0.99, 12))
  })
})
