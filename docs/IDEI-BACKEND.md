# Idei de reluat la backend și la detector

Idei discutate și amânate intenționat până la implementarea backend-ului (.NET) și a serviciului de
detecție (YOLO). Se citesc la începutul acelei etape.

---

## 1. Nota moderatorului, arătată autorului raportului (amânată 2026-12-01, **făcută 2026-12-04**)

> **Gata:** backend-ul trimite nota doar autorului și moderatorilor (pasul 5), iar `ReportDetail.tsx` o afișează
> sub statusul din istoric, ca în Dashboard. Rămâne doar ideea opțională a notificării.

**Ce:** când moderatorul schimbă statusul unui raport în Dashboard, poate scrie o notă (ex. „Poza nu arată
o groapă”, „Verificată la fața locului”). Acum nota apare doar moderatorului, în istoricul din Dashboard.
Ideea: autorul raportului să o vadă și el, în detaliul raportului (sub statusul din istoric), mai ales la
respingere, ca să afle **de ce** i-a fost respins raportul.

**Ce există deja:**
- contractul: `statusHistory[].note` (vezi `docs/CONTEXT.md` și `frontend/src/api/types.ts`);
- mock-ul salvează nota; Dashboard-ul o afișează (`frontend/src/components/moderation/ModerationDetail.tsx`).

**Ce rămâne:**
- frontend: afișarea notei în istoricul din `ReportDetail.tsx` (câteva linii, aceeași formă ca în Dashboard);
- backend: nota se salvează în `ReportStatusHistory.Note` și se trimite în `statusHistory`;
- **decis 2026-12-02:** o văd **doar autorul și moderatorii** (pentru ceilalți, `note` vine `null`);
- opțional: notificare pentru autor când statusul raportului lui se schimbă (e-mail sau în aplicație).

## 2. Ștergerea automată a rapoartelor respinse după 24 de ore (decisă 2026-12-01, **făcută 2026-12-04**)

> **Gata:** `RejectedReportsCleanupJob` (pasul 9), la pornire și la fiecare 10 minute; vezi `docs/CONTEXT.md`.

Regula e deja în contract (`REJECTED_TTL_HOURS = 24`) și în mock. La backend trebuie un job periodic
(ex. `BackgroundService` în ASP.NET Core, la fiecare oră) care șterge rapoartele respinse de peste 24 de ore,
împreună cu poza, istoricul și confirmările lor. Detalii în `docs/CONTEXT.md`.
