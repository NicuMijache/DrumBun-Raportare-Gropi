import { useState } from 'react'
import { useMe } from '@/api/queries'
import { isProfileComplete, type User } from '@/api/types'

/**
 * - `pending`: încă întrebăm serverul dacă e cineva logat (la încărcarea paginii);
 * - `locked`: nimeni logat sau profil incomplet → vedem doar fereastra de logare;
 * - `open`: logat, cu profilul complet → harta e deblocată.
 */
export type SessionState = 'pending' | 'locked' | 'open'

interface Options {
  /** Sesiunea s-a închis (deconectare): închidem tot ce ținea de ea. */
  onLocked: () => void
  /** Utilizatorul tocmai s-a logat (nu la reîncărcarea paginii, când era deja logat). */
  onLoggedIn: (user: User) => void
}

/**
 * Starea sesiunii, derivată din interogarea `/api/auth/me` (singura sursă de adevăr).
 * Reacția la schimbarea stării se face în timpul randării, nu într-un efect, cum recomandă
 * React pentru stări care depind de altele: evităm o randare în plus cu date nepotrivite.
 * De aceea `onLocked` / `onLoggedIn` au voie doar să schimbe stare, fără alte efecte.
 */
export function useSession({ onLocked, onLoggedIn }: Options) {
  const me = useMe()
  const user = me.data ?? null
  const state: SessionState = me.isPending ? 'pending' : user && isProfileComplete(user) ? 'open' : 'locked'

  const [prev, setPrev] = useState(state)
  if (prev !== state) {
    setPrev(state)
    if (state === 'locked') onLocked()
    else if (state === 'open' && prev === 'locked' && user) onLoggedIn(user)
  }

  return { user, state }
}
