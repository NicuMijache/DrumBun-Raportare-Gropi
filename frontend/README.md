# Drum Bun — frontend

> *„Pentru drumuri fără gropi.”*

Interfața web a platformei de detecție și raportare automată a gropilor din asfalt
(lucrare de licență, Automatică și Calculatoare, Craiova).

Cetățeanul își face cont, pune un pin pe hartă unde e groapa, încarcă o poză și o descriere.
Backend-ul (ASP.NET Core + PostgreSQL/PostGIS) trimite poza la serviciul de detecție
(FastAPI + YOLO) și decide: aprobare automată, respingere sau trimitere la moderator.
Raportul apare pe hartă ca marker colorat după status.

---

## Pornire

Necesită Node.js 20+ (testat cu Node 24).

```bash
npm install
cp .env.example .env.local   # opțional: valorile implicite merg fără backend
npm run dev                  # http://localhost:5173
```

| Comandă           | Ce face                                              |
| ----------------- | ---------------------------------------------------- |
| `npm run dev`     | server de dezvoltare cu reîncărcare instantanee      |
| `npm run build`   | verificare TypeScript + build de producție în `dist/` |
| `npm run preview` | servește local build-ul din `dist/`                  |
| `npm run lint`    | linting cu oxlint                                     |
| `npm test`        | rulează testele (Vitest), o singură dată               |
| `npm run test:watch` | testele, din nou la fiecare salvare de fișier      |

### Variabile de mediu (`.env.local`)

| Variabilă                  | Implicit                 | Rol                                                                                   |
| -------------------------- | ------------------------ | ------------------------------------------------------------------------------------- |
| `VITE_USE_MOCK`            | `true`                   | `true` = date false în browser, fără backend; `false` = backend-ul .NET real           |
| `VITE_API_URL`             | gol (același domeniu)    | adresa API-ului; gol în dezvoltare, pentru că `/api` trece prin proxy-ul Vite          |
| `BACKEND_URL`              | `http://localhost:5000`  | unde rulează backend-ul .NET în dezvoltare (ținta proxy-ului)                          |
| `VITE_MOCK_SCORE`          | gol (aprobă orice)       | doar mock: scor fix (`0.9` aprobat, `0.5` moderator, `0.1` respins, `fara` detector oprit) |
| `VITE_MAP_STYLE_URL`       | OpenFreeMap Positron     | stilul de bază al hărții în tema luminoasă (se recolorează; schema OpenMapTiles)        |
| `VITE_MAP_STYLE_URL_DARK`  | OpenFreeMap Dark         | stilul hărții în tema întunecată                                                       |
| `VITE_GEOCODER_URL`        | Nominatim (OSM)          | geocodarea inversă (strada de sub pin); cu backend-ul: `/api/geocode` (cache comun)    |

**Conturile demo din mock:** datele de logare sunt în `src/api/mock/auth.ts` (comentariul de sus):
un cetățean și un moderator.
„Continuă cu Google” loghează în mock un cont de test fără localitate, ca să se vadă completarea profilului.

**Ce scor dă mock-ul?** Mock-ul nu are modelul YOLO, deci orice poză e aprobată (scor între 80% și 97%),
ca să se vadă animația de publicare. Ca să testezi celelalte rezultate, setează `VITE_MOCK_SCORE=0.5`
(trimis la moderator), `VITE_MOCK_SCORE=0.1` (respins) sau `VITE_MOCK_SCORE=fara` (detectorul oprit:
raportul merge la moderator fără scor, iar motivul apare în istoric, ca la backend).

### Teste

`npm test` rulează **47 de teste Vitest în sub o secundă**, fără browser. Fiecare fișier `*.test.ts` stă lângă
codul pe care îl testează:

| Fișier                     | Ce verifică                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `lib/priority.test.ts`     | formula priorității (50 × încredere + 50 × confirmări / 20), plafonul de 20, limitele |
| `lib/geo.test.ts`          | distanța haversine (Craiova–București ≈ 184 km), dreptunghiurile, direcțiile, formatarea |
| `lib/plural.test.ts`       | acordul în română: „1 confirmare”, „19 confirmări”, „20 de confirmări”, „101 confirmări” |
| `lib/status.test.ts`       | ștergerea respinselor după 24 h, trecerile de status permise moderatorului             |
| `lib/image.test.ts`        | validarea pozei: JPG / PNG / WebP acceptate, HEIC cu mesaj explicit, max. 25 MB       |
| `map/mapStyle.test.ts`     | stilul hărții: ce straturi se recolorează, tenta caldă doar pe bulevarde, fără mutații; harta fără texte din spatele logării |
| `api/mock/mock.test.ts`    | regulile de business: 401 fără logare, OwnReport, StatusNotConfirmable, o confirmare de persoană, acces doar pentru moderator, InvalidTransition, nota în istoric, ștergerea după 24 h |

Testele mock-ului descriu exact comportamentul cerut backend-ului (aceleași coduri de eroare), deci vor servi
și ca listă de verificare când API-ul .NET va înlocui mock-ul. Mock-ul simulează întârzieri de rețea; în teste
le „derulăm” instantaneu cu ceasul fals al Vitest (`vi.useFakeTimers`), iar fiecare test pornește cu date noi
(`vi.resetModules`).

---

## Structura

```
src/
├── main.tsx              intrarea: QueryClient, MotionConfig (reduced motion)
├── App.tsx               harta (și, pentru moderatori, dashboard-ul /dashboard): leagă hook-urile și așază componentele
├── index.css             Tailwind, variabilele temei (luminos / întunecat), clasa .glass
├── api/                  SINGURUL loc care accesează date
│   ├── types.ts          contractul cu backend-ul (tipuri + lista endpoint-urilor)
│   ├── shared.ts         interfața Api, ApiError, conversia în GeoJSON
│   ├── http.ts           implementarea reală (fetch către ASP.NET Core)
│   ├── mock/             implementarea falsă (date, conturi, întârzieri realiste)
│   ├── index.ts          alege mock sau http după VITE_USE_MOCK
│   └── queries.ts        hook-uri TanStack Query folosite de componente
├── map/                  harta (MapLibre prin react-map-gl)
│   ├── MapView.tsx       harta, markerele, pinul; încărcată lazy (fișier separat)
│   ├── markers.tsx       marker raport, cluster, pin trăgabil, locația utilizatorului
│   ├── useClusters.ts    gruparea markerelor cu Supercluster
│   ├── EdgeIndicators.tsx indicatori pe margine pentru gropile din apropiere, în afara ecranului
│   ├── useGeolocation.ts cererea locației, cu fallback pe Craiova
│   ├── mapStyle.ts       stilul propriu al hărții: paleta „Monocrom + portocaliu” aplicată pe stilul OpenFreeMap
│   ├── useMapStyle.ts    descarcă stilul de bază o dată per temă și îl recolorează
│   └── maplibreWorker.ts configurarea worker-ului MapLibre pentru Vite
├── components/
│   ├── report/           panoul de raportare, alegerea pozei, „Se verifică…”, rezultate, detaliu, „Locație”
│   ├── moderation/       dashboard-ul moderatorului: cifre, lista după prioritate, harta, detaliul, schimbarea statusului
│   ├── account/          logare / cont nou, „Profilul meu” (editare date și parolă), „Contul meu”, „Rapoartele mele”
│   ├── Modal.tsx         fereastra centrată cu fundal blurat, comună logării și profilului
│   ├── Backdrop.tsx      fundalul blurat al ferestrelor (logare, profil, poza mărită), același peste tot
│   ├── PhotoLightbox.tsx poza unei gropi, mărită pe tot ecranul
│   ├── SidePanel.tsx     panoul lateral comun (raportare, detaliu, cont): animație + Esc
│   ├── panel.ts          dimensiunile și stilul comun al panourilor laterale
│   ├── TopActions.tsx    dreapta sus: tema și contul
│   ├── MapControls.tsx   dreapta jos: „Locația mea” și zoom-ul
│   ├── ReportButton.tsx  butonul principal „Raportează o groapă”
│   ├── StatusFilter.tsx  filtrul de statusuri, stânga jos (ține loc și de legendă)
│   ├── NearbyCard.tsx    „În jurul tău”: cele mai apropiate gropi de centrul hărții
│   └── …                 mesaje, buton cu iconiță, marker care „zboară”
├── hooks/                starea aplicației, câte un hook pentru fiecare rol
│   ├── useSession.ts     cine e logat; reacția la logare / deconectare
│   ├── useMapReports.ts  zona vizibilă, rapoartele cerute, filtrul și numărătorile
│   ├── useReportFlow.ts  raportarea văzută din hartă: pinul, blocarea lui, „zborul” markerului
│   ├── useSelection.ts   raportul deschis în detaliu și mișcarea hărții spre el
│   ├── useToast.ts       stiva de mesaje temporare (max. 3, cel nou deasupra), cu tip: reușită / atenționare / eroare
│   ├── useLiquidGlass.ts aplică refracția „Liquid Glass” pe un element, după mărimea lui
│   ├── useRoute.ts       cele două ecrane („/” și „/dashboard”) prin History API, fără bibliotecă de router
│   └── useTheme.ts       tema: urmează sistemul, butonul o suprascrie și o ține minte; tranziția „cerc din buton”
└── lib/                  funcții pure: config, statusuri, geometrie, pregătirea pozei,
    ├── motion.ts         presetările de animație (SMOOTH, SNAPPY, BOUNCY, FADE)
    ├── priority.ts       prioritatea pentru moderator (50 × încredere + 50 × confirmări / 20)
    └── liquidGlass.ts    generează filtrele SVG de refracție (harta de deplasare)
```

---

## Contractul API

Backend-ul .NET trebuie să respecte aceste tipuri (sursa: `src/api/types.ts`).

```ts
type ReportStatus = "in_verificare" | "verificat" | "in_reparatie" | "reparat" | "respins";

interface Address {
  street: string | null;       // ex. „Strada Olteț 7”
  area: string | null;         // ex. „Centru, Craiova”
}

interface Report {
  id: string;
  lat: number;
  lng: number;
  address: Address | null;     // completată de server la creare (geocodare inversă)
  description: string | null;
  photoUrl: string;
  status: ReportStatus;
  confidence: number | null;   // scorul detectorului, 0..1
  createdAt: string;           // ISO 8601
  statusHistory: { status: ReportStatus; at: string }[];
  confirmations: number;       // impactul: câți au confirmat groapa (în afară de autor)
  confirmedByMe: boolean;      // pentru utilizatorul logat
  isMine: boolean;             // pentru utilizatorul logat
}

interface User {
  id: string;
  email: string;
  firstName: string | null;    // null până la completarea profilului (după Google)
  lastName: string | null;
  city: string | null;         // doar localitatea de reședință
  hasPassword: boolean;        // false = cont doar prin Google (nu are parolă de schimbat)
  isModerator: boolean;        // are rolul Moderator
  isAdmin: boolean;            // are rolul Admin (panoul de administrare)
}
```

### Rapoarte

| Metodă | Ruta                                                | Răspuns                                                   | Acces   |
| ------ | --------------------------------------------------- | --------------------------------------------------------- | ------- |
| GET    | `/api/reports?bbox=minLng,minLat,maxLng,maxLat`     | GeoJSON `FeatureCollection` (properties = Report fără lat/lng) | logat   |
| GET    | `/api/reports/{id}`                                 | `Report`                                                  | logat   |
| POST   | `/api/reports` (multipart: `photo`, `lat`, `lng`, `description?`) | `Report`; statusul spune rezultatul         | logat   |
| GET    | `/api/reports/mine`                                 | `Report[]`, inclusiv cele respinse                        | logat   |
| GET    | `/api/reports/nearby?lat=&lng=&radius=30`           | `Report[]`, cele mai apropiate primele (fără respinse)    | logat   |
| POST   | `/api/reports/{id}/confirm`                         | `{ confirmations, confirmedByMe }`; 403 `OwnReport`, 409 `StatusNotConfirmable` | logat |
| DELETE | `/api/reports/{id}/confirm`                         | `{ confirmations, confirmedByMe }`                        | logat   |

Rezultatul trimiterii se citește din `status`: `verificat` = aprobat automat,
`in_verificare` = trimis la moderator, `respins` = detectorul nu a găsit o groapă.

### Moderare (doar rolul Moderator)

| Metodă | Ruta                                    | Răspuns                                                                 |
| ------ | --------------------------------------- | ----------------------------------------------------------------------- |
| GET    | `/api/moderation/reports?status=`       | rapoartele cu `priority` (0–100), cele mai prioritare primele           |
| POST   | `/api/moderation/reports/{id}/status`   | `{ status, note? }` → `Report`; 409 `InvalidTransition`                  |

Prioritatea = 50 × încrederea detectorului + 50 × min(confirmări, 20) / 20 (`src/lib/priority.ts`).
Detalii și tranzițiile de status permise: [`docs/CONTEXT.md`](../docs/CONTEXT.md).

### Conturi (ASP.NET Core Identity, cookie HttpOnly)

| Metodă | Ruta                              | Corp                                                   | Răspuns                         |
| ------ | --------------------------------- | ------------------------------------------------------ | ------------------------------- |
| GET    | `/api/auth/me`                    | –                                                      | `User`, sau 401 dacă nu e logat |
| POST   | `/api/auth/register`              | `{ email, password, firstName, lastName, city }`       | `User` + cookie                 |
| POST   | `/api/auth/login`                 | `{ email, password }`                                  | `User` + cookie; 401 la date greșite |
| POST   | `/api/auth/logout`                | –                                                      | 204, șterge cookie-ul           |
| PUT    | `/api/auth/me`                    | `{ firstName, lastName, city }`                        | `User`                          |
| POST   | `/api/auth/password`              | `{ currentPassword, newPassword }`                     | 204; 400 `PasswordMismatch` dacă parola actuală e greșită |
| GET    | `/api/auth/google?returnUrl=...`  | –                                                      | redirect la Google și înapoi    |

Erorile de validare vin ca `ValidationProblem` cu codurile Identity
(`DuplicateEmail`, `PasswordTooShort`, `PasswordRequiresUpper` …); frontend-ul le traduce în română.
Parola: minimum 8 caractere, cu literă mare, literă mică, cifră și simbol (aceleași reguli în ambele părți).

---

## Decizii de design (și de ce)

**Stack minim.** Vite + React + TypeScript, Tailwind pentru stil, Motion pentru animații,
MapLibre prin `react-map-gl` pentru hartă. Fără Redux și fără router: aplicația are un singur ecran
(harta), iar starea de UI e împărțită în câteva hook-uri mici (`hooks/`), câte unul pe rol: sesiunea,
rapoartele de pe hartă, raportarea, selecția, mesajele. `App.tsx` doar le leagă și impune regula
„un singur panou lateral deschis odată”. Magic UI nu a fost necesar: componentele animate
de care aveam nevoie (panouri laterale, fereastră modală, scanarea pozei)
se fac direct cu Motion, deci nu am adăugat o dependență în plus.

**Un singur strat de date (`src/api/`).** Mock-ul și clientul HTTP implementează aceeași interfață
`Api`, deci se comută dintr-o variabilă de mediu, fără nicio schimbare în componente. Mock-ul
imită și întârzierile, și codurile de eroare ale backend-ului.

**TanStack Query în loc de un hook propriu.** Cache pe zona hărții (revenirea într-o zonă deja
văzută nu mai face cerere), markerele vechi rămân cât se încarcă zona nouă, iar după un raport nou
harta și „Rapoartele mele” se reîmprospătează automat. Starea de autentificare e tot o interogare
(`useMe`), deci există o singură sursă de adevăr.

**Autentificare prin cookie HttpOnly, nu JWT în JavaScript.** Este recomandarea Microsoft pentru
aplicații în browser: scriptul nu poate citi cookie-ul, deci o vulnerabilitate XSS nu poate fura
sesiunea, iar frontend-ul nu stochează și nu reîmprospătează tokenuri. În dezvoltare, proxy-ul Vite
face ca frontend-ul și API-ul să fie pe același domeniu, deci nu e nevoie de CORS cu credențiale.

**Totul cere cont, inclusiv harta.** Aplicația pornește cu fereastra de logare (obligatorie); harta
rămâne în spate, blurată și inertă (fără click / tastatură), iar datele nu se cer până la logare.
Backend-ul trebuie să pună `[Authorize]` și pe endpoint-urile de citire, altfel restricția ar fi doar
vizuală. Fiecare raport are un autor (pentru „Rapoartele mele” și pentru limitarea abuzurilor), dar
autorul nu apare în răspunsuri. Din reședință se cere doar localitatea (minimizarea datelor, GDPR).

**Markere HTML grupate cu Supercluster.** În loc de straturile WebGL ale hărții, markerele sunt
butoane HTML: pot primi focus cu tastatura, au `aria-label`, efect de sticlă și pot participa la
animații (markerul selectat rămâne pe hartă, mărit și cu un inel). Supercluster e aceeași bibliotecă pe care
MapLibre o folosește intern. Zona vizibilă se citește doar la finalul mișcării hărții, nu la fiecare cadru.

**Așezarea ecranului.** Stânga sus: cardul „În jurul tău” cu cele mai apropiate 3 gropi de centrul hărții
(distanță, direcție, click → detaliul). Stânga jos: filtrul de statusuri, câte o bifă pe status, cu
numărul de rapoarte din zona vizibilă; culoarea și iconița fiecărui rând țin loc de legendă. Filtrul se
aplică markerelor, cardului și indicatorilor de pe margine. Dreapta sus: tema și contul; dreapta jos:
„Locația mea” și zoom-ul, ca în Google Maps.

**Indicatori pentru gropile din apropiere.** Când nu se vede nicio groapă (ex. ești localizat și harta e
apropiată), rapoartele aflate la cel mult 2 km de centrul hărții apar ca indicatori pe marginea ecranului:
iconița statusului, o săgeată spre groapă și distanța; cele din aceeași direcție (sector de 30°) se
grupează. Click → harta se mută acolo. Ca să știm de ele, cererea către API acoperă zona vizibilă plus
cercul de 2 km. Pozițiile se calculează doar la finalul mișcării hărții; indicatorii ocolesc elementele
interfeței marcate cu `data-edge-avoid` și nu se suprapun între ei.

**Confirmări („Am văzut-o și eu”) și impact.** În cardul de detaliu, blocul „Impact” arată câți cetățeni
au confirmat groapa și butonul „Am văzut-o și eu” (se poate retrage). Numărul se schimbă instant
(actualizare optimistă, cu revenire dacă serverul refuză). Autorul nu își poate confirma propria groapă,
iar gropile reparate / respinse nu se mai confirmă. Gropile cu 10+ confirmări au o insignă cu numărul pe hartă.
La raportare, dacă lângă pin (30 m) există deja o groapă, apare „E aceeași? Da, o confirm”: un click
înlocuiește tot formularul și nu se creează un duplicat. Contextul complet pentru backend e în
[`docs/CONTEXT.md`](../docs/CONTEXT.md).

**Raportarea, pas cu pas.** Panoul de raportare are trei pași, cu bară de progres: 1. locul gropii
(numele străzii de sub pin + coordonatele), 2. poza, 3. descrierea opțională. Un pas nou apare abia după
ce îl termini pe cel curent; pașii terminați rămân ca rezumat estompat, pe care dai click ca să-i modifici.
„Trimite” există doar la ultimul pas. După confirmarea locului, pinul se blochează pe hartă.

**Numele străzii (geocodare inversă).** Coordonatele pinului sunt transformate în „Strada Olteț 7, Centru,
Craiova” prin Nominatim, serviciul de căutare al OpenStreetMap (aceleași date ca harta). Ca să respectăm
regulile lui de folosire (max. o cerere pe secundă), cerem doar după ce pinul stă pe loc 0,6 s, rotunjim
coordonatele la ~11 m și păstrăm rezultatele în cache. Cu backend-ul pornit, cererea trece prin el
(`VITE_GEOCODER_URL=/api/geocode`), cu cache comun pentru toți utilizatorii; răspunsul are aceeași formă.

**Markerele apar lin la zoom.** Clusterele se regrupează în timpul zoom-ului, de fiecare dată când se
trece la alt nivel întreg (nu la fiecare cadru), iar markerele noi apar crescând de la 50% și devenind
opace în 0,3 s (o animație CSS doar pe transform și opacity), ca în Google Maps.

**Poza se pregătește în browser.** Se citește GPS-ul din EXIF (doar ca semnal: dacă e la peste
100 m de pin, apare o atenționare, nu un blocaj), apoi poza e redimensionată la maximum 1600 px și
re-codată JPEG. Asta micșorează upload-ul și elimină metadatele EXIF, deci și locația exactă a telefonului.
Formatul HEIC primește un mesaj explicit.

**Design: gri cărbune + alb + portocaliu de semnalizare.** Paleta are un singur accent strident,
portocaliul conurilor de șantier (`#FF6A1A`), legat de tema drumurilor; restul e gri și alb. Fontul e
Space Grotesk (găzduit local, acoperă diacriticele). Accentul are două variabile: `--accent` pentru
umpluturi (butoane, pastile; text închis pe ele, 6,6:1) și `--accent-text` pentru text portocaliu,
ajustat pe fiecare temă ca să treacă WCAG AA. Statusul „În verificare” a devenit galben (tot din paleta
Okabe–Ito), ca să nu se confunde cu accentul. Panourile folosesc o singură clasă `.glass` (sticlă densă,
blur, margine fină și umbră moale), cu fallback opac pentru browserele fără `backdrop-filter`.
Pagina de logare e un card centrat peste harta blurată, cu titlu mare și butoane-pastilă.

**Stilul hărții: „Monocrom + portocaliu”.** Harta e în nuanțe de gri; doar bulevardele principale au o tentă
caldă, legată de portocaliul aplicației, deci singurele culori puternice de pe ecran sunt markerele de status.
Nu am desenat harta de la zero: descărcăm stilul OpenFreeMap (aceleași date, etichete și atribuire) și schimbăm
doar culorile straturilor, după numele lor (`water`, `building`, `highway_minor`…), în `map/mapStyle.ts`.
Tenta caldă vine dintr-o expresie MapLibre după clasa drumului (`primary`, `trunk`), așa că străzile secundare
rămân gri. Stilul se descarcă o singură dată pentru fiecare temă; la schimbarea temei, MapLibre compară cele
două stiluri și schimbă doar culorile, fără să reîncarce harta.

**Schimbarea temei: cerc din buton.** Tema nouă se extinde ca un cerc pornind din butonul apăsat (~0,5 s).
Folosim View Transitions API din browser (`document.startViewTransition`): browserul face o „poză” a ecranului
vechi, noi aplicăm tema nouă (cu `flushSync`, ca React s-o pună imediat în pagină), apoi browserul animă trecerea.
Forma animației e doar CSS (`clip-path: circle(...)` în `index.css`), cu centrul în butonul apăsat și raza până la
cel mai îndepărtat colț al ecranului. Stratul „nou” al tranziției arată pagina în timp real, deci harta se
recolorează chiar în timpul animației. Cu „mișcare redusă” cerută în sistem, sau în browserele fără acest API,
tema se schimbă instantaneu. Stilurile hărții pentru ambele teme se descarcă de la început, iar la schimbare
harta îl păstrează pe cel vechi până sosește cel nou, deci nu se întoarce la poziția de pornire.

**Poza mărită.** Click pe poza din detaliu (și în Dashboard) o deschide pe tot ecranul, întreagă (în panou
e tăiată ca să încapă), peste același fundal blurat ca fereastra de logare: fundalul e o singură componentă,
`Backdrop`, folosită de ambele, deci arată identic. Jos apar statusul, adresa și data. Se închide cu X, Esc,
click pe fundal sau pe poză; ca la logare, folosește `<dialog>` nativ, deci Esc închide întâi poza, iar a
doua apăsare închide panoul.

**Mesajele de sus și încărcarea.** Toate mesajele stau într-o singură stivă, sus în centru, cu cel nou deasupra.
Fiecare are o iconiță după tip, în aceleași culori ca statusurile: ✓ verde (reușită), ! galben (atenționare),
× roșu (eroare, anunțată imediat cititoarelor de ecran prin `role="alert"`). Mesajele temporare („Bine ai
venit”, „Mulțumim!”) au o bară de timp care se golește în 6 s; bara e o animație CSS, iar la finalul ei
(`animationend`) mesajul se închide singur, deci nu e nevoie de niciun cronometru în JavaScript. Cât ții mouse-ul
sau focusul pe mesaj, animația se oprește (`animation-play-state: paused`), ca să ai timp să-l citești. Mesajele
importante (locația, eroarea de încărcare) stau până le închizi. „Se încarcă rapoartele…” nu mai e un mesaj:
încărcarea se vede ca o linie portocalie subțire pe marginea de sus a ecranului.

**Liquid Glass pe controalele de peste hartă.** Butoanele care plutesc peste hartă (tema și contul,
„Locația mea”, zoom-ul, filtrele pliate și „Raportează o groapă”) sunt din sticlă care **îndoaie**
harta de sub ea la margini (refracție), nu doar o blurează. Panourile cu text rămân pe sticla densă,
ca să se citească ușor: aceeași regulă ca la Apple (sticla e pentru controale, nu pentru conținut).
Tehnic: pentru fiecare control, `lib/liquidGlass.ts` desenează pe un `<canvas>` o „hartă de
deplasare” (culoarea fiecărui pixel spune de unde se ia pixelul de fundal: neutru în mijloc, tot mai
mult dinspre interior spre margine) și o folosește într-un filtru SVG `feDisplacementMap`, aplicat prin
`backdrop-filter`. Cele trei culori se deplasează puțin diferit, ceea ce dă o dispersie discretă doar pe
contur. Hook-ul `useLiquidGlass` reface filtrul când elementul își schimbă mărimea. Refracția merge doar
în browserele Chromium (Chrome, Edge, Android); în Safari și Firefox controalele rămân cu sticlă blurată,
ceva mai opacă. Butonul principal e sticlă colorată în portocaliu, cu acoperire de 82%, ca textul închis
să păstreze contrastul AA; cu „mai puțină transparență” cerută în sistem, controalele devin opace.

**Dashboard-ul moderatorului (`/dashboard`, doar moderatori).** Se deschide din butonul „Dashboard” din
dreapta sus. Varianta „B” aleasă de autor: sus, câte rapoarte sunt în fiecare etapă (de verificat, verificate,
în reparație, reparate); în stânga, lista rapoartelor sortată după prioritate, cu filtre de status (implicit
„În verificare”, adică ce așteaptă decizia moderatorului) și căutare după stradă / cartier (fără diacritice).
Filtrele și cifrele au culoarea statusului lor, aceeași ca markerele de pe hartă (căsuța aleasă e plină,
celelalte nuanțate), deci culoarea înseamnă același lucru peste tot. În dreapta,
harta, sincronizată cu lista: click pe un rând aduce groapa în zona liberă a hărții, click pe un marker
selectează și derulează rândul lui. Pe harta moderatorului apar și rapoartele respinse (roșu), ca să poată
verifica și anula o respingere greșită; pe harta cetățenilor ele rămân ascunse (opțiunea `showRejected`). Detaliul arată și calculul priorității (câte puncte vin din încrederea
detectorului și câte din confirmări), ca formula să se poată verifica direct în aplicație. Toate rapoartele
vin într-o singură cerere, iar filtrarea se face în browser, deci cifrele din antet rămân corecte oricare ar fi
filtrul. **Schimbarea statusului:** în detaliu apar doar trecerile permise din statusul curent (aceeași regulă,
`STATUS_TRANSITIONS`, ca pe server): „Aprobă” / „Respinge” pentru o groapă în verificare, „Trimite la reparat”,
„Marchează reparată”. Fiecare cere o confirmare, cu o notă opțională care rămâne în istoric. Butonul așteaptă
lista nouă de la server, apoi statusul nou apare peste tot (listă, cifre, hartă, istoric); dacă altcineva a
schimbat statusul între timp (409 `InvalidTransition`), lista se reîncarcă. Nu am adăugat o bibliotecă de router pentru trei ecrane: `useRoute` folosește direct History API
(`pushState` + evenimentul `popstate`), deci merg și butoanele Înapoi / Înainte ale browserului.

**Panoul de administrare (`/admin`, doar administratori).** Se deschide din butonul „Admin” din dreapta sus (contul
demo `admin@gropi.ro` / `Admin1234!`). Același antet ca Dashboard-ul (titlu, cifre, temă, „Înapoi la hartă”), apoi un
tabel cu toate conturile: numele și emailul, localitatea, rolurile și starea (insigne), câte rapoarte și câte
confirmări are fiecare. Filtre (Toți, Administratori, Moderatori, Cetățeni, Blocați) și căutare după nume, email sau
localitate, fără diacritice, ca în Dashboard: lista vine într-o singură cerere, filtrarea se face în browser.
Acțiunile, „Fă-l moderator” / „Scoate moderatorul” și „Blochează” / „Deblochează”, cer o confirmare chiar pe rândul
contului; răspunsul serverului (contul actualizat) înlocuiește rândul în listă, fără o cerere nouă. Un administrator
nu poate fi blocat (butonul e dezactivat; serverul răspunde oricum 409 `ProtectedAccount`).

**Sesiunea închisă de server.** O sesiune durează 4 ore fixe de la logare (`SESSION_LIFETIME_HOURS`). `useMe` recitește
`/api/auth/me` o dată pe minut, deci după expirare aplicația revine singură la logare. Dacă serverul răspunde 401 în
timpul lucrului (sesiune expirată, cont blocat de administrator, cont șters), `main.tsx` golește utilizatorul din
cache și aplicația revine la fereastra de logare.
Erorile 4xx nu se mai reîncearcă (TanStack Query reîncearcă implicit de 3 ori): un 401 / 403 / 404 dă același
răspuns și a doua oară, deci îl arătăm imediat.

**Pornirea și logarea (varianta „Pinul”).** Cât nu știm încă dacă utilizatorul e logat și harta nu s-a
desenat, peste tot stă `SplashScreen`: un punct portocaliu din care pornesc pe rând două unde (CSS, `.splash-pin`)
și numele „Drum Bun”. `useSplash` îl ține cel puțin 1,2 s (să nu „clipească”) și cel mult 6 s dacă harta nu se
încarcă; apoi se stinge (opacitate, conținutul la 97%) și abia atunci intră fereastra de logare, ca să nu apară
„dintr-odată”. În spatele logării, `useCityIntro` arată orașul din unghi (pitch 60°, zoom 14), fără texte
(`withoutLabels` ascunde straturile „symbol”), iar camera se rotește încet (1,5°/s, câte 90° înlănțuite pe
`moveend`, ca React să nu se re-randeze la fiecare cadru). Fundalul ferestrei e clar în centru și blurat doar
spre margini (`Backdrop edges`, clasa `.edge-blur`). După logare camera coboară în harta plată (`flyTo` cu
`pitch: 0, bearing: 0`), iar la deconectare urcă înapoi în scena înclinată, de oriunde ar fi fost. Cu „mișcare
redusă” din sistem, scena stă pe loc. (Clădirile ridicate în 3D din prima variantă au fost scoase.)

**Locația, doar după logare.** `useGeolocation(enabled)` cere poziția la fiecare logare (`maximumAge: 0`) și o
uită la deconectare; un răspuns sosit după deconectare e ignorat. Deci fereastra de logare nu arată niciodată
pinul „tu ești aici”. Browserul ține minte permisiunea dată site-ului: o cere o singură dată, apoi doar citește poziția.

**Reguli de mișcare comune** (`lib/motion.ts`, `index.css`):
- intrările ferestrelor și ale elementelor mici pornesc de la scara 0,97 și opacitate 0, nu de mai jos;
- orice buton animat se micșorează la 97% cât e apăsat, în 150 ms (`TAP`);
- parolă greșită: câmpurile se înroșesc și se scutură o dată (`.field-shake`, 360 ms, doar `transform`), până
  când utilizatorul scrie din nou;
- cât se schimbă tema, tranzițiile CSS sunt oprite (clasa `.theme-switching` pusă de `useTheme`);
- ce se mișcă animă doar `transform` și `opacity`, ca browserul să nu redeseneze pagina la fiecare cadru.

**Locația gropii.** În detaliu, secțiunea „Locație” arată strada, zona și coordonatele, cu „Pe hartă”
(centrează harta pe groapă) și „Copiază” (adresa și coordonatele, de trimis mai departe). Adresa e salvată în
raport de server, o singură dată la creare, pentru că Nominatim permite doar o cerere pe secundă și nu se
poate cere pentru fiecare groapă afișată. În mock, adresele celor 30 de gropi demo sunt cele reale ale
coordonatelor lor (aflate o dată și scrise în date), iar un raport nou își cere adresa la trimitere.

**Detaliul unui raport.** La click pe o groapă, markerul rămâne pe hartă (mărit, cu un inel care pulsează),
iar panoul alunecă din stânga cu un spring moale, fără rebound; conținutul apare eșalonat. Harta se mută
doar dacă markerul ar ajunge sub panou. Un click simplu pe hartă, pe lângă panou, îl închide; tragerea
sau zoom-ul hărții nu îl închid (MapLibre trimite „click” doar dacă mouse-ul nu s-a mișcat), iar click-ul
pe alt marker deschide direct raportul acela.

**Accesibilitate.**
- Contrast WCAG AA verificat numeric: text normal ≥ 4,5:1 pe sticlă în ambele teme; textul închis pe
  portocaliu are 6,6:1, iar portocaliul folosit ca text are 5,1:1 (luminos) și 6,8:1 (întunecat).
- Statusurile folosesc paleta Okabe–Ito (distinctă pentru daltoniști) și au mereu iconiță + etichetă;
  iconița e închisă pe galben și roz, unde albul ar fi avut contrast prea mic. Excepție: „Respins” e roșu
  (`#DC2626`, ales de autor; iconița albă are 4,8:1). Roșul și verdele („Reparat”) se pot confunda la
  daltonism, dar fiecare status are iconița și eticheta lui, deci culoarea nu e singurul indiciu.
- Toate butoanele-iconiță au `aria-label` și zonă de atingere de minimum 44 px; focusul e vizibil.
- Pinul se poate muta și cu săgețile; panourile se închid cu Esc.
- Fereastra de logare folosește `<dialog>` nativ: restul paginii devine inert cât e deschisă.

**Animații și performanță.**
- Toate animațiile folosesc patru presetări din `lib/motion.ts`: `SMOOTH` (panouri, fără rebound),
  `SNAPPY` (elemente mici), `BOUNCY` (feedback, cu un mic rebound) și `FADE` (doar opacitate). Un
  resort e descris de rigiditate și amortizare; raportul de amortizare ζ = damping / (2·√stiffness)
  arată dacă se oprește lin (ζ ≈ 1) sau trece puțin de țintă (ζ < 1). Așa mișcarea e consecventă.
- Se animă doar `transform` și `opacity` (ieftine pentru GPU); blur-ul de sub fereastra de logare
  are rază fixă, iar animăm doar opacitatea stratului.
- `prefers-reduced-motion` e respectat: Motion (`MotionConfig reducedMotion="user"`), animațiile CSS
  și zborurile hărții (MapLibre sare peste animație).
- MapLibre (~1 MB) e încărcat într-un fișier separat, în paralel cu interfața; conexiunea către
  serverul de hartă e deschisă devreme (`preconnect`); biblioteca EXIF se descarcă doar la alegerea pozei.

---

## În afara scopului (deocamdată)

- Versiunea pentru telefon: acum aplicația e gândită pentru browserul de pe PC; varianta de telefon
  (panouri ca foi trase cu degetul) vine mai târziu.
- Notificări, PWA / funcționare offline.
