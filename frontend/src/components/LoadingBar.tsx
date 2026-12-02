import { AnimatePresence, motion } from 'motion/react'
import { fadeInOut } from '@/lib/motion'

/**
 * Linia portocalie subțire de pe marginea de sus a ecranului, cât se încarcă rapoartele.
 * Înlocuiește mesajul „Se încarcă rapoartele…”: încărcarea nu e ceva de citit, doar de observat.
 * Animația (o bucată de linie care trece de la stânga la dreapta) e în index.css, .loading-bar.
 */
export function LoadingBar({ active }: { active: boolean }) {
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="loading"
          role="progressbar"
          aria-label="Se încarcă rapoartele"
          {...fadeInOut}
          className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[3px] overflow-hidden"
        >
          <span className="loading-bar block h-full w-1/3 rounded-full bg-(--accent)" />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
