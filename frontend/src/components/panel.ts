// Panoul lateral de sticlă (raportare / detaliu). Pe desktop: coloană de 400 px în stânga;
// pe ecrane înguste: foaie în partea de jos (adaptarea completă pentru telefon vine mai târziu).

export const PANEL_WIDTH = 400
/** Spațiul dintre panou și marginile ecranului, în px. */
export const PANEL_GAP = 16

export const PANEL_CLASS =
  'glass absolute inset-x-3 bottom-3 z-20 flex max-h-[75%] flex-col overflow-hidden rounded-(--radius) ' +
  'md:top-4 md:right-auto md:bottom-4 md:left-4 md:max-h-none md:w-[400px]'

/** Cât spațiu din stânga ocupă panoul pe ecranul curent (0 pe ecrane înguste). */
export const panelInset = () =>
  window.matchMedia('(min-width: 768px)').matches ? PANEL_WIDTH + PANEL_GAP * 2 : 0
