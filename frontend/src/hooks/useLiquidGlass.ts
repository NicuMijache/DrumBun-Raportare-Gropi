import { useEffect, useRef } from 'react'
import { LENS_SUPPORTED, removeLensFilter, setLensFilter, type LensOptions } from '@/lib/liquidGlass'

let nextId = 1
/** Cât așteptăm după ultima schimbare de mărime înainte să redesenăm lentila (ex. filtrul care se deschide). */
const RESIZE_DEBOUNCE_MS = 80

/**
 * Dă unui element cu clasa `.liquid` refracția „Liquid Glass”: generează filtrul potrivit
 * mărimii și formei lui și îl regenerează când elementul își schimbă dimensiunea.
 * Fără suport (Safari, Firefox), nu face nimic: elementul rămâne cu sticla obișnuită din CSS.
 *
 * Folosire: `const ref = useLiquidGlass<HTMLElement>()` și `<nav ref={ref} className="liquid …">`.
 */
export function useLiquidGlass<T extends HTMLElement>({ bezel = 16, scale = 44 }: Partial<LensOptions> = {}) {
  const ref = useRef<T>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || !LENS_SUPPORTED) return
    const id = `lens-${nextId++}`
    let timer: number | undefined

    const build = () => {
      // offsetWidth / offsetHeight ignoră transform-urile (ex. animația de apăsare): mărimea reală.
      const w = el.offsetWidth
      const h = el.offsetHeight
      if (!w || !h) return
      const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
      setLensFilter(id, w, h, Math.min(r, w / 2, h / 2), { bezel, scale })
      el.style.setProperty('--lens', `url(#${id})`)
      el.dataset.lens = ''
    }

    build()
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = window.setTimeout(build, RESIZE_DEBOUNCE_MS)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
      removeLensFilter(id)
      el.style.removeProperty('--lens')
      delete el.dataset.lens
    }
  }, [bezel, scale])

  return ref
}
