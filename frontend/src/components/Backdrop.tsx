import { motion } from 'motion/react'
import { fadeInOut } from '@/lib/motion'

/**
 * Fundalul ferestrelor (logare, profil, poza mărită): blur fix + un voal închis.
 * Blur-ul are o rază FIXĂ și animăm doar opacitatea stratului (ieftin, pe GPU); a anima raza
 * blur-ului ar recalcula filtrul la fiecare cadru, peste toată harta. Click pe el = închide.
 */
export function Backdrop({ onClick }: { onClick?: () => void }) {
  return (
    <motion.div
      aria-hidden
      onClick={onClick}
      {...fadeInOut}
      className="fixed inset-0 bg-slate-900/25 backdrop-blur-md dark:bg-black/40"
    />
  )
}
