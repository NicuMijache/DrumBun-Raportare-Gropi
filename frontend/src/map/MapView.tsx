import 'maplibre-gl/dist/maplibre-gl.css'
import './maplibreWorker'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import Map, { type MapLayerMouseEvent, type MapRef } from 'react-map-gl/maplibre'
import type { BBox, ReportFeature, ReportProperties } from '@/api/types'
import { CRAIOVA } from '@/lib/config'
import type { LatLng } from '@/lib/geo'
import type { Theme } from '@/hooks/useTheme'
import { ClusterMarker, ReportMarker, ReportPin, UserLocationMarker } from './markers'
import { isCluster, useClusters } from './useClusters'
import { withoutLabels } from './mapStyle'
import { useCityIntro } from './useCityIntro'
import { useMapStyle } from './useMapStyle'
import type { Coords } from './useGeolocation'

export interface MapViewHandle {
  flyTo(coords: { latitude: number; longitude: number }, zoom?: number): void
  zoomIn(): void
  zoomOut(): void
  /** Mută harta lin pe un punct, fără să schimbe zoom-ul (folosit de indicatorii de pe margine). */
  panTo(p: LatLng): void
  getCenter(): LatLng
  /**
   * Centrează un punct în zona hărții rămasă liberă lângă panouri: `leftInset` px acoperiți în stânga
   * (panoul de pe harta principală), `rightInset` px în dreapta (detaliul din ecranul de moderare).
   */
  showPoint(p: LatLng, leftInset: number, rightInset?: number): void
  /** Mută harta doar dacă punctul ar sta sub panoul din stânga sau în afara ecranului (fără zoom). */
  reveal(p: LatLng, leftInset: number): void
  /** Anulează spațiul rezervat panoului (la închiderea lui). */
  clearInset(): void
  /** Poziția pe ecran (px, relativ la hartă) a unui punct geografic. */
  project(p: LatLng): { x: number; y: number }
}

/** Un raport cu coordonatele lui, așa cum îl primește cardul de detaliu. */
export type SelectedReport = ReportProperties & LatLng

interface Props {
  theme: Theme
  features: ReportFeature[]
  userCoords: Coords | null
  /** Anunță zona vizibilă (la final de mișcare), ca App să ceară rapoartele din ea. */
  onBoundsChange: (bbox: BBox) => void
  /** Începutul unei mișcări a hărții (indicatorii de pe margine se ascund până la final). */
  onMoveStart?: () => void
  onSelectReport: (report: SelectedReport) => void
  /** Raportul deschis în panou: markerul lui rămâne pe hartă, evidențiat. */
  selectedId: string | null
  /** Pinul raportului în lucru; null = nu raportăm acum. */
  pin: LatLng | null
  onPinChange: (p: LatLng) => void
  /** Click simplu pe o zonă goală a hărții (nu pe un marker, nu la sfârșitul unei trageri). */
  onEmptyClick?: () => void
  /** Pinul nu mai poate fi mutat (după ce utilizatorul a confirmat locul gropii). */
  pinLocked?: boolean
  /** Arată și rapoartele respinse (doar în dashboard-ul moderatorului; cetățenii nu le văd pe hartă). */
  showRejected?: boolean
  /**
   * Fundalul ferestrei de logare: orașul văzut din unghi, rotindu-se încet, fără numele străzilor
   * (vezi useCityIntro). Când devine false, camera aterizează în harta plată.
   */
  intro?: boolean
  /** Harta s-a încărcat prima dată (ecranul de pornire poate dispărea). */
  onReady?: () => void
  /** Comenzi pentru hartă din exterior (butoanele de zoom, „Locația mea”). */
  ref?: Ref<MapViewHandle>
}

export function MapView({
  theme,
  features,
  userCoords,
  onBoundsChange,
  onMoveStart,
  onSelectReport,
  selectedId,
  pin,
  onPinChange,
  pinLocked = false,
  showRejected = false,
  intro = false,
  onReady,
  onEmptyClick,
  ref,
}: Props) {
  const mapRef = useRef<MapRef>(null)
  const [view, setView] = useState<{ bounds: BBox | null; zoom: number }>({ bounds: null, zoom: CRAIOVA.zoom })
  /** Harta MapLibre, după ce s-a încărcat (scena de la logare are nevoie de ea). */
  const [loadedMap, setLoadedMap] = useState<MapLibreMap | null>(null)
  useCityIntro(loadedMap, intro)

  useImperativeHandle(ref, () => ({
    // flyTo respectă automat prefers-reduced-motion (MapLibre sare peste animație).
    // pitch / bearing 0: aterizează mereu în harta plată, chiar dacă pornește din scena înclinată de la logare.
    flyTo: (c, zoom = 16) =>
      mapRef.current?.flyTo({ center: [c.longitude, c.latitude], zoom, pitch: 0, bearing: 0, duration: 2200 }),
    zoomIn: () => mapRef.current?.zoomIn(),
    zoomOut: () => mapRef.current?.zoomOut(),
    panTo: (p) => mapRef.current?.easeTo({ center: [p.lng, p.lat], duration: 900 }),
    getCenter: () => {
      const c = mapRef.current!.getCenter()
      return { lat: c.lat, lng: c.lng }
    },
    showPoint: (p, leftInset, rightInset = 0) => {
      const map = mapRef.current
      if (!map) return
      map.easeTo({
        center: [p.lng, p.lat],
        zoom: Math.max(map.getZoom(), 16),
        padding: { left: leftInset, top: 0, right: rightInset, bottom: 0 },
        duration: 700,
      })
    },
    reveal: (p, leftInset) => {
      const map = mapRef.current
      if (!map) return
      const { x, y } = map.project([p.lng, p.lat])
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      const hidden = x < leftInset + 40 || x > w - 60 || y < 60 || y > h - 60
      if (hidden) map.easeTo({ center: [p.lng, p.lat], padding: { left: leftInset, top: 0, right: 0, bottom: 0 }, duration: 800 })
    },
    project: (p) => mapRef.current?.project([p.lng, p.lat]) ?? { x: 0, y: 0 },
    clearInset: () => mapRef.current?.easeTo({ padding: { left: 0, top: 0, right: 0, bottom: 0 }, duration: 500 }),
  }))

  // Mutarea pinului de la tastatură: un pas = 8 px pe ecran, convertit în coordonate.
  const nudgePin = (dx: number, dy: number) => {
    const map = mapRef.current
    if (!map || !pin) return
    const pt = map.project([pin.lng, pin.lat])
    const next = map.unproject([pt.x + dx, pt.y + dy])
    onPinChange({ lat: next.lat, lng: next.lng })
  }

  // Pe desktop, în modul raportare, un click pe hartă mută pinul acolo.
  // MapLibre trimite „click” doar dacă mouse-ul nu s-a mișcat între apăsare și eliberare,
  // deci tragerea hărții sau zoom-ul nu ajung aici, doar un click „curat”.
  const onMapClick = (e: MapLayerMouseEvent) => {
    // Markerele stau în interiorul hărții, deci click-urile pe ele ajung și aici: le ignorăm.
    if ((e.originalEvent.target as Element | null)?.closest('.maplibregl-marker')) return
    if (pin) {
      if (!pinLocked) onPinChange({ lat: e.lngLat.lat, lng: e.lngLat.lng })
      return
    }
    onEmptyClick?.()
  }

  // Citim zona vizibilă doar la finalul mișcării (nu la fiecare cadru), ca să nu
  // re-randăm React de 60 de ori pe secundă în timpul pan/zoom.
  const syncView = useCallback(
    (e: { target: MapLibreMap }) => {
      const map = e.target
      const b = map.getBounds()
      const bbox: BBox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
      setView({ bounds: bbox, zoom: map.getZoom() })
      onBoundsChange(bbox)
    },
    [onBoundsChange],
  )

  // În timpul zoom-ului regrupăm markerele de fiecare dată când trecem la alt nivel întreg de zoom
  // (nu la fiecare cadru): clusterele se „desfac” chiar în timpul gestului, iar markerele noi
  // apar cu animația lor de intrare, ca în Google Maps.
  const onZoom = useCallback((e: { target: MapLibreMap }) => {
    const map = e.target
    const z = map.getZoom()
    setView((v) => {
      if (Math.floor(z) === Math.floor(v.zoom)) return v
      const b = map.getBounds()
      return { bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], zoom: z }
    })
  }, [])

  // Pe harta cetățenilor rapoartele respinse nu apar; excepții: moderatorul (showRejected) și raportul
  // deschis acum (ex. autorul își deschide raportul respins din „Rapoartele mele”).
  const visible = useMemo(
    () =>
      showRejected
        ? features
        : features.filter((f) => f.properties.status !== 'respins' || f.properties.id === selectedId),
    [features, showRejected, selectedId],
  )
  const { clusters, index } = useClusters(visible, view.bounds, view.zoom)

  // Stilul propriu (culorile variantei „B”), pe tema curentă. Până sosește, nu desenăm harta,
  // ca să nu apară o clipă cu culorile vechi; la schimbarea temei, MapLibre schimbă doar culorile.
  // Fără texte: MapLibre compară stilurile și schimbă doar vizibilitatea straturilor, fără reîncărcare.
  const baseStyle = useMapStyle(theme)
  const mapStyle = useMemo(
    () => (!intro || typeof baseStyle !== 'object' ? baseStyle : withoutLabels(baseStyle)),
    [baseStyle, intro],
  )
  if (!mapStyle) return null

  return (
    <Map
      ref={mapRef}
      initialViewState={CRAIOVA}
      mapStyle={mapStyle}
      style={{ position: 'absolute', inset: 0 }}
      onLoad={(e) => {
        setLoadedMap(e.target)
        syncView(e)
        onReady?.()
      }}
      onMoveStart={onMoveStart}
      onMoveEnd={syncView}
      onZoom={onZoom}
      onClick={onMapClick}
      cursor={pin && !pinLocked ? 'crosshair' : undefined}
      attributionControl={{ compact: false }}
      dragRotate={false}
      pitchWithRotate={false}
    >
      {clusters.map((f) => {
        const [lng, lat] = f.geometry.coordinates
        if (isCluster(f)) {
          return (
            <ClusterMarker
              key={`c-${f.properties.cluster_id}`}
              lng={lng}
              lat={lat}
              count={f.properties.point_count}
              onExpand={() => {
                const zoom = Math.min(index.getClusterExpansionZoom(f.properties.cluster_id), 18)
                mapRef.current?.easeTo({ center: [lng, lat], zoom, duration: 600 })
              }}
            />
          )
        }
        return (
          <ReportMarker
            key={f.properties.id}
            lng={lng}
            lat={lat}
            report={f.properties}
            selected={f.properties.id === selectedId}
            // În modul raportare, click-ul pe hartă mută pinul; nu deschidem detalii.
            onSelect={pin ? undefined : () => onSelectReport({ ...f.properties, lat, lng })}
          />
        )
      })}

      {userCoords && <UserLocationMarker coords={userCoords} />}
      {pin && <ReportPin pin={pin} locked={pinLocked} onChange={onPinChange} onNudge={nudgePin} />}
    </Map>
  )
}
