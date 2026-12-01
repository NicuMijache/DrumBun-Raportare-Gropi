import type { BBox } from '@/api/types'

export interface LatLng {
  lat: number
  lng: number
}

const EARTH_RADIUS_M = 6_371_000
const METERS_PER_DEG_LAT = 111_320
const rad = (deg: number) => (deg * Math.PI) / 180

/** Distanța pe sferă între două puncte, în metri (formula haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

/** Dreptunghiul [minLng, minLat, maxLng, maxLat] care conține cercul de rază `meters` în jurul punctului. */
export function bboxAround(c: LatLng, meters: number): BBox {
  const dLat = meters / METERS_PER_DEG_LAT
  const dLng = meters / (METERS_PER_DEG_LAT * Math.cos(rad(c.lat)))
  return [c.lng - dLng, c.lat - dLat, c.lng + dLng, c.lat + dLat]
}

export const unionBBox = (a: BBox, b: BBox): BBox => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[2], b[2]),
  Math.max(a[3], b[3]),
]

export const inBBox = (p: LatLng, [minLng, minLat, maxLng, maxLat]: BBox) =>
  p.lng >= minLng && p.lng <= maxLng && p.lat >= minLat && p.lat <= maxLat

export const bboxCenter = ([minLng, minLat, maxLng, maxLat]: BBox): LatLng => ({
  lat: (minLat + maxLat) / 2,
  lng: (minLng + maxLng) / 2,
})

const DIRECTIONS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-vest', 'vest', 'nord-vest']

/** Direcția pe ecran (unghi în radiani, 0 = dreapta, crește în sensul acelor de ceas) → „nord-est” etc. */
export function directionName(screenAngle: number): string {
  // pe ecran, „sus” = nord; convertim unghiul ecranului în azimut (0 = nord, sens orar)
  const azimuth = (screenAngle * 180) / Math.PI + 90
  const i = Math.round((((azimuth % 360) + 360) % 360) / 45) % 8
  return DIRECTIONS[i]
}

export const formatCoords = ({ lat, lng }: LatLng) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`

export const formatDistance = (m: number) =>
  m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 10) * 10} m`
