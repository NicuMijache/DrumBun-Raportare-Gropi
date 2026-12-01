// Panoul lateral (raportare / detaliu / cont): o coloană de 400 px în stânga ecranului.

export const PANEL_WIDTH = 400
/** Spațiul dintre panou și marginile ecranului, în px. */
export const PANEL_GAP = 16

export const PANEL_CLASS =
  'glass absolute top-4 bottom-4 left-4 z-20 flex w-[400px] flex-col overflow-hidden rounded-(--radius)'

/** Cât din stânga hărții acoperă panoul deschis: harta centrează punctele în zona rămasă liberă. */
export const PANEL_INSET = PANEL_WIDTH + PANEL_GAP * 2
