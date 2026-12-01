import { useCallback, useEffect, useState } from 'react'

/** Un mesaj scurt (mulțumire după raport, bun venit după logare). */
export interface Toast {
  /** Diferit la fiecare afișare: același text arătat de două ori se animă din nou. */
  id: number
  text: string
}

/** Cât stă mesajul pe ecran înainte să dispară singur. */
const DURATION_MS = 6000
let nextId = 1

/** Mesajul scurt de sus: `show` îl afișează, iar el dispare singur după câteva secunde. */
export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null)

  const show = useCallback((text: string) => setToast({ id: nextId++, text }), [])
  const dismiss = useCallback(() => setToast(null), [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(dismiss, DURATION_MS)
    return () => clearTimeout(t)
  }, [toast, dismiss])

  return { toast, show, dismiss }
}
