import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import type { StyleSpecification } from 'maplibre-gl'
import { useEffect } from 'react'
import type { Theme } from '@/hooks/useTheme'
import { config } from '@/lib/config'
import { applyPalette } from './mapStyle'

async function loadStyle(theme: Theme): Promise<StyleSpecification> {
  const url = theme === 'dark' ? config.mapStyleDark : config.mapStyleLight
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Stilul hărții nu s-a încărcat (${res.status}).`)
  return applyPalette((await res.json()) as StyleSpecification, theme)
}

const styleQuery = (theme: Theme) => ({
  queryKey: ['map-style', theme],
  queryFn: () => loadStyle(theme),
  staleTime: Infinity,
  gcTime: Infinity,
  retry: 1,
})

/**
 * Stilul hărții pentru tema curentă: descărcat o singură dată per temă (cache fără expirare),
 * apoi recolorat (vezi mapStyle.ts). Dacă descărcarea eșuează, folosim adresa stilului original,
 * deci harta apare oricum, doar cu culorile furnizorului.
 */
export function useMapStyle(theme: Theme): StyleSpecification | string | undefined {
  const client = useQueryClient()
  const query = useQuery({
    ...styleQuery(theme),
    // La schimbarea temei păstrăm stilul vechi până sosește cel nou: harta nu dispare și nu
    // se întoarce la poziția de pornire.
    placeholderData: keepPreviousData,
  })

  // Descărcăm din timp și stilul celeilalte teme, ca schimbarea temei să fie instantanee.
  useEffect(() => {
    client.prefetchQuery(styleQuery(theme === 'dark' ? 'light' : 'dark'))
  }, [client, theme])

  if (query.isError) return theme === 'dark' ? config.mapStyleDark : config.mapStyleLight
  return query.data
}
