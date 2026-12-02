# Drum Bun: contextul proiectului (pentru backend)

> Numele aplicației: **Drum Bun** (repository `drum-bun`). Prima versiune rulează pentru Craiova.

> **Document viu.** Se actualizează la fiecare schimbare care atinge backend-ul: contract API,
> reguli de business, model de date, autentificare. Ultima actualizare: **2026-12-02**
> (deciziile pentru backend: .NET 10 + Controllers, PostgreSQL local + PostGIS fără Docker; nota moderatorului
> vizibilă doar autorului și moderatorilor; pozele la `/api/photos`). Planul pe pași: `docs/HANDOFF-backend.md`.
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
| `backend/` | ASP.NET Core Web API (.NET 10, Controllers), ASP.NET Core Identity, EF Core 10 + Npgsql + NetTopologySuite, PostgreSQL 18 + PostGIS 3.7 (local, fără Docker) | în lucru: baza și scheletul gata (plan: `docs/HANDOFF-backend.md`, pornire: `backend/README.md`) |
| `ml-service/` | Python + FastAPI + YOLO | de făcut (există `gropi_colab.ipynb`, set de test în `gropi_test/`) |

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

## 4. Statusuri și decizia automată

```
in_verificare → verificat → in_reparatie → reparat
        └──────→ respins
```

- Fiecare schimbare de status se salvează cu data (`statusHistory`).
- La `POST /api/reports`, serverul cere scorul de la ml-service și decide:
  - `confidence ≥ 0.75` → **`verificat`** (aprobat automat);
  - `0.40 ≤ confidence < 0.75` → **`in_verificare`** (merge la moderator);
  - `confidence < 0.40` → **`respins`**.
  Pragurile sunt cele din mock (`APPROVE_AT`, `REJECT_BELOW`); se pot muta în configurare.
- Rapoartele `respins` nu apar pe hartă (doar în „Rapoartele mele” și la moderator).
- **Rapoartele `respins` se șterg automat la 24 de ore după respingere** (decis 2026-12-01;
  `REJECTED_TTL_HOURS` în `types.ts`), cu poza, istoricul și confirmările lor. Până atunci autorul le vede
  (în `/mine` și în `GET /api/reports/{id}`), ca să afle că au fost respinse, iar moderatorul le mai poate
  aproba (`respins → verificat`). Pe server: un job periodic (ex. `BackgroundService`, la fiecare oră).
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
  statusHistory: { status: ReportStatus; at: string; note?: string | null }[];  // note = nota moderatorului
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
| POST | `/api/reports` | multipart: `photo` (JPEG ≤ 1600 px, fără EXIF), `lat`, `lng`, `description?` → `Report`; statusul spune rezultatul |
| GET | `/api/reports/mine` | `Report[]` ale utilizatorului, cele mai noi primele, **inclusiv respinse** |
| GET | `/api/reports/nearby?lat=&lng=&radius=30` | `Report[]` la cel mult `radius` metri, **cele mai apropiate primele**, fără cele respinse |
| POST | `/api/reports/{id}/confirm` | `ConfirmationState`; 403 `OwnReport`, 409 `StatusNotConfirmable`, 404 |
| DELETE | `/api/reports/{id}/confirm` | `ConfirmationState` (idempotent) |

### Moderare (doar rolul `Moderator`; altfel 403 `NotModerator`)

| Metodă | Ruta | Răspuns / note |
|---|---|---|
| GET | `/api/moderation/reports?status=` | `ModerationReport[]`: toate rapoartele (inclusiv respinse), opțional doar cu un status; sortate după `priority` descrescător, apoi cele mai noi primele |
| POST | `/api/moderation/reports/{id}/status` | corp `ChangeStatusInput` → `Report`; 409 `InvalidTransition`, 404 |

### Cont

| Metodă | Ruta | Corp | Răspuns |
|---|---|---|---|
| GET | `/api/auth/me` | – | `User`, sau **401** dacă nu e logat (frontend-ul tratează 401 ca „nelogat”) |
| POST | `/api/auth/register` | `{ email, password, firstName, lastName, city }` | `User` + cookie; 400 cu `DuplicateEmail`, `PasswordTooShort`, `PasswordRequiresUpper`, `PasswordRequiresLower`, `PasswordRequiresDigit`, `PasswordRequiresNonAlphanumeric`, `InvalidEmail` |
| POST | `/api/auth/login` | `{ email, password }` | `User` + cookie; **401** la date greșite; 429 la prea multe încercări |
| POST | `/api/auth/logout` | – | 204 |
| PUT | `/api/auth/me` | `{ firstName, lastName, city }` | `User` |
| POST | `/api/auth/password` | `{ currentPassword, newPassword }` | 204; 400 `PasswordMismatch` (parola actuală greșită) + codurile de parolă |
| GET | `/api/auth/google?returnUrl=...` | – | redirect la Google și înapoi la `returnUrl`, logat |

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
- HEIC nu e acceptat de frontend. Serverul ar trebui să valideze tipul și dimensiunea (ex. max. 5 MB).

**Adresa gropii (`address`)** — adăugată 2026-12-01
- La `POST /api/reports`, serverul află adresa din coordonate (geocodare inversă, prin proxy-ul cu cache de
  mai jos) și o **salvează în raport**, o singură dată. Nu se recalculează la fiecare citire.
- Motiv: panoul de detaliu și viitorul panou de moderator afișează adresa pentru multe rapoarte odată;
  Nominatim permite o singură cerere pe secundă, deci nu se poate cere pentru fiecare raport afișat.
- Dacă geocodarea eșuează, raportul se creează oricum, cu `address = null` (frontend-ul arată coordonatele).
- Răspunsul folosește aceleași câmpuri ca Nominatim, prelucrate: `street` = drum + număr, `area` = cartier, oraș.

**Geocodare inversă (numele străzii)**
- Acum frontend-ul cheamă direct **Nominatim** (OpenStreetMap), cu debounce 0,6 s și coordonate rotunjite la ~11 m.
- **De făcut în backend:** un endpoint proxy cu cache (ex. `GET /api/geocode/reverse?lat=&lng=`),
  ca să respectăm limita Nominatim (1 cerere/s) și să nu expunem coordonatele utilizatorilor
  direct unui serviciu extern. Frontend-ul se mută pe el din `VITE_GEOCODER_URL`.

## 7. Model de date propus (PostgreSQL + PostGIS)

```
AspNetUsers            (Identity) + FirstName, LastName, City

Reports
  Id               uuid PK
  AuthorId         FK → AspNetUsers
  Location         geography(Point, 4326)   -- index GiST
  AddressStreet    varchar null             -- din geocodare, la creare
  AddressArea      varchar null
  Description      varchar(500) null
  PhotoPath        text
  Status           varchar / enum
  Confidence       real null
  CreatedAt        timestamptz

ReportStatusHistory
  ReportId FK, Status, At                   -- sursa pentru statusHistory
  Note varchar(300) null                    -- nota moderatorului
  ChangedById FK → AspNetUsers null         -- moderatorul (null = decizia automată); nu se trimite

ReportConfirmations
  ReportId FK, UserId FK, CreatedAt
  PRIMARY KEY (ReportId, UserId)            -- o singură confirmare de persoană
```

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

## 9. De făcut în backend (lista de pornire)

- [ ] Proiect ASP.NET Core + Identity (cookie) + EF Core cu PostgreSQL/PostGIS (NetTopologySuite).
- [ ] Endpoint-urile din secțiunea 5, cu `[Authorize]`, cu aceleași coduri de eroare.
- [ ] Login Google (extern) + redirect înapoi la frontend.
- [ ] Upload poză (stocare locală, servită la `/api/photos/...`), validare tip (JPEG / PNG / WebP) și mărime (max. 5 MB).
- [ ] Client HTTP către ml-service; praguri 0,75 / 0,40 din configurare.
- [ ] Tabelele de status și confirmări; `confirmedByMe` / `isMine` calculate per utilizator.
- [ ] Proxy de geocodare cu cache; folosit și la `POST /api/reports` pentru `address`.
- [ ] Rol Moderator (seed: un cont de moderator) + `isModerator` în `User`.
- [ ] `GET /api/moderation/reports` (prioritatea calculată în SQL sau în C#) și `POST .../status` cu
      verificarea tranzițiilor și nota în `ReportStatusHistory`.
- [ ] Job periodic: ștergerea rapoartelor respinse de peste 24 h (cu poza și confirmările).
- [ ] Ideile amânate pentru backend: [`docs/IDEI-BACKEND.md`](IDEI-BACKEND.md).
