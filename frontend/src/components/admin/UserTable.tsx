import { Lock, ShieldCheck, ThumbsUp, TriangleAlert } from 'lucide-react'
import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import type { AdminAction } from '@/api/queries'
import type { AdminUser } from '@/api/types'

interface Props {
  users: AdminUser[]
  meId: string
  /** Contul la care o acțiune e în lucru (butoanele lui sunt dezactivate). */
  pendingId: string | null
  onAction: (a: AdminAction) => void
}

const fullName = (u: AdminUser) => [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Fără nume'

/** Ce face acțiunea, în cuvinte (pentru butonul ei și pentru întrebarea de confirmare). */
function describe(a: AdminAction, u: AdminUser) {
  const name = fullName(u)
  if (a.kind === 'moderator')
    return a.on
      ? { button: 'Fă-l moderator', question: `Îi dai lui ${name} rolul de moderator?` }
      : { button: 'Scoate moderatorul', question: `Îi iei lui ${name} rolul de moderator?` }
  return a.on
    ? { button: 'Blochează', question: `Blochezi contul lui ${name}? Va fi scos imediat din aplicație.` }
    : { button: 'Deblochează', question: `Deblochezi contul lui ${name}?` }
}

/**
 * Tabelul conturilor. Fiecare acțiune cere o confirmare chiar pe rândul ei (fără ferestre în plus):
 * click pe acțiune → întrebarea și „Da” / „Anulează”.
 */
export function UserTable({ users, meId, pendingId, onAction }: Props) {
  const [confirming, setConfirming] = useState<AdminAction | null>(null)

  return (
    <table className="w-full border-separate border-spacing-0 text-sm">
      <thead>
        <tr className="text-left text-xs text-(--text-muted)">
          <th className="border-b border-(--field-border) px-3 py-2 font-semibold">Utilizator</th>
          <th className="border-b border-(--field-border) px-3 py-2 font-semibold">Localitate</th>
          <th className="border-b border-(--field-border) px-3 py-2 font-semibold">Roluri și stare</th>
          <th className="border-b border-(--field-border) px-3 py-2 text-right font-semibold">Rapoarte</th>
          <th className="border-b border-(--field-border) px-3 py-2 text-right font-semibold">Confirmări</th>
          <th className="border-b border-(--field-border) px-3 py-2 text-right font-semibold">Acțiuni</th>
        </tr>
      </thead>
      <tbody>
        {users.map((u) => {
          const isMe = u.id === meId
          const pending = pendingId === u.id
          const asking = confirming?.id === u.id ? confirming : null
          const moderatorAction: AdminAction = { id: u.id, kind: 'moderator', on: !u.isModerator }
          const lockAction: AdminAction = { id: u.id, kind: 'lock', on: !u.isLocked }
          return (
            <tr key={u.id} className="align-middle">
              <td className="border-b border-(--field-border) px-3 py-2.5">
                <span className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className="grid size-9 shrink-0 place-items-center rounded-full bg-(--field) text-xs font-bold ring-1 ring-(--field-border)"
                  >
                    {((u.firstName?.[0] ?? '') + (u.lastName?.[0] ?? '')).toUpperCase() || '?'}
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block font-semibold">
                      {fullName(u)}
                      {isMe && <span className="ml-1.5 text-xs font-normal text-(--text-muted)">(tu)</span>}
                    </span>
                    <span className="block text-xs text-(--text-muted)">
                      {u.email}
                      {!u.hasPassword && ' · fără parolă'}
                    </span>
                  </span>
                </span>
              </td>
              <td className="border-b border-(--field-border) px-3 py-2.5">{u.city ?? '–'}</td>
              <td className="border-b border-(--field-border) px-3 py-2.5">
                <span className="flex flex-wrap gap-1.5">
                  {u.isAdmin && (
                    <Badge className="bg-(--text) text-(--bg)">
                      <ShieldCheck className="size-3.5" aria-hidden /> Administrator
                    </Badge>
                  )}
                  {u.isModerator && <Badge className="bg-(--accent) text-(--accent-contrast)">Moderator</Badge>}
                  {!u.isAdmin && !u.isModerator && <Badge className="border border-(--field-border)">Cetățean</Badge>}
                  {u.isLocked && (
                    <Badge className="bg-red-500/15">
                      <Lock className="size-3.5" aria-hidden /> Blocat
                    </Badge>
                  )}
                </span>
              </td>
              <td className="border-b border-(--field-border) px-3 py-2.5 text-right tabular-nums">{u.reports}</td>
              <td className="border-b border-(--field-border) px-3 py-2.5 text-right tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <ThumbsUp className="size-3 text-(--text-muted)" aria-hidden />
                  {u.confirmations}
                </span>
              </td>
              <td className="border-b border-(--field-border) px-3 py-2.5">
                {asking ? (
                  <span className="flex items-center justify-end gap-2" role="group" aria-label="Confirmare">
                    <TriangleAlert className="size-4 shrink-0 text-(--accent-text)" aria-hidden />
                    <span className="max-w-64 text-xs leading-snug">{describe(asking, u).question}</span>
                    <ActionButton
                      strong
                      onClick={() => {
                        onAction(asking)
                        setConfirming(null)
                      }}
                    >
                      Da
                    </ActionButton>
                    <ActionButton onClick={() => setConfirming(null)}>Anulează</ActionButton>
                  </span>
                ) : (
                  <span className="flex justify-end gap-2">
                    <ActionButton disabled={pending} onClick={() => setConfirming(moderatorAction)}>
                      {describe(moderatorAction, u).button}
                    </ActionButton>
                    {/* Un administrator (deci și tu) nu poate fi blocat: regula e și pe server (409 ProtectedAccount). */}
                    <ActionButton
                      disabled={pending || u.isAdmin}
                      title={u.isAdmin ? 'Un administrator nu poate fi blocat' : undefined}
                      onClick={() => setConfirming(lockAction)}
                    >
                      {describe(lockAction, u).button}
                    </ActionButton>
                  </span>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${className}`}>
      {children}
    </span>
  )
}

function ActionButton({
  strong = false,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { strong?: boolean }) {
  return (
    <button
      type="button"
      className={`h-8 shrink-0 rounded-full px-3 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        strong
          ? 'bg-(--accent) text-(--accent-contrast) hover:brightness-105'
          : 'border border-(--field-border) hover:bg-(--hover-wash) disabled:hover:bg-transparent'
      } ${className}`}
      {...rest}
    />
  )
}
