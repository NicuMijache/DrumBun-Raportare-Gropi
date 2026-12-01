import { useCallback, useState, type RefObject } from 'react'
import type { Report } from '@/api/types'
import type { Flight } from '@/components/FlyingMarker'
import { PANEL_INSET } from '@/components/panel'
import { CRAIOVA } from '@/lib/config'
import type { LatLng } from '@/lib/geo'
import type { MapViewHandle } from '@/map/MapView'

const THANKS = 'Mulțumim! Groapa a fost confirmată și apare acum pe hartă.'

/**
 * Raportarea unei gropi, văzută din hartă: pinul, blocarea lui după pasul 1 și
 * „zborul” markerului după aprobare. Formularul propriu-zis e în ReportPanel.
 * `onThanks` primește mesajul de mulțumire de la final.
 */
export function useReportFlow(map: RefObject<MapViewHandle | null>, onThanks: (message: string) => void) {
  /** Pinul raportului în lucru. null = nu raportăm (panoul e închis). */
  const [pin, setPin] = useState<LatLng | null>(null)
  /** Pinul e blocat după ce utilizatorul a confirmat locul (pașii 2–3 ai raportării). */
  const [pinLocked, setPinLocked] = useState(false)
  /** Markerul care „zboară” de la poză la hartă după aprobarea automată. */
  const [flight, setFlight] = useState<Flight | null>(null)

  /** Mută pinul și aduce punctul în zona hărții rămasă liberă lângă panou (poate fi în afara ecranului). */
  const movePin = useCallback(
    (p: LatLng) => {
      setPin(p)
      map.current?.showPoint(p, PANEL_INSET)
    },
    [map],
  )

  /** Începe raportarea. Pinul pornește din locația utilizatorului, dacă o avem, altfel din centrul hărții. */
  const start = useCallback(
    (near: LatLng | null) => {
      movePin(near ?? map.current?.getCenter() ?? { lat: CRAIOVA.latitude, lng: CRAIOVA.longitude })
    },
    [map, movePin],
  )

  /** Închide raportarea și eliberează spațiul rezervat panoului pe hartă. */
  const close = useCallback(() => {
    setPin(null)
    map.current?.clearInset()
  }, [map])

  /** Închide raportarea fără să miște harta (alt panou îi ia locul, sau sesiunea s-a închis). */
  const dismiss = useCallback(() => {
    setPin(null)
    setFlight(null)
  }, [])

  // Aprobare automată: închidem panoul și „zburăm” un marker de la poză la locul gropii.
  // Spațiul rezervat panoului îl anulăm abia după zbor, ca ținta să nu se miște în timpul lui.
  const approved = useCallback(
    (report: Report, from: DOMRect | null) => {
      const to = map.current?.project(report)
      setPin(null)
      if (from && to) {
        setFlight({ from: { x: from.x + from.width / 2, y: from.y + from.height / 2 }, to, status: report.status })
      } else {
        map.current?.clearInset()
        onThanks(THANKS)
      }
    },
    [map, onThanks],
  )

  const flightDone = useCallback(() => {
    setFlight(null)
    map.current?.clearInset()
    onThanks(THANKS)
  }, [map, onThanks])

  return { pin, setPin, pinLocked, setPinLocked, flight, start, movePin, close, dismiss, approved, flightDone }
}
