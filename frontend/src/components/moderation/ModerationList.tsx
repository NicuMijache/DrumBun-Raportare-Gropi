import { ThumbsUp } from 'lucide-react'
import type { ModerationReport } from '@/api/types'
import { StatusDot } from '@/components/StatusDot'
import { STATUS_META } from '@/lib/status'
import { PriorityBadge } from './PriorityBadge'

interface Props {
  reports: ModerationReport[]
  selectedId: string | null
  onSelect: (id: string) => void
}

/**
 * Lista moderatorului, deja sortată de server după prioritate. Fiecare rând: prioritatea, poza,
 * adresa, statusul, încrederea detectorului și confirmările. `data-id` permite derularea până la
 * rândul ales când moderatorul dă click pe un marker de pe hartă.
 */
export function ModerationList({ reports, selectedId, onSelect }: Props) {
  return (
    <ul className="space-y-1">
      {reports.map((r) => {
        const selected = r.id === selectedId
        return (
          <li key={r.id} data-id={r.id}>
            <button
              type="button"
              onClick={() => onSelect(r.id)}
              aria-current={selected || undefined}
              className={`flex w-full items-center gap-3 rounded-2xl p-2 pr-3 text-left transition-colors hover:bg-(--hover-wash) ${
                selected ? 'bg-(--hover-wash) ring-1 ring-(--accent)' : ''
              }`}
            >
              <PriorityBadge value={r.priority} />
              <img src={r.photoUrl} alt="" className="h-11 w-14 shrink-0 rounded-xl bg-(--field) object-cover" />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-semibold">
                  {r.address?.street ?? r.address?.area ?? 'Fără adresă'}
                </span>
                <span className="mt-1 flex items-center gap-1.5 text-xs text-(--text-muted)">
                  <StatusDot status={r.status} size={14} />
                  <span className="truncate">
                    {STATUS_META[r.status].label}
                    {r.address?.street && r.address.area ? ` · ${r.address.area.replace(/, Craiova$/, '')}` : ''}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right text-xs leading-tight tabular-nums">
                <span className="block font-bold" title="Încrederea detectorului">
                  {r.confidence === null ? '–' : `${Math.round(r.confidence * 100)}%`}
                </span>
                <span className="mt-1 flex items-center justify-end gap-1 text-(--text-muted)" title="Confirmări">
                  <ThumbsUp className="size-3" aria-hidden />
                  {r.confirmations}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
