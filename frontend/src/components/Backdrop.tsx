import { motion } from 'motion/react'
import { fadeInOut } from '@/lib/motion'

/**
 * Fundalul ferestrelor (profil, poza mărită): blur fix + un voal închis.
 * Blur-ul are o rază FIXĂ și animăm doar opacitatea stratului (ieftin, pe GPU); a anima raza
 * blur-ului ar recalcula filtrul la fiecare cadru, peste toată harta. Click pe el = închide.
 *
 * `edges` (fereastra de logare): harta rămâne clară în centru și se blurează doar spre margini
 * (clasa `.edge-blur` din index.css), ca fereastra să iasă în evidență fără să ascundă orașul.
 */
export function Backdrop({ onClick, edges = false }: { onClick?: () => void; edges?: boolean }) {
  return (
    <motion.div
      aria-hidden
      onClick={onClick}
      {...fadeInOut}
      className={`fixed inset-0 ${
        edges ? 'edge-blur bg-slate-900/10 dark:bg-black/25' : 'bg-slate-900/25 backdrop-blur-md dark:bg-black/40'
      }`}
    />
  )
}
