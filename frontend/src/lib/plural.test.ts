import { describe, expect, it } from 'vitest'
import { pluralRo } from './plural'

// Româna cere „de” de la 20 în sus (și la numerele care se termină în 00): „20 de confirmări”.
describe('pluralRo', () => {
  const c = (n: number) => pluralRo(n, 'confirmare', 'confirmări')

  it('singular doar pentru 1', () => {
    expect(c(1)).toBe('1 confirmare')
  })

  it('fără „de” sub 20', () => {
    expect(c(0)).toBe('0 confirmări')
    expect(c(2)).toBe('2 confirmări')
    expect(c(19)).toBe('19 confirmări')
  })

  it('cu „de” de la 20 în sus', () => {
    expect(c(20)).toBe('20 de confirmări')
    expect(c(55)).toBe('55 de confirmări')
    expect(c(100)).toBe('100 de confirmări')
  })

  it('după sute, contează ultimele două cifre', () => {
    expect(c(101)).toBe('101 confirmări')
    expect(c(119)).toBe('119 confirmări')
    expect(c(120)).toBe('120 de confirmări')
  })

  it('merge și cu alte cuvinte', () => {
    expect(pluralRo(1, 'oră', 'ore')).toBe('1 oră')
    expect(pluralRo(23, 'oră', 'ore')).toBe('23 de ore')
  })
})
