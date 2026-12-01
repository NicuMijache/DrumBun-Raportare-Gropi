import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Check, ImageIcon, LoaderCircle, MapPin, PenLine, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { usePlaceName } from '@/api/geocode'
import { distanceMeters, formatCoords, formatDistance, type LatLng } from '@/lib/geo'
import type { PreparedPhoto } from '@/lib/image'
import type { Report } from '@/api/types'
import { DuplicateCard } from './DuplicateCard'
import { PhotoPicker } from './PhotoPicker'

const MAX_DESCRIPTION = 500
/** Peste această distanță între GPS-ul pozei și pin, afișăm o atenționare (nu blocăm). */
const EXIF_WARN_METERS = 100

export type Step = 1 | 2 | 3
const TOTAL = 3

interface Props {
  step: Step
  onStepChange: (s: Step) => void
  pin: LatLng
  onMovePin: (p: LatLng) => void
  photo: PreparedPhoto | null
  onPhotoChange: (p: PreparedPhoto | null) => void
  description: string
  onDescriptionChange: (d: string) => void
  onSubmit: () => void
  /** A confirmat o groapă deja raportată în loc să creeze una nouă. */
  onConfirmedExisting: (r: Report) => void
}

const enter = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { type: 'spring', stiffness: 260, damping: 30 },
} as const

/**
 * Formularul de raportare, pas cu pas: 1. locul gropii → 2. poza → 3. descrierea.
 * Pașii terminați rămân vizibili ca rezumat estompat (click pe ei = te întorci să-i modifici),
 * pasul curent e deschis, iar următorii apar abia când îi deblochezi. „Trimite” există doar
 * la ultimul pas, deci nu se poate trimite un raport incomplet.
 * Starea (pasul, poza, descrierea) e ținută de ReportPanel, ca să supraviețuiască trimiterii.
 */
export function ReportForm(props: Props) {
  const { step, onStepChange, pin, onMovePin, photo, onPhotoChange, description, onDescriptionChange, onSubmit, onConfirmedExisting } = props
  // Gropile apropiate pentru care utilizatorul a spus „Nu, e alta”.
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const descId = useId()
  const { place, loading } = usePlaceName(pin)
  const exifDistance = photo?.exifGps ? distanceMeters(photo.exifGps, pin) : null
  const activeRef = useRef<HTMLHeadingElement>(null)

  // La fiecare pas nou mutăm focusul pe titlul lui (pentru tastatură / cititoare de ecran).
  useEffect(() => {
    activeRef.current?.focus()
  }, [step])

  const placeLabel = loading ? 'Se caută strada…' : (place?.street ?? 'Fără nume de stradă aici')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (step === 3 && photo) onSubmit()
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <Progress step={step} />

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pt-1 pb-5">
        {/* ---------- Pasul 1: locul gropii ---------- */}
        {step > 1 ? (
          <DoneRow icon={<MapPin className="size-4" />} title="Locul gropii" onEdit={() => onStepChange(1)}>
            {place?.street ?? formatCoords(pin)}
          </DoneRow>
        ) : (
          <motion.section key="s1" {...enter} className="space-y-4">
            <StepTitle n={1} ref={activeRef}>
              Locul gropii
            </StepTitle>
            <div className="rounded-3xl border border-(--field-border) bg-(--field) p-4" aria-live="polite">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-(--accent) text-(--accent-contrast)">
                  {loading ? (
                    <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : (
                    <MapPin className="size-5" aria-hidden />
                  )}
                </span>
                <div className="min-w-0">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.p
                      key={placeLabel}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className={`text-lg leading-tight font-bold tracking-tight ${loading ? 'text-(--text-muted)' : ''}`}
                    >
                      {placeLabel}
                    </motion.p>
                  </AnimatePresence>
                  {place?.area && !loading && <p className="text-sm text-(--text-muted)">{place.area}</p>}
                  <p className="mt-1 text-xs tabular-nums text-(--text-muted)">{formatCoords(pin)}</p>
                </div>
              </div>
            </div>
            <p className="text-sm text-(--text-muted)">Trage pinul sau dă click pe hartă, exact pe groapă.</p>
            <DuplicateCard
              pin={pin}
              dismissed={dismissed}
              onDismiss={(id) => setDismissed((d) => new Set(d).add(id))}
              onConfirmed={onConfirmedExisting}
            />
            <NextButton onClick={() => onStepChange(2)}>Confirm locul</NextButton>
          </motion.section>
        )}

        {/* ---------- Pasul 2: poza ---------- */}
        {step > 2 && photo ? (
          <DoneRow
            icon={<ImageIcon className="size-4" />}
            title="Poza"
            onEdit={() => onStepChange(2)}
            thumb={photo.previewUrl}
          >
            Poză adăugată
          </DoneRow>
        ) : (
          step === 2 && (
            <motion.section key="s2" {...enter} className="space-y-4">
              <StepTitle n={2} ref={activeRef}>
                Poza
              </StepTitle>
              <PhotoPicker photo={photo} onChange={onPhotoChange} />
              <AnimatePresence>
                {photo?.exifGps && exifDistance !== null && exifDistance > EXIF_WARN_METERS && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div role="status" className="flex gap-3 rounded-3xl bg-amber-500/12 p-4 text-sm">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
                      <div>
                        <p>
                          Poza pare făcută la aproximativ {formatDistance(exifDistance)} de pin. Verifică dacă pinul e
                          pe locul potrivit.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            onMovePin(photo.exifGps!)
                            onStepChange(1)
                          }}
                          className="mt-1 min-h-11 font-semibold text-(--accent-text) underline-offset-2 hover:underline"
                        >
                          Mută pinul unde a fost făcută poza
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <NextButton onClick={() => onStepChange(3)} disabled={!photo} hint="Alege o poză ca să continui.">
                Continuă
              </NextButton>
            </motion.section>
          )
        )}

        {/* ---------- Pasul 3: descrierea + trimiterea ---------- */}
        {step === 3 && (
          <motion.section key="s3" {...enter} className="space-y-4">
            <StepTitle n={3} ref={activeRef}>
              Descriere <span className="font-semibold text-(--text-muted)">(opțional)</span>
            </StepTitle>
            <label htmlFor={descId} className="sr-only">
              Descriere
            </label>
            <div>
              <textarea
                id={descId}
                value={description}
                onChange={(e) => onDescriptionChange(e.target.value)}
                maxLength={MAX_DESCRIPTION}
                rows={4}
                placeholder="Ex.: groapă adâncă pe banda din dreapta, lângă stație."
                aria-describedby={`${descId}-count`}
                className="w-full resize-none rounded-3xl border border-(--field-border) bg-(--field) px-5 py-3 text-[15px] placeholder:text-(--text-muted) focus:border-(--accent) focus:outline-none"
              />
              <p id={`${descId}-count`} className="mt-1 pr-2 text-right text-xs tabular-nums text-(--text-muted)">
                {description.length} / {MAX_DESCRIPTION}
              </p>
            </div>
            <motion.button
              type="submit"
              whileTap={{ scale: 0.97 }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-(--accent) font-bold text-(--accent-contrast) shadow-[0_4px_12px_-6px_color-mix(in_srgb,var(--accent)_55%,transparent)]"
            >
              Trimite raportul <ArrowRight className="size-4" aria-hidden />
            </motion.button>
          </motion.section>
        )}
      </div>
    </form>
  )
}

/** Bara de progres: trei segmente + „Pasul 2 din 3”. */
function Progress({ step }: { step: Step }) {
  return (
    <div className="px-5 pb-4" aria-label={`Pasul ${step} din ${TOTAL}`}>
      <div className="flex gap-1.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-(--field-border)">
            <motion.span
              className="block h-full rounded-full bg-(--accent)"
              initial={false}
              animate={{ scaleX: i <= step ? 1 : 0 }}
              transition={{ type: 'spring', stiffness: 200, damping: 28 }}
              style={{ originX: 0 }}
            />
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs font-semibold text-(--text-muted)">
        Pasul {step} din {TOTAL}
      </p>
    </div>
  )
}

function StepTitle({ n, children, ref }: { n: number; children: ReactNode; ref: React.Ref<HTMLHeadingElement> }) {
  return (
    <h3 ref={ref} tabIndex={-1} className="flex items-center gap-2.5 text-xl font-bold tracking-tight outline-none">
      <span className="grid size-7 place-items-center rounded-full border border-(--accent) text-sm text-(--accent-text)">
        {n}
      </span>
      {children}
    </h3>
  )
}

/** Un pas terminat: rezumat estompat, cu bifă; click = te întorci la pasul acela. */
function DoneRow({
  icon,
  title,
  thumb,
  onEdit,
  children,
}: {
  icon: ReactNode
  title: string
  thumb?: string
  onEdit: () => void
  children: ReactNode
}) {
  return (
    <motion.button
      type="button"
      layout
      onClick={onEdit}
      initial={{ opacity: 0 }}
      animate={{ opacity: 0.55 }}
      whileHover={{ opacity: 1 }}
      whileFocus={{ opacity: 1 }}
      aria-label={`${title}: ${typeof children === 'string' ? children : ''}. Modifică`}
      className="flex w-full items-center gap-3 rounded-3xl border border-(--field-border) bg-(--field) p-3 text-left"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-(--accent) text-(--accent-contrast)">
        <Check className="size-4" strokeWidth={3} aria-hidden />
      </span>
      {thumb && <img src={thumb} alt="" className="size-10 shrink-0 rounded-xl object-cover" />}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-(--text-muted)">
          <span aria-hidden>{icon}</span>
          {title}
        </span>
        <span className="block truncate text-sm font-bold">{children}</span>
      </span>
      <PenLine className="size-4 shrink-0 text-(--text-muted)" aria-hidden />
    </motion.button>
  )
}

function NextButton({
  onClick,
  disabled = false,
  hint,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  hint?: string
  children: ReactNode
}) {
  return (
    <div>
      <motion.button
        type="button"
        onClick={onClick}
        disabled={disabled}
        whileTap={disabled ? undefined : { scale: 0.97 }}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-(--text) font-bold text-(--bg) transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
      >
        {children} <ArrowRight className="size-4" aria-hidden />
      </motion.button>
      {disabled && hint && <p className="mt-2 text-center text-xs text-(--text-muted)">{hint}</p>}
    </div>
  )
}
