# Cum e construit backend-ul „Drum Bun” (pe scurt)

Document de citit înainte de prezentare: ce face fiecare parte, cum circulă o cerere și unde se văd principiile
SOLID și OOP. Contractul API complet e în [`docs/CONTEXT.md`](../docs/CONTEXT.md); comenzile, în [`README.md`](README.md).

> Stare: **2026-12-04**: gata conturile, rapoartele (citire, creare), confirmările, moderarea și ștergerea automată a
> respinselor (pașii 1–9 din 11). Urmează: legarea frontend-ului, login cu Google.

---

## 1. Imaginea de ansamblu

```
 Browser (React, portul 5173)
     │  cereri /api/... + cookie de sesiune (prin proxy-ul Vite)
     ▼
 ┌──────────────────────────── DrumBun.Api (ASP.NET Core, portul 5000) ────────────────────────────┐
 │  Controllers/     primesc cererea HTTP, o dau mai departe, întorc răspunsul (fără reguli)         │
 │       │                                                                                           │
 │  Services/        cazurile de utilizare: „creează un raport”, „arată harta”, prioritatea          │
 │       │                                                                                           │
 │  Domain/          entitățile cu regulile lor: Report știe ce statusuri sunt permise, cine îl vede │
 │       │                                                                                           │
 │  Data/            AppDbContext (EF Core) → PostgreSQL + PostGIS                                   │
 │  Infrastructure/  lumea din afară: disc (poze), detector (YOLO), Nominatim (adrese), securitate   │
 └───────────────────────────────────────────────────────────────────────────────────────────────────┘
     │                              │                               │
     ▼                              ▼                               ▼
 PostgreSQL 18 + PostGIS      folderul photos/              Nominatim (OpenStreetMap)
 (bazele drumbun, drumbun_test)                             ml-service YOLO (mai târziu)
```

Un singur proiect, împărțit pe foldere după rol (nu mai multe proiecte „Clean Architecture”: la mărimea asta ar
complica fără câștig). Dependențele merg **în jos**: controllerele știu de servicii, serviciile de domeniu și de
interfețe, domeniul nu știe de nimic (nici de HTTP, nici de bază).

## 2. Folderele și ce e în ele

| Folder | Ce conține | Fișiere importante |
|---|---|---|
| `Program.cs` | Doar **compunerea** aplicației: ce servicii există (dependency injection) și ordinea pașilor unei cereri (middleware) | — |
| `Controllers/` | Rutele HTTP, „subțiri”: citesc cererea, cheamă un serviciu, întorc răspunsul | `AuthController` (`/api/auth/*`), `ReportsController` (`/api/reports/*`), `PhotosController` (`/api/photos/*`), `ModerationController` (`/api/moderation/*`, doar rolul Moderator), `AdminController` (`/api/admin/*`, doar rolul Admin), `GeocodeController` (`/api/geocode/reverse`, strada de sub pin) |
| `Contracts/` | Forma exactă a JSON-ului, **identică** cu `frontend/src/api/types.ts` | `ReportDto`, `ModerationReportDto` (+ prioritate), `UserDto`, `AdminUserDto` (+ blocat, activitate), GeoJSON (`FeatureCollectionDto`), `CreateReportForm`, `ReverseGeocodeDto` (forma Nominatim), formatul orelor |
| `Domain/` | Entitățile și regulile de business | `Report`, `ReportStatus` (+ tranzițiile permise), `ReportStatusChange`, `ReportConfirmation`, `AppUser`, `GeoPoint`, `DomainException` |
| `Services/` | Cazurile de utilizare | `ReportService` (crearea), `ReportQueryService` (citirea), `ConfirmationService` (confirmările), `ModerationService` (lista cu prioritate, statusul), `AdminService` (conturile, rolul Moderator, blocarea), `RejectedReportsCleanup` (ștergerea respinselor expirate), `PriorityCalculator`, `PhotoRules`, `ReportMapping`, `Viewer`, `BoundingBox` |
| `Infrastructure/` | Tot ce iese din proces, ascuns în spatele unor interfețe | `Storage/` (`IPhotoStorage` → `LocalPhotoStorage`), `Detection/` (`IDetector` → `FakeDetector`), `Geocoding/` (`IGeocoder` → `CachedGeocoder` → `NominatimGeocoder`), `Security/` (Identity, sesiunea de 4 ore verificată la fiecare cerere, limita de logare), `DomainExceptionHandler` + `ApiProblem` (toate erorile cu cod, într-un singur loc) |
| `Background/` | Ce rulează singur, fără o cerere HTTP | `RejectedReportsCleanupJob` (la pornire și la fiecare 10 minute → `RejectedReportsCleanup` din `Services/`) |
| `Data/` | Baza de date | `AppDbContext` (tabelele), `Migrations/` (istoricul schemei), `DbSeeder` + `DemoReports` (datele demo), `DatabaseStartup` |
| `DrumBun.Api.Tests/` | Testele: unitare (fără bază) și de integrare (API-ul pornit în memorie, pe `drumbun_test`) | `DrumBunFactory`, `TestDoubles` (detector și geocodor de test) |

## 3. Drumul unei cereri: „raportez o groapă”

`POST /api/reports` (multipart: `photo`, `lat`, `lng`, `description`), de la browser până în bază:

```
1. Autentificare     cookie-ul DrumBun.Auth → cine e utilizatorul; fără cookie → 401
2. ReportsController citește formularul, verifică mărimea pozei, o citește în memorie
3. ReportService     a) verificări ieftine: poza (tip după conținut, max. 5 MB), coordonatele, descrierea
                     b) IDetector   → scorul (0..1)        → DetectionOptions.Decide → verificat / în verificare / respins
                     c) IGeocoder   → adresa (sau null)     (cache + max. 1 cerere/s la Nominatim)
                     d) IPhotoStorage → salvează poza, întoarce „/api/photos/{guid}.jpg”
                     e) Report.Create(...) → entitatea, cu istoricul inițial; AppDbContext.SaveChanges
                        (dacă salvarea eșuează, poza se șterge de pe disc)
4. Răspuns           201 Created + Location + Report (JSON identic cu tipul din frontend)
```

O regulă încălcată (ex. poză prea mare) aruncă `DomainException("PhotoTooLarge", 413, ...)`; **un singur loc**,
`DomainExceptionHandler`, o transformă în `{ "errors": { "PhotoTooLarge": ["..."] } }`. Controllerele nu au `try/catch`.

### Numele străzii de sub pin (`GET /api/geocode/reverse?lat=&lon=`)

```
Frontend (geocode.ts, după ce pinul stă pe loc 0,6 s) → /api/geocode/reverse (VITE_GEOCODER_URL=/api/geocode)
GeocodeController: [Authorize] → GeoPoint.From(lat, lon) → coordonate greșite? 400 InvalidCoordinates
                   IGeocoder (același CachedGeocoder ca la creare: cache comun, max. 1 cerere/s la Nominatim)
                   răspuns în forma Nominatim: { address: { road, suburb } }, ca frontend-ul să nu se schimbe
```

### „Am văzut-o și eu” (`POST /api/reports/{id}/confirm`)

```
ConfirmationService: încarcă raportul cu confirmările → nu e vizibil? 404
                     report.Confirm(user)  → regulile din entitate: autorul? 403 OwnReport; reparat/respins? 409
                     SaveChanges           → cheia primară (ReportId, UserId) = o confirmare de persoană,
                                             garantată de bază chiar și la dublu-click (cererea a doua: același răspuns)
                     răspuns: { confirmations, confirmedByMe }, numărate din bază
```

### Moderatorul schimbă statusul (`POST /api/moderation/reports/{id}/status`)

```
[Authorize(Roles = "Moderator")]  nelogat → 401; cetățean → 403 NotModerator
ModerationService: încarcă raportul (cu versiunea rândului, xmin)
                   report.ChangeStatus(nou, notă, moderator, acum) → trecere interzisă? 409 InvalidTransition
                   SaveChanges: UPDATE ... WHERE Id = … AND xmin = versiunea citită
                     → dacă alt moderator a schimbat raportul între timp, nu se salvează nimic: 409 (concurență optimistă)
                   răspuns: raportul recitit, cu nota (o văd doar autorul și moderatorii)
```

### Administratorul blochează un cont (`POST /api/admin/users/{id}/lock`)

```
[Authorize(Roles = "Admin")]  nelogat → 401; cetățean sau moderator → 403 NotAdmin
AdminService: găsește contul (UserManager) → nu există? 404
              e administrator? 409 ProtectedAccount (deci nici tu nu te poți bloca)
              LockoutEnd = „pentru totdeauna” + ștampilă de securitate nouă
              răspuns: contul recitit, cu rolurile și numărul de rapoarte / confirmări

Mai târziu, în sesiunea deja deschisă a contului blocat (la ORICE cerere):
  cookie → SecurityStampValidator (IdentitySetup, la fiecare cerere): ștampila din cookie ≠ cea din bază → 401
  frontend: un 401 în timpul lucrului → înapoi la fereastra de logare
  logarea: parola corectă → 403 AccountLocked; parola greșită → 401 (blocarea nu se dezvăluie)
```

Rolul Moderator (`POST/DELETE /api/admin/users/{id}/moderator`) folosește același mecanism: la următoarea cerere,
validatorul recitește rolurile din bază, deci moderarea se deschide / se închide fără relogare.

### Ștergerea automată a respinselor (fără cerere HTTP)

```
RejectedReportsCleanupJob (BackgroundService, pornește odată cu API-ul)
  la pornire, apoi la fiecare 10 minute (PeriodicTimer + TimeProvider):
    scope nou → RejectedReportsCleanup.DeleteExpiredAsync
      găsește: status = respins ȘI ultima respingere ≤ acum − 24 h
      pentru fiecare: DELETE ... WHERE Id = … ȘI condiția de mai sus (dacă moderatorul l-a aprobat între timp: rămâne)
                      → istoricul și confirmările dispar în cascadă; apoi se șterge poza de pe disc
    o eroare se scrie în jurnal, iar job-ul continuă la următoarea rulare
```

## 4. Unde se vede SOLID (exemple concrete din cod)

| Principiu | Unde | Pe scurt |
|---|---|---|
| **S**ingle responsibility | `ReportsController` vs `ReportService` vs `Report` | controllerul traduce HTTP, serviciul coordonează pașii, entitatea își păzește regulile |
| **O**pen/closed | `IDetector`, `CachedGeocoder` | detectorul YOLO real va fi o clasă nouă (`YoloDetector`), fără să schimbăm `ReportService`; cache-ul e un *decorator* adăugat peste `NominatimGeocoder`, nu cod amestecat în el |
| **L**iskov | `FakeDetector` / `StubDetector`, `NominatimGeocoder` / `CachedGeocoder` / `StubGeocoder` | orice implementare a interfeței merge în locul alteia; testele înlocuiesc detectorul și geocodorul fără ca API-ul să observe |
| **I**nterface segregation | `IDetector` (o metodă), `IGeocoder` (o metodă), `IPhotoStorage` (salvează / deschide / șterge) | interfețe mici, fiecare pentru un singur lucru |
| **D**ependency inversion | constructorul lui `ReportService` | primește interfețe (și `TimeProvider` pentru ceas), nu clase concrete; legătura se face o singură dată, în `ReportInfrastructureSetup` |

## 5. Unde se vede OOP

- **Încapsulare:** câmpurile lui `Report` au setteri `private`; statusul se schimbă doar prin `ChangeStatus`
  (verifică trecerea permisă, adaugă intrarea în istoric), confirmarea doar prin `Confirm` (autorul nu își confirmă
  groapa, doar statusurile active se confirmă).
- **Model de domeniu „bogat”:** regulile stau lângă date (`Report.IsVisibleTo`, `ShowsNotesTo`, `Confirm`, `Unconfirm`),
  nu împrăștiate prin controllere.
- **Obiecte-valoare:** `GeoPoint`, `BoundingBox`, `Viewer`, `Address` (record-uri imutabile, validate la creare).
- **Polimorfism:** aceeași interfață, implementări diferite (detectorul fals / real, geocodorul cu / fără cache).

## 6. Baza de date (pe scurt)

`Reports` (punctul ca `geography(Point, 4326)` în PostGIS, cu index spațial), `ReportStatusHistory` (fiecare schimbare
de status, cu nota moderatorului), `ReportConfirmations` (cheie primară `(ReportId, UserId)` = o confirmare de om),
plus tabelele Identity (`AspNetUsers`, roluri). Schema se creează din **migrații EF Core** (`Data/Migrations/`).
Harta folosește `ST_MakeEnvelope` (dreptunghi), „gropi apropiate” folosește `ST_DWithin` (distanță în metri).

## 7. Securitate (ce poți spune comisiei)

- Parolele: hash din ASP.NET Core Identity, reguli de complexitate; **5 încercări de logare pe minut** de pe un IP.
- Sesiunea: cookie **HttpOnly** (JavaScript nu-l poate citi), `SameSite=Lax` (protecție CSRF), `Secure` în producție.
- Rolurile: rutele de moderare au `[Authorize(Roles = "Moderator")]`; un cetățean primește 403 `NotModerator`.
- Modificări simultane: versiunea rândului (`xmin`) oprește doi moderatori să-și suprascrie deciziile (409).
- Totul cere login, inclusiv harta și pozele. Autorul unui raport nu se trimite niciodată (doar `isMine`).
- SQL: doar interogări parametrizate (EF Core / `FromSql` cu parametri), fără text lipit.
- Pozele: tipul verificat după conținut, nume generate de server (nu se poate cere `../appsettings.json`).
- Secretele (parola bazei) stau în **user-secrets**, în afara proiectului și a Git-ului.

## 8. Testele

| Tip | Ce verifică | Exemple |
|---|---|---|
| Unitare | regulile, fără bază și fără rețea | tranzițiile de status, prioritatea (rotunjirea ca în JavaScript), pragurile, formatul pozei, interpretarea Nominatim, limita de 1 cerere/s și ritmul job-ului de ștergere (cu ceas fals) |
| De integrare | API-ul real, în memorie, pe baza `drumbun_test` | ștergerea respinselor exact la 24 h (ceas fals), logare / 401 / 429, harta fără respinse, crearea raportului cu toate erorile, poza servită doar cu login, confirmările, moderarea (lista sortată, filtrul, tranzițiile, nota); cererile simultane (dublu-click, doi moderatori), forțate cu un interceptor EF |
| Instantaneu | cele 30 de gropi demo sunt identice cu mock-ul din frontend | `DemoReportsTests` |

Rulare: `dotnet test` din folderul `backend` (baza aplicației nu e atinsă niciodată; testele nu ies pe internet).
