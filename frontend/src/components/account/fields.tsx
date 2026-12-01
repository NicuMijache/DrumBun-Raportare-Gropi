import { useId, type InputHTMLAttributes } from 'react'

/** Câmp de formular cu etichetă vizibilă și mesaj de eroare legat prin aria-describedby. */
export function TextField({
  label,
  error,
  hint,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  const id = useId()
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block pl-1 text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="h-12 w-full rounded-full border border-(--field-border) bg-(--field) px-5 text-[15px] transition-colors placeholder:text-(--text-muted) focus:border-(--accent) focus:outline-none aria-invalid:border-red-500"
        {...input}
      />
      {error ? (
        <p id={`${id}-err`} className="mt-1 pl-1 text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1 pl-1 text-xs text-(--text-muted)">
            {hint}
          </p>
        )
      )}
    </div>
  )
}

/** Câteva localități sugerate (lista e liberă; backend-ul validează doar lungimea). */
const CITY_SUGGESTIONS = [
  'Craiova', 'Băilești', 'Calafat', 'Filiași', 'Segarcea', 'Dăbuleni', 'Bechet',
  'București', 'Cluj-Napoca', 'Timișoara', 'Iași', 'Constanța', 'Brașov', 'Râmnicu Vâlcea',
  'Drobeta-Turnu Severin', 'Târgu Jiu', 'Slatina', 'Pitești',
]

export function CityField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const listId = useId()
  return (
    <>
      <TextField
        label="Localitatea de reședință"
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="address-level2"
        required
        maxLength={80}
        error={error}
      />
      <datalist id={listId}>
        {CITY_SUGGESTIONS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </>
  )
}
