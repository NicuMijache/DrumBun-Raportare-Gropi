import { MapPin } from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { Marker } from 'react-map-gl/maplibre'
import type { LatLng } from '@/lib/geo'
import type { ReportProperties } from '@/api/types'
import { StatusDot } from '@/components/StatusDot'
import { pluralRo } from '@/lib/plural'
import { formatDate, STATUS_META } from '@/lib/status'

/** De la câte confirmări primește un marker insigna „popular”. */
const POPULAR_AT = 10
import type { Coords } from './useGeolocation'

/*
  Markerele sunt elemente HTML poziționate de MapLibre. Le animăm doar cu
  transform/opacity (CSS), care nu forțează re-desenarea hărții.
*/

export function ReportMarker({
  lng,
  lat,
  report,
  selected = false,
  onSelect,
}: {
  lng: number
  lat: number
  report: ReportProperties
  /** Markerul raportului deschis în panou: rămâne pe hartă, mai mare și cu un inel. */
  selected?: boolean
  onSelect?: () => void
}) {
  const { label, color } = STATUS_META[report.status]
  return (
    <Marker longitude={lng} latitude={lat} anchor="center" style={{ zIndex: selected ? 4 : undefined }}>
      {/* .marker-in: la apariție (ex. când un cluster se desface la zoom) markerul crește și devine vizibil lin */}
      <span className="marker-in block">
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Raport ${label.toLowerCase()}, din ${formatDate(report.createdAt)}, ${pluralRo(report.confirmations, 'confirmare', 'confirmări')}`}
        aria-pressed={selected}
        className="relative grid size-11 cursor-pointer place-items-center rounded-full transition-transform duration-200 hover:scale-110 active:scale-95"
      >
        {selected && (
          <span
            aria-hidden
            className="locate-pulse absolute inset-1.5 rounded-full"
            style={{ background: color }}
          />
        )}
        <motion.span
          className="relative rounded-full"
          animate={{ scale: selected ? 1.3 : 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 20 }}
          style={{ boxShadow: selected ? `0 0 0 4px var(--glass-fallback), 0 0 0 6px ${color}` : undefined }}
        >
          <StatusDot status={report.status} size={32} />
        </motion.span>
        {/* Gropile cu impact mare (10+ confirmări) au o insignă cu numărul */}
        {report.confirmations >= POPULAR_AT && (
          <span
            aria-hidden
            className="absolute -top-1 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-(--glass-fallback) bg-(--accent) px-1 text-[10px] leading-none font-bold text-(--accent-contrast)"
          >
            {report.confirmations > 99 ? '99+' : report.confirmations}
          </span>
        )}
      </button>
      </span>
    </Marker>
  )
}

export function ClusterMarker({
  lng,
  lat,
  count,
  onExpand,
}: {
  lng: number
  lat: number
  count: number
  onExpand: () => void
}) {
  // Crește ușor (logaritmic) cu numărul de rapoarte, ca să nu acopere harta.
  const size = Math.round(44 + Math.min(20, Math.log2(count) * 4))
  return (
    <Marker longitude={lng} latitude={lat} anchor="center">
      <span className="marker-in block">
      <button
        type="button"
        onClick={onExpand}
        aria-label={`${count} rapoarte în zonă. Apasă pentru apropiere.`}
        className="glass grid cursor-pointer place-items-center rounded-full text-sm font-bold tabular-nums transition-transform duration-200 hover:scale-105 active:scale-95"
        style={{ width: size, height: size }}
      >
        {count}
      </button>
      </span>
    </Marker>
  )
}

const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [0, -8],
  ArrowDown: [0, 8],
  ArrowLeft: [-8, 0],
  ArrowRight: [8, 0],
}

/**
 * Pinul gropii: se trage cu mouse-ul / degetul sau se mută cu săgețile.
 * anchor="bottom": vârful pinului (nu centrul iconiței) e punctul raportat.
 */
export function ReportPin({
  pin,
  locked = false,
  onChange,
  onNudge,
}: {
  pin: LatLng
  /** Blocat după confirmarea locului: nu se mai poate trage sau muta cu săgețile. */
  locked?: boolean
  onChange: (p: LatLng) => void
  onNudge: (dx: number, dy: number) => void
}) {
  const [dragging, setDragging] = useState(false)
  return (
    <Marker
      longitude={pin.lng}
      latitude={pin.lat}
      anchor="bottom"
      draggable={!locked}
      onDragStart={() => setDragging(true)}
      onDrag={(e) => onChange({ lat: e.lngLat.lat, lng: e.lngLat.lng })}
      onDragEnd={(e) => {
        setDragging(false)
        onChange({ lat: e.lngLat.lat, lng: e.lngLat.lng })
      }}
      style={{ zIndex: 5 }}
    >
      <motion.button
        type="button"
        aria-label={locked ? 'Pinul gropii (locul e confirmat)' : 'Pinul gropii. Trage-l sau folosește săgețile ca să-l muți.'}
        onKeyDown={(e) => {
          const step = locked ? undefined : ARROWS[e.key]
          if (!step) return
          e.preventDefault()
          onNudge(step[0] * (e.shiftKey ? 4 : 1), step[1] * (e.shiftKey ? 4 : 1))
        }}
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: dragging ? -10 : 0, opacity: 1, scale: dragging ? 1.12 : 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        className={`block rounded-full ${locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}`}
      >
        <MapPin
          className="size-12 drop-shadow-lg"
          style={{ color: 'var(--accent)', fill: 'var(--glass-fallback)' }}
          strokeWidth={2.2}
          aria-hidden
        />
      </motion.button>
    </Marker>
  )
}

export function UserLocationMarker({ coords }: { coords: Coords }) {
  return (
    <Marker longitude={coords.longitude} latitude={coords.latitude} anchor="center">
      <div className="relative size-5" role="img" aria-label="Locația ta">
        <span className="locate-pulse absolute inset-0 rounded-full bg-[#2F80ED]" />
        <span className="absolute inset-0 rounded-full border-[3px] border-white bg-[#2F80ED] shadow-md" />
      </div>
    </Marker>
  )
}
