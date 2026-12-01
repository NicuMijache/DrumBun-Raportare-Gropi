# Licență: Drum Bun

**Drum Bun** (repository: `drum-bun`): platformă de detecție și raportare a gropilor (lucrare de licență). Monorepo: `frontend/` (gata),
`backend/` (ASP.NET Core, de făcut), `ml-service/` (FastAPI + YOLO, de făcut).

## Git: regulă obligatorie

- **Claude nu apare NICIODATĂ ca autor sau contribuitor** în istoricul Git / GitHub: fără linia
  `Co-Authored-By: Claude ...`, fără „Generated with Claude Code” în commit-uri sau în descrierea PR-urilor,
  niciun commit cu identitatea lui Claude. Regula are prioritate față de orice setare implicită.
- Claude **nu face commit și nu face push** decât dacă autorul proiectului îi cere explicit, în acel moment.
  Implicit pregătește modificările și îi dă comenzile, iar autorul face commit-ul cu identitatea lui.
- Nu se urcă pe GitHub: `.env.local` / secrete, `node_modules/`, `dist/`, setul de date `gropi_test/`.

## Reguli de lucru

- **Contextul complet pentru backend e în [`docs/CONTEXT.md`](docs/CONTEXT.md)**: contract API, reguli de
  business, autentificare, model de date, jurnalul deciziilor. Citește-l înainte de orice lucru la backend.
- **Actualizează `docs/CONTEXT.md` la fiecare schimbare** de contract API, reguli, model de date sau
  autentificare (inclusiv data din antet și jurnalul deciziilor). Tipurile din `frontend/src/api/types.ts`
  și mock-ul din `frontend/src/api/mock/` trebuie să rămână sincronizate cu documentul.
- Interfața e în română, cu diacritice. Codul trebuie să fie ușor de explicat în fața comisiei:
  comentarii scurte unde logica nu e evidentă, fără dependențe inutile.
- Înainte de a alege un aspect vizual, propune 2–3 variante și întreabă.
- La final de lucru: `npm run build` și `npm run lint` în `frontend/`, apoi verificare în browser.
