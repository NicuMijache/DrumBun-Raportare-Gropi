// Toată configurarea din variabile de mediu (.env.local), într-un singur loc.

const env = import.meta.env

export const config = {
  useMock: env.VITE_USE_MOCK !== 'false', // implicit mock, până există backend-ul
  apiUrl: (env.VITE_API_URL ?? '').replace(/\/$/, ''),
  // OpenFreeMap: date OpenStreetMap, fără cheie API. Se pot înlocui cu Stadia/MapTiler pentru demo.
  mapStyleLight: env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron',
  mapStyleDark: env.VITE_MAP_STYLE_URL_DARK || 'https://tiles.openfreemap.org/styles/dark',
  // Geocodare inversă (pin → stradă). Nominatim = serviciul public OpenStreetMap.
  geocoderUrl: (env.VITE_GEOCODER_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, ''),
}

/** Centrul Craiovei, folosit când nu avem locația utilizatorului. */
export const CRAIOVA = { latitude: 44.3191, longitude: 23.7965, zoom: 13 }
