/*
  „Liquid Glass”: sticlă care ÎNDOAIE ce e sub ea (refracție), nu doar o blurează.

  Cum funcționează: browserul aplică peste fundalul unui element un filtru SVG de deplasare
  (feDisplacementMap). Filtrul primește o „hartă de deplasare”, o imagine în care culoarea fiecărui
  pixel spune de unde să fie luat pixelul de fundal: roșu = deplasarea pe orizontală, verde = pe
  verticală (128 = pe loc). Harta o desenăm noi, pe un <canvas>:
  - în mijlocul elementului nu deplasăm nimic, deci sticla e limpede;
  - pe o fâșie de lângă margine (bezel), luăm pixelii dinspre interior, tot mai puternic spre
    margine: fundalul pare comprimat și curbat, ca printr-o lentilă.
  Culorile se deplasează ușor diferit (roșu > verde > albastru), ceea ce dă o dispersie discretă
  doar pe contur, ca la sticla reală.

  Suport: doar browserele Chromium (Chrome, Edge, Android) aplică filtre SVG prin backdrop-filter.
  În Safari și Firefox elementul rămâne cu sticla obișnuită (blur), deci aplicația arată corect peste tot.
*/

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Refracția reală merge doar în Chromium; îl recunoaștem după API-ul userAgentData (doar Chromium îl are). */
export const LENS_SUPPORTED =
  typeof navigator !== 'undefined' &&
  ((navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands.some(
    (b) => b.brand === 'Chromium',
  ) ??
    false)

/** Distanța cu semn de la punctul (x, y) la marginea unui dreptunghi rotunjit w×h cu raza r (negativă înăuntru). */
function roundedRectDistance(x: number, y: number, w: number, h: number, r: number) {
  const px = Math.abs(x - w / 2) - (w / 2 - r)
  const py = Math.abs(y - h / 2) - (h / 2 - r)
  return Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - r
}

/** Desenează harta de deplasare pentru un element w×h cu colțuri de rază r și o fâșie de lentilă de `bezel` px. */
function displacementMap(w: number, h: number, r: number, bezel: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(w, h)
  const dist = (x: number, y: number) => roundedRectDistance(x + 0.5, y + 0.5, w, h, r)

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside = -dist(x, y) // cât de departe e pixelul de margine, spre interior
      let dx = 0
      let dy = 0
      if (inside > 0 && inside < bezel) {
        // Direcția spre exterior (normala marginii), din variația distanței.
        const nx = dist(x + 1, y) - dist(x - 1, y)
        const ny = dist(x, y + 1) - dist(x, y - 1)
        const len = Math.hypot(nx, ny) || 1
        const t = 1 - inside / bezel // 0 la interiorul fâșiei, 1 chiar pe margine
        const strength = t * t // crește lin, apoi tot mai repede spre margine
        dx = (-nx / len) * strength // luăm pixelul dinspre interior
        dy = (-ny / len) * strength
      }
      const i = (y * w + x) * 4
      img.data[i] = 128 + dx * 127
      img.data[i + 1] = 128 + dy * 127
      img.data[i + 2] = 128
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL()
}

/** Elementul <svg> ascuns în care țin filtrele (unul singur pentru toată pagina). */
let defs: SVGDefsElement | null = null
function getDefs() {
  if (!defs) {
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('width', '0')
    svg.setAttribute('height', '0')
    svg.style.position = 'absolute'
    defs = document.createElementNS(SVG_NS, 'defs')
    svg.appendChild(defs)
    document.body.appendChild(svg)
  }
  return defs
}

/** Câte un canal de culoare, deplasat puțin diferit: dispersia de pe contur. */
const CHANNELS = [
  { name: 'r', factor: 1, matrix: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' },
  { name: 'g', factor: 0.94, matrix: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' },
  { name: 'b', factor: 0.88, matrix: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0' },
]

export interface LensOptions {
  /** Lățimea fâșiei de lângă margine care îndoaie fundalul (px). */
  bezel: number
  /** Cât de departe (px) se poate deplasa un pixel chiar pe margine. */
  scale: number
}

/**
 * Creează (sau înlocuiește) filtrul `id` pentru un element de w×h px cu raza colțurilor r.
 * Se folosește apoi în CSS: `backdrop-filter: url(#id)`.
 */
export function setLensFilter(id: string, w: number, h: number, r: number, { bezel, scale }: LensOptions) {
  const filter = document.createElementNS(SVG_NS, 'filter')
  filter.id = id
  filter.setAttribute('x', '0')
  filter.setAttribute('y', '0')
  filter.setAttribute('width', String(w))
  filter.setAttribute('height', String(h))
  filter.setAttribute('filterUnits', 'userSpaceOnUse')
  filter.setAttribute('color-interpolation-filters', 'sRGB')

  const map = displacementMap(w, h, r, Math.min(bezel, w / 2, h / 2))
  filter.innerHTML =
    `<feImage href="${map}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
    CHANNELS.map(
      (c) =>
        `<feDisplacementMap in="SourceGraphic" in2="map" scale="${scale * c.factor}" xChannelSelector="R" yChannelSelector="G" result="d${c.name}"/>` +
        `<feColorMatrix in="d${c.name}" type="matrix" values="${c.matrix}" result="${c.name}"/>`,
    ).join('') +
    // Recompunem cele trei canale (screen = le adună luminile).
    `<feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="b" mode="screen"/>`

  const old = getDefs().querySelector(`#${id}`)
  if (old) old.replaceWith(filter)
  else getDefs().appendChild(filter)
}

export function removeLensFilter(id: string) {
  defs?.querySelector(`#${id}`)?.remove()
}
