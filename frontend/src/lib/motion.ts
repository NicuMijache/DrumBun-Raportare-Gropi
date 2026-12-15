/*
  Presetările de animație ale aplicației. Fiecare animație folosește una dintre ele,
  ca toată mișcarea din interfață să pară „din aceeași familie”.

  Un spring (resort) e descris de două numere:
  - stiffness (rigiditatea): cât de tare e tras elementul spre poziția finală (viteza);
  - damping (amortizarea): cât de repede se stinge oscilația.
  Caracterul lui îl dă raportul de amortizare ζ = damping / (2·√stiffness) (la masă 1):
  ζ ≈ 1 → se oprește lin, fără rebound; ζ < 1 → trece puțin de țintă și revine.

  Excepții intenționate, rămase în componentele lor: zborul markerului după aprobare
  (un arc cu durată fixă) și linia de scanare de peste poză (animație în buclă).
*/

/** Panouri, foi și elemente care își schimbă înălțimea: alunecă și se opresc lin. ζ ≈ 1 */
export const SMOOTH = { type: 'spring', stiffness: 260, damping: 32 } as const

/** Elemente mici (mesaje, butoane, conținut care se schimbă): rapid și ferm. ζ ≈ 0,95 */
export const SNAPPY = { type: 'spring', stiffness: 400, damping: 38 } as const

/** Momente de feedback (bifa „Confirmat”, rezultatul trimiterii, markerul selectat): mic rebound. ζ ≈ 0,6 */
export const BOUNCY = { type: 'spring', stiffness: 400, damping: 24 } as const

/** Doar opacitate (fundaluri, texte scurte care se schimbă): tranziție scurtă, fără resort. */
export const FADE = { duration: 0.22, ease: 'easeOut' } as const

/** Apariție / dispariție prin opacitate, pentru elementele din <AnimatePresence>. */
export const fadeInOut = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: FADE,
} as const

/**
 * Apăsarea oricărui buton (`whileTap={TAP}`): se micșorează la 97% în 150 ms, aceeași peste tot.
 * Destul cât să se simtă, fără să pară că butonul „cade”.
 */
export const TAP = { scale: 0.97, transition: { duration: 0.15, ease: 'easeOut' } } as const

/** Reacția butoanelor mari care plutesc peste hartă: hover ușor mai mare, apăsare ca la toate. */
export const press = { whileHover: { scale: 1.03 }, whileTap: TAP } as const
