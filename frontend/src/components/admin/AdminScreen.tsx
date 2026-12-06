import { ArrowLeft, Moon, Search, Sun } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAdminAction, useAdminUsers } from '@/api/queries'
import type { AdminUser } from '@/api/types'
import { errorMessages } from '@/components/account/errors'
import { IconButton } from '@/components/IconButton'
import { centerOf, type Theme, type ThemeOrigin } from '@/hooks/useTheme'
import { UserTable } from './UserTable'

interface Props {
  theme: Theme
  /** Schimbă tema; `origin` = centrul butonului, de unde pornește cercul tranziției. */
  onToggleTheme: (origin?: ThemeOrigin) => void
  /** Înapoi la hartă. */
  onBack: () => void
  /** Id-ul administratorului logat (rândul lui e marcat „tu”). */
  meId: string
}

const EMPTY: AdminUser[] = []

/** Filtrele listei: după rol sau stare. */
const FILTERS = [
  { key: 'toti', label: 'Toți', test: () => true },
  { key: 'admin', label: 'Administratori', test: (u: AdminUser) => u.isAdmin },
  { key: 'moderatori', label: 'Moderatori', test: (u: AdminUser) => u.isModerator },
  { key: 'cetateni', label: 'Cetățeni', test: (u: AdminUser) => !u.isAdmin && !u.isModerator },
  { key: 'blocati', label: 'Blocați', test: (u: AdminUser) => u.isLocked },
] as const
type FilterKey = (typeof FILTERS)[number]['key']

/** Pentru căutare: fără diacritice și fără majuscule („cetatean” găsește și „Cetățean”). */
const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * Panoul de administrare (doar administratori): toate conturile, cu rolurile, starea și activitatea lor.
 * Administratorul poate da sau lua rolul Moderator și poate bloca un cont (fără să-l șteargă).
 * Ca în dashboard-ul de moderare, lista vine într-o singură cerere; căutarea și filtrele se fac în browser.
 */
export function AdminScreen({ theme, onToggleTheme, onBack, meId }: Props) {
  const query = useAdminUsers(true)
  const all = query.data ?? EMPTY
  const action = useAdminAction()
  const [filter, setFilter] = useState<FilterKey>('toti')
  const [search, setSearch] = useState('')

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, all.filter(f.test).length])) as Record<FilterKey, number>,
    [all],
  )

  const visible = useMemo(() => {
    const q = normalize(search.trim())
    const test = FILTERS.find((f) => f.key === filter)!.test
    return all.filter(
      (u) => test(u) && (!q || normalize(`${u.firstName ?? ''} ${u.lastName ?? ''} ${u.email} ${u.city ?? ''}`).includes(q)),
    )
  }, [all, filter, search])

  return (
    <main className="flex h-full flex-col" aria-label="Administrare">
      {/* ---------- Antet: titlul, cifrele, tema și întoarcerea la hartă ---------- */}
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-(--field-border) px-5">
        <h1 className="mr-2 text-xl font-bold tracking-tight">Administrare</h1>
        <ul className="flex gap-2 text-sm" aria-label="Conturi">
          <Stat value={all.length} label="conturi" />
          <Stat value={counts.moderatori} label="moderatori" />
          <Stat value={counts.blocati} label="blocate" />
        </ul>
        <span className="flex-1" />
        <IconButton
          label={theme === 'dark' ? 'Treci la tema luminoasă' : 'Treci la tema întunecată'}
          onClick={(e) => onToggleTheme(centerOf(e.currentTarget))}
        >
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

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl space-y-4 p-6">
          {/* ---------- Filtrele și căutarea ---------- */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrează conturile">
              {FILTERS.map((f) => {
                const on = filter === f.key
                return (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFilter(f.key)}
                    className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors ${
                      on ? 'border-transparent bg-(--text) text-(--bg)' : 'border-(--field-border) hover:bg-(--hover-wash)'
                    }`}
                  >
                    {f.label}
                    <span className="opacity-75">{counts[f.key]}</span>
                  </button>
                )
              })}
            </div>
            <label className="relative ml-auto block w-80">
              <span className="sr-only">Caută după nume, email sau localitate</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-(--text-muted)"
                aria-hidden
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Caută nume, email sau localitate"
                className="h-11 w-full rounded-full border border-(--field-border) bg-(--field) pr-4 pl-10 text-sm placeholder:text-(--text-muted) focus:border-(--accent) focus:outline-none"
              />
            </label>
          </div>

          {action.isError && (
            <p role="alert" className="rounded-2xl bg-red-500/12 px-4 py-3 text-sm">
              {errorMessages(action.error, 'Acțiunea nu a reușit. Încearcă din nou.').join(' ')}
            </p>
          )}

          {/* ---------- Tabelul conturilor ---------- */}
          {query.isPending ? (
            <p className="p-6 text-center text-sm text-(--text-muted)">Se încarcă…</p>
          ) : query.isError ? (
            <div className="p-6 text-center text-sm">
              <p>Nu am putut încărca conturile.</p>
              <button className="mt-2 font-semibold text-(--accent-text) underline" onClick={() => query.refetch()}>
                Reîncearcă
              </button>
            </div>
          ) : visible.length === 0 ? (
            <p className="p-6 text-center text-sm text-(--text-muted)">Niciun cont pentru filtrul ales.</p>
          ) : (
            <UserTable
              users={visible}
              meId={meId}
              pendingId={action.isPending ? action.variables.id : null}
              onAction={(a) => action.mutate(a)}
            />
          )}
        </div>
      </div>
    </main>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <li className="flex items-center gap-1.5 rounded-full border border-(--field-border) px-3 py-1.5">
      <span className="font-bold tabular-nums">{value}</span>
      <span className="text-(--text-muted)">{label}</span>
    </li>
  )
}
