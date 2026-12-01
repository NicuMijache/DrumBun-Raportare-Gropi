import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useLogin, useRegister } from '@/api/queries'
import { errorMessages } from './errors'
import { CityField, TextField } from './fields'
import { GoogleButton } from './GoogleButton'

type Tab = 'login' | 'register'

/** Logare / cont nou, cu taburi, plus „Continuă cu Google”. */
export function AuthForms() {
  const [tab, setTab] = useState<Tab>('login')
  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Tip formular" className="grid grid-cols-2 gap-1 rounded-full border border-(--field-border) bg-(--field) p-1">
        {(['login', 'register'] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className="relative h-10 rounded-full text-sm font-semibold aria-selected:text-(--accent-contrast)"
          >
            {tab === t && (
              <motion.span
                layoutId="auth-tab"
                className="absolute inset-0 rounded-full bg-(--accent)"
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              />
            )}
            <span className="relative">{t === 'login' ? 'Intră în cont' : 'Cont nou'}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          role="tabpanel"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
        >
          {tab === 'login' ? <LoginForm /> : <RegisterForm />}
        </motion.div>
      </AnimatePresence>

      <div className="flex items-center gap-3 text-xs text-(--text-muted)" aria-hidden>
        <span className="h-px flex-1 bg-current opacity-20" /> sau <span className="h-px flex-1 bg-current opacity-20" />
      </div>
      <GoogleButton />
    </div>
  )
}

function LoginForm() {
  const login = useLogin()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate({ email, password })
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate={false}>
      <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <TextField
        label="Parolă"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Errors show={login.isError} messages={errorMessages(login.error, 'Nu am putut intra în cont. Încearcă din nou.')} />
      <Submit busy={login.isPending}>Intră în cont</Submit>
    </form>
  )
}

function RegisterForm() {
  const register = useRegister()
  const [form, setForm] = useState({ lastName: '', firstName: '', email: '', city: '', password: '' })
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    register.mutate({
      ...form,
      email: form.email.trim(),
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      city: form.city.trim(),
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Nume" autoComplete="family-name" required maxLength={60} value={form.lastName} onChange={(e) => set('lastName')(e.target.value)} />
        <TextField label="Prenume" autoComplete="given-name" required maxLength={60} value={form.firstName} onChange={(e) => set('firstName')(e.target.value)} />
      </div>
      <TextField label="Email" type="email" autoComplete="email" required value={form.email} onChange={(e) => set('email')(e.target.value)} />
      <CityField value={form.city} onChange={set('city')} />
      <TextField
        label="Parolă"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
        hint="Minimum 8 caractere, cu literă mare, literă mică, cifră și simbol."
        value={form.password}
        onChange={(e) => set('password')(e.target.value)}
      />
      <Errors show={register.isError} messages={errorMessages(register.error, 'Nu am putut crea contul. Încearcă din nou.')} />
      <Submit busy={register.isPending}>Creează contul</Submit>
      <p className="text-xs text-(--text-muted)">
        Folosim aceste date doar ca să-ți arătăm rapoartele tale. Nu le afișăm public.
      </p>
    </form>
  )
}

export function Errors({ show, messages }: { show: boolean; messages: string[] }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.ul
          role="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="overflow-hidden text-sm text-red-700 dark:text-red-300"
        >
          {messages.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </motion.ul>
      )}
    </AnimatePresence>
  )
}

export function Submit({ busy, disabled = false, children }: { busy: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <motion.button
      type="submit"
      disabled={busy || disabled}
      whileTap={{ scale: 0.97 }}
      whileHover={busy || disabled ? undefined : { scale: 1.01 }}
      className="group flex h-12 w-full items-center justify-center gap-2 rounded-full bg-(--accent) font-bold text-(--accent-contrast) shadow-[0_4px_12px_-6px_color-mix(in_srgb,var(--accent)_55%,transparent)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
    >
      {busy ? 'Se trimite…' : children}
      {!busy && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />}
    </motion.button>
  )
}
