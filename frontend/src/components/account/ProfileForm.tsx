import { useState, type FormEvent, type ReactNode } from 'react'
import { useUpdateProfile } from '@/api/queries'
import type { User } from '@/api/types'
import { Errors, Submit } from './AuthForms'
import { errorMessages } from './errors'
import { CityField, TextField } from './fields'

interface Props {
  user: User
  /** Text afișat deasupra câmpurilor (diferă între completare și editare). */
  intro?: ReactNode
  onSaved?: () => void
}

/**
 * Numele, prenumele și localitatea. Folosit în două locuri: la completarea profilului după
 * primul login cu Google (Google nu ne dă localitatea) și în fereastra „Profilul meu”.
 */
export function ProfileForm({ user, intro, onSaved }: Props) {
  const update = useUpdateProfile()
  const [form, setForm] = useState({
    lastName: user.lastName ?? '',
    firstName: user.firstName ?? '',
    city: user.city ?? '',
  })
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }))
  const unchanged =
    form.lastName.trim() === (user.lastName ?? '') &&
    form.firstName.trim() === (user.firstName ?? '') &&
    form.city.trim() === (user.city ?? '')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    update.mutate(
      { lastName: form.lastName.trim(), firstName: form.firstName.trim(), city: form.city.trim() },
      { onSuccess: onSaved },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {intro && <p className="text-sm text-(--text-muted)">{intro}</p>}
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Nume" autoComplete="family-name" required maxLength={60} value={form.lastName} onChange={(e) => set('lastName')(e.target.value)} />
        <TextField label="Prenume" autoComplete="given-name" required maxLength={60} value={form.firstName} onChange={(e) => set('firstName')(e.target.value)} />
      </div>
      <CityField value={form.city} onChange={set('city')} />
      <Errors show={update.isError} messages={errorMessages(update.error, 'Nu am putut salva profilul.')} />
      {/* La editare, butonul are sens doar dacă s-a schimbat ceva */}
      <Submit busy={update.isPending} disabled={Boolean(onSaved) && unchanged}>
        Salvează
      </Submit>
    </form>
  )
}
