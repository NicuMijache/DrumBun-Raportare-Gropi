import { motion } from 'motion/react'
import { ChevronRight } from 'lucide-react'
import { useMyReports } from '@/api/queries'
import type { Report } from '@/api/types'
import { StatusDot } from '@/components/StatusDot'
import { pluralRo } from '@/lib/plural'
import { deletionLabel, formatDate, STATUS_META } from '@/lib/status'

/** Lista rapoartelor utilizatorului logat (inclusiv cele respinse, care nu apar pe hartă). */
export function MyReports({ onOpen }: { onOpen: (r: Report) => void }) {
  const mine = useMyReports(true)

  return (
    <section aria-labelledby="my-reports-title">
      <h3 id="my-reports-title" className="mb-2 flex items-baseline justify-between text-sm font-bold">
        Rapoartele mele
        {mine.data && <span className="text-xs font-normal text-(--text-muted)">{mine.data.length}</span>}
      </h3>

      {mine.isPending && (
        <ul className="space-y-2" aria-label="Se încarcă">
          {[0, 1, 2].map((i) => (
            <li key={i} className="h-[72px] animate-pulse rounded-2xl bg-(--field) motion-reduce:animate-none" />
          ))}
        </ul>
      )}

      {mine.isError && (
        <p className="text-sm">
          Nu am putut încărca rapoartele.{' '}
          <button className="font-semibold text-(--accent-text) underline" onClick={() => mine.refetch()}>
            Reîncearcă
          </button>
        </p>
      )}

      {mine.data?.length === 0 && (
        <p className="rounded-2xl bg-(--field) p-4 text-sm text-(--text-muted)">
          Nu ai raportat încă nicio groapă. Apasă „Raportează o groapă” când găsești una.
        </p>
      )}

      {mine.data && mine.data.length > 0 && (
        <motion.ul
          className="space-y-2"
          initial="hidden"
          animate="shown"
          variants={{ shown: { transition: { staggerChildren: 0.04 } } }}
        >
          {mine.data.map((r) => (
            <motion.li key={r.id} variants={{ hidden: { opacity: 0, y: 8 }, shown: { opacity: 1, y: 0 } }}>
              <button
                type="button"
                onClick={() => onOpen(r)}
                className="flex w-full items-center gap-3 rounded-2xl bg-(--field) p-2 pr-3 text-left transition-colors hover:bg-(--glass-bg)"
              >
                <img src={r.photoUrl} alt="" className="size-14 shrink-0 rounded-xl object-cover" loading="lazy" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    <StatusDot status={r.status} size={18} />
                    {STATUS_META[r.status].label}
                  </span>
                  {/* Strada deosebește rapoartele între ele mai bine decât data */}
                  <span className="mt-1 block truncate text-sm">
                    {r.address?.street ?? r.address?.area ?? 'Fără adresă'}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-(--text-muted)">
                    {r.status === 'respins'
                      ? deletionLabel(r)
                      : `${formatDate(r.createdAt)} · ${pluralRo(r.confirmations, 'confirmare', 'confirmări')}`}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-(--text-muted)" aria-hidden />
              </button>
            </motion.li>
          ))}
        </motion.ul>
      )}
    </section>
  )
}
