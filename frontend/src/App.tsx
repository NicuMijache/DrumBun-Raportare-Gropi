import { AnimatePresence, motion } from 'motion/react'
import { LocateFixed, Minus, Moon, Plus, Sun, UserRound } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMe, useReportsInBBox } from '@/api/queries'
import { isProfileComplete, type BBox, type Report, type ReportStatus } from '@/api/types'
import { AccountPanel } from '@/components/account/AccountPanel'
import { AuthDialog } from '@/components/account/AuthDialog'
import { ProfileDialog } from '@/components/account/ProfileDialog'
import { FlyingMarker, type Flight } from '@/components/FlyingMarker'
import { IconButton } from '@/components/IconButton'
import { Notice } from '@/components/Notice'
import { NearbyCard } from '@/components/NearbyCard'
import { StatusFilter } from '@/components/StatusFilter'
import { panelInset } from '@/components/panel'
import { ReportDetail } from '@/components/report/ReportDetail'
import { ReportPanel } from '@/components/report/ReportPanel'
import { useTheme } from '@/hooks/useTheme'
import { bboxAround, bboxCenter, inBBox, unionBBox, type LatLng } from '@/lib/geo'
import { MAP_STATUSES } from '@/lib/status'
import { EdgeIndicators, RADIUS_M } from '@/map/EdgeIndicators'
import { CRAIOVA } from '@/lib/config'
import type { MapViewHandle, SelectedReport } from '@/map/MapView'
import { useGeolocation } from '@/map/useGeolocation'

// MapLibre e ~1 MB: îl încărcăm într-un fișier separat, în paralel cu restul interfeței.
// Butoanele și panourile apar imediat; harta se desenează când îi sosește codul.
const MapView = lazy(() => import('@/map/MapView').then((m) => ({ default: m.MapView })))

const EMPTY: never[] = []
const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
const THANKS = 'Mulțumim! Groapa a fost confirmată și apare acum pe hartă.'

export default function App() {
  const { theme, toggle } = useTheme()
  const { state: geo, locate } = useGeolocation()
  const mapRef = useRef<MapViewHandle>(null)
  /** Zona vizibilă a hărții (actualizată la finalul fiecărei mișcări). */
  const [view, setView] = useState<BBox | null>(null)
  const [moving, setMoving] = useState(false)
  /** Statusurile afișate pe hartă (filtrul din stânga jos). */
  const [statusFilter, setStatusFilter] = useState<Set<ReportStatus>>(() => new Set(MAP_STATUSES))
  const [noticeClosed, setNoticeClosed] = useState(false)
  /** Pinul raportului în lucru. null = nu raportăm (panoul e închis). */
  const [pin, setPin] = useState<LatLng | null>(null)
  /** Pinul e blocat după ce utilizatorul a confirmat locul (pașii 2–3 ai raportării). */
  const [pinLocked, setPinLocked] = useState(false)
  const [selected, setSelected] = useState<SelectedReport | null>(null)
  const [flight, setFlight] = useState<Flight | null>(null)
  /** Mesaj scurt care dispare singur (mulțumire după raport, bun venit după logare). */
  const [toast, setToast] = useState<string | null>(null)
  /** Panoul lateral „Contul meu” (doar pentru utilizatori logați). */
  const [accountOpen, setAccountOpen] = useState(false)
  /** Fereastra „Profilul meu” (peste panoul de cont). */
  const [profileOpen, setProfileOpen] = useState(false)
  const me = useMe()
  const user = me.data ?? null
  const canReport = user !== null && isProfileComplete(user)
  /** Harta e accesibilă doar după logare (și cu profilul complet). Până atunci vedem doar fereastra de logare. */
  const locked = !canReport
  const reporting = pin !== null
  const panelOpen = reporting || selected !== null || (accountOpen && canReport)
  // Cerem rapoartele din zona vizibilă PLUS un cerc de 2 km în jurul centrului,
  // ca să știm și de gropile din apropiere care nu încap pe ecran (indicatorii de pe margine).
  const center = useMemo(() => (view ? bboxCenter(view) : null), [view])
  const fetchBBox = useMemo(
    () => (view && center ? unionBBox(view, bboxAround(center, RADIUS_M)) : null),
    [view, center],
  )
  // Nelogat → nu cerem date (și backend-ul le refuză cu 401).
  const reports = useReportsInBBox(canReport ? fetchBBox : null)
  const allFeatures = reports.data?.features ?? EMPTY
  const features = useMemo(
    () => allFeatures.filter((f) => statusFilter.has(f.properties.status)),
    [allFeatures, statusFilter],
  )
  // Numărătorile din filtru: doar ce e în zona vizibilă, indiferent de filtru.
  const counts = useMemo(() => {
    const c: Partial<Record<ReportStatus, number>> = {}
    if (!view) return c
    for (const f of allFeatures) {
      const [lng, lat] = f.geometry.coordinates
      if (inBBox({ lat, lng }, view)) c[f.properties.status] = (c[f.properties.status] ?? 0) + 1
    }
    return c
  }, [allFeatures, view])

  const onBoundsChange = useCallback((b: BBox) => {
    setView(b)
    setMoving(false)
  }, [])
  const onMoveStart = useCallback(() => setMoving(true), [])

  // Când primim locația (prima dată sau din butonul „Locația mea”), zburăm lin acolo.
  const userCoords = geo.status === 'ok' ? geo.coords : null
  useEffect(() => {
    if (userCoords) mapRef.current?.flyTo(userCoords)
  }, [userCoords])

  const goToMyLocation = () => {
    if (userCoords) {
      mapRef.current?.flyTo(userCoords)
    } else {
      setNoticeClosed(false) // dacă tot nu merge, mesajul trebuie să reapară
      locate()
    }
  }

  function startReport() {
    setAccountOpen(false)
    // Pinul pornește din locația utilizatorului, dacă o avem, altfel din centrul hărții.
    const start = userCoords ? { lat: userCoords.latitude, lng: userCoords.longitude } : (mapRef.current?.getCenter() ?? { lat: CRAIOVA.latitude, lng: CRAIOVA.longitude })
    setSelected(null)
    setToast(null)
    // Pe desktop, panoul acoperă stânga: centrăm pinul în zona rămasă liberă.
    movePinAndShow(start)
  }

  // Folosit de butonul „Mută pinul unde a fost făcută poza”: punctul poate fi în afara ecranului.
  const movePinAndShow = (p: LatLng) => {
    setPin(p)
    mapRef.current?.showPoint(p, panelInset())
  }

  const closeReport = useCallback(() => {
    setPin(null)
    mapRef.current?.clearInset()
  }, [])

  // Aprobare automată: închidem panoul și „zburăm” un marker de la poză la locul gropii.
  // Spațiul rezervat panoului îl anulăm abia după zbor, ca ținta să nu se miște în timpul lui.
  const onApproved = useCallback((report: Report, from: DOMRect | null) => {
    const to = mapRef.current?.project(report)
    setPin(null)
    if (from && to) {
      setFlight({ from: { x: from.x + from.width / 2, y: from.y + from.height / 2 }, to, status: report.status })
    } else {
      mapRef.current?.clearInset()
      setToast(THANKS)
    }
  }, [])

  // Scurtătura „E aceeași groapă?”: în loc de un raport nou, a confirmat unul existent.
  // Închidem raportarea și deschidem detaliul gropii confirmate.
  const onConfirmedExisting = (r: Report) => {
    setPin(null)
    setSelected(r)
    mapRef.current?.showPoint(r, panelInset())
    setToast('Mulțumim! Ai confirmat groapa existentă, fără să mai fie nevoie de un raport nou.')
  }

  const onFlightDone = () => {
    setFlight(null)
    mapRef.current?.clearInset()
    setToast(THANKS)
  }

  // Mesajul scurt dispare singur după câteva secunde.
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(t)
  }, [toast])

  const closeDetail = useCallback(() => {
    setSelected(null)
    mapRef.current?.clearInset()
  }, [])

  const closeAccount = useCallback(() => setAccountOpen(false), [])
  const closeProfile = useCallback(() => setProfileOpen(false), [])

  // Butonul de cont: deschide panoul „Contul meu”.
  function openAccount() {
    if (reporting) closeReport()
    setSelected(null)
    setAccountOpen(true)
  }

  // Click pe un marker: panoul de detaliu alunecă din stânga; harta se mută doar dacă
  // markerul ar ajunge sub panou.
  function selectReport(r: SelectedReport) {
    setAccountOpen(false)
    setSelected(r)
    mapRef.current?.reveal(r, panelInset())
  }

  // Din cardul „În jurul tău”: deschidem detaliul și aducem groapa lângă panou.
  function openNearby(r: SelectedReport) {
    selectReport(r)
    mapRef.current?.showPoint(r, panelInset())
  }

  // Din „Rapoartele mele”: deschidem detaliul și centrăm harta pe raport, lângă panou.
  function openOwnReport(r: Report) {
    selectReport(r)
    mapRef.current?.showPoint(r, panelInset())
  }

  // Reacționăm la schimbarea stării de sesiune: la deconectare închidem tot ce ținea de ea,
  // iar după o logare făcută acum (nu la reîncărcarea paginii) spunem „Bine ai venit”.
  // Ajustăm starea în timpul randării, nu într-un efect, cum recomandă React pentru
  // stări care depind de altele (evităm o randare în plus).
  const session = me.isPending ? 'pending' : locked ? 'locked' : 'open'
  const [prevSession, setPrevSession] = useState(session)
  if (prevSession !== session) {
    setPrevSession(session)
    if (session === 'locked') {
      setPin(null)
      setSelected(null)
      setAccountOpen(false)
      setProfileOpen(false)
    } else if (session === 'open' && prevSession === 'locked' && user?.firstName) {
      setToast(`Bine ai venit, ${user.firstName}!`)
    }
  }

  return (
    <main className="relative h-full overflow-hidden" aria-label="Harta gropilor raportate">
      {/* Cât timp nu e nimeni logat, harta e doar fundal: inertă (fără tastatură / click)
          și ascunsă cititoarelor de ecran. */}
      <div className="absolute inset-0" inert={locked} aria-hidden={locked || undefined}>
      <Suspense fallback={null}>
        <MapView
          ref={mapRef}
          theme={theme}
          features={features}
          userCoords={userCoords}
          onBoundsChange={onBoundsChange}
          onMoveStart={onMoveStart}
          pin={pin}
          onPinChange={setPin}
          pinLocked={pinLocked}
          // Click pe lângă (pe hartă) închide detaliul raportului deschis.
          onEmptyClick={selected ? closeDetail : undefined}
          selectedId={selected?.id ?? null}
          onSelectReport={selectReport}
        />
      </Suspense>
      </div>

      {!locked && (
      <>

      {view && center && (
        <EdgeIndicators
          features={features}
          center={center}
          view={view}
          project={(p) => mapRef.current?.project(p) ?? { x: 0, y: 0 }}
          leftInset={panelOpen ? panelInset() : 0}
          hidden={moving || profileOpen}
          onGo={(p) => mapRef.current?.panTo(p)}
        />
      )}

      <AnimatePresence>
        {/* Stânga sus: cele mai apropiate gropi (ascuns cât timp un panou lateral e deschis) */}
        {!panelOpen && center && (
          <motion.div key="nearby" data-edge-avoid {...fade} className="absolute top-4 left-4 max-md:hidden">
            <NearbyCard
              features={features}
              center={center}
              user={userCoords && { lat: userCoords.latitude, lng: userCoords.longitude }}
              radiusM={RADIUS_M}
              onOpen={openNearby}
            />
          </motion.div>
        )}

        {/* Stânga jos: filtrele (țin loc și de legendă) */}
        {!panelOpen && (
          <motion.div key="filters" data-edge-avoid {...fade} className="absolute bottom-28 left-4 md:bottom-4">
            <StatusFilter selected={statusFilter} onChange={setStatusFilter} counts={counts} />
          </motion.div>
        )}

        {/* Jos, centrat: butonul principal */}
        {!reporting && !flight && (
          <motion.button
            key="fab"
            data-edge-avoid
            type="button"
            onClick={startReport}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="absolute bottom-8 left-1/2 flex h-14 -translate-x-1/2 items-center gap-2 rounded-full bg-(--accent) px-7 text-base font-bold whitespace-nowrap text-(--accent-contrast) shadow-[0_4px_12px_-6px_color-mix(in_srgb,var(--accent)_55%,transparent)]"
          >
            <Plus className="size-5" strokeWidth={2.75} aria-hidden />
            Raportează o groapă
          </motion.button>
        )}

        {reporting && (
          <ReportPanel key="report" pin={pin} onMovePin={movePinAndShow} onClose={closeReport} onApproved={onApproved}
            onConfirmedExisting={onConfirmedExisting}
            onPinLockChange={setPinLocked}
          />
        )}
      </AnimatePresence>

      {/* Separat: cardul de detaliu are animația lui (shared layout din marker) */}
      <AnimatePresence>
        {selected && <ReportDetail key={selected.id} report={selected} onClose={closeDetail} />}
      </AnimatePresence>

      <AnimatePresence>
        {accountOpen && canReport && user && (
          <AccountPanel
            key="account"
            user={user}
            onClose={closeAccount}
            onOpenReport={openOwnReport}
            onEditProfile={() => setProfileOpen(true)}
          />
        )}
      </AnimatePresence>

      {flight && <FlyingMarker flight={flight} onDone={onFlightDone} />}

      {/* Sus, centrat: mesaje discrete (pe PC lăsăm loc cardului din stânga) */}
      <div className="pointer-events-none absolute inset-x-0 top-4 flex flex-col items-center gap-2 pr-20 pl-4 *:pointer-events-auto md:pr-36 md:pl-80">
        <AnimatePresence>
          {geo.status === 'error' && !noticeClosed && (
            <Notice key="geo" onClose={() => setNoticeClosed(true)}>
              {geo.reason === 'denied' ? 'Nu ai permis accesul la locație. ' : 'Nu am putut afla locația ta. '}
              Mută harta la locul gropii.
            </Notice>
          )}
          {reports.isError && (
            <Notice key="err">
              Nu am putut încărca rapoartele.{' '}
              <button className="font-semibold text-(--accent-text) underline" onClick={() => reports.refetch()}>
                Reîncearcă
              </button>
            </Notice>
          )}
          {toast && (
            <Notice key="toast" onClose={() => setToast(null)}>
              {toast}
            </Notice>
          )}
          {reports.isFetching && !reports.isError && <Notice key="loading">Se încarcă rapoartele…</Notice>}
        </AnimatePresence>
      </div>

      {/* Dreapta sus: contul și tema */}
      <nav data-edge-avoid aria-label="Cont și temă" className="glass absolute top-4 right-4 flex gap-1 rounded-full p-1">
        <IconButton label={theme === 'dark' ? 'Treci la tema luminoasă' : 'Treci la tema întunecată'} onClick={toggle}>
          {theme === 'dark' ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
        </IconButton>
        <IconButton label={user ? 'Contul meu' : 'Intră în cont'} onClick={openAccount} aria-haspopup="dialog">
          {user?.firstName ? (
            <span
              aria-hidden
              className="grid size-8 place-items-center rounded-full bg-(--accent) text-xs font-bold text-(--accent-contrast)"
            >
              {(user.firstName[0] + (user.lastName?.[0] ?? '')).toUpperCase()}
            </span>
          ) : (
            <UserRound className="size-5" aria-hidden />
          )}
        </IconButton>
      </nav>

      {/* Dreapta jos: locația mea și zoom (ca la Google Maps) */}
      <nav data-edge-avoid aria-label="Controale hartă" className="absolute right-4 bottom-10 flex flex-col items-center gap-2">
        <IconButton label="Locația mea" onClick={goToMyLocation} className="glass">
          <LocateFixed className="size-5" aria-hidden />
        </IconButton>
        <div className="glass flex flex-col rounded-full p-0.5">
          <IconButton label="Apropie" onClick={() => mapRef.current?.zoomIn()}>
            <Plus className="size-5" aria-hidden />
          </IconButton>
          <div className="mx-2.5 h-px bg-current opacity-15" aria-hidden />
          <IconButton label="Depărtează" onClick={() => mapRef.current?.zoomOut()}>
            <Minus className="size-5" aria-hidden />
          </IconButton>
        </div>
      </nav>


      </>
      )}

      {/* Ultimul în pagină: fereastra de logare (obligatorie) stă deasupra a tot */}
      <AnimatePresence>{locked && !me.isPending && <AuthDialog key="auth" />}</AnimatePresence>
      <AnimatePresence>
        {profileOpen && user && <ProfileDialog key="profile" user={user} onClose={closeProfile} />}
      </AnimatePresence>
    </main>
  )
}
