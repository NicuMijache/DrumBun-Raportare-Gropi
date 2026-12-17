"""Teste pentru ml-service. Rulare: python -m pytest (din folderul ml-service, cu best_v2.pt în proiect)."""

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app import app

client = TestClient(app)


def poza_jpg(imagine: np.ndarray) -> bytes:
    ok, date = cv2.imencode(".jpg", imagine)
    assert ok
    return date.tobytes()


def test_health_spune_modelul_si_clasele():
    raspuns = client.get("/health")
    assert raspuns.status_code == 200
    assert raspuns.json()["clase"] == ["groapa", "capac", "con"]


def test_o_poza_gri_nu_are_groapa():
    gri = np.full((480, 640, 3), 128, np.uint8)
    raspuns = client.post("/score", files={"photo": ("gri.jpg", poza_jpg(gri), "image/jpeg")})
    assert raspuns.status_code == 200
    assert 0 <= raspuns.json()["score"] < 0.20  # sub pragul de respingere din backend


def test_un_fisier_care_nu_e_poza_da_400():
    raspuns = client.post("/score", files={"photo": ("text.jpg", b"nu sunt o poza", "image/jpeg")})
    assert raspuns.status_code == 400


def test_fara_poza_da_422():
    assert client.post("/score").status_code == 422
