import { AnimatePresence, motion } from 'motion/react'
import { CircleCheck, KeyRound, Mail, UserRound } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useChangePassword } from '@/api/queries'
import type { User } from '@/api/types'
import { Modal } from '@/components/Modal'
import { Errors, Submit } from './AuthForms'
import { errorMessages } from './errors'
import { TextField } from './fields'
import { ProfileForm } from './ProfileForm'

/**
 * „Profilul meu”: fereastră centrată cu fundal blurat (același stil ca logarea),
 * în care utilizatorul își editează datele și își schimbă parola.
 */
export function ProfileDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const [saved, setSaved] = useState<string | null>(null)

  // Confirmarea „Salvat” dispare singură după câteva secunde.
  useEffect(() => {
    if (!saved) return
    const t = setTimeout(() => setSaved(null), 3500)
    return () => clearTimeout(t)
  }, [saved])

  return (
    <Modal title="Profilul meu" subtitle="Datele contului tău. Nu sunt afișate public." onClose={onClose}>
      <div className="space-y-6">
        <Row icon={<Mail className="size-4" aria-hidden />} label="Email">
          {user.email}
          {!user.hasPassword && <span className="block text-xs text-(--text-muted)">Cont conectat prin Google</span>}
        </Row>

        <Section icon={<UserRound className="size-4" aria-hidden />} title="Date personale">
          <ProfileForm user={user} onSaved={() => setSaved('Datele au fost salvate.')} />
        </Section>

        <Section icon={<KeyRound className="size-4" aria-hidden />} title="Parolă">
          {user.hasPassword ? (
            <PasswordForm onSaved={() => setSaved('Parola a fost schimbată.')} />
          ) : (
            <p className="rounded-2xl bg-(--field) p-3 text-sm text-(--text-muted)">
              Te conectezi cu Google, deci nu ai o parolă în aplicație de schimbat.
            </p>
          )}
        </Section>

        <AnimatePresence>
          {saved && (
            <motion.p
              role="status"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-2 rounded-2xl bg-emerald-500/12 p-3 text-sm font-semibold text-emerald-800 dark:text-emerald-300"
            >
              <CircleCheck className="size-4" aria-hidden /> {saved}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </Modal>
  )
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
        <span className="text-(--accent-text)">{icon}</span>
        {title}
      </h3>
      {children}
    </section>
  )
}

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-(--field) p-3">
      <span className="text-(--accent-text)">{icon}</span>
      <div className="min-w-0 text-sm">
        <span className="block text-xs text-(--text-muted)">{label}</span>
        <span className="block truncate font-semibold">{children}</span>
      </div>
    </div>
  )
}

function PasswordForm({ onSaved }: { onSaved: () => void }) {
  const change = useChangePassword()
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }))
  // Verificăm în browser doar ce nu are nevoie de server: cele două parole noi să coincidă.
  const mismatch = form.confirm.length > 0 && form.confirm !== form.next

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (mismatch) return
    change.mutate(
      { currentPassword: form.current, newPassword: form.next },
      {
        onSuccess: () => {
          setForm({ current: '', next: '', confirm: '' })
          onSaved()
        },
      },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <TextField
        label="Parola actuală"
        type="password"
        autoComplete="current-password"
        required
        value={form.current}
        onChange={(e) => set('current')(e.target.value)}
      />
      <TextField
        label="Parola nouă"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
        hint="Minimum 8 caractere, cu literă mare, literă mică, cifră și simbol."
        value={form.next}
        onChange={(e) => set('next')(e.target.value)}
      />
      <TextField
        label="Repetă parola nouă"
        type="password"
        autoComplete="new-password"
        required
        error={mismatch ? 'Parolele nu coincid.' : undefined}
        value={form.confirm}
        onChange={(e) => set('confirm')(e.target.value)}
      />
      <Errors show={change.isError} messages={errorMessages(change.error, 'Nu am putut schimba parola.')} />
      <Submit busy={change.isPending} disabled={mismatch}>
        Schimbă parola
      </Submit>
    </form>
  )
}
