import { useCallback, useEffect, useState } from 'react'

export interface Coords {
  latitude: number
  longitude: number
  accuracy: number // metri
}

export type GeoState =
  | { status: 'pending' }
  | { status: 'ok'; coords: Coords }
  | { status: 'error'; reason: 'denied' | 'unavailable' }

/**
 * Cere poziția o singură dată (nu o urmărim continuu: nu e nevoie și consumă baterie).
 * `locate()` o poate cere din nou, de ex. din butonul „Locația mea”.
 */
export function useGeolocation() {
  const supported = 'geolocation' in navigator
  const [state, setState] = useState<GeoState>(
    supported ? { status: 'pending' } : { status: 'error', reason: 'unavailable' },
  )

  const locate = useCallback(() => {
    if (!supported) return
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        setState({
          status: 'ok',
          coords: { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy },
        }),
      (err) =>
        setState({ status: 'error', reason: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  }, [supported])

  useEffect(locate, [locate])

  return { state, locate }
}
