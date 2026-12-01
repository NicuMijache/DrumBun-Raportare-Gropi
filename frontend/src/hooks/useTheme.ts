import { useCallback, useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

function readStored(): Theme | null {
  try {
    const t = localStorage.getItem(STORAGE_KEY)
    return t === 'light' || t === 'dark' ? t : null
  } catch {
    return null // modul privat / stocare blocată
  }
}

/**
 * Tema aplicației: la prima vizită urmează sistemul; după ce utilizatorul apasă
 * butonul, alegerea lui se salvează și are prioritate.
 * Tema propriu-zisă e aplicată prin atributul data-theme de pe <html>.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(
    () => readStored() ?? (media().matches ? 'dark' : 'light'),
  )

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // Cât timp utilizatorul n-a ales explicit, urmărim schimbările din sistem.
  useEffect(() => {
    const m = media()
    const onChange = () => {
      if (!readStored()) setTheme(m.matches ? 'dark' : 'light')
    }
    m.addEventListener('change', onChange)
    return () => m.removeEventListener('change', onChange)
  }, [])

  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        /* nu e grav: tema rămâne doar pentru sesiunea curentă */
      }
      return next
    })
  }, [])

  return { theme, toggle }
}
