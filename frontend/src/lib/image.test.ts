import { describe, expect, it } from 'vitest'
import { PhotoError, validatePhoto } from './image'

const file = (name: string, type: string, bytes = 10) => new File([new Uint8Array(bytes)], name, { type })

describe('validatePhoto (înainte de pregătirea pozei)', () => {
  it('acceptă JPG, PNG și WebP', () => {
    expect(() => validatePhoto(file('groapa.jpg', 'image/jpeg'))).not.toThrow()
    expect(() => validatePhoto(file('groapa.png', 'image/png'))).not.toThrow()
    expect(() => validatePhoto(file('groapa.webp', 'image/webp'))).not.toThrow()
  })

  it('refuză HEIC cu un mesaj explicit (și după extensie, dacă browserul nu știe tipul)', () => {
    expect(() => validatePhoto(file('IMG_0001.heic', 'image/heic'))).toThrow(/HEIC/)
    expect(() => validatePhoto(file('IMG_0001.HEIF', ''))).toThrow(/HEIC/)
  })

  it('refuză alte tipuri de fișiere', () => {
    expect(() => validatePhoto(file('anim.gif', 'image/gif'))).toThrow(PhotoError)
    expect(() => validatePhoto(file('raport.pdf', 'application/pdf'))).toThrow('Alege o imagine JPG, PNG sau WebP.')
  })

  it('refuză pozele de peste 25 MB', () => {
    const big = file('mare.jpg', 'image/jpeg')
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 })
    expect(() => validatePhoto(big)).toThrow(/prea mare/)
  })
})
