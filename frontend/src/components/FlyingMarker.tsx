import { motion } from 'motion/react'
import type { ReportStatus } from '@/api/types'
import { StatusDot } from './StatusDot'

export interface Flight {
  from: { x: number; y: number }
  to: { x: number; y: number }
  status: ReportStatus
}

const SIZE = 32

/**
 * Markerul care „zboară” de la poza din panou la locul de pe hartă după aprobare.
 * Traseul e un arc (urcă puțin, apoi coboară), animat doar prin transform.
 * Cu prefers-reduced-motion, MotionConfig sare direct la final.
 */
export function FlyingMarker({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const { from, to } = flight
  const peak = Math.min(from.y, to.y) - 120
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-30"
      initial={{ x: from.x - SIZE / 2, y: from.y - SIZE / 2, scale: 1.8, opacity: 0 }}
      animate={{
        x: to.x - SIZE / 2,
        y: [from.y - SIZE / 2, peak, to.y - SIZE / 2],
        scale: [1.8, 1.3, 1],
        opacity: 1,
      }}
      transition={{ duration: 1.1, ease: [0.3, 0, 0.2, 1], opacity: { duration: 0.2 } }}
      onAnimationComplete={onDone}
    >
      <StatusDot status={flight.status} size={SIZE} />
    </motion.div>
  )
}
