# Drum Bun: backend (ASP.NET Core, .NET 10)

API-ul platformei: conturi, rapoarte, confirmări și moderare. Contractul complet (rute, tipuri, reguli)
e în [`docs/CONTEXT.md`](../docs/CONTEXT.md).
Cum e organizat codul și de ce (pentru prezentare): [`STRUCTURA.md`](STRUCTURA.md).

| Parte | Tehnologie |
|---|---|
| API | ASP.NET Core Web API cu Controllers, .NET 10 (LTS) |
| Date | PostgreSQL 18 + PostGIS 3.7, EF Core 10 (Npgsql + NetTopologySuite) |
| Teste | xUnit + `WebApplicationFactory`, pe baza separată `drumbun_test` |

## Pornire pe un calculator nou (o singură dată)

1. **Baza de date** (ca administrator `postgres`; parola pentru `drumbun` o alegi și o tastezi la rulare):

   ```powershell
   psql -U postgres -h localhost -f backend/database/setup.sql
   ```

   Creează utilizatorul `drumbun` (fără drepturi de administrator), bazele `drumbun` și `drumbun_test`
   și extensia PostGIS în ambele.

2. **Șirurile de conexiune în user-secrets** (din folderul `backend`; parola lui `drumbun` se tastează ascuns):

   ```powershell
   powershell -ExecutionPolicy Bypass -File database/set-connection-secrets.ps1
   ```

   User-secrets stau în profilul Windows (`%APPDATA%\Microsoft\UserSecrets`), deci parola nu ajunge în Git.
   Chei: `ConnectionStrings:DrumBun` (aplicația) și `ConnectionStrings:DrumBunTest` (testele).

## Comenzi (din folderul `backend`)

| Comandă | Ce face |
|---|---|
| `dotnet build` | compilează soluția |
| `dotnet test` | rulează testele (pe `drumbun_test`, niciodată pe baza aplicației) |
| `dotnet run --project DrumBun.Api` | pornește API-ul la `http://localhost:5000` |

`GET http://localhost:5000/api/health` răspunde `Healthy` dacă API-ul rulează și ajunge la baza de date.

În Development, la pornire se creează rolurile `Moderator` și `Admin` și conturile demo (aceleași ca în mock-ul din
frontend): `demo@gropi.ro` / `Demo1234!` (cetățean), `moderator@gropi.ro` / `Moderator1!` (moderator) și
`admin@gropi.ro` / `Admin1234!` (administrator: butonul „Admin” de pe hartă deschide panoul `/admin`).
Într-o bază fără rapoarte se adaugă și cele 30 de gropi demo, identice cu cele din mock. Respinsele dintre ele se
șterg automat după 24 h (job-ul rulează la pornire și apoi la fiecare 10 minute, `RejectedCleanup:IntervalMinutes`);
pentru un demo nou, cu respinse proaspete: `DELETE FROM "Reports";` în baza `drumbun`, apoi repornește API-ul.

Testele pornesc mereu de la aceleași 30 de gropi demo (le recreează în `drumbun_test` la începutul rulării).
Dacă se schimbă `frontend/src/api/mock/data.ts`, instantaneul `DrumBun.Api.Tests/Data/demo-reports.expected.json`
(comparat de `DemoReportsTests`) se regenerează din el, cu Node 24+, din folderul `backend`:

```powershell
node DrumBun.Api.Tests/Data/dump-demo-reports.mjs ../frontend/src/api/mock/data.ts > DrumBun.Api.Tests/Data/demo-reports.expected.json
```
Frontend-ul (Vite, portul 5173) trimite cererile `/api` la acest port prin proxy.

## Frontend-ul legat de backend

1. Pornește API-ul (mai sus) și lasă-l deschis.
2. În `frontend/.env.local` (ignorat de Git; modelul e `frontend/.env.example`):

   ```
   VITE_USE_MOCK=false
   BACKEND_URL=http://localhost:5000
   VITE_GEOCODER_URL=/api/geocode
   ```

3. Din `frontend`: `npm run dev` și deschide `http://localhost:5173`; logare cu conturile demo de mai sus.

Pentru browser totul e pe același domeniu (proxy-ul Vite), deci cookie-ul de logare merge fără setări CORS.
Numele străzii de sub pin vine de la `GET /api/geocode/reverse`, prin același cache ca adresa salvată la creare.
Pentru a lucra iar doar cu datele false: `VITE_USE_MOCK=true` și `VITE_GEOCODER_URL` gol.

## Raportarea unei gropi (`POST /api/reports`)

- **Pozele** se salvează în `DrumBun.Api/photos/` (ignorat de Git) și se servesc, doar cu login, la
  `/api/photos/{guid}.jpg`. Folderul se schimbă din `appsettings.json` → `Photos:Folder`.
- **Detectorul** e modelul YOLO din `ml-service` (pornire: `ml-service/README.md`), la adresa din
  `appsettings.json` → `Detection:MlServiceUrl` (`http://localhost:8001`). Dacă ml-service e oprit sau nu răspunde
  în `Detection:TimeoutSeconds` (10 s), raportul merge la moderator fără scor, cu motivul scris în istoric.
  Pragurile deciziei: `Detection:ApproveAt` (0.75) și `Detection:RejectBelow` (0.20).
- **Fără model:** cu `Detection:MlServiceUrl` gol (`""`), backend-ul folosește detectorul fals, care aprobă orice
  poză, ca mock-ul; `Detection:FakeScore`: `0.5` (merge la moderator) sau `0.1` (respins); `null` = aprobă.
- **Adresa** vine de la Nominatim (OpenStreetMap), cu cache și cel mult o cerere pe secundă; fără internet,
  raportul se creează fără adresă. Testele nu ies pe internet (folosesc înlocuitori, vezi `TestDoubles.cs`).
- Un raport de test se șterge (cu istoricul și confirmările lui) din baza `drumbun`:
  `DELETE FROM "Reports" WHERE "Id" = '...';`, iar poza din `DrumBun.Api/photos/`.

## Structura

```
backend/
├── DrumBun.sln
├── global.json              fixează SDK-ul .NET 10
├── database/                setup.sql (baza), set-connection-secrets.ps1 (user-secrets)
├── DrumBun.Api/
│   ├── Program.cs           compunerea aplicației: servicii (DI) și rute
│   ├── Controllers/         AuthController, ReportsController, PhotosController, ModerationController (/api/moderation/*),
│   │                        AdminController (/api/admin/*), GeocodeController (/api/geocode/reverse, strada de sub pin)
│   ├── Contracts/           cererile și răspunsurile (= tipurile din frontend/src/api/types.ts), GeoJSON, formatul orelor
│   ├── Domain/              AppUser, Report (regulile de status, vizibilitate, confirmare), GeoPoint, DomainException
│   ├── Services/            ReportService, ReportQueryService, ConfirmationService, ModerationService, AdminService, ...
│   ├── Background/          RejectedReportsCleanupJob (șterge respinsele la 24 h, la fiecare 10 minute)
│   ├── Infrastructure/      Security/ (Identity, limita de logare), Storage/ (pozele), Detection/ (detectorul),
│   │                        Geocoding/ (Nominatim + cache), DomainExceptionHandler + ApiProblem (erorile)
│   └── Data/                AppDbContext, Migrations/, DatabaseStartup, DbSeeder, DemoReports (cele 30 de gropi demo)
└── DrumBun.Api.Tests/       DrumBunFactory (API-ul în memorie, pe drumbun_test) + teste unitare și de integrare
```

## Migrații (EF Core)

În Development, aplicația (și testele) aplică singure migrațiile care lipsesc, la pornire. După o schimbare în
model (`Domain/` sau `AppDbContext`), din folderul `backend`:

```powershell
dotnet ef migrations add NumeleSchimbarii --project DrumBun.Api --output-dir Data/Migrations
```
