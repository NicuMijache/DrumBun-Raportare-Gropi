# Handoff: backend-ul „Drum Bun” în .NET (2026-12-02)

Document pentru o conversație nouă. Frontend-ul e gata și rulează pe un mock care imită exact backend-ul;
acum construim backend-ul real, **100% compatibil** cu frontend-ul.

---

## 0. Promptul de lipit în conversația nouă

```
Continuăm licența „Drum Bun” (platformă de raportare a gropilor din asfalt). Frontend-ul e gata și rulează pe
mock; acum construim backend-ul în .NET, 100% compatibil cu frontend-ul.

Înainte de orice, citește complet, în ordinea asta:
1. CLAUDE.md – regulile proiectului (IMPORTANT: nu apari niciodată ca autor/coautor în Git și nu faci
   commit/push decât dacă îți cer explicit)
2. docs/HANDOFF-backend.md – deciziile luate, arhitectura, pașii în ordine și capcanele (acest document)
3. docs/CONTEXT.md – contractul API complet, regulile de business și modelul de date
4. docs/IDEI-BACKEND.md – ideile amânate pentru backend (amintește-mi de ele la început)
5. frontend/src/api/types.ts, frontend/src/api/http.ts – tipurile și cererile exacte ale frontend-ului
6. frontend/src/api/mock/index.ts, mock/auth.ts, mock/data.ts – comportamentul de referință
7. frontend/src/api/mock/mock.test.ts – cazurile pe care backend-ul trebuie să le respecte identic

Cum lucrăm:
- urmăm pașii din secțiunea 5 a handoff-ului, în ordine, câte unul;
- înainte de fiecare pas îmi spui pe scurt ce vei face și aștepți „da”;
- după fiecare pas: dotnet build + dotnet test (+ npm test în frontend dacă atingi frontend-ul), apoi îmi
  explici în română, pe scurt, ce ai făcut și de ce (trebuie să pot apăra totul în fața comisiei);
- respectă principiile SOLID și OOP (secțiunea 3) și ține codul simplu, fără dependențe inutile;
- parolele le introduc eu; tu nu scrii secrete în fișiere din proiect.

Începe cu un rezumat scurt al stării și al ideilor din docs/IDEI-BACKEND.md, apoi propune pasul 1.
```

---

## 1. Reguli obligatorii (din `CLAUDE.md` și preferințele autorului)

- **Claude nu apare NICIODATĂ ca autor/coautor în Git** (fără `Co-Authored-By`, fără „Generated with Claude
  Code”). **Nu face commit / push** decât dacă autorul cere explicit; implicit îi dai comenzile.
- **Nu începe o zonă nouă de lucru fără „da” explicit** de la autor (alegerea unei variante nu e același lucru
  cu acordul de a implementa). Aplicația e **doar web, pentru PC** (versiunea de telefon e amânată).
- Explicațiile către autor și comentariile din cod: **în română, cu diacritice**, scurte, unde logica nu e
  evidentă. Numele din cod (clase, metode) în engleză, ca în frontend.
- **Secretele nu intră în Git:** șirul de conexiune și cheile Google stau în **user-secrets** (`dotnet user-secrets`).
  Autorul își introduce singur parolele (Claude nu le tastează și nu le cere în chat).
- **`docs/CONTEXT.md` se actualizează** la orice schimbare de contract, reguli sau model de date (cu data și
  jurnalul deciziilor); tipurile din `frontend/src/api/types.ts` și mock-ul rămân sincronizate cu el.
- Fără Docker (decizia autorului, 2026-12-02): totul rulează pe PostgreSQL-ul local.

## 2. Decizii luate (2026-12-02)

| Subiect | Decizie |
|---|---|
| Platformă | **.NET 10 (LTS)**, ASP.NET Core Web API cu **Controllers** (nu Minimal APIs) |
| Baza de date | **PostgreSQL 18 local** (`E:\PostgreSQL`, serviciul `postgresql-x64-18`, `localhost:5432`) |
| Date geografice | **PostGIS 3.7.0**, deja instalat (fișierele copiate în `E:\PostgreSQL`; bibliotecile existente, ex. OpenSSL 3.5.6, NU au fost suprascrise) |
| Acces la date | **EF Core 10 + Npgsql + NetTopologySuite**; tabelele din **migrații EF** |
| Autentificare | **ASP.NET Core Identity, cookie HttpOnly** (nu JWT), rolul `Moderator` |
| Login Google | **la final** (ultimul pas); până atunci doar email + parolă |
| Nota moderatorului | o văd **doar autorul raportului și moderatorii**; pentru ceilalți `note` vine `null` |
| Detectorul YOLO | interfață `IDetector`; întâi **detector fals** (aprobă orice, ca mock-ul), apoi cel real (FastAPI) |
| Pozele | salvate pe disc, servite la **`/api/photos/{nume}`** (sub `/api`, ca să treacă prin proxy-ul Vite) |
| Rapoartele respinse | șterse automat la **24 h** după respingere, de un `BackgroundService` |
| Teste | xUnit + `WebApplicationFactory`, pe o bază locală separată, **`drumbun_test`** |
| Port în dezvoltare | **`http://localhost:5000`** (exact ce așteaptă proxy-ul Vite: `BACKEND_URL`) |

## 3. Arhitectura și principiile SOLID / OOP

Un singur proiect Web API, împărțit pe foldere după rol (nu „Clean Architecture” cu multe proiecte: aici ar
complica fără câștig), plus proiectul de teste.

```
backend/
├── DrumBun.sln
├── DrumBun.Api/
│   ├── Program.cs              doar compunerea: servicii (DI), Identity, cookie, JSON, rute, job-uri
│   ├── Controllers/            AuthController, ReportsController, ModerationController (subțiri: HTTP ↔ servicii)
│   ├── Contracts/              DTO-urile = exact tipurile din frontend/src/api/types.ts (+ GeoJSON)
│   ├── Domain/                 AppUser, Report, ReportStatusChange, ReportConfirmation, ReportStatus
│   ├── Data/                   AppDbContext, Migrations/, DbSeeder (roluri, conturi demo, gropi demo)
│   ├── Services/               ReportService, ConfirmationService, ModerationService, PriorityCalculator
│   ├── Infrastructure/         Detection/ (IDetector, FakeDetector, YoloDetector), Geocoding/ (IGeocoder,
│   │                           NominatimGeocoder, CachedGeocoder), Storage/ (IPhotoStorage, LocalPhotoStorage)
│   └── Background/             RejectedReportsCleanup (BackgroundService)
└── DrumBun.Api.Tests/          teste unitare (domeniu, prioritate) + de integrare (API pe drumbun_test)
```

Cum se vede SOLID în cod (de explicat comisiei):
- **S – o singură responsabilitate:** controllerele doar traduc HTTP (cerere → serviciu → răspuns); regulile stau
  în servicii și în entități; accesul la lumea exterioară (disc, Nominatim, YOLO) stă în `Infrastructure/`.
- **O – deschis la extindere:** un detector nou (YOLO real) e o clasă nouă care implementează `IDetector`,
  fără nicio modificare în `ReportService`. La fel, cache-ul geocodării e un *decorator* (`CachedGeocoder`)
  peste `NominatimGeocoder`, nu cod amestecat în el.
- **L – substituție:** `FakeDetector` și `YoloDetector` sunt interschimbabile; testele folosesc și ele implementări
  de test ale interfețelor, fără ca serviciile să știe.
- **I – interfețe mici:** `IPhotoStorage` are doar `SaveAsync` / `DeleteAsync`; `IGeocoder` doar `ReverseAsync`;
  fără interfețe „la grămadă”.
- **D – dependență de abstracții:** serviciile primesc interfețe prin constructor (dependency injection din
  ASP.NET Core); timpul vine din `TimeProvider` (inclus în .NET), ca testele să poată „da ceasul înainte”.

OOP (model de domeniu „bogat”, nu doar date):
- `Report` își păzește singur regulile: `ChangeStatus(nou, notă, moderator, timp)` verifică trecerile permise
  (aruncă o excepție de domeniu → 409 `InvalidTransition`) și adaugă intrarea în istoric; `CanBeConfirmedBy(user)`
  spune dacă o confirmare e permisă (autor → `OwnReport`, status → `StatusNotConfirmable`).
- Câmpurile se modifică doar prin metode (setteri `private`), nu din afară.
- Excepțiile de domeniu poartă **codul de eroare** al contractului (ex. `DomainException("OwnReport", 403)`);
  un singur filtru / middleware le transformă în `ValidationProblem` (fără `try/catch` repetat în controllere).

## 4. Contractul: ce trebuie să fie identic cu frontend-ul

Sursa completă: `docs/CONTEXT.md` (secțiunile 3–7). Aici, punctele unde e ușor să greșești:

**JSON**
- Chei **camelCase** (implicit în ASP.NET Core). Datele în **ISO 8601, UTC**.
- `ReportStatus` se scrie ca șirurile exacte `in_verificare`, `verificat`, `in_reparatie`, `reparat`, `respins`
  (enum + `JsonStringEnumConverter` + `[JsonStringEnumMemberName("in_verificare")]` pe fiecare valoare).
- Erorile: `ValidationProblem` cu **codul** ca cheie: `{ "errors": { "OwnReport": ["mesaj"] } }`. Frontend-ul
  citește doar cheile (vezi `http.ts` și `components/account/errors.ts`).

**Rapoarte**
- `GET /api/reports?bbox=minLng,minLat,maxLng,maxLat` → GeoJSON `FeatureCollection`; `geometry.coordinates`
  = **`[lng, lat]`** (ordinea GeoJSON!), `properties` = `Report` fără `lat`/`lng`. **Fără rapoartele respinse.**
- `GET /api/reports/{id}` → `Report`; un raport **respins** îl văd doar autorul și moderatorii (altfel 404).
- `GET /api/reports/mine` → ale utilizatorului, cele mai noi primele, **inclusiv respinse**.
- `GET /api/reports/nearby?lat=&lng=&radius=30` → cele mai apropiate primele, fără respinse (limitează `radius`,
  ex. max. 200 m).
- `POST /api/reports` (multipart: `photo`, `lat`, `lng`, `description?`): validează tipul (JPEG / PNG / WebP) și
  mărimea (max. 5 MB), descrierea (max. 500), coordonatele; cere scorul de la `IDetector`, decide statusul
  (≥ 0,75 `verificat`, 0,40–0,75 `in_verificare`, < 0,40 `respins`; pragurile în `appsettings`), află adresa cu
  `IGeocoder` (`null` dacă eșuează) și răspunde cu `Report`. `photoUrl` = `/api/photos/{guid}.jpg`.
- `isMine`, `confirmedByMe`, `confirmations` se calculează **pentru utilizatorul care face cererea**; autorul
  (`AuthorId`) nu se trimite niciodată.
- `statusHistory[].note`: doar pentru autor și moderatori; altfel `null`.

**Confirmări:** `POST` / `DELETE /api/reports/{id}/confirm` → `{ confirmations, confirmedByMe }`;
403 `OwnReport`, 409 `StatusNotConfirmable` (doar `in_verificare`, `verificat`, `in_reparatie` se confirmă),
404; o singură confirmare de persoană (cheie primară `(ReportId, UserId)`); `DELETE` e idempotent.

**Moderare** (`[Authorize(Roles = "Moderator")]`, altfel 403 `NotModerator`; nelogat 401):
- `GET /api/moderation/reports?status=` → `ModerationReport[]` (= `Report` + `priority`), sortate după
  `priority` descrescător, apoi cele mai noi primele.
- `priority = round(50 × confidence + 50 × min(confirmations, 20) / 20)`, `confidence = null` → 0.
  **Atenție la rotunjire:** `Math.Round` din C# rotunjește implicit „la par” (2,5 → 2); JavaScript rotunjește
  0,5 în sus. Folosește `Math.Round(x, MidpointRounding.AwayFromZero)`, ca rezultatul să fie identic cu
  `frontend/src/lib/priority.ts` (testează exact cazurile din `priority.test.ts`).
- `POST /api/moderation/reports/{id}/status` cu `{ status, note? }` → `Report`; doar trecerile din tabelul din
  `CONTEXT.md` (§4); altfel 409 `InvalidTransition`. Nota: `Trim()`, goală → `null`, max. 300 de caractere.

**Cont** (`/api/auth/*`): `GET me` (401 dacă nu e logat), `POST register` (loghează imediat: răspuns `User` +
cookie), `POST login` (401 la date greșite; **429** la prea multe încercări → rate limiter din ASP.NET Core),
`POST logout` (204), `PUT me`, `POST password` (204; 400 `PasswordMismatch` + codurile de parolă).
`User` = `{ id, email, firstName, lastName, city, hasPassword, isModerator }`.
- Regulile parolei din Identity: minimum 8 caractere, literă mare, literă mică, cifră, simbol (aceleași ca în frontend).
  Codurile Identity (`DuplicateEmail`, `PasswordTooShort`, …) se trimit neschimbate.
- Cookie: `HttpOnly`, `SameSite=Lax`, `Secure` în producție. **Pentru API, fără redirecționări:**
  `OnRedirectToLogin` → 401, `OnRedirectToAccessDenied` → 403.
- În dezvoltare nu e nevoie de CORS: frontend-ul (5173) trimite `/api` prin proxy-ul Vite la `localhost:5000`.

**Rapoarte respinse:** se șterg la 24 h după **ultima** respingere (`statusHistory`), cu poza (fișierul de pe
disc), istoricul și confirmările. Job-ul rulează periodic (ex. la fiecare oră) și folosește `TimeProvider`.

**Geocodarea** (`NominatimGeocoder`): aceeași interpretare ca `frontend/src/api/geocode.ts`
(`street` = `road | pedestrian | footway` + `house_number`; `area` = `suburb | quarter | neighbourhood` + `city | town | village`).
Respectă regulile Nominatim: **User-Agent generic** al aplicației (fără date personale), **max. o cerere pe secundă**,
cache după coordonate rotunjite la 4 zecimale.

**Datele de pornire** (doar în Development): rolul `Moderator`; contul demo de cetățean și cel de moderator
(aceleași date ca în `frontend/src/api/mock/auth.ts`); cele 30 de gropi demo (pozițiile, adresele și pozele din
`frontend/src/api/mock/data.ts`; `photoUrl` rămâne `/mock/groapa-N.jpg`, servit de frontend).

## 5. Pașii, în ordine (câte unul, cu „da” de la autor înainte)

0. **Amintește autorului** ideile din `docs/IDEI-BACKEND.md`.
1. **Baza de date.** Autorul rulează (cu parola lui de `postgres`) comenzile `psql` care creează utilizatorul
   `drumbun` (parolă aleasă de el), bazele `drumbun` și `drumbun_test` și extensia `postgis` în ambele.
   Șirurile de conexiune intră în user-secrets (autorul tastează parola).
2. **Scheletul:** `backend/DrumBun.sln`, `DrumBun.Api` (`dotnet new webapi --use-controllers`),
   `DrumBun.Api.Tests` (xUnit); pachetele strict necesare; port 5000 în `launchSettings.json`;
   `.gitignore` pentru folderul de poze. Build + un test „sănătate”.
3. **Domeniul + `AppDbContext` + prima migrație:** `geography(Point, 4326)` cu index GiST, cheia primară
   `(ReportId, UserId)` la confirmări, `ReportStatusChange` cu `Note` și `ChangedById`. Teste unitare pentru
   `Report.ChangeStatus` și `PriorityCalculator`.
4. **Identity + `/api/auth/*`** (fără Google) + rolul `Moderator` + conturile demo; teste de integrare.
5. **Citirea rapoartelor:** `bbox` (GeoJSON), `{id}`, `mine`, `nearby` + cele 30 de gropi demo.
6. **Crearea raportului:** `LocalPhotoStorage`, `FakeDetector`, `CachedGeocoder(NominatimGeocoder)`, `/api/photos`.
7. **Confirmările.**
8. **Moderarea:** lista cu prioritate, schimbarea statusului, vizibilitatea notei.
9. **Job-ul de ștergere** a respinselor (testat cu un `TimeProvider` fals).
10. **Legarea frontend-ului:** în `frontend/.env.local` `VITE_USE_MOCK=false`; parcurs complet în browser
    (logare, hartă, raportare, confirmare, „Rapoartele mele”, Dashboard). Orice nepotrivire se repară în backend,
    nu în frontend (frontend-ul e referința); `CONTEXT.md` și README-urile actualizate.
11. **Login cu Google** (autorul își creează cheia în Google Cloud Console; cheia în user-secrets).
12. (Etapa următoare, separat) `ml-service` cu YOLO + `YoloDetector`.

**Testele de integrare** reiau unul câte unul cazurile din `frontend/src/api/mock/mock.test.ts` (401 fără logare,
`OwnReport`, `StatusNotConfirmable`, o confirmare de persoană, `NotModerator`, lista sortată după prioritate,
`InvalidTransition`, nota în istoric, ștergerea după 24 h), plus vizibilitatea notei și a respinselor.

## 6. Capcane cunoscute

- **Rotunjirea priorității:** `MidpointRounding.AwayFromZero` (vezi §4), altfel apar diferențe de 1 punct față de frontend.
- **Ordinea coordonatelor:** GeoJSON și NetTopologySuite folosesc `(x = lng, y = lat)`; în JSON-ul `Report`
  câmpurile sunt `lat` și `lng`. SRID 4326 pe toate punctele.
- **PostGIS în EF:** `UseNetTopologySuite()` pe Npgsql, iar extensia trebuie să existe în bază (pasul 1;
  utilizatorul `drumbun` nu are dreptul să o creeze singur).
- **Datele `timestamptz`** cer `DateTime` cu `Kind = Utc` (sau `DateTimeOffset`); folosește `TimeProvider.GetUtcNow()`.
- **Identity redirecționează implicit spre o pagină de logare** → frontend-ul ar primi HTML în loc de 401.
- **Pozele trebuie să fie sub `/api`**, altfel proxy-ul Vite nu le trimite la backend (404 în dezvoltare).
- **Statusurile ca text:** fără converter, enum-ul ar ieși ca număr (0, 1, 2) și frontend-ul nu l-ar recunoaște.
- **`confirmations`** = câți utilizatori **în afară de autor** au confirmat (autorul nici nu poate confirma).
- **`bbox` fără respinse**, dar **`mine` și `{id}` cu respinse** pentru autor (frontend-ul își arată raportul
  respins pe hartă când îl deschide, cu mesajul „Se șterge automat în X ore”).
- **Pe Windows, comenzile `psql`** sunt în `E:\PostgreSQL\bin` (deja în PATH: `psql --version` → 18.4).
- **Nominatim:** fără User-Agent sau cu prea multe cereri, serviciul blochează adresa IP.
