# Handoff: terminarea frontend-ului „Drum Bun” (2026-12-01)

Document pentru o conversație nouă. Citește-l complet, apoi `CLAUDE.md`, `docs/CONTEXT.md` și
`frontend/README.md` înainte de a schimba ceva.

---

## 1. Proiectul

**Drum Bun** („Pentru drumuri fără gropi.”): lucrare de licență, Automatică și Calculatoare, Craiova.
Platformă web: cetățeanul logat pune un pin pe hartă, alege o poză și o descriere; backend-ul trimite poza la
un detector YOLO și aprobă / respinge / trimite la moderator. Ceilalți pot confirma o groapă („Am văzut-o și
eu”), ceea ce îi crește impactul.

Monorepo: `frontend/` (aproape gata, rulează pe mock), `backend/` (ASP.NET Core + Identity + PostgreSQL/PostGIS,
de făcut), `ml-service/` (FastAPI + YOLO, de făcut). GitHub: `NicuMijache/Drum-Bun-Raporteaz-gropile-din-asfalt`.

**Obiectivul conversației noi: terminăm frontend-ul azi, cât mai fluid și mai bun ca UI/UX.**

## 2. Reguli obligatorii (din `CLAUDE.md` și preferințele autorului)

- **Claude nu apare NICIODATĂ ca autor/coautor în Git** (fără `Co-Authored-By`, fără „Generated with Claude
  Code”). **Nu face commit / push** decât dacă autorul cere explicit; implicit îi dai comenzile.
- Toată interfața în **română, cu diacritice**. Codul trebuie ușor de explicat comisiei: comentarii scurte în
  română unde logica nu e evidentă, fără dependențe inutile.
- **Înainte de orice alegere vizuală: 2–3 variante + întrebare** (preview cu widget sau capturi). Autorul
  vrea să aleagă el aspectul.
- La final de lucru: `npm run build` + `npm run lint` + `npm test` în `frontend/`, apoi verificare în browser.
- **`docs/CONTEXT.md` se actualizează** la orice schimbare de contract API / reguli / model de date.
- Explică pe scurt, în română, ce ai făcut și de ce după fiecare etapă.

## 3. Stack și comenzi

Vite 8 + React 19 + TypeScript 7, Tailwind 4, Motion 14 (`motion/react`), MapLibre GL 6 prin
`react-map-gl/maplibre`, Supercluster, TanStack Query 5, exifr, lucide-react, font **Space Grotesk**
(@fontsource-variable). Linting: oxlint. Fără router, fără Redux. Fără teste încă.

- Pornire: din `frontend/`, `npm run dev` → http://localhost:5173 (sau `.claude/launch.json`, config
  `frontend`; `frontend-build` = `vite preview` pe 4173).
- Mock vs backend: `VITE_USE_MOCK` (implicit mock), `VITE_MOCK_SCORE` (0.9 aprobat / 0.5 moderator / 0.1 respins).
- Cont demo în mock: datele sunt în `frontend/src/api/mock/auth.ts` (comentariul de sus).

## 4. Ce există acum (funcțional)

- **Logare obligatorie** înainte de hartă: card centrat cu fundal blurat (`<dialog>` nativ, `Modal.tsx`), titlu
  mare „Vezi groapa. Raporteaz-o.”, email/parolă, cont nou (nume, prenume, localitate, parolă), Google (mock),
  completare profil după Google. Harta e inertă în spate până la logare.
- **Harta** (MapLibre, OpenFreeMap positron / dark): markere HTML colorate după status, cluster-e (Supercluster)
  care se regrupează în timpul zoom-ului, apariție cu animație `.marker-in`, insignă cu numărul pe gropile cu
  10+ confirmări, localizare cu fallback pe Craiova.
- **Stânga sus:** card „În jurul tău” (cele mai apropiate 3 gropi, 2 km). **Stânga jos:** filtru de statusuri cu
  bife (pliat implicit; ține loc de legendă). **Dreapta sus:** temă + cont. **Dreapta jos:** locația mea + zoom.
  **Margini:** indicatori pentru gropile din afara ecranului (≤ 2 km), cu săgeată și distanță.
- **Raportare pas cu pas** (panou lateral stânga): 1. locul (numele străzii prin Nominatim, pin trăgabil,
  click pe hartă) → 2. poza (redimensionare 1600 px, EXIF GPS → atenționare la > 100 m, HEIC refuzat) →
  3. descriere opțională + „Trimite raportul”. Pinul se blochează după pasul 1. La pasul 1, dacă există o groapă
  la ≤ 30 m: card „E aceeași? Da, o confirm” (scurtătură fără duplicat).
- **După trimitere:** scanare peste poză („Se verifică poza…”), apoi aprobat (marker care „zboară”), moderator,
  respins sau eroare.
- **Detaliul raportului:** panou care alunecă din stânga; markerul rămâne selectat pe hartă; poză, status,
  descriere, încrederea detectorului, istoric, bloc „Impact” cu „Am văzut-o și eu” (optimist, se poate retrage).
  Click simplu pe hartă îl închide (tragerea / zoom-ul nu).
- **Cont:** panou „Contul meu” (date, „Rapoartele mele” cu confirmări, deconectare) + fereastră „Profilul meu”
  (editare date, schimbare parolă).
- **Design ales:** „B · Portocaliu de semnalizare”: gri cărbune + alb + un singur accent `#FF6A1A`
  (`--accent` pentru umpluturi, `--accent-text` pentru text, ajustat pe temă pentru contrast AA). „În verificare”
  e galben `#F0E442` ca să nu se bată cu accentul. Teme luminoasă / întunecată (buton + sistem). Panouri `.glass`
  dense. Butoane-pastilă. Fără textul „Platformă demonstrativă…” (scos la cererea autorului).

## 5. Harta fișierelor importante (`frontend/src`)

`App.tsx` (prea mare, ~400 linii: stare UI, sesiune, raportare, selecție, toasts) · `index.css` (tokeni temă,
`.glass`, keyframes) · `api/` (types, shared, http, mock/, queries, geocode) · `map/` (MapView, markers,
useClusters, EdgeIndicators, useGeolocation) · `components/report/` (ReportPanel, ReportForm, PhotoPicker,
DuplicateCard, SubmissionViews, ReportDetail, ImpactBlock) · `components/account/` (AuthDialog, AuthForms,
ProfileForm, ProfileDialog, AccountPanel, MyReports, fields, errors) · `components/` (Modal, StatusFilter,
NearbyCard, Notice, IconButton, StatusDot, FlyingMarker, panel.ts) · `lib/` (config, geo, image, status, plural).

## 6. Ce rămâne de făcut (ordinea agreată)

1. ~~**Ordine în cod**~~ **(făcut 2026-12-01):** `App.tsx` împărțit în `hooks/useSession`, `useMapReports`,
   `useReportFlow`, `useSelection`, `useToast`; `lib/motion.ts` cu `SMOOTH` / `SNAPPY` / `BOUNCY` / `FADE`;
   `components/SidePanel.tsx` comun celor 3 panouri; `TopActions`, `MapControls`, `ReportButton` extrase.
2. ~~Adaptare pentru telefon~~ **AMÂNAT de autor (2026-12-01):** acum e o aplicație web pentru PC; tot
   codul de telefon a fost scos (inclusiv vechile clase `md:` / `max-md:`). Varianta de telefon se face
   altcândva (atunci: foi trase cu degetul, varianta B: mică / jumătate / întreg).
   **Regulă nouă: nu se implementează nimic fără acordul explicit al autorului, nu doar alegerea unei variante.**
3. **Liquid Glass (cerut de autor, varianta A, făcut 2026-12-01):** refracție reală (`lib/liquidGlass.ts`,
   `hooks/useLiquidGlass.ts`, clasa `.liquid`) pe controalele de peste hartă; panourile rămân `.glass`.
   Doar Chromium; în rest, blur. Pe harta întunecată efectul e discret: stilul propriu de hartă îl va ajuta.
   **Lustruire UI/UX** (pe rând, cu autorul): ✔ stil propriu de hartă, varianta „B · Monocrom + portocaliu”
   (`map/mapStyle.ts`, `map/useMapStyle.ts`); ✔ mesajele (varianta A: stivă sus, iconiță după tip, bară de
   timp CSS cu pauză la hover) + linia de încărcare de sus (`LoadingBar`); ✔ poza mărită (varianta A, fundal
   blurat ca la logare: `PhotoLightbox` + `Backdrop` comun cu `Modal`); ✔ tranziția temei (varianta A, cerc
   din buton, View Transitions API; atenție: în callback-ul lui startViewTransition NU se așteaptă
   requestAnimationFrame, browserul nu desenează atunci și tranziția se blochează); rămase: stări goale și skeleton-uri peste tot; finisaje în Dashboard (ex. navigare cu
   tastatura prin listă). **De rezolvat (autorul a zis că e ok deocamdată):** un raport selectat care
   stă într-un cluster (ex. două gropi în același punct) nu apare evidențiat: scoate-l din grupare.
4. **Robustețe:** sesiune expirată (401) → înapoi la logare elegant; error boundary; mesaj offline.
5. **Teste:** ✔ Vitest (2026-12-02): 47 de teste, `npm test` (funcții pure + regulile de business din mock;
   vezi tabelul din `frontend/README.md`). **Amânat:** Playwright (logare, raportare, confirmare, filtre),
   de făcut după backend, pe API-ul real. Tot amânate, la cererea autorului: robustețea (pasul 4), finisajele
   din Dashboard, auditul (pasul 6); autorul vrea să treacă la backend.
6. **Audit:** accesibilitate (axe), Lighthouse.
7. **Moderator (cerut de autor, 2026-12-01), pe părți:** ✔ 1. „Locație” în detaliu (`address` în contract);
   ✔ 2. contractul de moderare (`isModerator`, `GET /api/moderation/reports`, `POST …/status`, `priority` =
   50 × confidence + 50 × min(confirmări, 20)/20; „gravitatea” din suprafață, respinsă); ✔ 3. ecranul
   „Dashboard” la `/dashboard` (varianta B: cifre, listă + filtre + căutare, hartă sincronizată, detaliu cu
   calculul priorității; filtru implicit „În verificare”; filtrele și cifrele în culorile statusurilor);
   ✔ 4. schimbarea statusului (doar trecerile din `STATUS_TRANSITIONS`, confirmare + notă opțională);
   **rămas:** 5. finisaje. Cont demo moderator în `src/api/mock/auth.ts`.
8. **Final:** capturi în README, `docs/CONTEXT.md` sincronizat, verificarea drepturilor pozelor mock
   (`frontend/public/mock/`, copiate din `gropi_test/`), pregătire deploy.

## 7. Capcane cunoscute (din sesiunile anterioare)

- **Browserul de test din aplicație, când e ascuns, blochează `requestAnimationFrame`:** animațiile Motion nu
  se termină (exit-urile rămân în DOM), harta nu se desenează, markerele nu-și actualizează poziția. Afișează
  panoul (show pane) înainte de a testa animații sau click-uri pe hartă; verifică `requestAnimationFrame`.
- **Vite a rămas o dată cu CSS-ul transformat vechi** (o regulă nouă din `index.css` nu ajungea în pagină):
  repornește serverul de dezvoltare dacă o schimbare de CSS nu apare.
- `useDebounced` cu un **obiect** nou la fiecare randare provoacă re-randări fără sfârșit: întârzie o cheie text.
- Markerele sunt în interiorul containerului hărții: click-urile pe ele ajung și la `map.on('click')`
  (le filtrăm cu `closest('.maplibregl-marker')`).
- CSS-ul MapLibre se încarcă lazy, după al nostru: suprascrierile lui au nevoie de prefixul `.maplibregl-map`.
- Nominatim: max. o cerere/s; cerem doar după 0,6 s de pin nemișcat, coordonate rotunjite (~11 m).
- Fișierele scrise prin Python cu `print` de diacritice au nevoie de `PYTHONIOENCODING=utf8` pe Windows.
