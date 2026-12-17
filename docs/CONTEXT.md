# Drum Bun: contextul proiectului (pentru backend)

> Numele aplicației: **Drum Bun** (repository `drum-bun`). Prima versiune rulează pentru Craiova.

> **Document viu.** Se actualizează la fiecare schimbare care atinge backend-ul: contract API,
> reguli de business, model de date, autentificare. Ultima actualizare: **2026-12-17**
> (detectorul YOLO real: `ml-service` + `YoloDetector`; dacă ml-service nu răspunde, raportul merge la moderator fără
> scor, cu motivul ca notă automată în istoric; anterior, 2026-12-16: pragul de respingere coborât de la 0,40 la 0,20, după testul detectorului v2; anterior, 2026-12-15: sesiunea durează 4 ore fixe de la logare, fără prelungire; panoul de administrare: rolul `Admin`, `User.isAdmin`, `/api/admin/users` cu rolul Moderator și blocarea conturilor,
> `403 AccountLocked` la logare, sesiunea verificată la fiecare cerere; anterior, 2026-12-04: crearea raportului: `POST /api/reports` cu poza, detectorul fals, pragurile în configurare, adresa prin
> Nominatim cu cache; codurile `PhotoRequired`, `PhotoTooLarge`, `UnsupportedPhotoType`; confirmările, cu 404 pentru
> respinsul altcuiva, aplicat și în mock; moderarea, cu codul `400 InvalidStatus` și 409 la doi moderatori simultan;
> job-ul care șterge respinsele la 24 h, la fiecare 10 minute; frontend-ul legat de backend, cu
> `GET /api/geocode/reverse` pentru numele străzii de sub pin).
> Structura backend-ului explicată: `backend/STRUCTURA.md`.
>
> Sursa de adevăr pentru tipuri rămâne `frontend/src/api/types.ts`; mock-ul din
> `frontend/src/api/mock/` arată exact comportamentul așteptat de la server.

---

## 1. Ce este proiectul

Lucrare de licență (Automatică și Calculatoare, Craiova): **platformă de detecție și raportare automată
a gropilor din asfalt**. Cetățeanul (logat) pune un pin pe hartă, încarcă o poză și o descriere;
serverul trimite poza la un detector YOLO și, după scor, aprobă raportul, îl respinge sau îl trimite la
un moderator. Rapoartele apar pe hartă, colorate după status. Alți cetățeni pot **confirma** o groapă
(„Am văzut-o și eu”), ceea ce îi crește **impactul**.

Platforma e demonstrativă, neoficială (nu e o sesizare către primărie).

## 2. Arhitectura (monorepo)

| Folder | Tehnologie | Stare |
|---|---|---|
| `frontend/` | React 19 + TypeScript + Vite, Tailwind 4, Motion, MapLibre (react-map-gl), TanStack Query | **gata**, rulează pe mock |
| `backend/` | ASP.NET Core Web API (.NET 10, Controllers), ASP.NET Core Identity, EF Core 10 + Npgsql + NetTopologySuite, PostgreSQL 18 + PostGIS 3.7 (local, fără Docker) | în lucru: conturi, rapoarte, confirmări, moderare, administrare și ștergerea respinselor gata; frontend-ul legat de backend; urmează login-ul cu Google (pornire: `backend/README.md`) |
| `ml-service/` | Python + FastAPI + YOLO (Ultralytics, modelul `best_v2.pt`) | **gata**: `POST /score` → scorul de groapă (pornire: `ml-service/README.md`); antrenarea în `gropi_colab_v2.ipynb`, testul pe `gropi_test/` |

Fluxul: browser → backend (cookie de sesiune) → PostgreSQL/PostGIS; backend → ml-service (poza) → scor.

În dezvoltare, Vite face proxy pentru `/api` către `BACKEND_URL` (implicit `http://localhost:5000`),
deci frontend-ul și API-ul par același domeniu (cookie fără CORS). Frontend-ul trece de pe mock pe
backend real cu `VITE_USE_MOCK=false`.

## 3. Autentificare și autorizare

- **ASP.NET Core Identity, cookie HttpOnly** (nu JWT în JavaScript). Recomandarea Microsoft pentru SPA.
  Cookie `SameSite=Lax`, `Secure` în producție.
- **Totul cere login**, inclusiv citirea hărții: `[Authorize]` pe toate endpoint-urile `/api/reports*`.
  Frontend-ul afișează doar fereastra de logare până la autentificare.
- **Utilizator** = `IdentityUser` extins cu `FirstName`, `LastName`, `City` (doar localitatea: GDPR).
- **Parolă:** minimum 8 caractere, cu literă mare, literă mică, cifră și simbol (`RequiredLength = 8`,
  `RequireUppercase`, `RequireLowercase`, `RequireDigit`, `RequireNonAlphanumeric`).
- **Google:** login extern prin Identity; după primul login, `firstName/lastName` pot veni de la Google,
  dar `city` e `null`, iar frontend-ul cere completarea profilului. Conturile Google nu au parolă
  (`hasPassword = false`).
- **Roluri:** `Moderator` (rol Identity). `User.isModerator = true` pentru moderatori; rutele
  `/api/moderation/*` au `[Authorize(Roles = "Moderator")]` → 403 `NotModerator` pentru ceilalți.
- **Rolul `Admin`** (adăugat 2026-12-06): `User.isAdmin = true`; rutele `/api/admin/*` au
  `[Authorize(Roles = "Admin")]` → 403 `NotAdmin` pentru ceilalți (inclusiv moderatori). Administratorul dă / ia rolul
  Moderator și blochează / deblochează conturi (fără ștergere). Rolul Admin nu se dă din API (doar din seed / bază).
- **Contul blocat** (2026-12-06): Identity `LockoutEnd` = „pentru totdeauna”, până la deblocare. Logarea cu parola
  corectă → **403 `AccountLocked`**; cu parola greșită tot 401 (blocarea nu se dezvăluie cui nu știe parola).
  Blocarea schimbă ștampila de securitate, deci sesiunile deschise ale contului primesc 401 la următoarea cerere.
  Un administrator nu poate fi blocat (409 `ProtectedAccount`), deci nici cel care face cererea.
- **Sesiunea e verificată la fiecare cerere** (2026-12-06, `IdentitySetup`): `SecurityStampValidator` cu
  `ValidationInterval = 0` (implicit 30 de minute) recitește contul și rolurile din bază. Un rol dat / luat contează
  imediat, fără relogare; un cont blocat sau șters primește 401 imediat. Cookie-ul **nu** se reemite la fiecare
  răspuns (`ShouldRenew = false`): un cookie nou face răspunsul `no-cache`, iar pozele n-ar mai rămâne în cache.
- **Implementat (2026-12-02), `backend/DrumBun.Api/Controllers/AuthController.cs`:**
  - cookie `DrumBun.Auth`: `HttpOnly`, `SameSite=Lax`, `Secure` în afara dezvoltării, valabil **4 ore fixe de la
    logare** (din 2026-12-06; înainte 14 zile cu prelungire): `ExpireTimeSpan = 4 h`, `SlidingExpiration = false`
    (`IdentitySetup.SessionLifetime`, `SESSION_LIFETIME_HOURS` în `types.ts`). Nici folosirea, nici schimbarea
    parolei nu o prelungesc; după 4 ore orice cerere primește 401. Frontend-ul recitește `GET /api/auth/me` o dată pe
    minut, deci revine singur la logare în cel mult un minut, fără click; fără redirecționări: nelogat → 401, fără rol → 403 `NotModerator` (sau `NotAdmin` pe `/api/admin`);
  - numele de utilizator e emailul; erorile `DuplicateUserName` / `InvalidUserName` se trimit ca `DuplicateEmail` /
    `InvalidEmail` (o singură eroare pentru același câmp, ca în mock);
  - schimbarea parolei raportează deodată `PasswordMismatch` și regulile încălcate de parola nouă (ca în mock);
    sesiunea curentă rămâne validă după schimbare;
  - limita de logare: **5 încercări pe minut de pe aceeași adresă IP** (`LoginRateLimit` în configurare), apoi 429.
    În dezvoltare toate cererile vin prin proxy-ul Vite de pe 127.0.0.1, deci limita e comună;
  - conturile demo (doar în Development): `demo@gropi.ro`, `moderator@gropi.ro` și `admin@gropi.ro` (rolul Admin,
    adăugat 2026-12-06), aceleași ca în mock.
- **Gropile demo** (doar în Development, la prima pornire, într-o bază fără rapoarte): cele 30 din
  `frontend/src/api/mock/data.ts`, identice (același generator pseudo-aleator, portat în `Data/DemoReports.cs` și
  verificat câmp cu câmp față de un instantaneu generat din `data.ts`). Ca în mock, contul demo deține primele 4 și
  prima respinsă; restul au autor `cetatean@gropi.ro`, iar confirmările vin de la `cetatean01`…`cetatean22@gropi.ro`
  (conturi fără parolă: nu se pot loga). Respinsele sunt create „acum 3–21 h”, deci după 24 h le șterge job-ul;
  pentru un demo nou: `DELETE FROM "Reports";` în baza `drumbun` și repornirea API-ului.

## 4. Statusuri și decizia automată

```
in_verificare → verificat → in_reparatie → reparat
        └──────→ respins
```

- Fiecare schimbare de status se salvează cu data (`statusHistory`).
- La `POST /api/reports`, serverul cere scorul de la ml-service și decide:
  - `confidence ≥ 0.75` → **`verificat`** (aprobat automat);
  - `0.20 ≤ confidence < 0.75` → **`in_verificare`** (merge la moderator);
  - `confidence < 0.20` → **`respins`**.
  Pragurile sunt cele din mock (`APPROVE_AT`, `REJECT_BELOW`); pe server stau în `appsettings.json`, secțiunea
  `Detection` (`ApproveAt`, `RejectBelow`), verificate la pornire (0 ≤ `RejectBelow` ≤ `ApproveAt` ≤ 1).
- **Fără scor** (decis 2026-12-17): dacă ml-service e oprit, nu răspunde în `Detection:TimeoutSeconds` (10 s) sau
  răspunde greșit, raportul **nu se pierde**: se creează `in_verificare` (la moderator), cu `confidence = null`, iar
  prima intrare din `statusHistory` are o notă automată cu motivul, ex. „Detectorul automat nu poate fi contactat
  (ml-service e oprit). Raportul a fost trimis la moderator fără scor.” Ca orice notă, o văd doar autorul și
  moderatorii. Mock-ul face la fel cu `VITE_MOCK_SCORE=fara`.
- Rapoartele `respins` nu apar pe hartă (doar în „Rapoartele mele” și la moderator).
- **Rapoartele `respins` se șterg automat la 24 de ore după respingere** (decis 2026-12-01;
  `REJECTED_TTL_HOURS` în `types.ts`), cu poza, istoricul și confirmările lor. Până atunci autorul le vede
  (în `/mine` și în `GET /api/reports/{id}`), ca să afle că au fost respinse, iar moderatorul le mai poate
  aproba (`respins → verificat`). Pe server: un job periodic (ex. `BackgroundService`, la fiecare oră).
  **Implementat (2026-12-04):** `Background/RejectedReportsCleanupJob` rulează la pornirea API-ului și apoi la
  fiecare **10 minute** (`RejectedCleanup:IntervalMinutes`); logica e în `Services/RejectedReportsCleanup`. Se șterge
  un raport respins acum, a cărui **ultimă** intrare `respins` din istoric are cel puțin 24 h (ca `deletionTime` din
  `lib/status.ts`: exact la 24 h, nu cu o milisecundă înainte). Condiția se verifică din nou chiar în comanda
  `DELETE`, deci un raport aprobat de moderator în ultima clipă nu se mai șterge. Istoricul și confirmările se șterg în
  cascadă (cheile străine), poza de pe disc după aceea (pozele demo `/mock/...` nu sunt ale serverului și se ignoră).
  Diferență față de mock: mock-ul șterge la fiecare citire; serverul, cel mult 10 minute mai târziu (frontend-ul arată
  atunci „Se șterge automat în mai puțin de o oră”). O eroare într-o rulare (ex. baza oprită) nu oprește job-ul.
  Momentul respingerii = ultima intrare `respins` din `statusHistory`.

**Schimbările de status făcute de moderator** (adăugat 2026-12-01; sursa: `STATUS_TRANSITIONS` din `types.ts`):

| Din | În |
|---|---|
| `in_verificare` | `verificat`, `respins` |
| `verificat` | `in_reparatie`, `respins` |
| `in_reparatie` | `reparat` |
| `reparat` | – (final) |
| `respins` | `verificat` (anulează o respingere greșită a detectorului) |

Orice altă trecere → 409 `InvalidTransition`. Fiecare schimbare adaugă o intrare în `statusHistory`,
cu nota opțională a moderatorului (max. 300 de caractere). Cine a schimbat statusul se salvează pe server,
dar nu se trimite în răspuns. **Nota o văd doar autorul raportului și moderatorii** (decis 2026-12-02); pentru
ceilalți utilizatori, `note` vine `null`.

## 5. Contractul API

Toate răspunsurile sunt JSON, cu chei camelCase. Erorile de validare urmează `ValidationProblem`:
`{ "errors": { "CodEroare": ["mesaj"] } }`. Frontend-ul traduce **codurile** în română, deci contează
numele codurilor, nu textul.

### Tipuri

```ts
type ReportStatus = "in_verificare" | "verificat" | "in_reparatie" | "reparat" | "respins";

interface Address {
  street: string | null;        // ex. „Strada Olteț 7”; null dacă punctul nu e lângă o stradă
  area: string | null;          // cartier / localitate, ex. „Centru, Craiova”
}

interface Report {
  id: string;
  lat: number;
  lng: number;
  address: Address | null;      // completată de server la creare; null dacă geocodarea a eșuat
  description: string | null;   // max 500 caractere
  photoUrl: string;             // ex. „/api/photos/{guid}.jpg” (sub /api, ca să treacă prin proxy-ul Vite)
  status: ReportStatus;
  confidence: number | null;    // scorul detectorului, 0..1
  createdAt: string;            // ISO 8601
  statusHistory: { status: ReportStatus; at: string; note?: string | null }[];  // note = nota moderatorului sau motivul „fără scor”
  confirmations: number;        // câți utilizatori (în afară de autor) au confirmat
  confirmedByMe: boolean;       // calculat pentru utilizatorul care face cererea
  isMine: boolean;              // calculat pentru utilizatorul care face cererea
}

interface ConfirmationState { confirmations: number; confirmedByMe: boolean; }

interface User {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  city: string | null;
  hasPassword: boolean;         // false = cont doar prin Google
  isModerator: boolean;         // are rolul Moderator
  isAdmin: boolean;             // are rolul Admin (panoul de administrare)
}

interface AdminUser extends User {  // un cont, așa cum îl vede administratorul
  isLocked: boolean;            // blocat de un administrator
  reports: number;              // câte rapoarte a creat
  confirmations: number;        // câte gropi ale altora a confirmat
}

interface ModerationReport extends Report {
  priority: number;             // 0–100, calculat de server la fiecare cerere (vezi „Prioritatea”)
}

interface ChangeStatusInput { status: ReportStatus; note?: string; }   // note: max. 300 caractere
```

Autorul unui raport (`AuthorId`) **nu** se trimite niciodată; frontend-ul primește doar `isMine`.

### Rapoarte (toate cer login)

| Metodă | Ruta | Răspuns / note |
|---|---|---|
| GET | `/api/reports?bbox=minLng,minLat,maxLng,maxLat` | GeoJSON `FeatureCollection<Point>`; `properties` = `Report` fără `lat`/`lng` |
| GET | `/api/reports/{id}` | `Report` (404 dacă nu există; un raport **respins** îl văd doar autorul și moderatorii, altfel 404) |
| POST | `/api/reports` | multipart: `photo` (JPEG ≤ 1600 px, fără EXIF), `lat`, `lng`, `description?` → **201** + `Report`; statusul spune rezultatul; 400 `PhotoRequired`, 413 `PhotoTooLarge`, 415 `UnsupportedPhotoType`, 400 `InvalidCoordinates`, 400 `DescriptionTooLong` |
| GET | `/api/reports/mine` | `Report[]` ale utilizatorului, cele mai noi primele, **inclusiv respinse** |
| GET | `/api/reports/nearby?lat=&lng=&radius=30` | `Report[]` la cel mult `radius` metri, **cele mai apropiate primele**, fără cele respinse |
| POST | `/api/reports/{id}/confirm` | `ConfirmationState`; 403 `OwnReport`, 409 `StatusNotConfirmable`, 404 |
| DELETE | `/api/reports/{id}/confirm` | `ConfirmationState` (idempotent) |

**Detalii de implementare pentru confirmări** (2026-12-04, `ConfirmationService`):
- Ordinea verificărilor: raportul trebuie să existe **și să fie vizibil** pentru utilizator, altfel 404 (un respins al
  altcuiva „nu există”, ca la `GET {id}`; regula s-a adăugat și în mock); apoi `OwnReport` (403), apoi
  `StatusNotConfirmable` (409). Un moderator care confirmă un respins primește deci 409, nu 404.
- `confirmations` și `confirmedByMe` din răspuns se citesc din bază după salvare (includ și confirmările altora).
- Cereri simultane ale aceleiași persoane (ex. dublu-click): cheia primară `(ReportId, UserId)` lasă să treacă una
  singură; celelalte primesc același răspuns 200, nu o eroare. La fel la `DELETE` (rândul șters deja de altă cerere).
- Retragerea merge pentru orice status (și după ce groapa e reparată); pe propriul raport întoarce starea, fără eroare.

**Detalii de implementare pentru citire** (2026-12-02, `ReportsController` + `ReportQueryService`):
- `bbox`: 4 numere „minLng,minLat,maxLng,maxLat” (punct zecimal), altfel **400 `InvalidBBox`**. Valorile din afara
  [-180, 180] sunt acceptate (harta le trimite când e micșorată mult). Filtrul e „punct în dreptunghiul lng/lat”
  (`Location::geometry && ST_MakeEnvelope(...)`, cu index GiST pe expresie), exact ca în mock.
- `nearby`: fără `lat` / `lng` valide → **400 `InvalidCoordinates`**; `radius` implicit 30, limitat la 0–200 m.
  Distanța e calculată de PostGIS pe elipsoid (`ST_DWithin` / `ST_Distance` pe geography); mock-ul folosește
  formula haversine (sferă), deci la limita razei pot apărea diferențe de câțiva centimetri.
- `{id}` care nu e un GUID → 404 (ca un raport inexistent).
- Orele, ca `toISOString()` din JavaScript: UTC, exact 3 zecimale, ex. `2026-12-02T12:00:00.000Z`.
- Orice `DomainException` devine `ValidationProblem` cu codul ca cheie, într-un singur loc (`DomainExceptionHandler`).

**Detalii de implementare pentru creare** (2026-12-04, `ReportsController.Create` + `ReportService`):
- Ordinea: validările ieftine întâi (poza, coordonatele, descrierea), apoi detectorul (`IDetector`), decizia după
  praguri, adresa (`IGeocoder`), poza pe disc (`IPhotoStorage`) și raportul în bază. O cerere greșită nu ajunge la
  detector, la Nominatim sau pe disc; dacă salvarea în bază eșuează, poza scrisă se șterge (fără fișiere orfane).
- Poza: tipul se află din **primii octeți ai conținutului** (semnătura JPEG / PNG / WebP), nu din numele sau tipul
  declarat de client; max. **5 MB** (exact 5 MB e permis). Lipsă sau goală → 400 `PhotoRequired`; prea mare →
  413 `PhotoTooLarge`; alt format (ex. HEIC, GIF, text) → 415 `UnsupportedPhotoType`.
- `lat` / `lng` se citesc **cu punct zecimal** (InvariantCulture), oricare ar fi limba sistemului; lipsă, text,
  virgulă zecimală sau în afara limitelor → 400 `InvalidCoordinates`.
- Răspunsul: **201 Created**, antetul `Location: /api/reports/{id}` și `Report` (`isMine = true`, 0 confirmări).
  Istoricul: `in_verificare`, plus decizia detectorului (`verificat` / `respins`) la același moment, ca în mock.
  Orele se salvează tăiate la milisecunde, deci răspunsul e identic cu ce se citește apoi.
- **Detectorul real** (`YoloDetector`, 2026-12-17): `POST {Detection:MlServiceUrl}/score` (implicit
  `http://localhost:8001`), formular cu câmpul `photo`; răspunsul `{"score": 0..1}` = cea mai mare încredere a
  casetelor `groapa` din modelul YOLO v2 (clasele groapă / capac / con, `agnostic_nms`, deci un capac nu e numărat
  și ca groapă). Orice problemă (conexiune refuzată, timeout, cod ≠ 2xx, JSON greșit, scor în afara 0..1) →
  fără scor, cu motivul (vezi regulile din secțiunea 4); anularea cererii de către client merge mai departe.
- **Detectorul fals** (`FakeDetector`): folosit doar când `Detection:MlServiceUrl` e gol; ca mock-ul, aprobă orice
  poză (scor 0,80–0,97); `Detection:FakeScore` (ex. 0.5 sau 0.1) dă un scor fix (ca `VITE_MOCK_SCORE`).
- **Pozele:** pe disc, în `Photos:Folder` (implicit `backend/DrumBun.Api/photos/`, ignorat de Git), cu nume
  `{guid}.{jpg|png|webp}`; `photoUrl = /api/photos/{nume}`. `GET /api/photos/{nume}` **cere login** (ca restul;
  browserul trimite cookie-ul și pentru `<img>`), acceptă doar nume generate de server (fără `../`), 404 altfel;
  `Cache-Control: private, max-age=2592000, immutable` (o poză nu se schimbă).
- **Adresa:** `NominatimGeocoder` (aceeași interpretare ca `geocode.ts`), învelit în `CachedGeocoder` (decorator):
  coordonate rotunjite la 4 zecimale (~11 m), max. 10 000 de locuri ținute minte 7 zile, rezultatele fără adresă
  nu se țin minte. Cel mult **o cerere pe secundă** pentru tot serverul; User-Agent generic
  (`Geocoding:UserAgent`, fără date personale); după 5 s fără răspuns (`Geocoding:TimeoutSeconds`) sau la orice
  eroare a serviciului → `address = null`, raportul se creează oricum. Străzile mai lungi de 200 de caractere se taie.
- Protecția CSRF pentru POST: cookie-ul e `SameSite=Lax`, deci browserul nu îl trimite la un POST venit de pe alt site.

### Moderare (doar rolul `Moderator`; altfel 403 `NotModerator`)

| Metodă | Ruta | Răspuns / note |
|---|---|---|
| GET | `/api/moderation/reports?status=` | `ModerationReport[]`: toate rapoartele (inclusiv respinse), opțional doar cu un status; sortate după `priority` descrescător, apoi cele mai noi primele |
| POST | `/api/moderation/reports/{id}/status` | corp `ChangeStatusInput` → `Report`; 409 `InvalidTransition`, 404 |

**Detalii de implementare pentru moderare** (2026-12-04, `ModerationController` + `ModerationService`):
- `status` (în filtru și în corp) e textul din contract (`in_verificare`, …); gol în filtru = toate; alt text (ex.
  `Pending`, `xyz`) sau lipsă în corp → **400 `InvalidStatus`** (cod nou; mock-ul întorcea o listă goală, dar
  frontend-ul trimite doar statusuri valide).
- Lista: toate rapoartele (inclusiv respinse), `priority` calculată în C# (`PriorityCalculator`, ca
  `lib/priority.ts`), sortate după prioritate descrescător, apoi `createdAt` descrescător, apoi după `id`.
- Schimbarea statusului: întâi trecerea (409 `InvalidTransition`), apoi nota (`Trim()`, goală → `null`, peste 300 →
  400 `NoteTooLong`). Se salvează și moderatorul (`ChangedById`), care nu se trimite în răspuns. Răspunsul e raportul
  recitit din bază (cu nota, vizibilă pentru moderator).
- **Doi moderatori în același timp:** `Reports` are o versiune a rândului (coloana de sistem `xmin` din PostgreSQL,
  concurență optimistă, migrația `AddReportVersion`, fără SQL). Dacă raportul s-a schimbat între citire și salvare,
  nu se salvează nimic și răspunsul e **409 `InvalidTransition`**: exact cazul pe care frontend-ul îl tratează deja
  („altcineva a schimbat statusul între timp”, reîncarcă lista).
- `403 NotModerator` vine acum cu codul în `errors` (înainte de 2026-12-04 corpul răspunsului îl pierdea; toate
  erorile cu cod se scriu acum într-un singur loc, `Infrastructure/ApiProblem.cs`).

### Cont

| Metodă | Ruta | Corp | Răspuns |
|---|---|---|---|
| GET | `/api/auth/me` | – | `User`, sau **401** dacă nu e logat (frontend-ul tratează 401 ca „nelogat”) |
| POST | `/api/auth/register` | `{ email, password, firstName, lastName, city }` | `User` + cookie; 400 cu `DuplicateEmail`, `PasswordTooShort`, `PasswordRequiresUpper`, `PasswordRequiresLower`, `PasswordRequiresDigit`, `PasswordRequiresNonAlphanumeric`, `InvalidEmail` |
| POST | `/api/auth/login` | `{ email, password }` | `User` + cookie; **401** la date greșite; **403 `AccountLocked`** la cont blocat (doar cu parola corectă); 429 la prea multe încercări |
| POST | `/api/auth/logout` | – | 204 |
| PUT | `/api/auth/me` | `{ firstName, lastName, city }` | `User` |
| POST | `/api/auth/password` | `{ currentPassword, newPassword }` | 204; 400 `PasswordMismatch` (parola actuală greșită) + codurile de parolă |
| GET | `/api/auth/google?returnUrl=...` | – | redirect la Google și înapoi la `returnUrl`, logat |

### Administrare (doar rolul `Admin`; altfel 403 `NotAdmin`)

| Metodă | Ruta | Răspuns / note |
|---|---|---|
| GET | `/api/admin/users` | `AdminUser[]`: toate conturile; întâi administratorii, apoi moderatorii, apoi restul, fiecare grupă după email. Căutarea și filtrele se fac în frontend (conturile sunt puține) |
| POST | `/api/admin/users/{id}/moderator` | `AdminUser`: îi dă rolul Moderator (idempotent); 404 dacă nu există |
| DELETE | `/api/admin/users/{id}/moderator` | `AdminUser`: îi ia rolul Moderator (idempotent); 404 |
| POST | `/api/admin/users/{id}/lock` | `AdminUser`: blochează contul; **409 `ProtectedAccount`** pentru un administrator; 404 |
| DELETE | `/api/admin/users/{id}/lock` | `AdminUser`: deblochează contul; 404 |

`reports` și `confirmations` se numără în aceeași interogare (subinterogări SQL). Contul blocat își păstrează
rapoartele și confirmările.

### Geocodare (cere login)

| Metodă | Ruta | Răspuns |
|---|---|---|
| GET | `/api/geocode/reverse?lat=&lon=` | `{ address: { road, suburb } }`, forma Nominatim citită de `geocode.ts`; `road` = strada cu număr, `suburb` = zona („Centru, Craiova”); adresă negăsită → `road`/`suburb` `null` (tot 200); 400 `InvalidCoordinates` |

Parametrul e **`lon`**, ca la Nominatim (nu `lng`); ceilalți parametri trimiși de frontend (`format`, `zoom`,
`addressdetails`, `accept-language`) se ignoră. Răspunsul vine din același cache ca adresa salvată la creare
(`CachedGeocoder`), deci pinul și raportul arată aceeași adresă.

### Sănătate (fără login)

| Metodă | Ruta | Răspuns |
|---|---|---|
| GET | `/api/health` | text `Healthy` (200) dacă API-ul rulează și ajunge la baza de date, altfel `Unhealthy` (503); nu expune date |

## 6. Reguli de business

**Confirmări („Am văzut-o și eu”)** — adăugate 2026-11-24
- O singură confirmare per (utilizator, raport): garantată de cheia primară a tabelului.
- Autorul nu își poate confirma raportul → 403 `OwnReport`.
- Se pot confirma doar statusurile `in_verificare`, `verificat`, `in_reparatie` → altfel 409 `StatusNotConfirmable`.
- Confirmarea se poate retrage (`DELETE`).
- `confirmations` = impactul; moderatorul își va sorta lista după el.
- Nu cerem ca utilizatorul să fie fizic lângă groapă (decizie conștientă; se poate adăuga ulterior).

**Prioritatea pentru moderator** — decisă 2026-12-01
- `priority = round(50 × confidence + 50 × min(confirmations, 20) / 20)`, între 0 și 100
  (`confidence = null` contează 0). Implementarea de referință: `frontend/src/lib/priority.ts`.
- Se calculează la fiecare cerere, nu se salvează: confirmările se schimbă des.
- `confidence` = cât de sigur e YOLO că în poză e o groapă, **nu** cât de mare e groapa.
- **Respins:** o „gravitate” calculată din suprafața gropilor în poză. Mărimea din poză depinde de
  perspectivă (cât de aproape e făcută poza), deci nu e o măsură corectă.
- Plafonul de 20 de confirmări: o groapă foarte populară nu le acoperă complet pe cele noi, sigure.

**Gropi duplicate**
- La raportare, după ce utilizatorul pune pinul, frontend-ul cere `/nearby` cu raza de **30 m**.
  Dacă există o groapă, îi propune „E aceeași? Da, o confirm” în loc de un raport nou.
- Serverul ar putea respinge sau grupa și el rapoartele duplicate; deocamdată decizia e a utilizatorului.

**Poze**
- Frontend-ul trimite JPEG redimensionat la latura mare de 1600 px, fără metadate EXIF.
- HEIC nu e acceptat de frontend. Serverul validează tipul (JPEG / PNG / WebP, după conținut) și mărimea (max. 5 MB);
  detaliile, la „Detalii de implementare pentru creare” (§5).

**Adresa gropii (`address`)** — adăugată 2026-12-01
- La `POST /api/reports`, serverul află adresa din coordonate (geocodare inversă, prin proxy-ul cu cache de
  mai jos) și o **salvează în raport**, o singură dată. Nu se recalculează la fiecare citire.
- Motiv: panoul de detaliu și viitorul panou de moderator afișează adresa pentru multe rapoarte odată;
  Nominatim permite o singură cerere pe secundă, deci nu se poate cere pentru fiecare raport afișat.
- Dacă geocodarea eșuează, raportul se creează oricum, cu `address = null` (frontend-ul arată coordonatele).
- Răspunsul folosește aceleași câmpuri ca Nominatim, prelucrate: `street` = drum + număr, `area` = cartier, oraș.

**Geocodare inversă (numele străzii)**
- Frontend-ul cere numele străzii de sub pin cu debounce 0,6 s și coordonate rotunjite la ~11 m.
- Cu backend-ul (2026-12-04, pasul 10): `VITE_GEOCODER_URL=/api/geocode` în `frontend/.env.local`, deci cererea
  merge la `GET /api/geocode/reverse` (§5), nu direct la Nominatim. Toți utilizatorii împart același cache și
  aceeași limită de 1 cerere/s, iar coordonatele lor nu ajung la un serviciu extern împreună cu IP-ul lor.
  Endpoint-ul cere login, ca nimeni din afară să nu consume limita Nominatim.
- Cu mock-ul (fără backend), `VITE_GEOCODER_URL` rămâne gol și frontend-ul cheamă direct Nominatim.

## 7. Modelul de date (PostgreSQL + PostGIS)

Implementat în `backend/DrumBun.Api/Data/AppDbContext.cs`; migrații: `InitialReports`, `AddIdentity`, `AddMapIndex`
(2026-12-02), `AddReportVersion` (2026-12-04: `xmin` ca versiune a rândului, fără coloană nouă).
Cheile străine spre conturi: `Reports.AuthorId` → `Restrict` (un cont cu rapoarte nu se șterge din greșeală),
`ReportStatusHistory.ChangedById` → `SetNull` (istoricul rămâne), `ReportConfirmations.UserId` → `Cascade`.

```
AspNetUsers            (Identity) + FirstName varchar(60), LastName varchar(60), City varchar(80) -- null până la completare
AspNetRoles, AspNetUserRoles, ...       (Identity; rolul „Moderator”)

Reports
  Id               uuid PK                  -- generat de Report.Create
  AuthorId         text                     -- index (pentru /mine); FK → AspNetUsers
  Location         geography(Point, 4326)   -- index GiST (distanțe) + GiST pe Location::geometry (harta); X = lng, Y = lat
  AddressStreet    varchar(200) null        -- din geocodare, la creare
  AddressArea      varchar(200) null        -- ambele null = address null
  Description      varchar(500) null
  PhotoUrl         varchar(300)             -- adresa publică, ex. /api/photos/{guid}.jpg
  Status           varchar(20)              -- textul din contract: in_verificare, verificat, ...
  Confidence       double precision null    -- nu real: aceeași valoare ca în JavaScript, deci aceeași prioritate
  CreatedAt        timestamptz              -- UTC

ReportStatusHistory
  Id bigint identity PK                     -- păstrează și ordinea intrărilor cu aceeași oră
  ReportId FK (cascade), Status varchar(20), At timestamptz   -- sursa pentru statusHistory
  Note varchar(300) null                    -- nota moderatorului
  ChangedById text null                     -- moderatorul (null = decizia automată); nu se trimite

ReportConfirmations
  ReportId FK (cascade), UserId text, CreatedAt timestamptz
  PRIMARY KEY (ReportId, UserId)            -- o singură confirmare de persoană
```

Ștergerea unui raport șterge în cascadă istoricul și confirmările lui (folosit de job-ul pentru respinse).

**Coduri de eroare noi, din regulile domeniului** (frontend-ul validează deja aceste limite înainte de trimitere,
deci apar doar dacă cineva ocolește interfața): `400 DescriptionTooLong` (peste 500 de caractere) și
`400 InvalidCoordinates` la `POST /api/reports`; `400 NoteTooLong` (peste 300) la `POST .../status`.
La `POST /api/reports`, pentru poză (2026-12-04): `400 PhotoRequired`, `413 PhotoTooLarge`, `415 UnsupportedPhotoType`.
Frontend-ul afișează un mesaj general de eroare pentru ele (validează deja poza înainte de trimitere).

Interogări PostGIS utile:
- harta: `Location && ST_MakeEnvelope(minLng, minLat, maxLng, maxLat, 4326)`;
- duplicate: `ST_DWithin(Location, ST_MakePoint(lng, lat)::geography, 30)` `ORDER BY ST_Distance(...)`.

`confirmations` se poate calcula cu `COUNT` sau ține denormalizat în `Reports` (actualizat în aceeași tranzacție).

## 8. Jurnalul deciziilor

| Data | Decizie |
|---|---|
| 2026-11-18 | Cookie HttpOnly (Identity) în loc de JWT; Google login; profil = nume, prenume, localitate |
| 2026-11-20 | Harta e accesibilă doar după login (`[Authorize]` și pe citire) |
| 2026-11-20 | Schimbare parolă prin `POST /api/auth/password` (cod `PasswordMismatch`) |
| 2026-11-24 | Confirmări „Am văzut-o și eu” (impact), reguli OwnReport / StatusNotConfirmable |
| 2026-11-24 | Căutare de gropi apropiate (`/nearby`, 30 m) pentru a evita duplicatele |
| 2026-11-24 | Numele străzii din Nominatim; de mutat în spatele unui proxy din backend |
| 2026-12-01 | Adresa gropii (`address`) salvată în raport la creare, afișată în detaliu (secțiunea „Locație”) |
| 2026-12-01 | Moderare: `User.isModerator`, `GET /api/moderation/reports`, `POST .../status` cu notă, tranzițiile permise |
| 2026-12-01 | Prioritate = 50 × încredere + 50 × min(confirmări, 20)/20; „gravitatea” din suprafața gropii, respinsă (perspectivă) |
| 2026-12-01 | Rapoartele respinse se șterg automat la 24 h după respingere; până atunci le vede autorul și moderatorul |
| 2026-12-02 | Backend: .NET 10 + Controllers (SOLID/OOP), PostgreSQL 18 local + PostGIS 3.7 (fără Docker), EF Core 10 |
| 2026-12-02 | Nota moderatorului: vizibilă doar autorului și moderatorilor; pozele servite la `/api/photos/...`; login Google la final |
| 2026-12-02 | Baza: utilizatorul `drumbun` fără drepturi de administrator, bazele `drumbun` + `drumbun_test`, PostGIS instalat de `postgres` (`backend/database/setup.sql`); pachete 10.x (EF Core Npgsql 10.0.4), nu 11.x (cer .NET 11); `GET /api/health` |
| 2026-12-02 | Modelul de date implementat (migrația `InitialReports`): `Confidence` ca `double precision` (nu `real`), statusul salvat ca textul din contract, `PhotoUrl` în loc de `PhotoPath`; codurile `DescriptionTooLong`, `InvalidCoordinates`, `NoteTooLong`; în Development migrațiile se aplică automat la pornire |
| 2026-12-02 | Conturi implementate (Identity + `/api/auth/*`, fără Google): cookie `DrumBun.Auth`, 5 logări/minut/IP, `DuplicateUserName` → `DuplicateEmail`, conturile demo din mock; FK-uri spre `AspNetUsers` (Restrict / SetNull / Cascade) |
| 2026-12-02 | Citirea rapoartelor implementată (bbox / {id} / mine / nearby): cod nou `400 InvalidBBox`; bbox ca dreptunghi lng/lat pe `geometry` (migrația `AddMapIndex`), nearby pe `geography` (metri); orele cu 3 zecimale ca în JavaScript; cele 30 de gropi demo identice cu mock-ul |
| 2026-12-06 | Panoul de administrare (înaintea login-ului cu Google): rolul `Admin`, contul demo `admin@gropi.ro`, `User.isAdmin`, `/api/admin/users` (lista cu activitate, rolul Moderator, blocarea fără ștergere); coduri noi `403 NotAdmin`, `403 AccountLocked`, `409 ProtectedAccount`; pagina `/admin` în frontend (tabel, căutare, filtre, confirmare pe rând) |
| 2026-12-06 | Sesiunea durează 4 ore fixe de la logare (cerut de autor; înainte: 14 zile, prelungite cât e folosită); frontend-ul verifică `/api/auth/me` o dată pe minut și revine singur la logare; mock-ul expiră la fel |
| 2026-12-06 | Sesiunea verificată în bază la fiecare cerere (`ValidationInterval = 0`, fără reemiterea cookie-ului): rolurile și blocarea contează imediat; în frontend, orice 401 în timpul lucrului întoarce la logare, iar erorile 4xx nu se mai reîncearcă |
| 2026-12-06 | Intro 3D doar în frontend (fără schimbări de API): Craiova cu clădiri ridicate se rotește în spatele logării, iar după logare camera aterizează în harta plată; doar MapLibre, fără biblioteci noi |
| 2026-12-17 | Detectorul YOLO real legat de backend: `ml-service` (FastAPI, `POST /score`, modelul v2, scorurile identice cu testul pe 118 poze) și `YoloDetector` (`Detection:MlServiceUrl`, `TimeoutSeconds` 10). Decis cu autorul: dacă ml-service e oprit sau greșește, raportul merge la moderator fără scor (`confidence = null`), iar motivul se scrie ca notă automată pe prima intrare din istoric (fără câmpuri noi în contract); moderatorul vede „fără scor” la prioritate. Mock-ul: `VITE_MOCK_SCORE=fara` |
| 2026-12-16 | Pragul de respingere coborât de la 0,40 la 0,20 (aprobarea rămâne 0,75), după testul modelului YOLO v2 (clasele groapă / capac / con) pe 44 de poze cu gropi și 30 fără: la 0,40 respingea automat 10 gropi reale, la 0,20 doar 7, cu 6 din 30 poze fără groapă trimise la moderator. O groapă reală respinsă se șterge singură în 24 h, deci respingerea trebuie să fie sigură. Mock-ul (`REJECT_BELOW`), datele demo și testele, aliniate |
| 2026-12-15 | Clădirile 3D scoase; rămâne orașul din unghi, rotindu-se, fără texte, cu blur doar pe margini. Ecran de pornire cu pinul portocaliu care pulsează. Locația se cere la fiecare logare și se uită la deconectare, când camera revine deasupra orașului. Doar frontend, fără schimbări de API |
| 2026-12-04 | Lustruire frontend ↔ backend: nota moderatorului afișată autorului în detaliul raportului (`ReportDetail.tsx`, ca în Dashboard); la deconectare se golește tot cache-ul frontend-ului (rapoartele au `isMine` / `confirmedByMe` / nota calculate pentru cel logat), iar harta nelogată nu mai arată gropile sesiunii anterioare |
| 2026-12-04 | Frontend-ul legat de backend (`VITE_USE_MOCK=false`), parcurs complet în browser fără nepotriviri; `GET /api/geocode/reverse` (cere login, forma Nominatim, același cache ca la creare) pentru pinul din formular |
| 2026-12-04 | Ștergerea respinselor implementată: `BackgroundService` la pornire + la fiecare 10 minute, 24 h de la ultima respingere, condiția verificată din nou în `DELETE`, cu poza |
| 2026-12-04 | Moderarea implementată: cod nou `400 InvalidStatus`; doi moderatori simultan → 409 `InvalidTransition` (concurență optimistă cu `xmin`); corpul lui `403 NotModerator` reparat (`errors.NotModerator` lipsea) |
| 2026-12-04 | Confirmările implementate (`ConfirmationService`): 404 și pentru respinsul altcuiva la `POST`/`DELETE .../confirm` (ca la `GET {id}`; aplicat și în mock), cererile simultane tratate prin cheia primară |
| 2026-12-04 | Crearea raportului implementată: 201 + `Location`; tipul pozei după conținut, max. 5 MB; codurile `PhotoRequired` (400), `PhotoTooLarge` (413), `UnsupportedPhotoType` (415); pozele pe disc, servite cu login la `/api/photos/{guid}.ext`; detector fals + praguri în `appsettings.json` (`Detection`); adresa prin Nominatim cu cache (4 zecimale, 7 zile), 1 cerere/s, timeout 5 s → `null`; coordonatele din formular citite cu punct zecimal |

## 9. De făcut în backend (lista de pornire)

- [x] Proiect ASP.NET Core + Identity (cookie) + EF Core cu PostgreSQL/PostGIS (NetTopologySuite).
- [x] Endpoint-urile din secțiunea 5, cu `[Authorize]`, cu aceleași coduri de eroare (fără login Google).
- [ ] Login Google (extern) + redirect înapoi la frontend.
- [x] Upload poză (stocare locală, servită la `/api/photos/...`), validare tip (JPEG / PNG / WebP) și mărime (max. 5 MB).
- [x] Client HTTP către ml-service (`YoloDetector`), cu raportul la moderator când nu răspunde; [x] praguri 0,75 / 0,20 din configurare.
- [x] Tabelele de status și confirmări; `confirmedByMe` / `isMine` calculate per utilizator.
- [x] Geocodare cu cache la `POST /api/reports` pentru `address` și endpoint-ul proxy pentru pinul din frontend.
- [x] Frontend-ul legat de backend și verificat în browser (logare, hartă, raportare, confirmare, „Rapoartele mele”,
      Dashboard).
- [x] Rol Moderator (seed: un cont de moderator) + `isModerator` în `User`.
- [x] `GET /api/moderation/reports` (prioritatea calculată în C#) și `POST .../status` cu
      verificarea tranzițiilor și nota în `ReportStatusHistory`.
- [x] Job periodic: ștergerea rapoartelor respinse de peste 24 h (cu poza și confirmările).
- [x] Panoul de administrare: rolul Admin (seed: `admin@gropi.ro`), lista conturilor, rolul Moderator, blocarea.
- [ ] Ideile amânate pentru backend: [`docs/IDEI-BACKEND.md`](IDEI-BACKEND.md).
