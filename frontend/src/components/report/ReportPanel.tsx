import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useCreateReport } from '@/api/queries'
import type { Report } from '@/api/types'
import { IconButton } from '@/components/IconButton'
import { PANEL_CLASS, PANEL_WIDTH } from '@/components/panel'
import type { LatLng } from '@/lib/geo'
import type { PreparedPhoto } from '@/lib/image'
import { ReportForm, type Step } from './ReportForm'
import { CheckingView, OutcomeView } from './SubmissionViews'

interface Props {
  pin: LatLng
  onMovePin: (p: LatLng) => void
  onClose: () => void
  /** Raport aprobat automat: App închide panoul și „zboară” markerul de la poză la pin. */
  onApproved: (report: Report, from: DOMRect | null) => void
  /** A confirmat o groapă deja raportată (scurtătura „E aceeași?”), fără raport nou. */
  onConfirmedExisting: (report: Report) => void
  /** Pinul se poate muta doar la pasul 1 („Locul gropii”); după aceea îl blocăm pe hartă. */
  onPinLockChange: (locked: boolean) => void
}

const spring = { type: 'spring', stiffness: 320, damping: 34 } as const
const swap = {
  initial: { opacity: 0, x: 24 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -24 },
  transition: spring,
}

/**
 * Panoul lateral de raportare. Etapele vin direct din starea mutației TanStack Query:
 * idle → formular, pending → „Se verifică poza…”, success / error → rezultat.
 */
export function ReportPanel({ pin, onMovePin, onClose, onApproved, onConfirmedExisting, onPinLockChange }: Props) {
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null)
  const [description, setDescription] = useState('')
  const [formStep, setFormStep] = useState<Step>(1)
  const create = useCreateReport()
  const titleId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const photoRef = useRef<HTMLDivElement>(null)

  // Focus pe titlu la deschidere (pentru tastatură / cititoare de ecran), Esc închide.
  useEffect(() => {
    headingRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Eliberăm memoria ocupată de previzualizare când poza se schimbă sau panoul se închide.
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.previewUrl)
    },
    [photo],
  )

  function submit() {
    if (!photo) return
    create.mutate(
      { photo: photo.blob, lat: pin.lat, lng: pin.lng, description: description.trim() || undefined },
      {
        onSuccess: (report) => {
          // „verificat” = aprobat automat de backend (scor mare al detectorului).
          if (report.status === 'verificat') onApproved(report, photoRef.current?.getBoundingClientRect() ?? null)
        },
      },
    )
  }

  const tryAnotherPhoto = () => {
    create.reset()
    setPhoto(null)
    setFormStep(2) // înapoi direct la pasul pozei
  }

  let step: 'form' | 'checking' | 'moderator' | 'respins' | 'eroare'
  if (create.isPending || (create.isSuccess && create.data.status === 'verificat')) step = 'checking'
  else if (create.isError) step = 'eroare'
  else if (create.isSuccess) step = create.data.status === 'respins' ? 'respins' : 'moderator'
  else step = 'form'

  // Pinul e liber doar cât timp alegi locul; în rest (poză, descriere, trimitere) e fixat.
  const pinLocked = step !== 'form' || formStep !== 1
  useEffect(() => {
    onPinLockChange(pinLocked)
  }, [pinLocked, onPinLockChange])
  useEffect(() => () => onPinLockChange(false), [onPinLockChange])

  return (
    <motion.aside
      aria-labelledby={titleId}
      initial={{ x: -PANEL_WIDTH - 32, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -PANEL_WIDTH - 32, opacity: 0 }}
      transition={spring}
      className={PANEL_CLASS}
    >
      <header className="flex items-start justify-between gap-2 p-5 pb-3">
        <div>
          <h2 ref={headingRef} id={titleId} tabIndex={-1} className="text-xl font-bold tracking-tight outline-none">
            Raportează o groapă
          </h2>

        </div>
        <IconButton label="Închide" onClick={onClose} className="-mt-1 -mr-2">
          <X className="size-5" aria-hidden />
        </IconButton>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} {...swap} className="flex min-h-0 flex-1 flex-col">
          {step === 'form' && (
            <ReportForm
              step={formStep}
              onStepChange={setFormStep}
              pin={pin}
              onMovePin={onMovePin}
              photo={photo}
              onPhotoChange={setPhoto}
              description={description}
              onDescriptionChange={setDescription}
              onSubmit={submit}
              onConfirmedExisting={onConfirmedExisting}
            />
          )}
          {step === 'checking' && photo && <CheckingView photoUrl={photo.previewUrl} photoRef={photoRef} />}
          {step === 'moderator' && <OutcomeView outcome="moderator" primary={{ label: 'Gata', onClick: onClose }} />}
          {step === 'respins' && (
            <OutcomeView
              outcome="respins"
              primary={{ label: 'Alege altă poză', onClick: tryAnotherPhoto }}
              secondary={{ label: 'Renunță', onClick: onClose }}
            />
          )}
          {step === 'eroare' && (
            <OutcomeView
              outcome="eroare"
              primary={{ label: 'Încearcă din nou', onClick: submit }}
              secondary={{ label: 'Înapoi la formular', onClick: () => create.reset() }}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </motion.aside>
  )
}
