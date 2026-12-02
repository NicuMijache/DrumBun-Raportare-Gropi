import { LogOut, MapPin, Pencil, X } from 'lucide-react'
import { useId } from 'react'
import { useLogout } from '@/api/queries'
import type { Report, User } from '@/api/types'
import { IconButton } from '@/components/IconButton'
import { SidePanel } from '@/components/SidePanel'
import { MyReports } from './MyReports'

interface Props {
  /** Utilizatorul logat, cu profilul complet (logarea se face în AuthDialog). */
  user: User
  onClose: () => void
  onOpenReport: (r: Report) => void
  /** Deschide fereastra „Profilul meu” (editarea datelor și a parolei). */
  onEditProfile: () => void
}

/** Panoul lateral „Contul meu”: datele contului, rapoartele proprii și deconectarea. */
export function AccountPanel({ user, onClose, onOpenReport, onEditProfile }: Props) {
  const logout = useLogout()
  const titleId = useId()

  return (
    <SidePanel labelledBy={titleId} onClose={onClose}>
      <header className="flex items-start justify-between gap-2 p-5 pb-3">
        <h2 id={titleId} className="text-xl font-bold tracking-tight">
          Contul meu
        </h2>
        <IconButton label="Închide" onClick={onClose} className="-mt-1 -mr-2">
          <X className="size-5" aria-hidden />
        </IconButton>
      </header>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5">
        <div className="flex items-center gap-3 rounded-2xl bg-(--field) p-3 pr-1.5">
          <span
            aria-hidden
            className="grid size-12 shrink-0 place-items-center rounded-full bg-(--accent) text-base font-bold text-(--accent-contrast)"
          >
            {initials(user.firstName!, user.lastName!)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">
              {user.firstName} {user.lastName}
            </p>
            <p className="truncate text-sm text-(--text-muted)">{user.email}</p>
            <p className="flex items-center gap-1 text-xs text-(--text-muted)">
              <MapPin className="size-3" aria-hidden /> {user.city}
            </p>
          </div>
          <IconButton label="Editează profilul" onClick={onEditProfile} aria-haspopup="dialog">
            <Pencil className="size-4" aria-hidden />
          </IconButton>
        </div>

        <MyReports onOpen={onOpenReport} />
      </div>

      {/* Mereu jos: nu se pierde la capătul unei liste lungi de rapoarte */}
      <div className="shrink-0 border-t border-(--field-border) p-3">
        <button
          type="button"
          onClick={() => logout.mutate(undefined, { onSuccess: onClose })}
          disabled={logout.isPending}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-bold transition-colors hover:bg-(--hover-wash)"
        >
          <LogOut className="size-4" aria-hidden /> Deconectare
        </button>
      </div>
    </SidePanel>
  )
}

const initials = (first: string, last: string) => `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase()
