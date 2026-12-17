# ml-service: detectorul de gropi

Un serviciu mic în Python (FastAPI) care primește o poză și răspunde cu un număr între 0 și 1:
cât de sigur e modelul YOLO (`best_v2.pt`, clasele `groapa`, `capac`, `con`) că în poză e o groapă.
Backend-ul decide apoi singur: aprobat, la moderator sau respins.

## Pornire (Windows, PowerShell, din folderul `ml-service`)

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app:app --port 8001
```

Modelul `best_v2.pt` trebuie să fie în rădăcina proiectului (nu se urcă pe GitHub). Altă cale: variabila
`MODEL_PATH`. Merge și fără placă video; o poză durează sub o secundă pe procesor.

## Ce oferă

| Cerere | Răspuns |
|---|---|
| `GET /health` | `{"status":"ok","model":"best_v2.pt","clase":["groapa","capac","con"]}` |
| `POST /score`, formular cu câmpul `photo` | `{"score":0.6248}` |
| poză stricată / lipsă / peste 10 MB | `400` / `422` / `413` |

Scorul = cea mai mare încredere dintre casetele `groapa`, calculată cu `agnostic_nms=True`
(un capac de canal nu mai poate fi numărat și ca groapă) și `conf=0.05`. E exact calculul din
`gropi_colab_v2.ipynb` și din testul pe 118 poze.

## Teste

```powershell
python -m pytest
```

Verificat pe setul local `gropi_test/` (78 de poze cu gropi, 40 fără): serviciul dă aceleași scoruri ca
testul modelului, diferență 0. Cu pragurile backend-ului (0,75 / 0,20): gropi 50 aprobate, 21 la moderator,
7 respinse; poze fără groapă 3 aprobate, 5 la moderator, 32 respinse.
