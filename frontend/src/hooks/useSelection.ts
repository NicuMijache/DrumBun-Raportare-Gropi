import { useCallback, useState, type RefObject } from 'react'
import { PANEL_INSET } from '@/components/panel'
import type { MapViewHandle, SelectedReport } from '@/map/MapView'

/** Raportul deschis în panoul de detaliu și mișcarea hărții care îl însoțește. */
export function useSelection(map: RefObject<MapViewHandle | null>) {
  const [selected, setSelected] = useState<SelectedReport | null>(null)

  /**
   * Deschide detaliul unui raport.
   * - implicit (click pe marker): harta se mută doar dacă markerul ar ajunge sub panou;
   * - `center: true` (din liste: „În jurul tău”, „Rapoartele mele”): aducem groapa lângă panou.
   */
  const select = useCallback(
    (r: SelectedReport, { center = false } = {}) => {
      setSelected(r)
      if (center) map.current?.showPoint(r, PANEL_INSET)
      else map.current?.reveal(r, PANEL_INSET)
    },
    [map],
  )

  /** Închide detaliul și eliberează spațiul rezervat panoului pe hartă. */
  const close = useCallback(() => {
    setSelected(null)
    map.current?.clearInset()
  }, [map])

  /** Închide detaliul fără să miște harta (când se deschide alt panou în locul lui). */
  const clear = useCallback(() => setSelected(null), [])

  return { selected, select, close, clear }
}
