import { useCallback, useSyncExternalStore } from 'react'

/*
  Navigarea minimă a aplicației: avem doar trei ecrane (harta „/”, dashboard-ul moderatorului „/dashboard”
  și panoul administratorului „/admin”),
  deci nu adăugăm o bibliotecă de router. Folosim direct History API din browser: adresa se
  schimbă cu pushState, iar butoanele Înapoi / Înainte trimit evenimentul popstate.
  (Serverul de producție trebuie să trimită index.html și pentru /dashboard și /admin.)
*/

export const ROUTES = { map: '/', dashboard: '/dashboard', admin: '/admin' } as const

const subscribe = (onChange: () => void) => {
  window.addEventListener('popstate', onChange)
  return () => window.removeEventListener('popstate', onChange)
}
const getPath = () => window.location.pathname

export function useRoute() {
  const path = useSyncExternalStore(subscribe, getPath)

  /** Schimbă ecranul. `replace`: fără intrare nouă în istoric (ex. redirecționări). */
  const navigate = useCallback((to: string, { replace = false } = {}) => {
    if (to === window.location.pathname) return
    if (replace) window.history.replaceState(null, '', to)
    else window.history.pushState(null, '', to)
    // pushState nu anunță singur schimbarea; trimitem noi evenimentul, ca useSyncExternalStore să afle.
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, [])

  return { path, navigate }
}
