import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'
import type { Theme } from '@/hooks/useTheme'

/*
  Stilul propriu al hărții: varianta „B · Monocrom + portocaliu”, aleasă de autor.

  Nu desenăm harta de la zero: pornim de la stilurile OpenFreeMap (aceleași date și etichete,
  schema OpenMapTiles) și schimbăm doar CULORILE straturilor, după numele lor (ex. „highway_minor”,
  „water”, „building”). Totul e în nuanțe de gri; doar bulevardele au o tentă caldă, legată de
  portocaliul aplicației, deci singurele culori puternice de pe ecran rămân markerele de status.
  Straturile pe care nu le recunoaștem rămân cum sunt (ex. dacă se schimbă furnizorul hărții).
*/

interface Palette {
  background: string
  land: string // zone rezidențiale, piețe
  park: string // parcuri, păduri
  water: string
  building: string
  buildingOutline: string
  building3d: string // clădirile ridicate în 3D (doar în animația de la logare)
  path: string // alei, trotuare
  minor: string // străzi obișnuite
  casing: string // marginea drumurilor mari
  secondary: string // străzi secundare / terțiare (gri, puțin mai deschis decât cele obișnuite)
  major: string // bulevardele principale (singurele cu tenta caldă)
  majorSubtle: string // bulevardele văzute de departe
  motorway: string
  rail: string
  boundary: string
  label: string // nume de străzi, ape
  labelStrong: string // cartiere, localități
  halo: string // conturul textului, ca să se citească peste orice
}

const PALETTES: Record<Theme, Palette> = {
  dark: {
    background: '#141416',
    land: '#17171a',
    park: '#1b1c1e',
    water: '#202226',
    building: '#1b1b1e',
    buildingOutline: '#242428',
    building3d: '#44444d',
    path: '#232327',
    minor: '#2f2f34',
    casing: '#1a1a1c',
    secondary: '#3a3a40',
    major: '#5a3f2e',
    majorSubtle: '#3a2c23',
    motorway: '#6b4a34',
    rail: '#2a2a2e',
    boundary: '#3a3a3f',
    label: '#8c8c93',
    labelStrong: '#a8a8af',
    halo: '#141416',
  },
  light: {
    background: '#efeeec',
    land: '#e9e8e5',
    park: '#e2e2df',
    water: '#d6d7d9',
    building: '#e5e4e0',
    buildingOutline: '#dad9d5',
    building3d: '#fbfaf8',
    path: '#f6f6f5',
    minor: '#ffffff',
    casing: '#dedcd8',
    secondary: '#ffffff',
    major: '#f6d2b8',
    majorSubtle: '#f3dccb',
    motorway: '#f2bf9b',
    rail: '#d6d6d4',
    boundary: '#c4c4c0',
    label: '#76766f',
    labelStrong: '#4a4a46',
    halo: '#efeeec',
  },
}

type Paint = Record<string, unknown>

/**
 * Culoarea după clasa drumului (câmpul `class` din datele OpenMapTiles): doar bulevardele
 * principale (primary, trunk) primesc tenta caldă; străzile secundare și terțiare rămân gri.
 */
const byRoadClass = (warm: string, gray: string) => ['match', ['get', 'class'], ['primary', 'trunk'], warm, gray]

/**
 * Culorile noi pentru un strat, după numele și tipul lui (prima regulă care se potrivește).
 * null = stratul rămâne neschimbat.
 */
function recolor(layer: LayerSpecification, p: Palette): Paint | null {
  const id = layer.id
  switch (layer.type) {
    case 'background':
      return { 'background-color': p.background }
    case 'fill':
      if (id === 'water') return { 'fill-color': p.water }
      if (id === 'building') return { 'fill-color': p.building, 'fill-outline-color': p.buildingOutline }
      if (/park|wood|glacier|ice_shelf/.test(id)) return { 'fill-color': p.park }
      if (/residential|aeroway|road_area/.test(id)) return { 'fill-color': p.land }
      return null
    case 'line':
      if (/waterway/.test(id)) return { 'line-color': p.water }
      if (/casing/.test(id)) return { 'line-color': p.casing }
      if (/motorway_(bridge_)?inner/.test(id)) return { 'line-color': p.motorway }
      if (/major_inner/.test(id)) return { 'line-color': byRoadClass(p.major, p.secondary) }
      if (/motorway_subtle/.test(id)) return { 'line-color': p.majorSubtle }
      if (/subtle/.test(id)) return { 'line-color': byRoadClass(p.majorSubtle, p.minor) }
      if (/highway_minor/.test(id)) return { 'line-color': p.minor }
      if (/highway_path|road_pier|aeroway/.test(id)) return { 'line-color': p.path }
      if (/railway.*dashline/.test(id)) return { 'line-color': p.background }
      if (/railway/.test(id)) return { 'line-color': p.rail }
      if (/boundary/.test(id)) return { 'line-color': p.boundary }
      return null
    case 'symbol':
      if (/shield|oneway/.test(id) || !layer.layout?.['text-field']) return null
      // Cartierele și localitățile mai apăsat; numele de străzi și ape mai discret.
      return {
        'text-color': /^(place|label)_/.test(id) ? p.labelStrong : p.label,
        'text-halo-color': p.halo,
      }
    default:
      return null
  }
}

/** Stratul cu clădirile ridicate în 3D; e ascuns, îl arată doar animația de la logare (useCityIntro). */
export const BUILDINGS_3D_LAYER = 'building-3d'

/**
 * Clădirile în 3D, din aceleași date ca stratul plat „building” (înălțimea `render_height` din OpenMapTiles),
 * puse imediat după el, deci sub străzi și etichete. Fără stratul „building” (alt furnizor), nu adăugăm nimic.
 */
function withBuildings3d(layers: LayerSpecification[], p: Palette): LayerSpecification[] {
  const i = layers.findIndex((l) => l.id === 'building')
  if (i < 0) return layers
  const flat = layers[i] as LayerSpecification & { source: string }
  const extruded: LayerSpecification = {
    id: BUILDINGS_3D_LAYER,
    type: 'fill-extrusion',
    source: flat.source,
    'source-layer': 'building',
    minzoom: 14,
    layout: { visibility: 'none' },
    paint: {
      'fill-extrusion-color': p.building3d,
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.92,
      'fill-extrusion-vertical-gradient': true,
    },
  }
  return [...layers.slice(0, i + 1), extruded, ...layers.slice(i + 1)]
}

/** Stilul de bază (OpenFreeMap), cu culorile înlocuite după paleta temei. Nu modifică obiectul primit. */
export function applyPalette(style: StyleSpecification, theme: Theme): StyleSpecification {
  const p = PALETTES[theme]
  return {
    ...style,
    layers: withBuildings3d(
      style.layers.map((layer) => {
        const paint = recolor(layer, p)
        return paint ? ({ ...layer, paint: { ...layer.paint, ...paint } } as LayerSpecification) : layer
      }),
      p,
    ),
  }
}
