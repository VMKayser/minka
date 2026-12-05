import base64
import io

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from minka import vision
from minka.api import app

cliente = TestClient(app)


def foto(color):
    img = Image.new("RGB", (64, 64), color)
    b = io.BytesIO()
    img.save(b, format="JPEG")
    return img, "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


def test_histograma_de_color_suma_uno_y_separa_colores():
    verde, _ = foto((40, 160, 40))
    cafe, _ = foto((120, 80, 40))
    hv, hc = vision.histograma_color(verde), vision.histograma_color(cafe)
    assert hv.sum() == pytest.approx(1) and hc.sum() == pytest.approx(1)
    cents = vision.centroides(np.stack([hv, hc]), ["pasto", "aserrin"])
    assert vision.sugerir_color(hv, cents) == "pasto"


def test_metricas():
    m = vision.metricas(["a", "a", "b", "b"], ["a", "b", "b", "b"])
    assert m["acierto"] == 0.75
    assert m["confusion"]["a"] == {"a": 1, "b": 1}


def test_combinar_y_aviso_de_plastico():
    a = {"verduras": 0.8, "no_organico": 0.2}
    b = {"verduras": 0.6, "fruta": 0.4}
    p = vision.combinar(a, b)
    assert p["verduras"] == pytest.approx(0.7) and p["no_organico"] == pytest.approx(0.1)
    assert sum(p.values()) == pytest.approx(1)
    assert vision.alerta_plastico(p)  # 10 % llega al umbral
    assert not vision.alerta_plastico({"verduras": 0.95, "no_organico": 0.05})


def test_sonda_da_probabilidades():
    sonda = {
        "clases": ["aserrin", "pasto"],
        "coef": np.array([[1.0, 0.0], [0.0, 1.0]], "float32"),
        "intercepto": np.zeros(2),
    }
    p = vision.probs_ajustadas(np.array([3.0, 0.0], "float32"), sonda)
    assert p["aserrin"] > p["pasto"] and sum(p.values()) == pytest.approx(1)


def test_api_vision_responde_o_avisa_que_no_esta_instalada():
    _, url = foto((200, 30, 30))
    r = cliente.post("/api/vision/sugerir", json={"imagen": url})
    if vision.disponible():
        assert r.status_code == 200
        s = r.json()["sugerencias"]
        assert len(s) == 3 and all(x["clave"] in vision.CLASES for x in s)
        assert isinstance(r.json()["posible_plastico"], bool)
    else:
        assert r.status_code == 503
    assert cliente.post("/api/vision/sugerir", json={"imagen": "x" * 30}).status_code in (422, 503)
