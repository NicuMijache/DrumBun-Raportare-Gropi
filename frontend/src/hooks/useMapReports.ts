import { useCallback, useMemo, useState } from 'react'
import { useReportsInBBox } from '@/api/queries'
import type { BBox, ReportStatus } from '@/api/types'
import { bboxAround, bboxCenter, inBBox, unionBBox } from '@/lib/geo'
import { MAP_STATUSES } from '@/lib/status'
import { RADIUS_M } from '@/map/EdgeIndicators'

const EMPTY: never[] = []

/**
 * Rapoartele afișate pe hartă: zona vizibilă, cererea către API, filtrul de statusuri
 * și numărătorile din filtru. `enabled = false` (nelogat) → nu cerem nimic.
 */
export function useMapReports(enabled: boolean) {
  /** Zona vizibilă a hărții (actualizată la finalul fiecărei mișcări). */
  const [view, setView] = useState<BBox | null>(null)
  /** Harta e în mișcare (indicatorii de pe margine se ascund până la final). */
  const [moving, setMoving] = useState(false)
  /** Statusurile afișate pe hartă (filtrul din stânga jos). */
  const [statusFilter, setStatusFilter] = useState<Set<ReportStatus>>(() => new Set(MAP_STATUSES))

  // Cerem rapoartele din zona vizibilă PLUS un cerc de 2 km în jurul centrului,
  // ca să știm și de gropile din apropiere care nu încap pe ecran (indicatorii de pe margine).
  const center = useMemo(() => (view ? bboxCenter(view) : null), [view])
  const fetchBBox = useMemo(
    () => (view && center ? unionBBox(view, bboxAround(center, RADIUS_M)) : null),
    [view, center],
  )
  const query = useReportsInBBox(enabled ? fetchBBox : null)
  // Nelogat → nicio groapă, nici măcar cele păstrate de keepPreviousData din sesiunea de dinainte.
  const all = (enabled && query.data?.features) || EMPTY

  const features = useMemo(() => all.filter((f) => statusFilter.has(f.properties.status)), [all, statusFilter])

  // Numărătorile din filtru: doar ce e în zona vizibilă, indiferent de filtru.
  const counts = useMemo(() => {
    const c: Partial<Record<ReportStatus, number>> = {}
    if (!view) return c
    for (const f of all) {
      const [lng, lat] = f.geometry.coordinates
      if (inBBox({ lat, lng }, view)) c[f.properties.status] = (c[f.properties.status] ?? 0) + 1
    }
    return c
  }, [all, view])

  const onBoundsChange = useCallback((b: BBox) => {
    setView(b)
    setMoving(false)
  }, [])
  const onMoveStart = useCallback(() => setMoving(true), [])

  return { view, center, moving, features, counts, statusFilter, setStatusFilter, query, onBoundsChange, onMoveStart }
}
