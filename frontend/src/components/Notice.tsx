import { motion } from 'motion/react'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from './IconButton'

/** Mesaj discret, plutitor (ex. „Mută harta la locul gropii”). Se folosește în AnimatePresence. */
export function Notice({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, y: -12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 320, damping: 34 }}
      className="glass flex min-h-11 items-center gap-1 rounded-full py-1 pr-1 pl-5 text-sm"
    >
      <span className="py-2">{children}</span>
      {onClose && (
        <IconButton label="Închide mesajul" onClick={onClose}>
          <X className="size-4" aria-hidden />
        </IconButton>
      )}
    </motion.div>
  )
}
