import { AnimatePresence, motion } from 'motion/react'
import { ImagePlus, LoaderCircle, RefreshCw, Trash2 } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { PhotoError, preparePhoto, type PreparedPhoto } from '@/lib/image'

interface Props {
  photo: PreparedPhoto | null
  onChange: (photo: PreparedPhoto | null) => void
}

/**
 * Alegerea pozei din galerie / din calculator (fără `capture`, deci nu deschide camera).
 * Pe desktop acceptă și drag & drop.
 */
export function PhotoPicker({ photo, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)

  async function handleFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      onChange(await preparePhoto(file))
    } catch (e) {
      setError(e instanceof PhotoError ? e.message : 'Nu am putut încărca poza. Încearcă alta.')
    } finally {
      setBusy(false)
      // Golim input-ul, ca alegerea aceluiași fișier din nou să declanșeze iar onChange.
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    handleFile(e.dataTransfer.files[0])
  }

  const pick = () => inputRef.current?.click()

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <AnimatePresence mode="wait" initial={false}>
        {photo ? (
          <motion.figure
            key={photo.previewUrl}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="relative overflow-hidden rounded-2xl bg-(--field)"
          >
            <img src={photo.previewUrl} alt="Poza aleasă pentru raport" className="max-h-64 w-full object-cover" />
            <figcaption className="absolute right-2 bottom-2 flex gap-2">
              <button
                type="button"
                onClick={pick}
                className="glass flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold"
              >
                <RefreshCw className="size-4" aria-hidden /> Schimbă
              </button>
              <button
                type="button"
                onClick={() => onChange(null)}
                aria-label="Șterge poza"
                className="glass grid size-11 place-items-center rounded-full"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </figcaption>
          </motion.figure>
        ) : (
          <motion.button
            key="empty"
            type="button"
            onClick={pick}
            disabled={busy}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            whileTap={{ scale: 0.98 }}
            aria-describedby={error ? 'photo-error' : undefined}
            className={`flex h-40 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed bg-(--field) text-sm transition-colors ${
              dragOver ? 'border-(--accent) text-(--text)' : 'border-current/25 text-(--text-muted)'
            }`}
          >
            {busy ? (
              <>
                <LoaderCircle className="size-6 animate-spin motion-reduce:animate-none" aria-hidden />
                Se pregătește poza…
              </>
            ) : (
              <>
                <ImagePlus className="size-7 text-(--accent-text)" aria-hidden />
                <span className="font-semibold text-(--text)">Alege o poză</span>
                <span className="text-xs">sau trage-o aici · JPG, PNG, WebP</span>
              </>
            )}
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {error && (
          <motion.p
            id="photo-error"
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-2 text-sm text-red-700 dark:text-red-300"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}
