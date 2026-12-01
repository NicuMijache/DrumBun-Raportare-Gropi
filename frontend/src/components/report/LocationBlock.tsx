import { Check, Copy, LocateFixed, MapPin } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import type { Address } from '@/api/types'
import { formatCoords, type LatLng } from '@/lib/geo'

interface Props {
  /** Adresa salvată în raport (null dacă geocodarea n-a reușit). */
  address: Address | null
  at: LatLng
  /** Aduce groapa în mijlocul zonei libere a hărții. */
  onShowOnMap: () => void
}

/** Cât timp rămâne „Copiat” pe buton după copiere. */
const COPIED_MS = 2000

/**
 * Secțiunea „Locație” din detaliul unui raport: strada, zona și coordonatele, plus
 * „Pe hartă” (centrează harta pe groapă) și „Copiază” (adresa + coordonatele, de trimis mai departe).
 */
export function LocationBlock({ address, at, onShowOnMap }: Props) {
  const titleId = useId()
  const [copied, setCopied] = useState(false)
  const coords = formatCoords(at)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(t)
  }, [copied])

  async function copy() {
    const place = [address?.street, address?.area].filter(Boolean).join(', ')
    try {
      await navigator.clipboard.writeText(place ? `${place} (${coords})` : coords)
      setCopied(true)
    } catch {
      // Browserul a refuzat accesul la clipboard: adresa rămâne vizibilă, se poate selecta manual.
    }
  }

  const button =
    'flex h-10 items-center gap-1.5 rounded-full border border-(--field-border) px-3.5 text-xs font-bold transition-colors hover:bg-(--hover-wash)'

  return (
    <section aria-labelledby={titleId} className="rounded-3xl border border-(--field-border) bg-(--field) p-4">
      <h3 id={titleId} className="sr-only">
        Locație
      </h3>
      <div className="flex items-start gap-2.5">
        <MapPin className="mt-0.5 size-5 shrink-0 text-(--accent-text)" aria-hidden />
        <div className="min-w-0">
          <p className="leading-tight font-bold">{address?.street ?? 'Fără nume de stradă aici'}</p>
          <p className="mt-0.5 text-sm text-(--text-muted)">
            {address?.area && `${address.area} · `}
            <span className="tabular-nums">{coords}</span>
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onShowOnMap} className={button}>
          <LocateFixed className="size-4" aria-hidden /> Pe hartă
        </button>
        <button type="button" onClick={copy} className={button}>
          {copied ? <Check className="size-4 text-(--accent-text)" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          <span aria-live="polite">{copied ? 'Copiat' : 'Copiază'}</span>
        </button>
      </div>
    </section>
  )
}
