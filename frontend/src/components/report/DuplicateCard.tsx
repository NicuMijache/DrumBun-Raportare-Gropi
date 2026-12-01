import { AnimatePresence, motion } from 'motion/react'
import { ThumbsUp } from 'lucide-react'
import { useSettledPoint } from '@/api/geocode'
import { useConfirmation, useNearbyReports } from '@/api/queries'
import { CONFIRMABLE, type Report } from '@/api/types'
import { errorMessages } from '@/components/account/errors'
import { StatusDot } from '@/components/StatusDot'
import { distanceMeters, formatDistance, type LatLng } from '@/lib/geo'
import { pluralRo } from '@/lib/plural'
import { STATUS_META } from '@/lib/status'
import { SMOOTH } from '@/lib/motion'

/** Sub această distanță presupunem că poate fi aceeași groapă. */
export const DUPLICATE_RADIUS_M = 30

interface Props {
  pin: LatLng
  /** Rapoarte pe care utilizatorul a spus deja „Nu, e alta” (nu le mai propunem). */
  dismissed: ReadonlySet<string>
  onDismiss: (id: string) => void
  /** A confirmat groapa existentă: raportarea se încheie aici, fără un raport duplicat. */
  onConfirmed: (r: Report) => void
}

/**
 * La pasul 1 al raportării: dacă lângă pin există deja o groapă raportată, o propunem
 * („E aceeași?”). Un click pe „Da, o confirm” înlocuiește tot formularul (poză, descriere).
 */
export function DuplicateCard({ pin, dismissed, onDismiss, onConfirmed }: Props) {
  const settled = useSettledPoint(pin)
  const nearby = useNearbyReports(settled, DUPLICATE_RADIUS_M)
  const match = nearby.data?.find((r) => !dismissed.has(r.id))

  return (
    <AnimatePresence>
      {match && (
        <motion.div
          key={match.id}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={SMOOTH}
          className="overflow-hidden"
        >
          <Suggestion report={match} pin={pin} onDismiss={() => onDismiss(match.id)} onConfirmed={onConfirmed} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Suggestion({
  report,
  pin,
  onDismiss,
  onConfirmed,
}: {
  report: Report
  pin: LatLng
  onDismiss: () => void
  onConfirmed: (r: Report) => void
}) {
  const c = useConfirmation(report)
  const distance = distanceMeters(pin, report)
  const canConfirm = !report.isMine && !report.confirmedByMe && CONFIRMABLE.includes(report.status)

  // Mesajul diferă după situație: e a ta, ai confirmat-o deja, e reparată, sau o poți confirma.
  const title = report.isMine
    ? 'Ai raportat deja o groapă aici'
    : report.confirmedByMe
      ? 'Ai confirmat deja groapa de aici'
      : report.status === 'reparat'
        ? 'Aici a fost o groapă, marcată ca reparată'
        : 'Există deja o groapă raportată aici. E aceeași?'

  return (
    <div role="status" className="rounded-3xl border border-(--accent) bg-(--accent)/8 p-4">
      <p className="text-sm font-bold">{title}</p>
      <div className="mt-3 flex items-center gap-3">
        <img src={report.photoUrl} alt="" className="size-14 shrink-0 rounded-2xl object-cover" />
        <div className="min-w-0 text-sm">
          <p className="flex items-center gap-1.5 font-semibold">
            <StatusDot status={report.status} size={18} />
            {STATUS_META[report.status].label}
          </p>
          <p className="truncate text-xs text-(--text-muted)">
            la {formatDistance(distance)} de pin · {pluralRo(c.confirmations, 'confirmare', 'confirmări')}
          </p>
          {report.description && <p className="truncate text-xs text-(--text-muted)">{report.description}</p>}
        </div>
      </div>

      {canConfirm ? (
        <div className="mt-3 flex gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            disabled={c.pending}
            onClick={() => c.confirm({ onSuccess: () => onConfirmed({ ...report, confirmations: c.confirmations + 1, confirmedByMe: true }) })}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-(--accent) text-sm font-bold text-(--accent-contrast) disabled:opacity-60"
          >
            <ThumbsUp className="size-4" aria-hidden />
            {c.pending ? 'Se confirmă…' : 'Da, o confirm'}
          </motion.button>
          <button
            type="button"
            onClick={onDismiss}
            className="h-11 flex-1 rounded-full border border-(--field-border) text-sm font-bold hover:bg-(--hover-wash)"
          >
            Nu, e alta
          </button>
        </div>
      ) : (
        <button type="button" onClick={onDismiss} className="mt-3 h-11 w-full rounded-full border border-(--field-border) text-sm font-bold hover:bg-(--hover-wash)">
          {report.status === 'reparat' ? 'A reapărut, o raportez din nou' : 'Continui oricum'}
        </button>
      )}
      {c.error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {errorMessages(c.error, 'Nu am putut salva confirmarea.')[0]}
        </p>
      )}
    </div>
  )
}
