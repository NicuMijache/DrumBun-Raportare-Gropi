import { motion } from 'motion/react'
import { fadeInOut } from '@/lib/motion'

/**
 * Fundalul ferestrelor (profil, poza mărită): blur fix + un voal închis.
 * Blur-ul are o rază FIXĂ și animăm doar opacitatea stratului (ieftin, pe GPU); a anima raza
 * blur-ului ar recalcula filtrul la fiecare cadru, peste toată harta. Click pe el = închide.
 *
 * `scene` (fereastra de logare): fără blur, doar un voal ușor, ca orașul 3D din spate să se vadă
 * (și ca placa video să nu recalculeze blur-ul peste o hartă care se mișcă la fiecare cadru).
 */
export function Backdrop({ onClick, scene = false }: { onClick?: () => void; scene?: boolean }) {
  return (
    <motion.div
      aria-hidden
      onClick={onClick}
      {...fadeInOut}
      className={`fixed inset-0 ${
        scene ? 'bg-slate-900/10 dark:bg-black/10' : 'bg-slate-900/25 backdrop-blur-md dark:bg-black/40'
      }`}
    />
  )
}
