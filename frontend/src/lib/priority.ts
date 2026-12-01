/*
  Prioritatea unui raport pentru moderator (0–100), decisă cu autorul pe 2026-12-01:

    prioritate = 50 × încrederea detectorului + 50 × min(confirmări, 20) / 20

  - încrederea (0..1) = cât de sigur e YOLO că în poză e o groapă (NU cât de mare e groapa:
    mărimea din poză depinde de perspectivă, deci am renunțat la o „gravitate” calculată din ea);
  - confirmările = câți cetățeni au apăsat „Am văzut-o și eu”; plafonate la 20, ca o groapă foarte
    populară să nu le acopere complet pe cele noi, de care detectorul e sigur.
  Serverul calculează aceeași valoare la fiecare cerere (confirmările se schimbă des, deci nu se salvează).
*/

/** De la câte confirmări încolo nu mai crește prioritatea. */
export const PRIORITY_MAX_CONFIRMATIONS = 20
/** Cât contează fiecare parte din scor (suma = 100). */
export const PRIORITY_WEIGHTS = { confidence: 50, confirmations: 50 } as const

/** Prioritatea (număr întreg 0–100). Fără scor de la detector, încrederea contează 0. */
export function priorityOf(confidence: number | null, confirmations: number): number {
  const c = Math.min(Math.max(confidence ?? 0, 0), 1)
  const people = Math.min(Math.max(confirmations, 0), PRIORITY_MAX_CONFIRMATIONS) / PRIORITY_MAX_CONFIRMATIONS
  return Math.round(PRIORITY_WEIGHTS.confidence * c + PRIORITY_WEIGHTS.confirmations * people)
}
