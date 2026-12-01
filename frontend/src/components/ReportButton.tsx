import { motion } from 'motion/react'
import { Plus } from 'lucide-react'
import { useLiquidGlass } from '@/hooks/useLiquidGlass'
import { press, SNAPPY } from '@/lib/motion'

/** Butonul principal, jos în centru. Se folosește în <AnimatePresence> (dispare cât raportăm). */
export function ReportButton({ onClick }: { onClick: () => void }) {
  // Sticlă colorată: lentila e puțin mai lată, butonul fiind mai mare.
  const glass = useLiquidGlass<HTMLButtonElement>({ bezel: 18, scale: 48 })
  return (
    <motion.button
      ref={glass}
      data-edge-avoid
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={SNAPPY}
      {...press}
      className="liquid liquid-accent absolute bottom-8 left-1/2 flex h-14 -translate-x-1/2 items-center gap-2 rounded-full px-7 text-base font-bold whitespace-nowrap"
    >
      <Plus className="size-5" strokeWidth={2.75} aria-hidden />
      Raportează o groapă
    </motion.button>
  )
}
