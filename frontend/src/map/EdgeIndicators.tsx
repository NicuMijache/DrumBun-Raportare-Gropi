import { AnimatePresence, motion } from 'motion/react'
import { ArrowUp } from 'lucide-react'
import { useMemo } from 'react'
import type { BBox, ReportFeature, ReportStatus } from '@/api/types'
import { StatusDot } from '@/components/StatusDot'
import { directionName, distanceMeters, formatDistance, inBBox, type LatLng } from '@/lib/geo'

/*
  Indicatori pe marginea ecranului pentru gropile din apropiere care nu se văd acum.

  Pentru fiecare raport aflat la cel mult RADIUS_M de centrul hărții, dar în afara zonei vizibile:
  1. îi aflăm poziția pe ecran (poate fi în afara ecranului) cu map.project();
  2. tragem o linie din centrul ecranului spre el și o „tăiem” la marginea zonei libere;
  3. rapoartele aflate în aceeași direcție (sector de 30°) se grupează într-un singur indicator;
  4. dacă indicatorul ar acoperi un element al interfeței (marcat cu data-edge-avoid),
     îl alunecăm de-a lungul marginii până iese de sub el.
  Calculul se face doar la finalul mișcării hărții, nu la fiecare cadru.
*/

export const RADIUS_M = 2000
const SECTORS = 12
// Jumătate din mărimea aproximativă a unui indicator: îl ținem complet în ecran.
const HALF_W = 52
const HALF_H = 20
// Distanța minimă față de marginile ecranului (sus lăsăm loc pentru mesaje).
const MARGIN = { top: 84, right: 16, bottom: 44, left: 16 }

interface Rect {
  left: number
  right: number
  top: number
  bottom: number
}

/** Elementele interfeței peste care indicatorii nu au voie să stea. */
function obstacles(): Rect[] {
  return [...document.querySelectorAll('[data-edge-avoid]')].map((el) => {
    const r = el.getBoundingClientRect()
    return { left: r.left - HALF_W - 8, right: r.right + HALF_W + 8, top: r.top - HALF_H - 8, bottom: r.bottom + HALF_H + 8 }
  })
}

/**
 * Caută, de-a lungul marginii, cea mai apropiată poziție care nu cade într-un obstacol
 * (pe laturile stânga/dreapta ne mișcăm vertical, sus/jos orizontal).
 * Candidații sunt poziția inițială și marginile fiecărui obstacol. null = nu încape nicăieri.
 */
function avoid(x: number, y: number, vertical: boolean, box: Rect, rects: Rect[]) {
  const free = (px: number, py: number) => !rects.some((r) => px > r.left && px < r.right && py > r.top && py < r.bottom)
  const start = vertical ? y : x
  const [min, max] = vertical ? [box.top, box.bottom] : [box.left, box.right]
  const candidates = [start, ...rects.flatMap((r) => (vertical ? [r.top, r.bottom] : [r.left, r.right]))]
    .map((v) => Math.min(Math.max(v, min), max))
    .sort((a, b) => Math.abs(a - start) - Math.abs(b - start))
  for (const v of candidates) {
    const p = vertical ? { x, y: v } : { x: v, y }
    if (free(p.x, p.y)) return p
  }
  return null
}

// Formele acordate cu „groapă” pentru textul citit de cititoarele de ecran.
const STATUS_PHRASE: Record<ReportStatus, string> = {
  in_verificare: 'în verificare',
  verificat: 'verificată',
  in_reparatie: 'în reparație',
  reparat: 'reparată',
  respins: 'respinsă',
}

interface Indicator {
  key: number
  x: number
  y: number
  angle: number // radiani; 0 = spre dreapta
  nearest: { status: ReportStatus; distance: number; at: LatLng }
  count: number
}

interface Props {
  features: ReportFeature[]
  center: LatLng
  view: BBox
  project: (p: LatLng) => { x: number; y: number }
  /** Lățimea ocupată de un panou lateral deschis (indicatorii stau la dreapta lui). */
  leftInset: number
  /** Cât timp harta se mișcă, indicatorii se ascund (pozițiile lor ar fi vechi). */
  hidden: boolean
  onGo: (p: LatLng) => void
}

export function EdgeIndicators({ features, center, view, project, leftInset, hidden, onGo }: Props) {
  const indicators = useMemo<Indicator[]>(() => {
    const W = window.innerWidth
    const H = window.innerHeight
    const box: Rect = {
      left: leftInset + MARGIN.left + HALF_W,
      right: W - MARGIN.right - HALF_W,
      top: MARGIN.top + HALF_H,
      bottom: H - MARGIN.bottom - HALF_H,
    }
    const rects = obstacles()
    if (box.right - box.left < 80) return []
    const cx = (box.left + box.right) / 2
    const cy = (box.top + box.bottom) / 2

    const groups = new Map<number, Indicator>()
    for (const f of features) {
      const [lng, lat] = f.geometry.coordinates
      const at = { lat, lng }
      if (inBBox(at, view)) continue // se vede deja pe hartă
      const distance = distanceMeters(center, at)
      if (distance > RADIUS_M) continue

      const p = project(at)
      const dx = p.x - cx
      const dy = p.y - cy
      const angle = Math.atan2(dy, dx)
      const sector = Math.round((angle / (2 * Math.PI)) * SECTORS + SECTORS) % SECTORS

      const g = groups.get(sector)
      if (!g) {
        // Intersecția razei centru → raport cu marginea dreptunghiului liber.
        const tx = dx !== 0 ? (dx > 0 ? box.right - cx : box.left - cx) / dx : Infinity
        const ty = dy !== 0 ? (dy > 0 ? box.bottom - cy : box.top - cy) / dy : Infinity
        const t = Math.min(tx, ty)
        const pos = avoid(cx + dx * t, cy + dy * t, tx <= ty, box, rects)
        if (!pos) continue // nu mai e loc liber pe marginea aceea
        // Indicatorul așezat devine obstacol pentru următorii, ca să nu se suprapună.
        rects.push({
          left: pos.x - 2 * HALF_W - 6,
          right: pos.x + 2 * HALF_W + 6,
          top: pos.y - 2 * HALF_H - 6,
          bottom: pos.y + 2 * HALF_H + 6,
        })
        groups.set(sector, {
          key: sector,
          x: pos.x,
          y: pos.y,
          angle,
          nearest: { status: f.properties.status, distance, at },
          count: 1,
        })
      } else {
        g.count++
        if (distance < g.nearest.distance) g.nearest = { status: f.properties.status, distance, at }
      }
    }
    return [...groups.values()]
    // `project` depinde de starea hărții, care se schimbă odată cu `view`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [features, center, view, leftInset])

  return (
    <div className="pointer-events-none absolute inset-0 z-10" aria-label="Gropi din apropiere, în afara ecranului">
      <AnimatePresence>
        {!hidden &&
          indicators.map((ind) => {
            const dir = directionName(ind.angle)
            const label =
              ind.count > 1
                ? `${ind.count} gropi spre ${dir}, cea mai apropiată la ${formatDistance(ind.nearest.distance)}. Apasă ca să mergi acolo.`
                : `Groapă ${STATUS_PHRASE[ind.nearest.status]} spre ${dir}, la ${formatDistance(ind.nearest.distance)}. Apasă ca să mergi acolo.`
            return (
              <motion.button
                key={ind.key}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => onGo(ind.nearest.at)}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.94 }}
                className="glass pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1"
                style={{ left: ind.x, top: ind.y }}
              >
                {ind.count > 1 ? (
                  <span className="relative">
                    <StatusDot status={ind.nearest.status} size={28} />
                    <span className="absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full bg-(--text) px-1 text-[10px] font-bold text-(--glass-fallback)">
                      {ind.count}
                    </span>
                  </span>
                ) : (
                  <StatusDot status={ind.nearest.status} size={28} />
                )}
                {/* săgeata indică direcția reală spre groapă */}
                <ArrowUp
                  className="size-4 text-(--text-muted)"
                  style={{ transform: `rotate(${ind.angle + Math.PI / 2}rad)` }}
                  aria-hidden
                />
                <span className="text-xs font-bold whitespace-nowrap tabular-nums">{formatDistance(ind.nearest.distance)}</span>
              </motion.button>
            )
          })}
      </AnimatePresence>
    </div>
  )
}
