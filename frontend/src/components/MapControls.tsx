import { LocateFixed, Minus, Plus } from 'lucide-react'
import { useLiquidGlass } from '@/hooks/useLiquidGlass'
import { IconButton } from './IconButton'

interface Props {
  onLocate: () => void
  onZoomIn: () => void
  onZoomOut: () => void
}

/** Dreapta jos: „Locația mea” și zoom-ul (ca la Google Maps). */
export function MapControls({ onLocate, onZoomIn, onZoomOut }: Props) {
  const locateGlass = useLiquidGlass<HTMLButtonElement>()
  const zoomGlass = useLiquidGlass<HTMLDivElement>()
  return (
    <nav data-edge-avoid aria-label="Controale hartă" className="absolute right-4 bottom-10 flex flex-col items-center gap-2">
      <IconButton ref={locateGlass} label="Locația mea" onClick={onLocate} className="liquid">
        <LocateFixed className="size-5" aria-hidden />
      </IconButton>
      <div ref={zoomGlass} className="liquid flex flex-col rounded-full p-0.5">
        <IconButton label="Apropie" onClick={onZoomIn}>
          <Plus className="size-5" aria-hidden />
        </IconButton>
        <div className="mx-2.5 h-px bg-current opacity-15" aria-hidden />
        <IconButton label="Depărtează" onClick={onZoomOut}>
          <Minus className="size-5" aria-hidden />
        </IconButton>
      </div>
    </nav>
  )
}
