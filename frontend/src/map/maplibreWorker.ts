import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

// MapLibre v6 procesează tile-urile într-un Web Worker. Cu Vite trebuie să-i spunem
// explicit de unde îl încarcă: `?worker&url` îl împachetează și ne dă URL-ul final.
setWorkerUrl(workerUrl)
