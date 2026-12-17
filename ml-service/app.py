"""
ml-service: detectorul de gropi al aplicației Drum Bun.

Primește o poză și răspunde cu un singur număr între 0 și 1: cât de sigur e modelul YOLO că în poză e o groapă.
Backend-ul (C#) decide singur ce face cu numărul (aprobat / la moderator / respins), după pragurile lui.

Cum se calculează scorul (la fel ca în notebook-ul de antrenare și în testul pe 118 poze):
  - modelul (best_v2.pt) caută trei feluri de obiecte: groapă, capac de canal, con;
  - agnostic_nms=True: dacă o casetă „groapă” și una „capac” se suprapun pe același obiect, rămâne doar cea
    mai sigură, deci un capac nu mai e numărat și ca groapă;
  - scorul = cea mai mare încredere dintre casetele „groapă” (0 dacă nu e niciuna).
"""

import os
import threading
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from ultralytics import YOLO

# Modelul stă implicit în rădăcina proiectului (fișierele .pt nu se urcă pe GitHub); se poate schimba cu MODEL_PATH.
MODEL_PATH = Path(os.environ.get("MODEL_PATH", Path(__file__).resolve().parent.parent / "best_v2.pt"))
CLASA_GROAPA = "groapa"
CONF_MINIM = 0.05      # casetele sub 5 % sunt ignorate (aceeași valoare ca la test)
MARIME_MAXIMA = 10 * 1024 * 1024  # 10 MB: peste limita de 5 MB a backend-ului, deci orice poză acceptată acolo trece

if not MODEL_PATH.is_file():
    raise SystemExit(f"Nu găsesc modelul: {MODEL_PATH}. Pune best_v2.pt acolo sau setează MODEL_PATH.")

model = YOLO(str(MODEL_PATH))
ID_GROAPA = next((i for i, nume in model.names.items() if nume == CLASA_GROAPA), None)
if ID_GROAPA is None:
    raise SystemExit(f"Modelul nu are clasa „{CLASA_GROAPA}”; are: {list(model.names.values())}")

# Modelul nu e sigur de folosit din mai multe fire deodată; cererile trec pe rând prin el.
blocare_model = threading.Lock()

app = FastAPI(title="Drum Bun ml-service")


def scor_groapa(imagine: np.ndarray) -> float:
    with blocare_model:
        rezultat = model.predict(imagine, conf=CONF_MINIM, agnostic_nms=True, verbose=False)[0]
    increderi = [float(c) for c, k in zip(rezultat.boxes.conf, rezultat.boxes.cls) if int(k) == ID_GROAPA]
    return max(increderi, default=0.0)


@app.get("/health")
def health():
    """Backend-ul (sau omul) poate verifica dacă serviciul e pornit și ce model are încărcat."""
    return {"status": "ok", "model": MODEL_PATH.name, "clase": list(model.names.values())}


# Funcție simplă (nu async): FastAPI o rulează pe un fir separat, deci o predicție lentă nu blochează serverul.
@app.post("/score")
def score(photo: UploadFile = File(...)):
    continut = photo.file.read(MARIME_MAXIMA + 1)
    if len(continut) > MARIME_MAXIMA:
        raise HTTPException(status_code=413, detail="Poza e mai mare de 10 MB.")

    # cv2 decodează la fel ca la testul pe poze (și întoarce poza după EXIF, ca telefonul).
    imagine = cv2.imdecode(np.frombuffer(continut, np.uint8), cv2.IMREAD_COLOR)
    if imagine is None:
        raise HTTPException(status_code=400, detail="Fișierul nu e o poză validă.")

    return {"score": round(scor_groapa(imagine), 4)}
