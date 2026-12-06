import { AnimatePresence, motion } from 'motion/react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toFeatureCollection } from '@/api/shared'
import type { Report } from '@/api/types'
import { AccountPanel } from '@/components/account/AccountPanel'
import { AdminScreen } from '@/components/admin/AdminScreen'
import { AuthDialog } from '@/components/account/AuthDialog'
import { ProfileDialog } from '@/components/account/ProfileDialog'
import { FlyingMarker } from '@/components/FlyingMarker'
import { LoadingBar } from '@/components/LoadingBar'
import { MapControls } from '@/components/MapControls'
import { ModerationScreen } from '@/components/moderation/ModerationScreen'
import { NearbyCard } from '@/components/NearbyCard'
import { Notice } from '@/components/Notice'
import { PANEL_INSET } from '@/components/panel'
import { ReportButton } from '@/components/ReportButton'
import { ReportDetail } from '@/components/report/ReportDetail'
import { ReportPanel } from '@/components/report/ReportPanel'
import { StatusFilter } from '@/components/StatusFilter'
import { TopActions } from '@/components/TopActions'
import { useMapReports } from '@/hooks/useMapReports'
import { useReportFlow } from '@/hooks/useReportFlow'
import { ROUTES, useRoute } from '@/hooks/useRoute'
import { useSelection } from '@/hooks/useSelection'
import { useSession } from '@/hooks/useSession'
import { useTheme } from '@/hooks/useTheme'
import { useToast } from '@/hooks/useToast'
import { fadeInOut } from '@/lib/motion'
import { EdgeIndicators, RADIUS_M } from '@/map/EdgeIndicators'
import type { MapViewHandle, SelectedReport } from '@/map/MapView'
import { useGeolocation } from '@/map/useGeolocation'

// MapLibre e ~1 MB: îl încărcăm într-un fișier separat, în paralel cu restul interfeței.
// Butoanele și panourile apar imediat; harta se desenează când îi sosește codul.
const MapView = lazy(() => import('@/map/MapView').then((m) => ({ default: m.MapView })))

/*
  Ecranul principal (harta) și, pentru moderatori, dashboard-ul de moderare („/dashboard”);
  pentru administratori, panoul de administrare („/admin”).
  App doar leagă între ele bucățile de stare (fiecare într-un hook din `hooks/`) și așază
  componentele pe hartă. Regula pe care o impune aici: un singur panou lateral deschis odată
  (raportare, detaliu sau „Contul meu”).
*/
export default function App() {
  const { theme, toggle } = useTheme()
  const { state: geo, locate } = useGeolocation()
  const mapRef = useRef<MapViewHandle>(null)
  const toast = useToast()
  const selection = useSelection(mapRef)
  const report = useReportFlow(mapRef, toast.show)
  /** Panoul lateral „Contul meu” și fereastra „Profilul meu” (deschisă peste el). */
  const [accountOpen, setAccountOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [geoNoticeClosed, setGeoNoticeClosed] = useState(false)

  const { user, state: session } = useSession({
    // La deconectare închidem tot ce ținea de sesiune.
    onLocked: () => {
      report.dismiss()
      selection.clear()
      setAccountOpen(false)
      setProfileOpen(false)
    },
    onLoggedIn: (u) => toast.show(`Bine ai venit, ${u.firstName}!`),
  })
  /** Harta e accesibilă doar după logare (și cu profilul complet). Până atunci vedem doar fereastra de logare. */
  const locked = session !== 'open'
  const map = useMapReports(!locked)

  // Dashboard-ul e doar pentru moderatori, panoul de administrare doar pentru administratori;
  // oricine altcineva ajunge pe aceste adrese e trimis la hartă.
  const { path, navigate } = useRoute()
  const moderating = !locked && path === ROUTES.dashboard && user?.isModerator === true
  const administering = !locked && path === ROUTES.admin && user?.isAdmin === true
  useEffect(() => {
    if (session !== 'open') return
    if ((path === ROUTES.dashboard && !user?.isModerator) || (path === ROUTES.admin && !user?.isAdmin))
      navigate(ROUTES.map, { replace: true })
  }, [session, path, user, navigate])

  // Raportul deschis apare mereu pe hartă, chiar dacă nu e printre cele primite pentru zona vizibilă
  // (ex. raportul tău respins, pe care serverul nu îl trimite pe hartă celorlalți).
  const mapFeatures = useMemo(() => {
    const s = selection.selected
    if (!s || map.features.some((f) => f.properties.id === s.id)) return map.features
    return [...map.features, ...toFeatureCollection([s]).features]
  }, [map.features, selection.selected])

  const reporting = report.pin !== null
  const panelOpen = reporting || selection.selected !== null || accountOpen

  // Când primim locația (prima dată sau din butonul „Locația mea”), zburăm lin acolo. Cât nimeni nu e
  // logat, harta e scena 3D din spatele logării; zborul vine abia după logare (aterizarea, la tine).
  const userCoords = geo.status === 'ok' ? geo.coords : null
  const userPoint = userCoords && { lat: userCoords.latitude, lng: userCoords.longitude }
  useEffect(() => {
    if (userCoords && !locked) mapRef.current?.flyTo(userCoords)
  }, [userCoords, locked])

  function goToMyLocation() {
    if (userCoords) {
      mapRef.current?.flyTo(userCoords)
    } else {
      setGeoNoticeClosed(false) // dacă tot nu merge, mesajul trebuie să reapară
      locate()
    }
  }

  // ── Deschiderea panourilor (câte unul odată) ──

  function startReport() {
    setAccountOpen(false)
    selection.clear()
    toast.clear()
    report.start(userPoint)
  }

  // Click pe marker / „În jurul tău” / „Rapoartele mele”: panoul de detaliu în locul celorlalte.
  function openDetail(r: SelectedReport, center = false) {
    setAccountOpen(false)
    selection.select(r, { center })
  }

  function openAccount() {
    report.dismiss()
    selection.clear()
    mapRef.current?.clearInset()
    setAccountOpen(true)
  }

  // Scurtătura „E aceeași groapă?”: în loc de un raport nou, a confirmat unul existent.
  // Închidem raportarea și deschidem detaliul gropii confirmate.
  function onConfirmedExisting(r: Report) {
    report.dismiss()
    selection.select(r, { center: true })
    toast.show('Mulțumim! Ai confirmat groapa existentă, fără să mai fie nevoie de un raport nou.')
  }

  // „Dashboard” / „Admin”: închidem panourile hărții și trecem pe celălalt ecran.
  function openScreen(to: string) {
    report.dismiss()
    selection.clear()
    setAccountOpen(false)
    navigate(to)
  }

  const closeAccount = useCallback(() => setAccountOpen(false), [])
  const closeProfile = useCallback(() => setProfileOpen(false), [])

  if (moderating) {
    return <ModerationScreen theme={theme} onToggleTheme={toggle} onBack={() => navigate(ROUTES.map)} />
  }
  if (administering) {
    return <AdminScreen theme={theme} onToggleTheme={toggle} onBack={() => navigate(ROUTES.map)} meId={user.id} />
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
            features={mapFeatures}
            userCoords={userCoords}
            onBoundsChange={map.onBoundsChange}
            onMoveStart={map.onMoveStart}
            pin={report.pin}
            onPinChange={report.setPin}
            pinLocked={report.pinLocked}
            // Click pe lângă (pe hartă) închide detaliul raportului deschis.
            onEmptyClick={selection.selected ? selection.close : undefined}
            selectedId={selection.selected?.id ?? null}
            onSelectReport={(r) => openDetail(r)}
            // Înainte de logare: orașul în 3D, rotindu-se încet; la logare, camera aterizează.
            intro={session === 'locked'}
          />
        </Suspense>
      </div>

      {!locked && (
        <>
          {map.view && map.center && (
            <EdgeIndicators
              features={map.features}
              center={map.center}
              view={map.view}
              project={(p) => mapRef.current?.project(p) ?? { x: 0, y: 0 }}
              leftInset={panelOpen ? PANEL_INSET : 0}
              hidden={map.moving || profileOpen}
              onGo={(p) => mapRef.current?.panTo(p)}
            />
          )}

          <AnimatePresence>
            {/* Stânga sus: cele mai apropiate gropi (ascuns cât timp un panou lateral e deschis) */}
            {!panelOpen && map.center && (
              <motion.div key="nearby" data-edge-avoid {...fadeInOut} className="absolute top-4 left-4">
                <NearbyCard
                  features={map.features}
                  center={map.center}
                  user={userPoint}
                  radiusM={RADIUS_M}
                  onOpen={(r) => openDetail(r, true)}
                />
              </motion.div>
            )}

            {/* Stânga jos: filtrele (țin loc și de legendă) */}
            {!panelOpen && (
              <motion.div key="filters" data-edge-avoid {...fadeInOut} className="absolute bottom-4 left-4">
                <StatusFilter selected={map.statusFilter} onChange={map.setStatusFilter} counts={map.counts} />
              </motion.div>
            )}

            {/* Jos, centrat: butonul principal */}
            {!reporting && !report.flight && <ReportButton key="fab" onClick={startReport} />}

            {report.pin && (
              <ReportPanel
                key="report"
                pin={report.pin}
                onMovePin={report.movePin}
                onClose={report.close}
                onApproved={report.approved}
                onConfirmedExisting={onConfirmedExisting}
                onPinLockChange={report.setPinLocked}
              />
            )}
          </AnimatePresence>

          {/* Separat: la alt raport, panoul vechi iese și cel nou intră (key diferit) */}
          <AnimatePresence>
            {selection.selected && (
              <ReportDetail
                key={selection.selected.id}
                report={selection.selected}
                onClose={selection.close}
                onShowOnMap={(r) => selection.select(r, { center: true })}
              />
            )}
          </AnimatePresence>

          <AnimatePresence>
            {accountOpen && user && (
              <AccountPanel
                key="account"
                user={user}
                onClose={closeAccount}
                onOpenReport={(r) => openDetail(r, true)}
                onEditProfile={() => setProfileOpen(true)}
              />
            )}
          </AnimatePresence>

          {report.flight && <FlyingMarker flight={report.flight} onDone={report.flightDone} />}

          {/* Sus: linia de încărcare, pe toată lățimea ecranului */}
          <LoadingBar active={map.query.isFetching && !map.query.isError} />

          {/* Sus, centrat: o singură stivă de mesaje, cele noi deasupra. Cele temporare au bara de timp
              și dispar singure; cele importante (eroare, locație) stau până le închizi. */}
          <div className="pointer-events-none absolute inset-x-0 top-4 flex flex-col items-center gap-2 pr-36 pl-80 *:pointer-events-auto">
            <AnimatePresence>
              {toast.toasts.map((t) => (
                <Notice key={t.id} kind={t.kind} timed onClose={() => toast.dismiss(t.id)}>
                  {t.text}
                </Notice>
              ))}
              {map.query.isError && (
                <Notice key="err" kind="error">
                  Nu am putut încărca rapoartele.{' '}
                  <button className="font-semibold text-(--accent-text) underline" onClick={() => map.query.refetch()}>
                    Reîncearcă
                  </button>
                </Notice>
              )}
              {geo.status === 'error' && !geoNoticeClosed && (
                <Notice key="geo" kind="warning" onClose={() => setGeoNoticeClosed(true)}>
                  {geo.reason === 'denied' ? 'Nu ai permis accesul la locație. ' : 'Nu am putut afla locația ta. '}
                  Mută harta la locul gropii.
                </Notice>
              )}
            </AnimatePresence>
          </div>

          <TopActions
            theme={theme}
            onToggleTheme={toggle}
            user={user}
            onOpenAccount={openAccount}
            onOpenDashboard={user?.isModerator ? () => openScreen(ROUTES.dashboard) : undefined}
            onOpenAdmin={user?.isAdmin ? () => openScreen(ROUTES.admin) : undefined}
          />

          <MapControls
            onLocate={goToMyLocation}
            onZoomIn={() => mapRef.current?.zoomIn()}
            onZoomOut={() => mapRef.current?.zoomOut()}
          />
        </>
      )}

      {/* Ultimul în pagină: fereastra de logare (obligatorie) stă deasupra a tot */}
      <AnimatePresence>{session === 'locked' && <AuthDialog key="auth" />}</AnimatePresence>
      <AnimatePresence>
        {profileOpen && user && <ProfileDialog key="profile" user={user} onClose={closeProfile} />}
      </AnimatePresence>
    </main>
  )
}
