import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

export type Theme = 'light' | 'dark'

/** Punctul de pe ecran din care pornește tranziția (centrul butonului apăsat). */
export interface ThemeOrigin {
  x: number
  y: number
}

/** Centrul unui element pe ecran: de aici pornește cercul tranziției. */
export function centerOf(el: Element): ThemeOrigin {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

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

function store(t: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, t)
  } catch {
    /* nu e grav: tema rămâne doar pentru sesiunea curentă */
  }
}

/**
 * Tema aplicației: la prima vizită urmează sistemul; după ce utilizatorul apasă
 * butonul, alegerea lui se salvează și are prioritate.
 * Tema propriu-zisă e aplicată prin atributul data-theme de pe <html>.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => readStored() ?? (media().matches ? 'dark' : 'light'))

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

  /*
    Schimbarea temei, cu tranziția „cerc din buton” (View Transitions API, varianta A aleasă de autor):
    browserul face o „poză” a ecranului vechi, noi aplicăm tema nouă, apoi browserul animă trecerea;
    forma animației (un cerc care crește din `origin`) e scrisă în index.css. Unde API-ul lipsește
    sau utilizatorul a cerut mișcare redusă, tema se schimbă instantaneu, ca înainte.
  */
  const toggle = useCallback(
    (origin?: ThemeOrigin) => {
      const next: Theme = theme === 'dark' ? 'light' : 'dark'
      store(next)
      const root = document.documentElement
      // Cât se schimbă culorile, tranzițiile CSS sunt oprite (`.theme-switching` în index.css): altfel
      // fiecare buton și-ar anima singur culoarea, cu întârziere față de restul paginii.
      root.classList.add('theme-switching')
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (!document.startViewTransition || reduce) {
        flushSync(() => setTheme(next))
        root.dataset.theme = next
        // Două cadre: browserul desenează întâi culorile noi, abia apoi repornim tranzițiile.
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')))
        return
      }
      // Centrul cercului și raza până la cel mai îndepărtat colț al ecranului (ca să-l acopere tot).
      const x = origin?.x ?? window.innerWidth
      const y = origin?.y ?? 0
      const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
      root.style.setProperty('--vt-x', `${x}px`)
      root.style.setProperty('--vt-y', `${y}px`)
      root.style.setProperty('--vt-r', `${radius}px`)
      const transition = document.startViewTransition(() => {
        // Tema nouă trebuie să fie în pagină când se termină această funcție: flushSync aplică
        // imediat starea React, iar atributul îl punem direct. Nu așteptăm cadre aici (browserul
        // nu desenează cât rulează funcția); harta se recolorează oricum în timpul animației,
        // pentru că stratul „nou” al tranziției arată pagina în timp real.
        flushSync(() => setTheme(next))
        root.dataset.theme = next
      })
      void transition.finished.finally(() => root.classList.remove('theme-switching'))
    },
    [theme],
  )

  return { theme, toggle }
}
