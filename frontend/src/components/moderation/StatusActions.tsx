import { AnimatePresence, motion } from 'motion/react'
import { Check, LoaderCircle } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { ApiError } from '@/api'
import { useChangeStatus } from '@/api/queries'
import { MAX_NOTE, STATUS_TRANSITIONS, type ModerationReport, type ReportStatus } from '@/api/types'
import { StatusDot } from '@/components/StatusDot'
import { SMOOTH } from '@/lib/motion'
import { STATUS_META } from '@/lib/status'

/** Textul butonului care duce raportul în statusul respectiv (verbul acțiunii). */
const ACTION: Record<ReportStatus, string> = {
  verificat: 'Aprobă',
  respins: 'Respinge',
  in_reparatie: 'Trimite la reparat',
  reparat: 'Marchează reparată',
  in_verificare: 'Înapoi la verificare',
}

/** Cât timp rămâne vizibil mesajul „Status schimbat”. */
const DONE_MS = 3500

/**
 * Schimbarea statusului de către moderator. Apar doar trecerile permise din statusul curent
 * (STATUS_TRANSITIONS, aceeași regulă ca pe server). Click pe o acțiune → confirmare cu notă
 * opțională → cererea către server; lista, cifrele, harta și istoricul se actualizează singure.
 */
export function StatusActions({ report }: { report: ModerationReport }) {
  const [target, setTarget] = useState<ReportStatus | null>(null)
  const [note, setNote] = useState('')
  const [done, setDone] = useState<ReportStatus | null>(null)
  const change = useChangeStatus()
  const noteId = useId()
  const next = STATUS_TRANSITIONS[report.status]

  // Mesajul de reușită dispare singur.
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(null), DONE_MS)
    return () => clearTimeout(t)
  }, [done])

  function choose(s: ReportStatus) {
    change.reset()
    setDone(null)
    setTarget(s)
  }

  function cancel() {
    setTarget(null)
    setNote('')
  }

  function confirm() {
    if (!target) return
    change.mutate(
      { id: report.id, status: target, note: note.trim() || undefined },
      {
        onSuccess: () => {
          setDone(target)
          cancel()
        },
      },
    )
  }

  const error =
    change.error instanceof ApiError && change.error.errors.InvalidTransition
      ? 'Statusul s-a schimbat între timp. Lista a fost reîncărcată; alege din nou.'
      : change.error
        ? 'Nu am putut schimba statusul. Încearcă din nou.'
        : null

  return (
    <section aria-labelledby={`${noteId}-title`} className="rounded-3xl border border-(--field-border) bg-(--field) p-4">
      <h3 id={`${noteId}-title`} className="text-xs font-semibold text-(--text-muted)">
        Schimbă statusul
      </h3>

      {next.length === 0 ? (
        <p className="mt-2 text-sm">Raport închis: groapa a fost reparată.</p>
      ) : (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {next.map((s) => {
            const on = target === s
            const c = STATUS_META[s].color
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => (on ? cancel() : choose(s))}
                disabled={change.isPending}
                // Butonul are culoarea statusului în care duce (ca markerele și filtrele).
                style={
                  on
                    ? { background: c, borderColor: c, color: STATUS_META[s].iconColor }
                    : { background: `color-mix(in srgb, ${c} 16%, transparent)`, borderColor: `color-mix(in srgb, ${c} 45%, transparent)` }
                }
                className="flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-bold transition-[filter] hover:brightness-110 disabled:opacity-60"
              >
                {!on && <StatusDot status={s} size={18} />}
                {ACTION[s]}
              </button>
            )
          })}
        </div>
      )}

      {/* Confirmarea, cu nota opțională (apare în istoricul raportului) */}
      <AnimatePresence initial={false}>
        {target && (
          <motion.div
            key="confirm"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SMOOTH}
            className="overflow-hidden"
          >
            <div className="pt-3">
              <p className="text-sm">
                Statusul devine <b>„{STATUS_META[target].label}”</b>.
              </p>
              <label htmlFor={noteId} className="mt-2 block text-xs text-(--text-muted)">
                Notă (opțional, apare în istoric)
              </label>
              <textarea
                id={noteId}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={MAX_NOTE}
                rows={2}
                placeholder="Ex.: verificată la fața locului."
                className="mt-1 w-full resize-none rounded-2xl border border-(--field-border) bg-(--bg) px-4 py-2.5 text-sm placeholder:text-(--text-muted) focus:border-(--accent) focus:outline-none"
              />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={confirm}
                  disabled={change.isPending}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-(--accent) text-sm font-bold text-(--accent-contrast) disabled:opacity-70"
                >
                  {change.isPending && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
                  Confirmă
                </button>
                <button
                  type="button"
                  onClick={cancel}
                  disabled={change.isPending}
                  className="h-10 rounded-full px-4 text-sm font-bold transition-colors hover:bg-(--hover-wash)"
                >
                  Anulează
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <p aria-live="polite" className="text-sm empty:hidden">
        {error && <span className="mt-2 block text-red-700 dark:text-red-300">{error}</span>}
        {done && (
          <span className="mt-2 flex items-center gap-1.5 font-semibold">
            <Check className="size-4 text-(--accent-text)" aria-hidden /> Status schimbat: {STATUS_META[done].label}
          </span>
        )}
      </p>
    </section>
  )
}
