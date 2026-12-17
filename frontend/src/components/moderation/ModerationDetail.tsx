import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import type { ModerationReport } from '@/api/types'
import { IconButton } from '@/components/IconButton'
import { PhotoLightbox } from '@/components/PhotoLightbox'
import { LocationBlock } from '@/components/report/LocationBlock'
import { StatusDot } from '@/components/StatusDot'
import { SMOOTH } from '@/lib/motion'
import { PRIORITY_MAX_CONFIRMATIONS, PRIORITY_WEIGHTS } from '@/lib/priority'
import { deletionLabel, formatDate, STATUS_META } from '@/lib/status'
import { PriorityBadge } from './PriorityBadge'
import { StatusActions } from './StatusActions'

/** Lățimea cardului de detaliu: harta lasă liber spațiul acesta în dreapta când centrează o groapă. */
export const DETAIL_WIDTH = 380

interface Props {
  report: ModerationReport
  onClose: () => void
  onShowOnMap: () => void
}

/** Detaliul raportului ales, peste partea dreaptă a hărții. Se folosește în <AnimatePresence>. */
export function ModerationDetail({ report, onClose, onShowOnMap }: Props) {
  const titleId = useId()
  /** Poza e deschisă mare, pe tot ecranul. */
  const [zoomed, setZoomed] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <motion.aside
      aria-labelledby={titleId}
      initial={{ x: 40, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 40, opacity: 0 }}
      transition={SMOOTH}
      style={{ width: DETAIL_WIDTH }}
      className="glass absolute top-4 right-4 bottom-4 z-10 flex flex-col overflow-hidden rounded-(--radius)"
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative m-3 mb-0 overflow-hidden rounded-[24px] bg-(--field)">
          {/* Click pe poză = poza mare, peste fundalul blurat */}
          <button type="button" onClick={() => setZoomed(true)} aria-label="Mărește poza" className="block w-full cursor-zoom-in">
            <img src={report.photoUrl} alt="Poza gropii raportate" className="h-48 w-full object-cover" />
          </button>
          <IconButton label="Închide detaliile" onClick={onClose} className="glass absolute top-3 right-3">
            <X className="size-5" aria-hidden />
          </IconButton>
        </div>

        <div className="space-y-5 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <StatusDot status={report.status} size={28} />
              {STATUS_META[report.status].label}
            </h2>
            <span className="text-sm text-(--text-muted)">{formatDate(report.createdAt)}</span>
          </div>

          {report.status === 'respins' && (
            <p className="-mt-2 text-sm text-red-700 dark:text-red-300">{deletionLabel(report)}, dacă nu îl aprobi.</p>
          )}

          <StatusActions report={report} />

          <PriorityBreakdown report={report} />

          <LocationBlock address={report.address} at={report} onShowOnMap={onShowOnMap} />

          <p className="text-[15px] leading-relaxed">
            {report.description ?? <span className="text-(--text-muted)">Fără descriere.</span>}
          </p>

          <section>
            <h3 className="mb-2 text-sm font-bold">Istoric</h3>
            <ol className="relative space-y-3 border-l border-current/15 pl-5">
              {report.statusHistory.map((h, i) => (
                <li key={`${h.status}-${i}`} className="relative text-sm">
                  <span
                    className="absolute top-1 -left-[25px] size-2.5 rounded-full ring-4 ring-(--glass-fallback)"
                    style={{ background: STATUS_META[h.status].color }}
                    aria-hidden
                  />
                  <span className="font-semibold">{STATUS_META[h.status].label}</span>
                  <span className="ml-2 text-(--text-muted)">{formatDate(h.at)}</span>
                  {h.note && <p className="mt-0.5 text-xs text-(--text-muted)">„{h.note}”</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
      <AnimatePresence>{zoomed && <PhotoLightbox key="photo" report={report} onClose={() => setZoomed(false)} />}</AnimatePresence>
    </motion.aside>
  )
}

/** Numerele cu o zecimală, în format românesc (31,0). */
const points = (n: number) => n.toFixed(1).replace('.', ',')

/**
 * De unde vine prioritatea: câte puncte aduce încrederea detectorului și câte confirmările
 * (aceeași formulă ca în lib/priority.ts, afișată ca să se poată verifica „de mână”).
 */
function PriorityBreakdown({ report }: { report: ModerationReport }) {
  const confidence = report.confidence ?? 0
  const people = Math.min(report.confirmations, PRIORITY_MAX_CONFIRMATIONS)
  const parts = [
    {
      label: 'Încrederea detectorului',
      // Fără scor = detectorul n-a răspuns (motivul e în istoric); contează 0 puncte.
      value: report.confidence === null ? 'fără scor' : `${Math.round(confidence * 100)}%`,
      share: confidence,
      pts: PRIORITY_WEIGHTS.confidence * confidence,
    },
    {
      label: 'Confirmări',
      value: `${report.confirmations}${report.confirmations > PRIORITY_MAX_CONFIRMATIONS ? ` (contează max. ${PRIORITY_MAX_CONFIRMATIONS})` : ` din ${PRIORITY_MAX_CONFIRMATIONS}`}`,
      share: people / PRIORITY_MAX_CONFIRMATIONS,
      pts: (PRIORITY_WEIGHTS.confirmations * people) / PRIORITY_MAX_CONFIRMATIONS,
    },
  ]

  return (
    <section aria-label="Prioritate" className="rounded-3xl border border-(--field-border) bg-(--field) p-4">
      <div className="flex items-center gap-3">
        <PriorityBadge value={report.priority} size="lg" />
        <div className="leading-tight">
          <p className="font-bold">Prioritate</p>
          <p className="text-xs text-(--text-muted)">din 100 de puncte</p>
        </div>
      </div>
      <dl className="mt-4 space-y-3">
        {parts.map((p) => (
          <div key={p.label}>
            <div className="flex justify-between gap-2 text-xs">
              <dt className="text-(--text-muted)">
                {p.label}: <span className="font-semibold text-(--text)">{p.value}</span>
              </dt>
              <dd className="font-bold tabular-nums">+{points(p.pts)}</dd>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-(--field-border)" aria-hidden>
              <div className="h-full rounded-full bg-(--accent)" style={{ width: `${p.share * 100}%` }} />
            </div>
          </div>
        ))}
      </dl>
    </section>
  )
}
