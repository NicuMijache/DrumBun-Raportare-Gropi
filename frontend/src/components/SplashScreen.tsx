import { motion } from 'motion/react'

const EASE_OUT = [0.2, 0.8, 0.2, 1] as const

/**
 * Ecranul de pornire (varianta „Pinul”, aleasă de autor): un punct portocaliu care pulsează ca un semnal
 * pe hartă, cu numele aplicației dedesubt. Stă peste tot cât se încarcă sesiunea și harta (vezi useSplash),
 * apoi se stinge și lasă locul ferestrei de logare. Undele sunt CSS (`.splash-pin` în index.css): doar
 * transform + opacity, deci nu încarcă procesorul.
 */
export function SplashScreen() {
  return (
    <motion.div
      role="status"
      aria-label="Se încarcă Drum Bun"
      // Fără animație de intrare: are aceeași culoare ca pagina goală, deci apare „din prima”.
      initial={false}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className="fixed inset-0 z-[100] grid place-items-center bg-(--bg)"
    >
      <motion.div
        className="flex flex-col items-center gap-5"
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.3, ease: EASE_OUT }}
      >
        <span className="splash-pin" aria-hidden />
        <motion.p
          className="text-lg font-bold tracking-tight"
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.2, ease: EASE_OUT }}
        >
          Drum Bun
        </motion.p>
      </motion.div>
    </motion.div>
  )
}
