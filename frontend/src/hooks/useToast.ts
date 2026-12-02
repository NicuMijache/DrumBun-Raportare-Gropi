import { useCallback, useState } from 'react'

/** Tipul mesajului: decide iconița și culoarea (✓ reușită, ! atenționare, × eroare). */
export type ToastKind = 'success' | 'warning' | 'error'

/** Un mesaj scurt (mulțumire după raport, bun venit după logare). */
export interface Toast {
  /** Unic la fiecare afișare: același text arătat de două ori e un mesaj nou. */
  id: number
  text: string
  kind: ToastKind
}

/** Câte mesaje temporare stau odată pe ecran; la al patrulea, cel mai vechi pleacă. */
const MAX_TOASTS = 3
let nextId = 1

/**
 * Stiva de mesaje temporare de sus (cel nou deasupra). Fiecare mesaj dispare singur după câteva
 * secunde: durata o măsoară bara de timp din <Notice>, care se oprește cât stai cu mouse-ul pe el.
 */
export function useToast() {
  const [toasts, setToasts] = useState<Toast[]>([])

  const show = useCallback((text: string, kind: ToastKind = 'success') => {
    setToasts((list) => [{ id: nextId++, text, kind }, ...list].slice(0, MAX_TOASTS))
  }, [])
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])
  const clear = useCallback(() => setToasts([]), [])

  return { toasts, show, dismiss, clear }
}
