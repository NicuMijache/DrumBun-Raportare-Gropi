# Cum e construit backend-ul „Drum Bun” (pe scurt)

Document de citit înainte de prezentare: ce face fiecare parte, cum circulă o cerere și unde se văd principiile
SOLID și OOP. Contractul API complet e în [`docs/CONTEXT.md`](../docs/CONTEXT.md); comenzile, în [`README.md`](README.md).

> Stare: **2026-12-04**: gata conturile, citirea și crearea rapoartelor (pașii 1–6 din 11).
> Urmează: confirmările, moderarea, ștergerea automată a respinselor, legarea frontend-ului, login cu Google.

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
| `Controllers/` | Rutele HTTP, „subțiri”: citesc cererea, cheamă un serviciu, întorc răspunsul | `AuthController` (`/api/auth/*`), `ReportsController` (`/api/reports/*`), `PhotosController` (`/api/photos/*`) |
| `Contracts/` | Forma exactă a JSON-ului, **identică** cu `frontend/src/api/types.ts` | `ReportDto`, `UserDto`, GeoJSON (`FeatureCollectionDto`), `CreateReportForm`, formatul orelor |
| `Domain/` | Entitățile și regulile de business | `Report`, `ReportStatus` (+ tranzițiile permise), `ReportStatusChange`, `ReportConfirmation`, `AppUser`, `GeoPoint`, `DomainException` |
| `Services/` | Cazurile de utilizare | `ReportService` (crearea), `ReportQueryService` (citirea), `PriorityCalculator`, `PhotoRules`, `ReportMapping`, `Viewer`, `BoundingBox` |
| `Infrastructure/` | Tot ce iese din proces, ascuns în spatele unor interfețe | `Storage/` (`IPhotoStorage` → `LocalPhotoStorage`), `Detection/` (`IDetector` → `FakeDetector`), `Geocoding/` (`IGeocoder` → `CachedGeocoder` → `NominatimGeocoder`), `Security/` (Identity, limita de logare), `DomainExceptionHandler` |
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
- **Model de domeniu „bogat”:** regulile stau lângă date (`Report.IsVisibleTo`, `ShowsNotesTo`, `NormalizeDescription`),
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
- Totul cere login, inclusiv harta și pozele. Autorul unui raport nu se trimite niciodată (doar `isMine`).
- SQL: doar interogări parametrizate (EF Core / `FromSql` cu parametri), fără text lipit.
- Pozele: tipul verificat după conținut, nume generate de server (nu se poate cere `../appsettings.json`).
- Secretele (parola bazei) stau în **user-secrets**, în afara proiectului și a Git-ului.

## 8. Testele

| Tip | Ce verifică | Exemple |
|---|---|---|
| Unitare | regulile, fără bază și fără rețea | tranzițiile de status, prioritatea (rotunjirea ca în JavaScript), pragurile, formatul pozei, interpretarea Nominatim, limita de 1 cerere/s (cu ceas fals) |
| De integrare | API-ul real, în memorie, pe baza `drumbun_test` | logare / 401 / 429, harta fără respinse, crearea raportului cu toate erorile, poza servită doar cu login |
| Instantaneu | cele 30 de gropi demo sunt identice cu mock-ul din frontend | `DemoReportsTests` |

Rulare: `dotnet test` din folderul `backend` (baza aplicației nu e atinsă niciodată; testele nu ies pe internet).
