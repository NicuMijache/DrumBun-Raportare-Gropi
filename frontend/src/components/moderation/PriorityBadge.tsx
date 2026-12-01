/** Pragurile culorilor: ≥ 75 urgent (portocaliu plin), 50–74 mediu (portocaliu stins), sub 50 scăzut (gri). */
const HIGH = 75
const MEDIUM = 50

/** Prioritatea unui raport (0–100), ca pastilă colorată după urgență. */
export function PriorityBadge({ value, size = 'md' }: { value: number; size?: 'md' | 'lg' }) {
  const tone =
    value >= HIGH
      ? 'bg-(--accent) text-(--accent-contrast)'
      : value >= MEDIUM
        ? 'bg-(--accent)/18 text-(--accent-text)'
        : 'bg-(--field) text-(--text-muted)'
  const dims = size === 'lg' ? 'h-12 min-w-16 text-2xl' : 'h-7 min-w-9 text-sm'
  return (
    <span
      title={`Prioritate ${value} din 100`}
      className={`inline-grid shrink-0 place-items-center rounded-full px-2 font-bold tabular-nums ${dims} ${tone}`}
    >
      {value}
    </span>
  )
}
