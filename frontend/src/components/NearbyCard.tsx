import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, ChevronRight, Navigation } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import type { ReportFeature } from '@/api/types'
import { directionName, distanceMeters, formatDistance, type LatLng } from '@/lib/geo'
import { SMOOTH, SNAPPY } from '@/lib/motion'
import { STATUS_META } from '@/lib/status'
import type { SelectedReport } from '@/map/MapView'
import { StatusDot } from './StatusDot'

/** Câte gropi arătăm din prima; restul apar la „Vezi toate”. */
const SHOWN = 3

interface Props {
  /** Rapoartele deja filtrate (aceleași care apar pe hartă). */
  features: ReportFeature[]
  /** Centrul hărții: distanțele se măsoară de aici. */
  center: LatLng
  /** Locația utilizatorului, dacă o știm (schimbă doar titlul cardului). */
  user: LatLng | null
  radiusM: number
  onOpen: (r: SelectedReport) => void
}

/** Direcția geografică de la `from` la `to`, în convenția ecranului (0 = est, sens orar). */
function screenAngle(from: LatLng, to: LatLng) {
  const dx = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180)
  const dy = -(to.lat - from.lat) // pe ecran, y crește în jos
  return Math.atan2(dy, dx)
}

/**
 * Cardul din stânga sus: cele mai apropiate gropi de centrul hărții (pe raza indicatorilor
 * de pe margine), cu distanța și direcția. Click pe una → se deschide detaliul ei.
 * Din prima se văd cele mai apropiate 3; „Vezi toate” desfășoară restul (listă derulabilă).
 */
export function NearbyCard({ features, center, user, radiusM, onOpen }: Props) {
  const [expanded, setExpanded] = useState(false)
  const moreId = useId()
  const nearby = useMemo(
    () =>
      features
        .map((f) => {
          const [lng, lat] = f.geometry.coordinates
          const at = { lat, lng }
          return { f, at, distance: distanceMeters(center, at) }
        })
        .filter((x) => x.distance <= radiusM)
        .sort((a, b) => a.distance - b.distance),
    [features, center, radiusM],
  )

  // „În jurul tău” doar dacă harta e centrată (aproximativ) pe utilizator.
  const aroundUser = user !== null && distanceMeters(center, user) < 500
  const title = aroundUser ? 'În jurul tău' : 'În zona hărții'
  const km = formatDistance(radiusM)

  return (
    <section aria-labelledby="nearby-title" className="glass w-72 rounded-3xl p-1.5">
      <header className="px-3 pt-2 pb-1">
        <h2 id="nearby-title" className="flex items-center gap-2 text-sm font-bold">
          <Navigation className="size-4 text-(--accent-text)" aria-hidden />
          {title}
          <span className="font-normal text-(--text-muted)">· {km}</span>
        </h2>
        <p className="mt-0.5 text-xs text-(--text-muted)" aria-live="polite">
          {nearby.length === 0
            ? `Nicio groapă raportată pe o rază de ${km}.`
            : `${nearby.length} ${nearby.length === 1 ? 'groapă' : 'gropi'}, cea mai apropiată la ${formatDistance(nearby[0].distance)}`}
        </p>
      </header>

      {nearby.length > 0 && (
        <ul className="mt-1">
          {nearby.slice(0, SHOWN).map((item, i) => (
            <motion.li key={item.f.properties.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Row {...item} center={center} onOpen={onOpen} />
            </motion.li>
          ))}
        </ul>
      )}

      {/* Restul gropilor: se desfășoară sub primele trei, cu derulare dacă sunt multe */}
      <AnimatePresence initial={false}>
        {expanded && nearby.length > SHOWN && (
          <motion.div
            id={moreId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SMOOTH}
            className="overflow-hidden"
          >
            <ul className="max-h-[40vh] overflow-y-auto overscroll-contain">
              {nearby.slice(SHOWN).map((item) => (
                <li key={item.f.properties.id}>
                  <Row {...item} center={center} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>

      {nearby.length > SHOWN && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          aria-controls={moreId}
          className="mt-0.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl text-xs font-bold text-(--accent-text) transition-colors hover:bg-(--hover-wash)"
        >
          {expanded ? 'Arată mai puține' : `Vezi toate (${nearby.length})`}
          <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={SNAPPY} className="grid">
            <ChevronDown className="size-4" aria-hidden />
          </motion.span>
        </button>
      )}
    </section>
  )
}

interface RowProps {
  f: ReportFeature
  at: LatLng
  distance: number
  center: LatLng
  onOpen: (r: SelectedReport) => void
}

/** Un rând din listă: statusul, direcția (+ descrierea), distanța. */
function Row({ f, at, distance, center, onOpen }: RowProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen({ ...f.properties, ...at })}
      className="flex min-h-11 w-full items-center gap-2.5 rounded-2xl px-2 py-1.5 text-left text-sm transition-colors hover:bg-(--hover-wash)"
    >
      <StatusDot status={f.properties.status} size={26} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block font-semibold">{STATUS_META[f.properties.status].label}</span>
        <span className="block truncate text-xs text-(--text-muted)">
          spre {directionName(screenAngle(center, at))}
          {f.properties.description ? ` · ${f.properties.description}` : ''}
        </span>
      </span>
      <span className="text-xs font-bold whitespace-nowrap tabular-nums">{formatDistance(distance)}</span>
      <ChevronRight className="size-4 shrink-0 text-(--text-muted)" aria-hidden />
    </button>
  )
}
