import { describe, expect, it } from 'vitest'
import { bboxAround, bboxCenter, directionName, distanceMeters, formatCoords, formatDistance, inBBox, unionBBox } from './geo'

const CRAIOVA = { lat: 44.3191, lng: 23.7965 }
const BUCURESTI = { lat: 44.4268, lng: 26.1025 }

describe('distanceMeters (haversine)', () => {
  it('dă 0 pentru același punct', () => {
    expect(distanceMeters(CRAIOVA, CRAIOVA)).toBe(0)
  })

  it('Craiova – București în linie dreaptă ≈ 184 km', () => {
    const km = distanceMeters(CRAIOVA, BUCURESTI) / 1000
    expect(km).toBeGreaterThan(180)
    expect(km).toBeLessThan(188)
  })

  it('e simetrică', () => {
    expect(distanceMeters(CRAIOVA, BUCURESTI)).toBeCloseTo(distanceMeters(BUCURESTI, CRAIOVA), 6)
  })

  it('un grad de latitudine ≈ 111 km', () => {
    const d = distanceMeters({ lat: 44, lng: 23 }, { lat: 45, lng: 23 })
    expect(d).toBeGreaterThan(110_000)
    expect(d).toBeLessThan(112_500)
  })
})

describe('dreptunghiuri (bbox)', () => {
  it('bboxAround conține punctele aflate la raza cerută, în toate direcțiile', () => {
    const box = bboxAround(CRAIOVA, 2000)
    const step = 2000 / 111_320 // ~2 km în grade de latitudine
    expect(inBBox({ lat: CRAIOVA.lat + step * 0.99, lng: CRAIOVA.lng }, box)).toBe(true)
    expect(inBBox({ lat: CRAIOVA.lat - step * 0.99, lng: CRAIOVA.lng }, box)).toBe(true)
    expect(inBBox({ lat: CRAIOVA.lat + step * 1.5, lng: CRAIOVA.lng }, box)).toBe(false)
  })

  it('centrul lui bboxAround e chiar punctul de pornire', () => {
    const c = bboxCenter(bboxAround(CRAIOVA, 500))
    expect(c.lat).toBeCloseTo(CRAIOVA.lat, 9)
    expect(c.lng).toBeCloseTo(CRAIOVA.lng, 9)
  })

  it('unionBBox cuprinde ambele dreptunghiuri', () => {
    expect(unionBBox([0, 0, 1, 1], [2, -1, 3, 0.5])).toEqual([0, -1, 3, 1])
  })
})

describe('directionName (direcția de pe ecran)', () => {
  it('traduce unghiul ecranului în puncte cardinale', () => {
    expect(directionName(0)).toBe('est') // spre dreapta
    expect(directionName(-Math.PI / 2)).toBe('nord') // în sus
    expect(directionName(Math.PI / 2)).toBe('sud') // în jos
    expect(directionName(Math.PI)).toBe('vest') // spre stânga
    expect(directionName(-Math.PI / 4)).toBe('nord-est')
  })
})

describe('formatare', () => {
  it('formatDistance: metri rotunjiți la 10 sub 1 km, kilometri cu virgulă peste', () => {
    expect(formatDistance(540)).toBe('540 m')
    expect(formatDistance(545)).toBe('550 m')
    expect(formatDistance(1000)).toBe('1,0 km')
    expect(formatDistance(1449)).toBe('1,4 km')
  })

  it('formatCoords: 5 zecimale (~1 m)', () => {
    expect(formatCoords({ lat: 44.302891, lng: 23.772449 })).toBe('44.30289, 23.77245')
  })
})
