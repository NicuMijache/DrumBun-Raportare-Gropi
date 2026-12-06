import { LayoutDashboard, Moon, ShieldCheck, Sun, UserRound } from 'lucide-react'
import type { User } from '@/api/types'
import { useLiquidGlass } from '@/hooks/useLiquidGlass'
import { centerOf, type Theme, type ThemeOrigin } from '@/hooks/useTheme'
import { IconButton } from './IconButton'

interface Props {
  theme: Theme
  /** Schimbă tema; `origin` = centrul butonului, de unde pornește cercul tranziției. */
  onToggleTheme: (origin?: ThemeOrigin) => void
  user: User | null
  onOpenAccount: () => void
  /** Doar pentru moderatori: deschide dashboard-ul de moderare. */
  onOpenDashboard?: () => void
  /** Doar pentru administratori: deschide panoul de administrare. */
  onOpenAdmin?: () => void
}

/**
 * Dreapta sus: „Admin” (doar administratori), „Dashboard” (doar moderatori), schimbarea temei
 * și butonul de cont (cu inițialele utilizatorului).
 */
export function TopActions({ theme, onToggleTheme, user, onOpenAccount, onOpenDashboard, onOpenAdmin }: Props) {
  const glass = useLiquidGlass<HTMLElement>()
  return (
    <nav ref={glass} data-edge-avoid aria-label="Cont și temă" className="liquid absolute top-4 right-4 flex gap-1 rounded-full p-1">
      {onOpenAdmin && (
        <button
          type="button"
          onClick={onOpenAdmin}
          className="flex h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold transition-colors hover:bg-(--hover-wash)"
        >
          <ShieldCheck className="size-4.5 text-(--accent-text)" aria-hidden />
          Admin
        </button>
      )}
      {onOpenDashboard && (
        <button
          type="button"
          onClick={onOpenDashboard}
          className="flex h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold transition-colors hover:bg-(--hover-wash)"
        >
          <LayoutDashboard className="size-4.5 text-(--accent-text)" aria-hidden />
          Dashboard
        </button>
      )}
      <IconButton label={theme === 'dark' ? 'Treci la tema luminoasă' : 'Treci la tema întunecată'} onClick={(e) => onToggleTheme(centerOf(e.currentTarget))}>
        {theme === 'dark' ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
      </IconButton>
      <IconButton label={user ? 'Contul meu' : 'Intră în cont'} onClick={onOpenAccount} aria-haspopup="dialog">
        {user?.firstName ? (
          <span
            aria-hidden
            className="grid size-8 place-items-center rounded-full bg-(--accent) text-xs font-bold text-(--accent-contrast)"
          >
            {(user.firstName[0] + (user.lastName?.[0] ?? '')).toUpperCase()}
          </span>
        ) : (
          <UserRound className="size-5" aria-hidden />
        )}
      </IconButton>
    </nav>
  )
}
