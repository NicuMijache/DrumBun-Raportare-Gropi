import { useCallback, useEffect, useRef, useState } from 'react'

export interface Coords {
  latitude: number
  longitude: number
  accuracy: number // metri
}

export type GeoState =
  | { status: 'pending' }
  | { status: 'ok'; coords: Coords }
  | { status: 'error'; reason: 'denied' | 'unavailable' }

const supported = () => 'geolocation' in navigator
const initialState = (): GeoState => (supported() ? { status: 'pending' } : { status: 'error', reason: 'unavailable' })

/**
 * Locația utilizatorului, doar cât e logat (`enabled`): o cerem la fiecare logare și o uităm la
 * deconectare, deci fereastra de logare nu arată niciodată unde e cineva. Browserul ține minte
 * singur permisiunea dată site-ului: dacă a fost acordată o dată, nu mai întreabă, doar citește poziția.
 * O cerem o singură dată per logare (nu o urmărim continuu: nu e nevoie și consumă baterie);
 * `locate()` o poate cere din nou, de ex. din butonul „Locația mea”.
 */
export function useGeolocation(enabled: boolean) {
  const [state, setState] = useState<GeoState>(initialState)
  // Un răspuns sosit după deconectare (cererea durează până la 10 s) nu mai trebuie folosit.
  const enabledRef = useRef(enabled)

  // La deconectare uităm poziția (ajustarea stării în timpul randării, ca în useSession).
  const [prevEnabled, setPrevEnabled] = useState(enabled)
  if (prevEnabled !== enabled) {
    setPrevEnabled(enabled)
    if (!enabled) setState(initialState())
  }

  const locate = useCallback(() => {
    if (!supported()) return
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!enabledRef.current) return
        setState({
          status: 'ok',
          coords: { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy },
        })
      },
      (err) => {
        if (!enabledRef.current) return
        setState({ status: 'error', reason: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable' })
      },
      // maximumAge 0: la fiecare logare citim poziția din nou, nu una păstrată de browser.
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    )
  }, [])

  useEffect(() => {
    enabledRef.current = enabled
    if (enabled) locate()
  }, [enabled, locate])

  return { state, locate }
}
