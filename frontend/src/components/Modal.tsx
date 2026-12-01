import { motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { IconButton } from './IconButton'

interface Props {
  title: ReactNode
  subtitle?: ReactNode
  /** Insignă mică deasupra titlului (ex. „● Drum Bun · detecție automată cu AI”). */
  eyebrow?: ReactNode
  /** Titlu mare, ca pe o pagină de prezentare (folosit la logare). */
  hero?: boolean
  /** Lipsă = fereastră obligatorie (ex. logarea): fără buton de închidere, Esc și click pe fundal nu fac nimic. */
  onClose?: () => void
  children: ReactNode
}

/*
  Fereastra centrată, cu fundalul blurat (logare, profil). Se folosește în <AnimatePresence>.

  Folosim elementul nativ <dialog> cu showModal(): browserul face singur restul paginii
  inert (focus-ul nu poate ieși din fereastră, cititoarele de ecran ignoră fundalul)
  și tratează Esc. Fundalul blurat e un strat al nostru, ca să-l putem anima.

  Performanță: blur-ul are o rază FIXĂ; animăm doar opacitatea stratului (ieftin, pe GPU).
  A anima raza blur-ului ar recalcula filtrul la fiecare cadru, peste toată harta.
*/
export function Modal({ title, subtitle, eyebrow, hero = false, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) {
      dialog.showModal()
      // showModal() mută focusul pe primul buton (Închide); îl ducem în primul câmp.
      dialog.querySelector('input')?.focus()
    }
    // Esc declanșează „cancel”: îl oprim și închidem noi, ca să ruleze animația de ieșire.
    const onCancel = (e: Event) => {
      e.preventDefault()
      onClose?.()
    }
    dialog.addEventListener('cancel', onCancel)
    return () => dialog.removeEventListener('cancel', onCancel)
  }, [onClose])

  return (
    <motion.dialog
      ref={ref}
      aria-labelledby={titleId}
      className="fixed inset-0 m-0 grid size-full max-h-none max-w-none place-items-center overflow-y-auto bg-transparent p-4 text-(--text) backdrop:bg-transparent"
    >
      {/* Fundal: blur fix + voal; click pe el închide fereastra */}
      <motion.div
        aria-hidden
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/25 backdrop-blur-md dark:bg-black/40"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
      />

      <motion.div
        className={`glass relative w-full rounded-(--radius) ${hero ? 'max-w-[460px] p-8' : 'max-w-[420px] p-6'}`}
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
      >
        <div className="mb-5 flex items-start justify-between gap-2">
          <div>
            {eyebrow && (
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-(--field-border) px-3 py-1 text-xs font-semibold text-(--text-muted)">
                <span className="size-1.5 rounded-full bg-(--accent)" aria-hidden />
                {eyebrow}
              </p>
            )}
            <h2
              id={titleId}
              className={hero ? 'text-[40px] leading-[1.02] font-bold tracking-[-0.035em]' : 'text-xl font-bold tracking-tight'}
            >
              {title}
            </h2>
            {subtitle && <p className={`text-(--text-muted) ${hero ? 'mt-3 text-[15px]' : 'mt-1 text-sm'}`}>{subtitle}</p>}
          </div>
          {onClose && (
            <IconButton label="Închide" onClick={onClose} className="-mt-1 -mr-2">
              <X className="size-5" aria-hidden />
            </IconButton>
          )}
        </div>
        {children}
      </motion.div>
    </motion.dialog>
  )
}
