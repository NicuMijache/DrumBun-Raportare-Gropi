import { AnimatePresence } from 'motion/react'
import { ArrowLeft, Moon, Search, Sun } from 'lucide-react'
import { lazy, Suspense, useCallback, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useModerationReports } from '@/api/queries'
import { toFeatureCollection } from '@/api/shared'
import type { ModerationReport, ReportStatus } from '@/api/types'
import { IconButton } from '@/components/IconButton'
import { StatusDot } from '@/components/StatusDot'
import { centerOf, type Theme, type ThemeOrigin } from '@/hooks/useTheme'
import { STATUS_META } from '@/lib/status'
import type { MapViewHandle } from '@/map/MapView'
import { DETAIL_WIDTH, ModerationDetail } from './ModerationDetail'
import { ModerationList } from './ModerationList'

// Aceeași hartă ca pe ecranul principal (același fișier încărcat separat, lazy).
const MapView = lazy(() => import('@/map/MapView').then((m) => ({ default: m.MapView })))

interface Props {
  theme: Theme
  /** Schimbă tema; `origin` = centrul butonului, de unde pornește cercul tranziției. */
  onToggleTheme: (origin?: ThemeOrigin) => void
  /** Înapoi la harta cetățenilor. */
  onBack: () => void
}

const EMPTY: ModerationReport[] = []
/** Filtrele listei; null = toate statusurile. */
const FILTERS: (ReportStatus | null)[] = [null, 'in_verificare', 'verificat', 'in_reparatie', 'reparat', 'respins']
/** Cifrele din antet: câte rapoarte sunt în fiecare etapă de lucru. */
const STATS: { status: ReportStatus; label: string }[] = [
  { status: 'in_verificare', label: 'de verificat' },
  { status: 'verificat', label: 'verificate' },
  { status: 'in_reparatie', label: 'în reparație' },
  { status: 'reparat', label: 'reparate' },
]

/** Căsuță nuanțată în culoarea statusului: fundal 16%, margine 45% (textul rămâne cel normal, lizibil). */
const tint = (s: ReportStatus): CSSProperties => {
  const c = STATUS_META[s].color
  return {
    background: `color-mix(in srgb, ${c} 16%, transparent)`,
    borderColor: `color-mix(in srgb, ${c} 45%, transparent)`,
  }
}
/** Căsuța aleasă: plină, cu textul în culoarea iconiței de pe marker (contrast verificat în lib/status.ts). */
const solid = (s: ReportStatus): CSSProperties => ({
  background: STATUS_META[s].color,
  borderColor: STATUS_META[s].color,
  color: STATUS_META[s].iconColor,
})

/** Pentru căutare: fără diacritice și fără majuscule („olteț” găsește și „Oltet”). */
const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * Dashboard-ul de moderare (doar moderatori), varianta „B” aleasă de autor: sus cifrele, în stânga
 * lista rapoartelor după prioritate (cu filtre și căutare), în dreapta harta, sincronizată cu lista.
 * Toate rapoartele vin într-o singură cerere; filtrarea și căutarea se fac în browser, deci
 * cifrele din antet rămân corecte oricare ar fi filtrul ales.
 */
export function ModerationScreen({ theme, onToggleTheme, onBack }: Props) {
  const query = useModerationReports(null, true)
  const all = query.data ?? EMPTY
  // Implicit „În verificare”: rapoartele care așteaptă decizia moderatorului sunt treaba lui principală.
  const [filter, setFilter] = useState<ReportStatus | null>('in_verificare')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const mapRef = useRef<MapViewHandle>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const counts = useMemo(() => {
    const c: Partial<Record<ReportStatus, number>> = {}
    for (const r of all) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [all])

  const visible = useMemo(() => {
    const q = normalize(search.trim())
    return all.filter(
      (r) =>
        (!filter || r.status === filter) &&
        (!q || normalize(`${r.address?.street ?? ''} ${r.address?.area ?? ''}`).includes(q)),
    )
  }, [all, filter, search])

  const features = useMemo(() => toFeatureCollection(visible).features, [visible])
  // Căutăm în toată lista, nu doar în cea filtrată: detaliul rămâne deschis și dacă schimbi filtrul.
  const selected = all.find((r) => r.id === selectedId) ?? null

  /** Aduce groapa în mijlocul zonei libere a hărții (în stânga detaliului). */
  const showOnMap = useCallback((r: ModerationReport) => mapRef.current?.showPoint(r, 0, DETAIL_WIDTH + 32), [])

  // Click pe un rând din listă: deschidem detaliul și mutăm harta acolo.
  function selectFromList(id: string) {
    setSelectedId(id)
    const r = all.find((x) => x.id === id)
    if (r) showOnMap(r)
  }

  // Click pe un marker: deschidem detaliul și derulăm lista până la rândul lui.
  function selectFromMap(id: string) {
    setSelectedId(id)
    listRef.current?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  const closeDetail = useCallback(() => {
    setSelectedId(null)
    mapRef.current?.clearInset()
  }, [])

  return (
    <main className="flex h-full flex-col" aria-label="Dashboard">
      {/* ---------- Antet: titlul, cifrele, tema și întoarcerea la hartă ---------- */}
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-(--field-border) px-5">
        <h1 className="mr-2 text-xl font-bold tracking-tight">Dashboard</h1>
        <ul className="flex gap-2" aria-label="Rapoarte pe etape">
          {STATS.map((s) => (
            <li key={s.status} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm" style={tint(s.status)}>
              <StatusDot status={s.status} size={16} />
              <span className="font-bold tabular-nums">{counts[s.status] ?? 0}</span>
              <span className="text-(--text-muted)">{s.label}</span>
            </li>
          ))}
        </ul>
        <span className="flex-1" />
        <IconButton label={theme === 'dark' ? 'Treci la tema luminoasă' : 'Treci la tema întunecată'} onClick={(e) => onToggleTheme(centerOf(e.currentTarget))}>
          {theme === 'dark' ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
        </IconButton>
        <button
          type="button"
          onClick={onBack}
          className="flex h-11 items-center gap-2 rounded-full border border-(--field-border) px-4 text-sm font-bold transition-colors hover:bg-(--hover-wash)"
        >
          <ArrowLeft className="size-4" aria-hidden /> Înapoi la hartă
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* ---------- Stânga: filtrele, căutarea și lista ---------- */}
        <section aria-label="Rapoarte" className="flex w-[460px] shrink-0 flex-col border-r border-(--field-border)">
          <div className="space-y-3 p-4 pb-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrează după status">
              {FILTERS.map((f) => {
                const on = filter === f
                return (
                  <button
                    key={f ?? 'toate'}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFilter(f)}
                    // Fiecare căsuță are culoarea statusului ei (aceeași ca markerul de pe hartă);
                    // cea aleasă e plină, celelalte doar nuanțate. „Toate” rămâne neutră.
                    style={f ? (on ? solid(f) : tint(f)) : undefined}
                    className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-[filter,background-color] hover:brightness-110 ${
                      f ? '' : on ? 'border-transparent bg-(--text) text-(--bg)' : 'border-(--field-border) hover:bg-(--hover-wash)'
                    }`}
                  >
                    {f && !on && <span className="size-2 rounded-full" style={{ background: STATUS_META[f].color }} aria-hidden />}
                    {f ? STATUS_META[f].label : 'Toate'}
                    <span className="opacity-75">{f ? (counts[f] ?? 0) : all.length}</span>
                  </button>
                )
              })}
            </div>
            <label className="relative block">
              <span className="sr-only">Caută după stradă sau cartier</span>
              <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-(--text-muted)" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Caută stradă sau cartier"
                className="h-11 w-full rounded-full border border-(--field-border) bg-(--field) pr-4 pl-10 text-sm placeholder:text-(--text-muted) focus:border-(--accent) focus:outline-none"
              />
            </label>
            <p className="text-xs text-(--text-muted)" aria-live="polite">
              {query.isPending ? 'Se încarcă…' : `${visible.length} rapoarte, cele mai prioritare primele`}
            </p>
          </div>

          <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
            {query.isPending ? (
              <ListSkeleton />
            ) : query.isError ? (
              <div className="p-6 text-center text-sm">
                <p>Nu am putut încărca rapoartele.</p>
                <button className="mt-2 font-semibold text-(--accent-text) underline" onClick={() => query.refetch()}>
                  Reîncearcă
                </button>
              </div>
            ) : visible.length === 0 ? (
              <p className="p-6 text-center text-sm text-(--text-muted)">Niciun raport pentru filtrul ales.</p>
            ) : (
              <ModerationList reports={visible} selectedId={selectedId} onSelect={selectFromList} />
            )}
          </div>
        </section>

        {/* ---------- Dreapta: harta și detaliul raportului ales ---------- */}
        <div className="relative min-w-0 flex-1">
          <Suspense fallback={null}>
            <MapView
              ref={mapRef}
              theme={theme}
              features={features}
              userCoords={null}
              onBoundsChange={() => {}}
              onSelectReport={(r) => selectFromMap(r.id)}
              selectedId={selectedId}
              pin={null}
              onPinChange={() => {}}
              onEmptyClick={selected ? closeDetail : undefined}
              showRejected
            />
          </Suspense>
          <AnimatePresence>
            {selected && (
              <ModerationDetail
                key={selected.id}
                report={selected}
                onClose={closeDetail}
                onShowOnMap={() => showOnMap(selected)}
              />
            )}
          </AnimatePresence>
        </div>
      </div>
    </main>
  )
}

/** Rânduri „schelet” cât se încarcă lista (aceeași formă ca rândurile reale). */
function ListSkeleton() {
  return (
    <ul className="space-y-1" aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <li key={i} className="flex animate-pulse items-center gap-3 p-2 motion-reduce:animate-none">
          <span className="h-7 w-9 rounded-full bg-(--field)" />
          <span className="h-11 w-14 rounded-xl bg-(--field)" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-3/4 rounded-full bg-(--field)" />
            <span className="block h-2.5 w-1/2 rounded-full bg-(--field)" />
          </span>
        </li>
      ))}
    </ul>
  )
}
