import { motion } from 'motion/react'
import { Check, X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ToastKind } from '@/hooks/useToast'
import { SNAPPY } from '@/lib/motion'
import { IconButton } from './IconButton'

/** Cât stă pe ecran un mesaj temporar (bara de timp se golește în acest interval). */
export const TOAST_MS = 6000

/** Iconița fiecărui tip: aceleași culori ca statusurile (verde, galben, roșu), deci același înțeles. */
const KIND: Record<ToastKind, { bg: string; fg: string; icon: ReactNode; role: 'status' | 'alert' }> = {
  success: { bg: '#009E73', fg: '#fff', icon: <Check className="size-3" strokeWidth={3.5} aria-hidden />, role: 'status' },
  warning: { bg: '#F0E442', fg: '#111827', icon: <span className="text-xs leading-none font-black" aria-hidden>!</span>, role: 'status' },
  error: { bg: '#DC2626', fg: '#fff', icon: <X className="size-3" strokeWidth={3.5} aria-hidden />, role: 'alert' },
}

interface Props {
  kind?: ToastKind
  /** Mesaj temporar: are bara de timp și se închide singur la final (cheamă onClose). */
  timed?: boolean
  onClose?: () => void
  children: ReactNode
}

/**
 * Mesaj discret, plutitor, sus pe ecran. Se folosește în <AnimatePresence>.
 * Bara de timp e o animație CSS (vezi .notice-timer în index.css): la final închide mesajul,
 * iar cât ții mouse-ul (sau focusul) pe mesaj, animația se oprește, deci ai timp să-l citești.
 */
export function Notice({ kind = 'success', timed = false, onClose, children }: Props) {
  const k = KIND[kind]
  return (
    <motion.div
      layout
      role={k.role}
      initial={{ opacity: 0, y: -12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.97 }}
      transition={SNAPPY}
      className="notice glass relative flex min-h-11 items-center gap-2.5 overflow-hidden rounded-full py-1 pr-1 pl-2.5 text-sm"
    >
      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full" style={{ background: k.bg, color: k.fg }}>
        {k.icon}
      </span>
      <span className="py-2">{children}</span>
      {onClose ? (
        <IconButton label="Închide mesajul" onClick={onClose}>
          <X className="size-4" aria-hidden />
        </IconButton>
      ) : (
        <span className="w-3" />
      )}
      {timed && onClose && (
        <span
          aria-hidden
          className="notice-timer absolute inset-x-5 bottom-1 h-0.5 rounded-full bg-(--accent)"
          style={{ animationDuration: `${TOAST_MS}ms` }}
          onAnimationEnd={onClose}
        />
      )}
    </motion.div>
  )
}
