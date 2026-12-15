import { useEffect, useState } from 'react'

/** Cât stă ecranul de pornire cel puțin: destul cât să nu „clipească” atunci când totul se încarcă repede. */
export const SPLASH_MIN_MS = 1200
/** Dacă harta nu se încarcă (ex. fără internet), nu ținem utilizatorul blocat: după atât, mergem mai departe. */
export const SPLASH_MAX_MS = 6000

/**
 * Ecranul de pornire stă cât timp nu știm încă dacă utilizatorul e logat (`sessionKnown`) și harta
 * nu s-a desenat (`mapReady`), dar cel puțin SPLASH_MIN_MS. După ce a dispărut, nu mai revine.
 */
export function useSplash({ sessionKnown, mapReady }: { sessionKnown: boolean; mapReady: boolean }): boolean {
  const [minPassed, setMinPassed] = useState(false)
  const [maxPassed, setMaxPassed] = useState(false)

  useEffect(() => {
    const min = setTimeout(() => setMinPassed(true), SPLASH_MIN_MS)
    const max = setTimeout(() => setMaxPassed(true), SPLASH_MAX_MS)
    return () => {
      clearTimeout(min)
      clearTimeout(max)
    }
  }, [])

  const [done, setDone] = useState(false)
  const ready = minPassed && sessionKnown && (mapReady || maxPassed)
  // „Ținem minte” că a dispărut (ajustarea stării în timpul randării, ca în useSession).
  if (ready && !done) setDone(true)
  return !(ready || done)
}
