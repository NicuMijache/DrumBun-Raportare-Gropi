import type { LatLng } from './geo'

/*
  Pregătirea pozei în browser, înainte de trimitere:
  1. validăm formatul (JPG / PNG / WebP; HEIC primește un mesaj separat);
  2. citim GPS-ul din EXIF (din fișierul original: redimensionarea îl șterge);
  3. redimensionăm la latura mare de max. 1600 px și re-codăm ca JPEG.
  Re-codarea reduce dimensiunea (upload mai rapid, mai puțin de procesat pentru YOLO)
  și elimină toate metadatele EXIF, deci și locația exactă a telefonului (confidențialitate).
*/

export const MAX_SIDE = 1600
const MAX_INPUT_BYTES = 25 * 1024 * 1024
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp']

export interface PreparedPhoto {
  blob: Blob
  previewUrl: string // object URL; trebuie eliberat cu URL.revokeObjectURL
  width: number
  height: number
  exifGps: LatLng | null
}

export class PhotoError extends Error {}

const isHeic = (f: File) => /image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name)

export function validatePhoto(file: File): void {
  if (isHeic(file)) {
    throw new PhotoError(
      'Formatul HEIC nu e acceptat încă. Alege o poză JPG, PNG sau WebP (sau exportă poza în JPG din galerie).',
    )
  }
  if (!ACCEPTED.includes(file.type)) throw new PhotoError('Alege o imagine JPG, PNG sau WebP.')
  if (file.size > MAX_INPUT_BYTES) throw new PhotoError('Poza e prea mare (maximum 25 MB).')
}

/** GPS-ul din EXIF, dacă există. E doar un semnal secundar, deci erorile se ignoră. */
async function readExifGps(file: File): Promise<LatLng | null> {
  try {
    // Import dinamic: biblioteca se descarcă doar când utilizatorul alege o poză.
    const { gps } = await import('exifr')
    const g = await gps(file)
    return g && Number.isFinite(g.latitude) && Number.isFinite(g.longitude)
      ? { lat: g.latitude, lng: g.longitude }
      : null
  } catch {
    return null
  }
}

async function resize(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  // imageOrientation: 'from-image' aplică rotația din EXIF, ca poza să nu iasă culcată.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PhotoError('Browserul nu poate procesa poza.')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) throw new PhotoError('Nu am putut procesa poza. Încearcă alta.')
  return { blob, width, height }
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  validatePhoto(file)
  const exifGps = await readExifGps(file) // înainte de redimensionare!
  let resized
  try {
    resized = await resize(file)
  } catch (e) {
    if (e instanceof PhotoError) throw e
    throw new PhotoError('Nu am putut deschide poza. Încearcă alta.')
  }
  return { ...resized, exifGps, previewUrl: URL.createObjectURL(resized.blob) }
}
