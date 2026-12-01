import { motion } from 'motion/react'
import { Clock3, ImageOff, WifiOff } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import { BOUNCY } from '@/lib/motion'

/*
  Ecranele care înlocuiesc formularul după apăsarea pe „Trimite”:
  - CheckingView: cât timp backend-ul + detectorul YOLO analizează poza;
  - OutcomeView: rezultatul incert (moderator), respins sau eroarea de rețea.
  Rezultatul „aprobat” nu are ecran: panoul se închide și markerul zboară pe hartă.
*/

/** Poza cu o linie de scanare care trece lent peste ea, ca un detector care o analizează. */
export function CheckingView({ photoUrl, photoRef }: { photoUrl: string; photoRef: Ref<HTMLDivElement> }) {
  return (
    <div className="flex flex-1 flex-col px-5 pb-6" aria-live="polite" aria-busy>
      <div ref={photoRef} className="relative h-64 overflow-hidden rounded-2xl bg-(--field)">
        <img src={photoUrl} alt="" className="size-full object-cover" />
        {/* Voal ușor, ca linia de scanare să se vadă pe orice poză */}
        <div className="absolute inset-0 bg-slate-950/20" aria-hidden />
        {/* Linia de scanare: animăm doar transform (y), deci rămâne fluidă */}
        <motion.div
          aria-hidden
          className="absolute inset-x-0 top-0 h-16"
          style={{
            background:
              'linear-gradient(to bottom, transparent, color-mix(in srgb, var(--accent) 45%, transparent) 85%, #fff 100%)',
          }}
          initial={{ y: '-100%' }}
          animate={{ y: '400%' }}
          transition={{ duration: 2.2, ease: 'easeInOut', repeat: Infinity, repeatType: 'reverse' }}
        />
        <Corners />
      </div>
      <p className="mt-5 text-lg font-bold tracking-tight">Se verifică poza…</p>
      <p className="mt-1 text-sm text-(--text-muted)">Detectorul caută groapa în imagine. Durează câteva secunde.</p>
    </div>
  )
}

/** Colțuri de „vizor”, discrete, peste poză. */
function Corners() {
  const c = 'absolute size-6 border-white/85'
  return (
    <div aria-hidden className="absolute inset-3">
      <span className={`${c} top-0 left-0 rounded-tl-lg border-t-2 border-l-2`} />
      <span className={`${c} top-0 right-0 rounded-tr-lg border-t-2 border-r-2`} />
      <span className={`${c} bottom-0 left-0 rounded-bl-lg border-b-2 border-l-2`} />
      <span className={`${c} right-0 bottom-0 rounded-br-lg border-r-2 border-b-2`} />
    </div>
  )
}

type Outcome = 'moderator' | 'respins' | 'eroare'

const OUTCOMES: Record<Outcome, { icon: ReactNode; title: string; text: string; tint: string }> = {
  moderator: {
    icon: <Clock3 className="size-7" aria-hidden />,
    title: 'Trimis la un moderator',
    text: 'Detectorul nu e sigur de această poză, așa că un om o va verifica. Până atunci, raportul apare pe hartă „În verificare”.',
    tint: 'bg-[#F0E442]/30 text-[#5e5600] dark:text-[#F0E442]',
  },
  respins: {
    icon: <ImageOff className="size-7" aria-hidden />,
    title: 'Nu am putut identifica o groapă',
    text: 'Încearcă o poză mai clară, de aproape.',
    tint: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  },
  eroare: {
    icon: <WifiOff className="size-7" aria-hidden />,
    title: 'Nu am putut trimite raportul',
    text: 'Verifică conexiunea la internet și încearcă din nou. Datele completate nu s-au pierdut.',
    tint: 'bg-red-500/12 text-red-700 dark:text-red-300',
  },
}

interface Action {
  label: string
  onClick: () => void
}

export function OutcomeView({ outcome, primary, secondary }: { outcome: Outcome; primary: Action; secondary?: Action }) {
  const o = OUTCOMES[outcome]
  return (
    <div className="flex flex-1 flex-col px-5 pb-5" role="status">
      <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ ...BOUNCY, delay: 0.05 }}
          className={`grid size-16 place-items-center rounded-full ${o.tint}`}
        >
          {o.icon}
        </motion.div>
        <h3 className="mt-5 text-lg font-bold tracking-tight">{o.title}</h3>
        <p className="mt-2 max-w-72 text-sm text-(--text-muted)">{o.text}</p>
      </div>
      <div className="space-y-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={primary.onClick}
          className="h-12 w-full rounded-full bg-(--accent) font-bold text-(--accent-contrast)"
        >
          {primary.label}
        </motion.button>
        {secondary && (
          <button
            type="button"
            onClick={secondary.onClick}
            className="h-12 w-full rounded-full font-semibold transition-colors hover:bg-(--hover-wash)"
          >
            {secondary.label}
          </button>
        )}
      </div>
    </div>
  )
}
