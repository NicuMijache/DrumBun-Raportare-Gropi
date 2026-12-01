import { motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useId } from 'react'
import { IconButton } from '@/components/IconButton'
import { PANEL_CLASS, PANEL_WIDTH } from '@/components/panel'
import { StatusDot } from '@/components/StatusDot'
import { formatDate, STATUS_META } from '@/lib/status'
import type { SelectedReport } from '@/map/MapView'
import { ImpactBlock } from './ImpactBlock'

// Spring „moale”, fără rebound: panoul alunecă și se oprește lin.
const slide = { type: 'spring', stiffness: 210, damping: 30, mass: 0.9 } as const
const item = {
  hidden: { opacity: 0, x: -14 },
  shown: { opacity: 1, x: 0, transition: { type: 'spring', stiffness: 260, damping: 30 } },
} as const

/**
 * Cardul de detaliu al unui raport. Alunecă din stânga (markerul rămâne pe hartă, evidențiat),
 * iar conținutul apare eșalonat: poza, apoi statusul, descrierea și istoricul.
 * Se animă doar transform și opacity, deci rămâne fluid și pe dispozitive modeste.
 */
export function ReportDetail({ report, onClose }: { report: SelectedReport; onClose: () => void }) {
  const titleId = useId()
  const meta = STATUS_META[report.status]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <motion.aside
      aria-labelledby={titleId}
      className={PANEL_CLASS}
      initial={{ x: -PANEL_WIDTH - 40, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -PANEL_WIDTH - 40, opacity: 0, transition: { type: 'spring', stiffness: 260, damping: 34 } }}
      transition={slide}
    >
      <motion.div
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
        initial="hidden"
        animate="shown"
        variants={{ shown: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } } }}
      >
        <motion.div variants={item} className="relative m-3 mb-0 shrink-0 overflow-hidden rounded-[24px] bg-(--field)">
          <img src={report.photoUrl} alt="Poza gropii raportate" className="h-60 w-full object-cover" />
          <IconButton label="Închide detaliile" onClick={onClose} className="glass absolute top-3 right-3">
            <X className="size-5" aria-hidden />
          </IconButton>
        </motion.div>

        <div className="space-y-5 p-5">
          <motion.div variants={item} className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <StatusDot status={report.status} size={28} />
              {meta.label}
            </h2>
            <span className="text-sm text-(--text-muted)">{formatDate(report.createdAt)}</span>
          </motion.div>

          <motion.p variants={item} className="text-[15px] leading-relaxed">
            {report.description ?? <span className="text-(--text-muted)">Fără descriere.</span>}
          </motion.p>

          {report.confidence !== null && (
            <motion.div variants={item}>
              <div className="mb-1 flex justify-between text-xs text-(--text-muted)">
                <span>Încrederea detectorului</span>
                <span className="tabular-nums">{Math.round(report.confidence * 100)}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-(--field)" aria-hidden>
                <div className="h-full rounded-full bg-(--accent)" style={{ width: `${report.confidence * 100}%` }} />
              </div>
            </motion.div>
          )}

          <motion.section variants={item}>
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
                </li>
              ))}
            </ol>
          </motion.section>

          <motion.div variants={item}>
            {/* key: la alt raport, starea confirmării pornește de la zero */}
            <ImpactBlock key={report.id} {...report} />
          </motion.div>
        </div>
      </motion.div>
    </motion.aside>
  )
}
