import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useId, useState } from 'react'
import type { ReportStatus } from '@/api/types'
import { useLiquidGlass } from '@/hooks/useLiquidGlass'
import { MAP_STATUSES, STATUS_META } from '@/lib/status'
import { StatusDot } from './StatusDot'
import { SMOOTH, SNAPPY } from '@/lib/motion'

interface Props {
  /** Statusurile afișate acum pe hartă. */
  selected: ReadonlySet<ReportStatus>
  onChange: (next: Set<ReportStatus>) => void
  /** Câte rapoarte din fiecare status sunt în zona vizibilă a hărții. */
  counts: Partial<Record<ReportStatus, number>>
}

const HINTS: Partial<Record<ReportStatus, string>> = {
  in_verificare: 'așteaptă un moderator',
  verificat: 'confirmate, nereparate',
}

/**
 * Filtrul de statusuri (ține loc și de legendă): fiecare rând e o bifă,
 * iar culoarea + iconița rândului arată cum apare statusul pe hartă.
 */
export function StatusFilter({ selected, onChange, counts }: Props) {
  // Pornește pliat: harta are prioritate; filtrul se deschide la nevoie.
  const [open, setOpen] = useState(false)
  const listId = useId()
  const glass = useLiquidGlass<HTMLDivElement>()
  const allOn = selected.size === MAP_STATUSES.length
  const total = MAP_STATUSES.reduce((n, s) => n + (selected.has(s) ? (counts[s] ?? 0) : 0), 0)

  const toggle = (s: ReportStatus) => {
    const next = new Set(selected)
    if (next.has(s)) next.delete(s)
    else next.add(s)
    onChange(next)
  }

  return (
    // Pliat e un control (Liquid Glass); deschis devine o listă cu text, deci trece pe sticla densă.
    <div ref={glass} className={`${open ? 'glass' : 'liquid'} w-64 rounded-3xl p-1.5`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex h-11 w-full items-center gap-2 rounded-2xl px-3 text-sm font-bold transition-colors hover:bg-(--hover-wash)"
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        <span className="flex-1 text-left">Filtre</span>
        {!allOn && (
          <span className="rounded-full bg-(--accent) px-2 py-0.5 text-xs text-(--accent-contrast)">
            {selected.size}/{MAP_STATUSES.length}
          </span>
        )}
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={SNAPPY}>
          <ChevronDown className="size-4" aria-hidden />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={listId}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={SMOOTH}
            className="overflow-hidden"
          >
            <fieldset className="px-1.5 pb-1.5">
              <legend className="sr-only">Statusurile afișate pe hartă</legend>
              <ul className="space-y-0.5">
                {MAP_STATUSES.map((s) => {
                  const on = selected.has(s)
                  return (
                    <li key={s}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        onClick={() => toggle(s)}
                        className={`flex min-h-11 w-full items-center gap-2.5 rounded-2xl px-2 text-left text-sm transition-opacity hover:bg-(--hover-wash) ${on ? '' : 'opacity-50'}`}
                      >
                        <StatusDot status={s} size={24} />
                        <span className="flex-1 leading-tight">
                          {STATUS_META[s].label}
                          {HINTS[s] && <span className="block text-[11px] text-(--text-muted)">{HINTS[s]}</span>}
                        </span>
                        <span className="text-xs tabular-nums text-(--text-muted)">{counts[s] ?? 0}</span>
                        <span
                          aria-hidden
                          className={`grid size-5 place-items-center rounded-md border transition-colors ${on ? 'border-(--accent) bg-(--accent) text-(--accent-contrast)' : 'border-current/30'}`}
                        >
                          {on && <Check className="size-3.5" strokeWidth={3} />}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <div className="mt-1 flex items-center justify-between border-t border-current/10 px-2 pt-1.5 text-xs">
                <span className="text-(--text-muted)" aria-live="polite">
                  {total} {total === 1 ? 'raport afișat' : 'rapoarte afișate'} aici
                </span>
                <button
                  type="button"
                  onClick={() => onChange(new Set(allOn ? [] : MAP_STATUSES))}
                  className="min-h-11 px-2 font-semibold text-(--accent-text)"
                >
                  {allOn ? 'Niciunul' : 'Toate'}
                </button>
              </div>
            </fieldset>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
