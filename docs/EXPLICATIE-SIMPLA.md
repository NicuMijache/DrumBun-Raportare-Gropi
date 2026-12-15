# Drum Bun, explicat foarte simplu

Situația la **6 decembrie 2026**. Documentul explică pe înțelesul oricui ce am construit, de ce și ce a mai
rămas. Detaliile tehnice complete sunt în [`CONTEXT.md`](CONTEXT.md) și [`../backend/STRUCTURA.md`](../backend/STRUCTURA.md).

---

## 1. Aplicația într-o singură poveste: un restaurant

Gândește-te la Drum Bun ca la un **restaurant**.

| În restaurant | În Drum Bun | Unde e în proiect |
|---|---|---|
| **Sala** cu mese și meniu, unde stă clientul | **Frontend-ul**: harta, butoanele, formularele pe care le vede omul | `frontend/` (React) |
| **Chelnerul** care duce comanda la bucătărie | Cererile HTTP (`fetch`) care pleacă din browser spre server | `frontend/src/api/http.ts` |
| **Bucătăria**, unde se gătește de fapt | **Backend-ul**: primește cererea, verifică regulile, salvează, răspunde | `backend/` (.NET 10) |
| **Cămara**, unde stau ingredientele | **Baza de date** PostgreSQL: conturi, rapoarte, istoric, confirmări | baza `drumbun` |
| **Harta orașului** lipită pe peretele cămării | **PostGIS**: baza știe să caute „ce e aproape de punctul ăsta” | extensia PostGIS |
| **Degustătorul** care spune „asta e bun / nu e bun” | **Detectorul**: spune cât de sigur e că poza arată o groapă | deocamdată unul fals (`FakeDetector`); la final YOLO |
| **Vecinul** care știe numele tuturor străzilor | **Nominatim** (OpenStreetMap): din coordonate dă numele străzii | serviciu de pe internet |
| **Carnețelul** în care notezi ce ți-a spus vecinul | **Cache-ul**: nu-l mai întrebăm pe vecin de două ori același lucru | `CachedGeocoder` |
| **Brățara** primită la intrare | **Cookie-ul de logare**: browserul o arată la fiecare cerere, ca să știm cine ești | cookie-ul `DrumBun.Auth` |
| **Șeful de sală**, care poate schimba lucrurile | **Moderatorul**: aprobă, respinge, trimite la reparat | Dashboard-ul `/dashboard` |
| **Directorul**, care angajează și dă afară | **Administratorul**: vede toate conturile, face pe cineva moderator, blochează un cont | Panoul `/admin` |
| **Femeia de serviciu** care vine singură din 10 în 10 minute | **Job-ul de fundal**: șterge rapoartele respinse de peste 24 h | `RejectedReportsCleanupJob` |

Clientul (cetățeanul) nu intră niciodată în bucătărie. Vorbește doar cu chelnerul, iar bucătăria decide ce se
poate și ce nu. De aceea **regulile importante stau în backend**: chiar dacă cineva „păcălește” sala, bucătăria
tot verifică.

---

## 2. Ce am făcut, pas cu pas

Fiecare pas are: **ce e** (în cuvinte simple), **de ce** și **cum știm că merge**.

### Pasul 1: cămara (baza de date)
- **Ce e:** am instalat PostgreSQL 18 cu PostGIS și am făcut două baze: `drumbun` (cea adevărată) și
  `drumbun_test` (una separată, doar pentru teste).
- **De ce două:** testele șterg și strică date intenționat. Nu vrem să strice datele adevărate.
- **Parola** bazei nu e scrisă în proiect: stă în *user-secrets* (un seif din profilul tău de Windows).

### Pasul 2: bucătăria goală (scheletul backend-ului)
- **Ce e:** un proiect .NET 10 care pornește pe `http://localhost:5000` și are o singură rută,
  `/api/health`, care spune „Healthy” dacă merge și ajunge la bază.
- **De ce:** întâi vezi că se aprinde aragazul, abia apoi gătești.

### Pasul 3: rețetele (modelul de date)
- **Ce e:** am descris în cod ce e un **raport** (poză, loc, status, istoric, confirmări) și ce **statusuri**
  există: *în verificare → verificat → în reparație → reparat*, plus *respins*.
- **Regula trecerilor:** nu poți sări de la „în verificare” direct la „reparat”. Entitatea `Report` refuză singură
  trecerile interzise. E ca o rețetă care nu te lasă să coci prăjitura înainte să amesteci aluatul.
- **Migrarea** = instrucțiunile prin care baza își construiește singură tabelele după codul nostru.

### Pasul 4: brățările (conturi și logare)
- **Ce e:** cont nou, logare, deconectare, editare profil, schimbare parolă. Asta e ASP.NET Core Identity.
- **Siguranță:**
  - parola e păstrată „tocată” (hash), nu în clar;
  - cookie-ul e *HttpOnly*: JavaScript nu-l poate fura;
  - după prea multe încercări greșite de logare: „așteaptă puțin” (429).
- **Conturi demo:** `demo@gropi.ro` (cetățean) și `moderator@gropi.ro` (moderator).

### Pasul 5: citirea rapoartelor
- **Ce e:** harta cere „dă-mi gropile din zona asta” și primește lista. La fel: „rapoartele mele”, „detaliul unui
  raport”, „gropi la mai puțin de 30 m de pin”.
- **Cine vede ce:**
  - un raport respins îl vede doar autorul (și moderatorul);
  - nota moderatorului o văd doar autorul și moderatorii.
- Am pus în bază **aceleași 30 de gropi demo** ca în frontend, ca să arate la fel.

### Pasul 6: raportarea unei gropi
Ce se întâmplă când apeși „Trimite raportul”:
1. **Verificăm poza:** e chiar o poză (JPEG/PNG/WebP, după conținut, nu după nume) și are maximum 5 MB.
2. **Degustătorul** dă o notă între 0 și 1:
   - **0,75 sau mai mult** → *verificat* (apare direct pe hartă);
   - **sub 0,40** → *respins*;
   - **între ele** → *în verificare* (decide moderatorul).
3. **Vecinul** (Nominatim) ne spune strada. Dacă nu răspunde în 5 secunde, raportul se face oricum, fără adresă.
4. **Poza** se salvează pe disc, iar raportul în bază. Dacă baza dă eroare, ștergem și poza, ca să nu rămână
   gunoi pe disc.

### Pasul 7: „Am văzut-o și eu” (confirmări)
- **Ce e:** alți oameni pot confirma o groapă. Cu cât mai multe confirmări, cu atât e mai importantă.
- **Reguli:**
  - nu-ți poți confirma propria groapă (403);
  - nu poți confirma una reparată sau respinsă (409);
  - un om = o confirmare, chiar dacă apasă de două ori foarte repede (baza garantează asta).

### Pasul 8: moderarea (Dashboard)
- **Ce e:** moderatorul vede toate rapoartele, ordonate după **prioritate**:
  - jumătate din prioritate vine din cât de sigur e detectorul;
  - jumătate vine din câte confirmări are groapa (maximum 20 contează).
- Moderatorul schimbă statusul și poate lăsa o **notă**.
- **Doi moderatori deodată:** dacă amândoi schimbă același raport în aceeași secundă, al doilea primește
  „cineva l-a schimbat deja” (409), în loc să șteargă fără să știe munca primului. Asta se numește
  *concurență optimistă*.

### Pasul 9: curățenia automată
- **Ce e:** un raport respins se șterge singur **la 24 de ore după ultima respingere**, cu tot cu poză, istoric și
  confirmări. Femeia de serviciu trece la pornirea serverului și apoi din 10 în 10 minute.
- **Grijă:** dacă exact atunci moderatorul a aprobat raportul, nu se mai șterge (condiția se verifică din nou chiar
  în momentul ștergerii).

### Pasul 10: am legat sala de bucătărie
- **Ce e:** până acum frontend-ul vorbea cu o **bucătărie de jucărie** (mock-ul, date false din browser). Acum
  vorbește cu **backend-ul adevărat**. Comutatorul e în `frontend/.env.local`: `VITE_USE_MOCK=false`.
- **Strada de sub pin:** frontend-ul îl întreba direct pe vecin (Nominatim). Acum întreabă bucătăria
  (`/api/geocode/reverse`), iar bucătăria îl întreabă pe vecin. De ce:
  - **un singur carnețel** pentru toți utilizatorii: nu-l deranjăm pe vecin de mai multe ori cu aceeași întrebare;
  - **o singură întrebare pe secundă** către vecin, cum cere el (altfel ne blochează);
  - **coordonatele oamenilor nu pleacă** direct din browserul lor spre un site străin.
- **Am verificat tot în browser:**
  - logarea, cu parolă bună și cu parolă greșită;
  - contul nou, inclusiv cu un email deja folosit;
  - editarea profilului și schimbarea parolei;
  - harta, detaliul cu poza și raportarea unei gropi;
  - confirmarea și retragerea ei;
  - „Rapoartele mele”;
  - Dashboard-ul și schimbarea unui status.

### Lustruirea de azi (după pasul 10)
1. **Nota moderatorului se vede acum la autor.** Backend-ul o trimitea, dar detaliul raportului nu o afișa.
   Acum apare sub status, de exemplu „Echipa merge luni.”, la fel ca în Dashboard.
2. **După deconectare, harta nu mai arată gropile celui de dinainte.** Browserul ținea minte ultima listă. Acum, la
   deconectare, golim toată memoria (cache-ul), pentru că rapoartele conțin lucruri personale („e al meu”, „l-am
   confirmat”, nota).
3. **Notițele de lucru personale nu mai merg pe GitHub:** rămân doar pe calculator, iar Git le ignoră.

### Panoul de administrare (6 decembrie, înaintea pasului 11)
- **Ce e:** o pagină nouă, `/admin`, doar pentru **administrator** (contul demo `admin@gropi.ro`). Pe hartă apare
  butonul „Admin”. Pagina arată un tabel cu toate conturile: numele, emailul, localitatea, rolul, câte rapoarte a
  făcut fiecare și câte gropi a confirmat. Sus: căutare și filtre (Administratori, Moderatori, Cetățeni, Blocați).
- **Ce poate face administratorul:**
  - **„Fă-l moderator” / „Scoate moderatorul”**: îi dă sau îi ia cuiva accesul la Dashboard.
  - **„Blochează” / „Deblochează”**: omul nu se mai poate loga, dar contul și rapoartele lui rămân (nu ștergem nimic).
  - Fiecare buton întreabă întâi „Sigur?” chiar pe rândul respectiv.
- **Regula de siguranță:** un administrator nu poate fi blocat (nici tu pe tine), ca să nu rămână aplicația fără
  administrator. Serverul răspunde atunci cu 409 `ProtectedAccount`.
- **Partea interesantă (bună de povestit la comisie):** cookie-ul de logare ține minte rolurile din momentul în
  care te-ai logat. Ca o schimbare să conteze **imediat**, serverul verifică acum contul în bază la **fiecare**
  cerere (înainte o făcea doar la 30 de minute). Deci:
  - îi dai cuiva rolul de moderator → la următorul click are Dashboard-ul, fără să se relogheze;
  - blochezi pe cineva care e logat → la următorul click e scos afară și vede fereastra de logare, cu mesajul
    „Contul tău a fost blocat de un administrator.”
- **O capcană evitată:** varianta simplă (o brățară nouă la fiecare cerere) ar fi oprit browserul să țină minte
  pozele gropilor. Un test vechi a prins asta, așa că verificăm contul fără să emitem o brățară nouă.
- **Cum știm că merge:** 11 teste noi în backend și 5 în mock, plus verificat în browser: rolul dat și luat cu
  efect imediat, blocarea (sesiunea veche → 401, logarea → 403 cu mesaj în română), deblocarea, tema luminoasă.

---

### Sesiunea de 4 ore (6 decembrie)
- **Ce e:** brățara (cookie-ul) ține acum **4 ore fixe** de la logare. Înainte ținea 14 zile și se prelungea cât
  foloseai aplicația. Acum nu se mai prelungește: chiar dacă lucrezi tot timpul, după 4 ore te loghezi din nou.
- **Cum te deconectează singură:** aplicația întreabă serverul o dată pe minut „mai sunt logat?”
  (`GET /api/auth/me`). După 4 ore serverul spune „nu” (401) și apare fereastra de logare, fără să apeși nimic.
- **Cum știm că merge:** 3 teste noi în backend, cu un **ceas fals** pe care îl dăm înainte cu 4 ore fără să
  așteptăm (inclusiv: folosită des tot expiră; schimbarea parolei nu o prelungește) și unul în mock.

### Pornirea aplicației și fereastra de logare (15 decembrie)
- **Când deschizi site-ul:** apare un ecran simplu, cu un punct portocaliu care pulsează ca un semnal pe hartă și
  numele „Drum Bun”. Stă cât se încarcă harta și cât aflăm dacă ești logat (minim 1,2 secunde, ca să nu clipească).
- **Apoi:** ecranul se stinge și fereastra de logare intră lin. În spate e Craiova văzută din unghi, ca dintr-o
  dronă, fără numele străzilor, iar camera se rotește încet. Fundalul e clar în centru și blurat spre margini, ca
  fereastra să se vadă bine.
- **După logare:** camera coboară în harta normală, plată. Abia acum aplicația îți cere locația (la fiecare logare)
  și zboară la tine. **La deconectare** locația e uitată, iar camera urcă înapoi deasupra orașului.
- **Parolă greșită:** câmpurile se fac roșii și se scutură scurt, ca un „nu” din cap.
- **Am renunțat la clădirile ridicate în 3D**; a rămas doar unghiul din care se vede orașul.
- **Unde:** `frontend/src/components/SplashScreen.tsx`, `frontend/src/hooks/useSplash.ts` (ecranul de pornire),
  `frontend/src/map/useCityIntro.ts` (camera) și `frontend/src/map/useGeolocation.ts` (locația).

---

## 3. Cum știm că nu am stricat nimic: testele

Un **test** e un mic robot care face un lucru în aplicație și verifică rezultatul. De exemplu: „încearcă să
confirmi propria groapă și verifică dacă primești 403”.

| Unde | Câte teste | Comanda |
|---|---|---|
| Backend | **303** | din `backend`: `dotnet test` |
| Frontend | **58** | din `frontend`: `npm test` |

Toate trec. Dacă schimbi ceva și un test pică, știi imediat ce ai stricat.

---

## 4. Cum pornești tot

Ai nevoie de **două ferestre** de terminal.

Fereastra 1, bucătăria (din `backend`):

```powershell
dotnet run --project DrumBun.Api
```

Fereastra 2, sala (din `frontend`):

```powershell
npm run dev
```

Apoi deschide `http://localhost:5173` și intră cu `demo@gropi.ro` / `Demo1234!` (cetățean),
`moderator@gropi.ro` / `Moderator1!` (moderator) sau `admin@gropi.ro` / `Admin1234!` (administrator).

**Înapoi la datele false** (fără backend): în `frontend/.env.local` pui `VITE_USE_MOCK=true` și golești
`VITE_GEOCODER_URL`.

---

## 5. Dicționar de cuvinte grele

| Cuvânt | Pe scurt |
|---|---|
| **API** | „Meniul” bucătăriei: lista de lucruri pe care le poți cere serverului |
| **Endpoint / rută** | O singură comandă din meniu, de exemplu `GET /api/reports/mine` („dă-mi rapoartele mele”) |
| **GET / POST / PUT / DELETE** | „Dă-mi” / „fă ceva nou” / „schimbă” / „șterge” |
| **JSON** | Felul în care își scriu bilețele sala și bucătăria: `{ "status": "verificat" }` |
| **Cookie** | Brățara de la intrare: dovada că ești logat. Ține **4 ore** de la logare, apoi trebuie să intri din nou |
| **200 / 201 / 204** | „Gata” / „Gata, am creat ceva nou” / „Gata, n-am nimic de spus” |
| **400** | „Ai cerut ceva greșit” (de exemplu coordonate imposibile) |
| **401** | „Nu știu cine ești”: nu ești logat |
| **403** | „Știu cine ești, dar n-ai voie” (de exemplu un cetățean în Dashboard) |
| **404** | „Nu există” (sau nu ai voie să știi că există) |
| **409** | „Nu se poate acum”: conflict, de exemplu groapa e deja reparată |
| **413 / 415** | „Poza e prea mare” / „Asta nu e o poză” |
| **429** | „Prea multe încercări, așteaptă” (maximum 5 logări pe minut) |
| **Ștampila de securitate** | Un cod secret al contului, scris și în cookie. Când administratorul blochează contul, codul se schimbă, iar cookie-urile vechi nu mai sunt bune |
| **Mock** | Bucătăria de jucărie din browser, folosită cât timp nu exista backend-ul |
| **Cache** | Carnețelul: ții minte un răspuns ca să nu-l mai ceri o dată |
| **Proxy** | Intermediarul. În dezvoltare, Vite trimite tot ce începe cu `/api` la backend |
| **Migrare** | Instrucțiunile cu care baza își construiește tabelele după cod |
| **Job de fundal** | Ceva ce rulează singur, fără să apese nimeni pe un buton |
| **Concurență optimistă** | „Salvez doar dacă nimeni n-a schimbat rândul de când l-am citit” |
| **SOLID** | Cinci reguli de ordine în cod. Exemplu: fiecare clasă face un singur lucru, iar detectorul fals se poate înlocui cu YOLO fără să schimbăm restul |
| **Git commit / push** | Commit = o „poză” a proiectului salvată la tine. Push = urci pozele pe GitHub |

---

## 6. Ce mai avem de făcut

### Acum
- [x] Commit + push pentru pasul 10 (`c5b734b`).
- [x] Commit + push pentru lustruirea de pe 4 decembrie și panoul de administrare (`f70b2c8`, unit în `main` prin PR #3).
- [x] Commit + push pentru sesiunea de 4 ore (`c293d90`) și pentru ecranul de pornire, scena de la logare și locația
  cerută doar după logare (15 decembrie).
- [ ] Publicarea pe un server gratuit Oracle Cloud (pașii sunt pregătiți într-o notiță locală).
- [ ] Opțional: șterge contul de test făcut la verificare, `test-pas10@example.com`, din baza `drumbun`:
  `DELETE FROM "AspNetUsers" WHERE "Email" = 'test-pas10@example.com';`
  Raportul de test „Test pas 10” e respins și se șterge singur în 24 h.

### Pasul 11: Login cu Google
- **Acum butonul „Continuă cu Google” duce la o pagină goală (404)**, pentru că bucătăria nu are încă rețeta asta.
- Tu îți faci cheia în Google Cloud Console; cheia se pune în user-secrets, nu în proiect.
- Backend-ul face tot drumul: browser → Google → înapoi în aplicație, logat.

### Pasul 12: degustătorul adevărat (YOLO)
- Serviciul `ml-service/` (Python, FastAPI) cu modelul YOLO, care primește poza și răspunde cu un scor.
- În backend, o clasă nouă `YoloDetector` ia locul lui `FakeDetector`. Restul codului nu se schimbă (asta e
  partea frumoasă de SOLID pe care o poți arăta comisiei).

### Mai târziu (amânate de tine, de reluat doar dacă e timp)
- [x] ~~Când expiră sesiunea, aplicația să te ducă singură la logare, nu să arate erori.~~ Făcut odată cu panoul de
  administrare: orice 401 primit în timpul lucrului te întoarce la fereastra de logare.
- Teste automate în browser (Playwright), acum că există API-ul adevărat.
- Verificare de accesibilitate (tastatură, cititoare de ecran).
- Notificare pentru autor când i se schimbă statusul raportului (opțional).

### La final
- Merge din ramura `backend` în `main`, ca `main` să aibă tot proiectul.
- Pregătirea demo-ului pentru comisie: pornești backend-ul și frontend-ul și pregătești câteva gropi proaspete
  (vezi `backend/README.md`, „pentru un demo nou”).
