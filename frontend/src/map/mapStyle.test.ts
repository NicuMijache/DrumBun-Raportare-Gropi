import type { StyleSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { applyPalette, BUILDINGS_3D_LAYER } from './mapStyle'

// Un stil mic, cu aceleași nume de straturi ca stilurile OpenFreeMap (schema OpenMapTiles).
const base = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': 'rgb(12,12,12)' } },
    { id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', paint: { 'fill-color': 'gray' } },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': 'blue' } },
    { id: 'highway_major_inner', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', paint: { 'line-color': 'white', 'line-width': 3 } },
    { id: 'highway_minor', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', paint: { 'line-color': 'gray' } },
    { id: 'place_city', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': '{name}' }, paint: { 'text-color': 'black' } },
    { id: 'highway-shield-non-us', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', layout: { 'text-field': '{ref}' } },
    { id: 'strat_necunoscut', type: 'fill', source: 'openmaptiles', 'source-layer': 'altceva', paint: { 'fill-color': 'red' } },
  ],
})

const paint = (style: StyleSpecification, id: string) =>
  (style.layers.find((l) => l.id === id) as { paint?: Record<string, unknown> }).paint ?? {}

describe('applyPalette (stilul „Monocrom + portocaliu”)', () => {
  it('recolorează fundalul, apa și străzile, diferit pe fiecare temă', () => {
    const dark = applyPalette(base(), 'dark')
    const light = applyPalette(base(), 'light')
    expect(paint(dark, 'background')['background-color']).toBe('#141416')
    expect(paint(light, 'background')['background-color']).toBe('#efeeec')
    expect(paint(dark, 'water')['fill-color']).not.toBe('blue')
    expect(paint(dark, 'highway_minor')['line-color']).toBe('#2f2f34')
  })

  it('doar bulevardele principale (primary, trunk) primesc tenta caldă', () => {
    const color = paint(applyPalette(base(), 'dark'), 'highway_major_inner')['line-color']
    expect(color).toEqual(['match', ['get', 'class'], ['primary', 'trunk'], '#5a3f2e', '#3a3a40'])
  })

  it('păstrează restul proprietăților stratului (ex. grosimea liniei)', () => {
    expect(paint(applyPalette(base(), 'dark'), 'highway_major_inner')['line-width']).toBe(3)
  })

  it('etichetele primesc culoare și contur; plăcuțele de drum și straturile necunoscute rămân neschimbate', () => {
    const dark = applyPalette(base(), 'dark')
    expect(paint(dark, 'place_city')['text-halo-color']).toBe('#141416')
    expect(paint(dark, 'highway-shield-non-us')).toEqual({})
    expect(paint(dark, 'strat_necunoscut')['fill-color']).toBe('red')
  })

  it('nu modifică stilul primit (lucrează pe o copie)', () => {
    const original = base()
    applyPalette(original, 'dark')
    expect(original).toEqual(base())
  })

  it('adaugă clădirile 3D imediat după cele plate, ascunse, cu culoarea temei', () => {
    const style = applyPalette(base(), 'dark')
    const ids = style.layers.map((l) => l.id)
    expect(ids.indexOf(BUILDINGS_3D_LAYER)).toBe(ids.indexOf('building') + 1)
    const layer = style.layers.find((l) => l.id === BUILDINGS_3D_LAYER) as { layout?: Record<string, unknown> }
    expect(layer.layout?.visibility).toBe('none')
    expect(paint(style, BUILDINGS_3D_LAYER)['fill-extrusion-color']).toBe('#44444d')
    expect(paint(applyPalette(base(), 'light'), BUILDINGS_3D_LAYER)['fill-extrusion-color']).toBe('#fbfaf8')
  })

  it('fără stratul „building” (alt furnizor de hartă) nu adaugă clădiri 3D', () => {
    const style = base()
    style.layers = style.layers.filter((l) => l.id !== 'building')
    expect(applyPalette(style, 'dark').layers.some((l) => l.id === BUILDINGS_3D_LAYER)).toBe(false)
  })
})
