import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { config } from '@/lib/config'
import type { LatLng } from '@/lib/geo'

/*
  Geocodare inversă: coordonatele pinului → numele străzii („Calea Unirii 12, Craiova”).
  Folosim Nominatim (serviciul de căutare al OpenStreetMap, aceleași date ca harta).

  Reguli de folosire Nominatim: maximum o cerere pe secundă, fără cereri în masă.
  De aceea: cerem doar după ce pinul stă pe loc (debounce), rotunjim coordonatele (~11 m)
  ca mișcările mici să refolosească rezultatul din cache și nu repetăm niciodată aceeași cerere.
  În producție, cererea ar trebui să treacă prin backend (cache comun pentru toți utilizatorii);
  adresa serviciului se schimbă din VITE_GEOCODER_URL.
*/

export interface Place {
  /** Strada (cu număr, dacă există), ex. „Calea Unirii 12”. null dacă pinul nu e lângă o stradă. */
  street: string | null
  /** Cartier / localitate, ex. „Centru, Craiova”. */
  area: string | null
}

interface NominatimAddress {
  road?: string
  pedestrian?: string
  footway?: string
  house_number?: string
  suburb?: string
  quarter?: string
  neighbourhood?: string
  city?: string
  town?: string
  village?: string
}

const round = (n: number) => Math.round(n * 10_000) / 10_000

async function reverseGeocode(lat: number, lng: number, signal: AbortSignal): Promise<Place> {
  const url = `${config.geocoderUrl}/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=ro&lat=${lat}&lon=${lng}`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Geocodarea a eșuat (${res.status}).`)
  const body = (await res.json()) as { address?: NominatimAddress }
  const a = body.address ?? {}
  const road = a.road ?? a.pedestrian ?? a.footway
  const district = a.suburb ?? a.quarter ?? a.neighbourhood
  const city = a.city ?? a.town ?? a.village
  return {
    street: road ? [road, a.house_number].filter(Boolean).join(' ') : null,
    area: [district, city].filter(Boolean).join(', ') || null,
  }
}

/** Returnează valoarea doar după ce a rămas neschimbată `ms` milisecunde. */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return debounced
}

/**
 * Poziția pinului după ce s-a oprit din mișcare (0,6 s), rotunjită la ~11 m. O folosesc atât
 * numele străzii, cât și căutarea de gropi deja raportate, ca să nu facem cereri cât tragi pinul.
 */
export function useSettledPoint(pin: LatLng | null): LatLng | null {
  // Întârziem un text („lat,lng”), nu un obiect: un obiect nou la fiecare randare ar reporni
  // mereu temporizatorul și ar provoca re-randări fără sfârșit.
  const key = useDebounced(pin ? `${round(pin.lat)},${round(pin.lng)}` : null, 600)
  return useMemo(() => {
    if (!key) return null
    const [lat, lng] = key.split(',').map(Number)
    return { lat, lng }
  }, [key])
}

/** Numele străzii de sub pin. Cât timp pinul e tras, nu se face nicio cerere. */
export function usePlaceName(pin: LatLng | null) {
  const settled = useSettledPoint(pin)
  const query = useQuery({
    queryKey: ['place', settled?.lat, settled?.lng],
    queryFn: ({ signal }) => reverseGeocode(settled!.lat, settled!.lng, signal),
    enabled: settled !== null,
    staleTime: Infinity, // numele unei străzi nu se schimbă
    gcTime: 30 * 60_000,
    retry: 1,
  })
  // Cât timp pinul se mișcă (încă n-a trecut debounce-ul), arătăm „se caută”, nu strada veche.
  const moving = pin !== null && (settled === null || round(pin.lat) !== settled.lat || round(pin.lng) !== settled.lng)
  return { place: moving ? undefined : query.data, loading: moving || query.isPending, error: query.isError }
}
