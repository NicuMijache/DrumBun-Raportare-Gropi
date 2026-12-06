import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect } from 'react'
import { CRAIOVA } from '@/lib/config'
import { BUILDINGS_3D_LAYER } from './mapStyle'

/*
  Animația de la deschiderea site-ului, în două momente (varianta aleasă de autor, 2026-12-06):

  1. Cât nimeni nu e logat: în spatele ferestrei de logare, centrul Craiovei văzut înclinat, cu clădirile
     ridicate în 3D, iar camera se rotește încet în jurul lui.
  2. După logare: camera coboară lin și se îndreaptă în harta normală, plată.

  Fără biblioteci noi: e chiar harta MapLibre (înclinare = `pitch`, rotire = `bearing`), plus stratul
  de clădiri 3D din mapStyle.ts. Cu „mișcare redusă” cerută în sistem: imaginea 3D stă pe loc.
*/

/** Cadrul scenei: centrul Craiovei, de aproape, înclinat la maximum (60°). */
const SCENE = {
  center: [CRAIOVA.longitude, CRAIOVA.latitude] as [number, number],
  zoom: 15.2,
  pitch: 60,
  bearing: -25,
}

/** Rotirea: câte un sfert de cerc, legate între ele (3° pe secundă, deci un tur în 2 minute). */
const STEP_DEGREES = 90
const DEGREES_PER_SECOND = 3

const showBuildings = (map: MapLibreMap, visible: boolean) => {
  if (map.getLayer(BUILDINGS_3D_LAYER)) map.setLayoutProperty(BUILDINGS_3D_LAYER, 'visibility', visible ? 'visible' : 'none')
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** `active` = nimeni logat (scena 3D); când devine false, camera aterizează în harta plată. */
export function useCityIntro(map: MapLibreMap | null, active: boolean) {
  useEffect(() => {
    if (!map) return

    if (active) {
      showBuildings(map, true)
      if (prefersReducedMotion()) {
        map.jumpTo(SCENE)
        return
      }
      // O mișcare lungă în loc de o mișcare la fiecare cadru: harta anunță „moveend” o dată la 30 s,
      // nu de 60 de ori pe secundă (altfel aplicația s-ar redesena continuu).
      let stopped = false
      const spin = () => {
        if (stopped) return
        map.rotateTo(map.getBearing() + STEP_DEGREES, {
          duration: (STEP_DEGREES / DEGREES_PER_SECOND) * 1000,
          easing: (t) => t, // viteză constantă, fără încetiniri între sferturi
        })
      }
      map.on('moveend', spin) // după ridicarea camerei, apoi după fiecare sfert de cerc
      map.easeTo({ ...SCENE, duration: 2600 })
      return () => {
        stopped = true
        map.off('moveend', spin)
      }
    }

    // Aterizarea: din scena înclinată înapoi în harta plată. Clădirile 3D se ascund abia când harta e
    // din nou plată (de sus, ar arăta oricum ca cele plate). Dacă între timp App zboară la locația
    // utilizatorului, zborul acela (tot plat, vezi MapView.flyTo) îl înlocuiește pe acesta.
    const hideWhenFlat = () => {
      if (map.getPitch() < 1) showBuildings(map, false)
    }
    map.on('moveend', hideWhenFlat)
    if (map.getPitch() >= 1) {
      map.flyTo({ center: SCENE.center, zoom: CRAIOVA.zoom, pitch: 0, bearing: 0, duration: 2400 })
    } else {
      hideWhenFlat()
    }
    return () => {
      map.off('moveend', hideWhenFlat)
    }
  }, [map, active])
}
