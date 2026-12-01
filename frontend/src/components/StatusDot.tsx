import type { ReportStatus } from '@/api/types'
import { STATUS_META } from '@/lib/status'

/** Cercul colorat + iconița unui status. Decorativ: textul vine din aria-label-ul părintelui. */
export function StatusDot({ status, size = 32 }: { status: ReportStatus; size?: number }) {
  const { color, iconColor, icon: Icon } = STATUS_META[status]
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full border-2 border-white shadow-md"
      style={{ background: color, width: size, height: size }}
    >
      <Icon style={{ color: iconColor, width: size * 0.55, height: size * 0.55 }} strokeWidth={2.4} />
    </span>
  )
}
