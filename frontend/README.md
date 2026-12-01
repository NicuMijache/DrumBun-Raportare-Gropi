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

### Variabile de mediu (`.env.local`)

| Variabilă                  | Implicit                 | Rol                                                                                   |
| -------------------------- | ------------------------ | ------------------------------------------------------------------------------------- |
| `VITE_USE_MOCK`            | `true`                   | `true` = date false în browser, fără backend; `false` = backend-ul .NET real           |
| `VITE_API_URL`             | gol (același domeniu)    | adresa API-ului; gol în dezvoltare, pentru că `/api` trece prin proxy-ul Vite          |
| `BACKEND_URL`              | `http://localhost:5000`  | unde rulează backend-ul .NET în dezvoltare (ținta proxy-ului)                          |
| `VITE_MOCK_SCORE`          | gol (aleatoriu)          | doar mock: scor fix al detectorului (`0.9` aprobat, `0.5` moderator, `0.1` respins)    |
| `VITE_MAP_STYLE_URL`       | OpenFreeMap Positron     | stilul hărții în tema luminoasă (ex. Stadia / MapTiler pentru demo)                    |
| `VITE_MAP_STYLE_URL_DARK`  | OpenFreeMap Dark         | stilul hărții în tema întunecată                                                       |
| `VITE_GEOCODER_URL`        | Nominatim (OSM)          | serviciul de geocodare inversă (numele străzii de sub pin)                             |

**Contul demo din mock:** datele de logare sunt în `src/api/mock/auth.ts` (comentariul de sus).
„Continuă cu Google” loghează în mock un cont de test fără localitate, ca să se vadă completarea profilului.

**De ce sunt respinse unele poze în mock?** Fără detector real, scorul e aleatoriu, ca să se poată
testa toate rezultatele. Pentru un demo, setează `VITE_MOCK_SCORE=0.9`.

---

## Structura

```
src/
├── main.tsx              intrarea: QueryClient, MotionConfig (reduced motion)
├── App.tsx               ecranul unic: harta + butoane + panouri; ține starea de UI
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
│   └── maplibreWorker.ts configurarea worker-ului MapLibre pentru Vite
├── components/
│   ├── report/           panoul de raportare, alegerea pozei, „Se verifică…”, rezultate, detaliu
│   ├── account/          logare / cont nou, „Profilul meu” (editare date și parolă), „Contul meu”, „Rapoartele mele”
│   ├── Modal.tsx         fereastra centrată cu fundal blurat, comună logării și profilului
│   ├── panel.ts          dimensiunile și stilul comun al panourilor laterale
│   ├── StatusFilter.tsx  filtrul de statusuri, stânga jos (ține loc și de legendă)
│   ├── NearbyCard.tsx    „În jurul tău”: cele mai apropiate gropi de centrul hărții
│   └── …                 mesaje, buton cu iconiță, marker care „zboară”
├── hooks/useTheme.ts     tema: urmează sistemul, butonul o suprascrie și o ține minte
└── lib/                  funcții pure: config, statusuri, geometrie, pregătirea pozei
```

---

## Contractul API

Backend-ul .NET trebuie să respecte aceste tipuri (sursa: `src/api/types.ts`).

```ts
type ReportStatus = "in_verificare" | "verificat" | "in_reparatie" | "reparat" | "respins";

interface Report {
  id: string;
  lat: number;
  lng: number;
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
(harta), iar starea de UI încape în `App.tsx`. Magic UI nu a fost necesar: componentele animate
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
coordonatele la ~11 m și păstrăm rezultatele în cache. În producție cererea ar trebui să treacă prin
backend, cu cache comun.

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

**Detaliul unui raport.** La click pe o groapă, markerul rămâne pe hartă (mărit, cu un inel care pulsează),
iar panoul alunecă din stânga cu un spring moale, fără rebound; conținutul apare eșalonat. Harta se mută
doar dacă markerul ar ajunge sub panou. Un click simplu pe hartă, pe lângă panou, îl închide; tragerea
sau zoom-ul hărții nu îl închid (MapLibre trimite „click” doar dacă mouse-ul nu s-a mișcat), iar click-ul
pe alt marker deschide direct raportul acela.

**Accesibilitate.**
- Contrast WCAG AA verificat numeric: text normal ≥ 4,5:1 pe sticlă în ambele teme; textul închis pe
  portocaliu are 6,6:1, iar portocaliul folosit ca text are 5,1:1 (luminos) și 6,8:1 (întunecat).
- Statusurile folosesc paleta Okabe–Ito (distinctă pentru daltoniști) și au mereu iconiță + etichetă;
  iconița e închisă pe galben și roz, unde albul ar fi avut contrast prea mic.
- Toate butoanele-iconiță au `aria-label` și zonă de atingere de minimum 44 px; focusul e vizibil.
- Pinul se poate muta și cu săgețile; panourile se închid cu Esc.
- Fereastra de logare folosește `<dialog>` nativ: restul paginii devine inert cât e deschisă.

**Animații și performanță.**
- Se animă doar `transform` și `opacity` (ieftine pentru GPU); blur-ul de sub fereastra de logare
  are rază fixă, iar animăm doar opacitatea stratului.
- `prefers-reduced-motion` e respectat: Motion (`MotionConfig reducedMotion="user"`), animațiile CSS
  și zborurile hărții (MapLibre sare peste animație).
- MapLibre (~1 MB) e încărcat într-un fișier separat, în paralel cu interfața; conexiunea către
  serverul de hartă e deschisă devreme (`preconnect`); biblioteca EXIF se descarcă doar la alegerea pozei.

---

## În afara scopului (deocamdată)

- Panoul de moderator (rolul `Moderator` din Identity e prevăzut în backend).
- Notificări, PWA / funcționare offline.
- Adaptarea completă pentru telefon (interfața e gândită întâi pentru PC; pe ecrane înguste
  panourile devin foi în partea de jos, fără tragere cu degetul).
