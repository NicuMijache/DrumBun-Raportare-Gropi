# Drum Bun: backend (ASP.NET Core, .NET 10)

API-ul platformei: conturi, rapoarte, confirmări și moderare. Contractul complet (rute, tipuri, reguli)
e în [`docs/CONTEXT.md`](../docs/CONTEXT.md); planul pe pași, în [`docs/HANDOFF-backend.md`](../docs/HANDOFF-backend.md).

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
Frontend-ul (Vite, portul 5173) trimite cererile `/api` la acest port prin proxy.

## Structura

```
backend/
├── DrumBun.sln
├── global.json              fixează SDK-ul .NET 10
├── database/                setup.sql (baza), set-connection-secrets.ps1 (user-secrets)
├── DrumBun.Api/
│   ├── Program.cs           compunerea aplicației: servicii (DI) și rute
│   └── Data/                AppDbContext (EF Core), DatabaseHealthCheck
└── DrumBun.Api.Tests/       DrumBunFactory (API-ul în memorie, pe drumbun_test) + teste
```
