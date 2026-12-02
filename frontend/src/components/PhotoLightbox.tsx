import { motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Report } from '@/api/types'
import { SNAPPY } from '@/lib/motion'
import { formatDate, STATUS_META } from '@/lib/status'
import { Backdrop } from './Backdrop'
import { IconButton } from './IconButton'
import { StatusDot } from './StatusDot'

type Props = {
  report: Pick<Report, 'photoUrl' | 'status' | 'address' | 'createdAt'>
  onClose: () => void
}

/**
 * Poza unei gropi, mărită pe tot ecranul (varianta „A”: apare lin, peste fundalul blurat, ca fereastra
 * de logare). Ca și Modal, folosește elementul nativ <dialog> cu showModal(): restul paginii devine
 * inert, iar Esc închide. Click pe fundal sau pe poză închide și el. Se folosește în <AnimatePresence>.
 */
export function PhotoLightbox({ report, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    // Esc declanșează „cancel”: îl oprim și închidem noi, ca să ruleze animația de ieșire.
    const onCancel = (e: Event) => {
      e.preventDefault()
      onClose()
    }
    dialog.addEventListener('cancel', onCancel)
    return () => dialog.removeEventListener('cancel', onCancel)
  }, [onClose])

  const place = [report.address?.street, report.address?.area].filter(Boolean).join(', ')

  return (
    <motion.dialog
      ref={ref}
      aria-label="Poza gropii, mărită"
      className="fixed inset-0 m-0 grid size-full max-h-none max-w-none place-items-center bg-transparent p-6 text-(--text) backdrop:bg-transparent"
    >
      <Backdrop onClick={onClose} />

      <motion.figure
        className="relative flex max-h-full max-w-5xl flex-col items-center gap-3"
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={SNAPPY}
      >
        {/* Poza întreagă (object-contain), cât încape pe ecran; click pe ea închide */}
        <img
          src={report.photoUrl}
          alt="Poza gropii raportate"
          onClick={onClose}
          className="max-h-[calc(100vh-9rem)] max-w-full cursor-zoom-out rounded-[24px] object-contain shadow-2xl"
        />
        <figcaption className="glass flex items-center gap-2 rounded-full py-1.5 pr-4 pl-2 text-sm">
          <StatusDot status={report.status} size={22} />
          <span className="font-semibold">{STATUS_META[report.status].label}</span>
          {place && <span className="text-(--text-muted)">· {place}</span>}
          <span className="text-(--text-muted)">· {formatDate(report.createdAt)}</span>
        </figcaption>
      </motion.figure>

      <IconButton label="Închide poza" onClick={onClose} className="glass fixed top-4 right-4">
        <X className="size-5" aria-hidden />
      </IconButton>
    </motion.dialog>
  )
}
