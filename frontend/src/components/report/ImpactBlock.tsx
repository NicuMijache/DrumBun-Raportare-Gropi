import { AnimatePresence, motion } from 'motion/react'
import { Check, ThumbsUp, Users } from 'lucide-react'
import { useConfirmation } from '@/api/queries'
import { CONFIRMABLE, type Report } from '@/api/types'
import { errorMessages } from '@/components/account/errors'
import { pluralRo } from '@/lib/plural'

type Props = Pick<Report, 'id' | 'status' | 'confirmations' | 'confirmedByMe' | 'isMine'>

/**
 * „Impactul” unei gropi: câți cetățeni au confirmat că există, plus butonul „Am văzut-o și eu”.
 * Numărul de confirmări e criteriul după care moderatorul își va ordona lista de gropi.
 */
export function ImpactBlock(report: Props) {
  const c = useConfirmation(report)
  const canConfirm = !report.isMine && CONFIRMABLE.includes(report.status)

  let line: string
  if (report.isMine) line = 'Tu ai raportat această groapă.'
  else if (c.confirmedByMe)
    line = c.confirmations === 1 ? 'Doar tu ai confirmat-o până acum.' : `Tu și încă ${pluralRo(c.confirmations - 1, 'cetățean', 'cetățeni')} ați văzut-o.`
  else if (c.confirmations === 0) line = 'Nimeni n-a confirmat-o încă. Poți fi primul.'
  else line = `${pluralRo(c.confirmations, 'cetățean a', 'cetățeni au')} văzut-o.`

  return (
    <section aria-labelledby="impact-title" className="rounded-3xl border border-(--field-border) bg-(--field) p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 id="impact-title" className="flex items-center gap-1.5 text-xs font-semibold text-(--text-muted)">
            <Users className="size-3.5" aria-hidden /> Impact
          </h3>
          {/* Numărul „se rostogolește” când se schimbă */}
          <p className="flex items-baseline gap-1.5" aria-live="polite">
            <span className="relative inline-grid overflow-hidden text-3xl font-bold tracking-tight tabular-nums">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={c.confirmations}
                  initial={{ y: '-100%', opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: '100%', opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                >
                  {c.confirmations}
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="text-sm font-semibold text-(--text-muted)">
              {/* doar cuvântul („confirmări” / „de confirmări”), fără număr */}
              {pluralRo(c.confirmations, 'confirmare', 'confirmări').replace(/^\d+ /, '')}
            </span>
          </p>
        </div>

        {canConfirm && (
          <motion.button
            type="button"
            onClick={c.toggle}
            disabled={c.pending}
            aria-pressed={c.confirmedByMe}
            whileTap={{ scale: 0.94 }}
            className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors ${
              c.confirmedByMe
                ? 'border border-(--accent) text-(--accent-text) hover:bg-(--accent)/10'
                : 'bg-(--accent) text-(--accent-contrast)'
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={c.confirmedByMe ? 'on' : 'off'}
                initial={{ scale: 0.4, rotate: -30, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                exit={{ scale: 0.4, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                className="grid"
              >
                {c.confirmedByMe ? <Check className="size-4" strokeWidth={3} aria-hidden /> : <ThumbsUp className="size-4" aria-hidden />}
              </motion.span>
            </AnimatePresence>
            {c.confirmedByMe ? 'Confirmat' : 'Am văzut-o și eu'}
          </motion.button>
        )}
      </div>

      <p className="mt-2 text-sm text-(--text-muted)">{line}</p>
      {c.confirmedByMe && canConfirm && <p className="mt-0.5 text-xs text-(--text-muted)">Apasă din nou ca să retragi confirmarea.</p>}
      {c.error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {errorMessages(c.error, 'Nu am putut salva confirmarea. Încearcă din nou.')[0]}
        </p>
      )}
    </section>
  )
}
