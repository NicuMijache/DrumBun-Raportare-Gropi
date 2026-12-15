import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect } from 'react'
import { CRAIOVA } from '@/lib/config'

/*
  Scena din spatele ferestrei de logare (2026-12-06, simplificată la cererea autorului pe 2026-12-15:
  fără clădiri ridicate în 3D, doar harta văzută din unghi):

  1. Cât nimeni nu e logat: Craiova văzută înclinat, de sus, iar camera se rotește încet în jurul centrului.
     Tot aici revine camera după deconectare, de oriunde ar fi fost (de ex. de la locația utilizatorului).
  2. După logare: camera coboară lin și se îndreaptă în harta normală, plată.

  Fără biblioteci noi: e chiar harta MapLibre (înclinare = `pitch`, rotire = `bearing`).
  Cu „mișcare redusă” cerută în sistem: imaginea înclinată stă pe loc.
*/

/** Cadrul scenei: tot orașul, înclinat la maximum (60°). */
const SCENE = {
  center: [CRAIOVA.longitude, CRAIOVA.latitude] as [number, number],
  zoom: 14,
  pitch: 60,
  bearing: -20,
}

/** Rotirea: câte un sfert de cerc, legate între ele (1,5° pe secundă, deci un tur în 4 minute). */
const STEP_DEGREES = 90
const DEGREES_PER_SECOND = 1.5

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** `active` = nimeni logat (scena înclinată); când devine false, camera aterizează în harta plată. */
export function useCityIntro(map: MapLibreMap | null, active: boolean) {
  useEffect(() => {
    if (!map) return

    if (active) {
      if (prefersReducedMotion()) {
        map.jumpTo(SCENE)
        return
      }
      // O mișcare lungă în loc de o mișcare la fiecare cadru: harta anunță „moveend” o dată la 60 s,
      // nu de 60 de ori pe secundă (altfel aplicația s-ar redesena continuu).
      let stopped = false
      const next = () => {
        if (stopped) return
        // Dacă zborul spre scenă a fost întrerupt (ex. de închiderea unui panou la deconectare),
        // îl reluăm; altfel rotim camera încă un sfert de cerc.
        if (map.getPitch() < SCENE.pitch - 1) {
          map.easeTo({ ...SCENE, bearing: map.getBearing(), duration: 2400 })
          return
        }
        map.rotateTo(map.getBearing() + STEP_DEGREES, {
          duration: (STEP_DEGREES / DEGREES_PER_SECOND) * 1000,
          easing: (t) => t, // viteză constantă, fără încetiniri între sferturi
        })
      }
      map.on('moveend', next) // după ridicarea camerei, apoi după fiecare sfert de cerc
      // flyTo, nu easeTo: de la locația utilizatorului camera se ridică întâi, apoi se înclină peste oraș.
      map.flyTo({ ...SCENE, duration: 3600 })
      return () => {
        stopped = true
        map.off('moveend', next)
      }
    }

    // Aterizarea: din scena înclinată înapoi în harta plată. Dacă între timp App zboară la locația
    // utilizatorului, zborul acela (tot plat, vezi MapView.flyTo) îl înlocuiește pe acesta.
    if (map.getPitch() >= 1) {
      map.flyTo({ center: SCENE.center, zoom: CRAIOVA.zoom, pitch: 0, bearing: 0, duration: 3000 })
    }
  }, [map, active])
}
