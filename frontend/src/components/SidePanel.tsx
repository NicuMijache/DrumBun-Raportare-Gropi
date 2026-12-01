import { motion } from 'motion/react'
import { useEffect, type ReactNode } from 'react'
import { SMOOTH } from '@/lib/motion'
import { PANEL_CLASS, PANEL_WIDTH } from './panel'

interface Props {
  /** id-ul titlului panoului (pentru aria-labelledby). */
  labelledBy: string
  onClose: () => void
  children: ReactNode
}

/** Panoul pornește din afara ecranului, puțin mai la stânga decât lățimea lui. */
const HIDDEN = { x: -PANEL_WIDTH - 32, opacity: 0 }

/**
 * Panoul lateral comun (raportare, detaliul unui raport, „Contul meu”): aceeași poziție,
 * aceeași animație de intrare / ieșire și închidere cu Esc. Se folosește în <AnimatePresence>.
 */
export function SidePanel({ labelledBy, onClose, children }: Props) {
  useEffect(() => {
    // Esc închide panoul, dar nu când e deschisă peste el o fereastră (<dialog>), care se închide prima.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <motion.aside
      aria-labelledby={labelledBy}
      initial={HIDDEN}
      animate={{ x: 0, opacity: 1 }}
      exit={HIDDEN}
      transition={SMOOTH}
      className={PANEL_CLASS}
    >
      {children}
    </motion.aside>
  )
}
