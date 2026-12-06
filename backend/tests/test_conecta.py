import numpy as np
import pytest

from minka.conecta import FACTOR_RUTA, Lote, Planta, asignar, distancia_km, evaluar_planta
from minka.mezcla import MATERIALES, Rangos

LOS_POZOS = (-17.778514, -63.177588)


def planta(id_, lat, lon, capacidad, **stock):
    return Planta(id_, id_, lat, lon, capacidad, stock)


def test_distancia_usa_factor_de_ruta():
    # 1 grado de latitud ≈ 111 km en línea recta
    assert distancia_km(0, 0, 1, 0) == pytest.approx(111.2 * FACTOR_RUTA, rel=0.01)


def test_usa_la_ruta_por_carretera_si_existe():
    p1, p2 = planta("lejos-recta", -17.80, -63.10, 1000), planta("cerca-recta", -17.80, -63.19, 1000)
    lote = Lote("aserrin", 100, -17.80, -63.20, origen_id="way/1")
    # Por carretera, la planta más cercana en línea recta queda más lejos.
    rutas = {
        "way/1|lejos-recta": {"km": 5.0, "min": 9.0, "geometria": [[-63.2, -17.8], [-63.1, -17.8]]},
        "way/1|cerca-recta": {"km": 30.0, "min": 40.0, "geometria": [[-63.2, -17.8], [-63.19, -17.8]]},
    }
    r = asignar(lote, [p1, p2], rutas=rutas)
    assert [o["planta_id"] for o in r["opciones"]] == ["lejos-recta", "cerca-recta"]
    assert r["opciones"][0]["distancia_fuente"] == "ruta" and r["opciones"][0]["minutos"] == 9.0
    sin_ruta = asignar(Lote("aserrin", 100, -17.80, -63.20, origen_id="otro"), [p1, p2], rutas=rutas)
    assert sin_ruta["opciones"][0]["planta_id"] == "cerca-recta"
    assert sin_ruta["opciones"][0]["distancia_fuente"] == "estimada"


def test_planta_sin_material_seco_no_acepta_verduras():
    p = planta("solo-pasto", -17.9, -63.3, 1000, pasto=400)
    o = evaluar_planta(p, Lote("verduras", 300, *LOS_POZOS))
    assert o.acepta_kg == 0
    assert "carbono" in o.explicacion


def test_reparte_cuando_la_cercana_no_alcanza():
    cerca = planta("cerca", -17.78, -63.07, 1500, cascarilla_arroz=200, residuo_tomate=80)
    lejos = planta("lejos", -17.47, -63.22, 3000, cascarilla_arroz=1500, residuo_tomate=600)
    r = asignar(Lote("verduras", 800, *LOS_POZOS), [lejos, cerca])
    assert [o["planta_id"] for o in r["plan"]] == ["cerca", "lejos"]
    assert r["aceptado_kg"] == pytest.approx(800, abs=1)
    assert r["linea_base"]["planta_id"] == "cerca"
    assert r["mejora_kg"] > 0


def test_material_desconocido():
    with pytest.raises(ValueError):
        asignar(Lote("plastico", 10, *LOS_POZOS), [])


def test_minka_nunca_acepta_menos_que_la_planta_mas_cercana():
    rng = np.random.default_rng(3)
    claves = list(MATERIALES)
    secos = ["cascarilla_arroz", "hojas_secas", "poda_arbustos", "aserrin", "residuo_tomate", "pasto"]
    rangos = Rangos()
    for _ in range(60):
        plantas = [
            planta(
                f"p{i}",
                -17.8 + rng.uniform(-0.3, 0.3),
                -63.2 + rng.uniform(-0.3, 0.3),
                float(rng.uniform(200, 3000)),
                **{k: float(rng.uniform(0, 1500)) for k in rng.choice(secos, 2, replace=False)},
            )
            for i in range(int(rng.integers(1, 5)))
        ]
        lote = Lote(str(rng.choice(claves)), float(rng.uniform(50, 2000)), *LOS_POZOS)
        r = asignar(lote, plantas, rangos)
        assert r["aceptado_kg"] >= r["linea_base"]["acepta_kg"] - 1
        assert sum(o["acepta_kg"] for o in r["plan"]) <= lote.kg + 1
        for o in r["plan"]:
            assert rangos.cn_min - 0.1 <= o["cn"] <= rangos.cn_max + 0.1
            assert rangos.humedad_min - 0.1 <= o["humedad_pct"] <= rangos.humedad_max + 0.1


def test_planta_sin_reporte_dice_que_le_faltaria():
    p = planta("vacia", -17.78, -63.07, 3000)
    o = evaluar_planta(p, Lote("verduras", 1000, *LOS_POZOS))
    assert o.acepta_kg == 0
    assert "no reportó" in o.explicacion
    assert o.necesitaria_kg and o.aceptaria_kg == pytest.approx(1000, abs=1)


def test_plantas_reales_tienen_fuente():
    from pathlib import Path

    from minka.conecta import cargar_plantas

    plantas, _ = cargar_plantas(Path(__file__).resolve().parents[2] / "data" / "conecta" / "plantas.json")
    assert plantas
    for p in plantas:
        assert p.fuentes and all(f["url"].startswith("https://") for f in p.fuentes)
        assert not p.stock
        # Sin capacidad publicada, la planta no recibe nada hasta reportarla: no se inventa.
        assert (p.capacidad_libre_kg > 0) == (p.capacidad_kg_dia is not None)
        assert p.recibe_materiales is None or set(p.recibe_materiales) <= set(MATERIALES)


def test_planta_sin_capacidad_publicada_no_recibe_hasta_reportar():
    p = Planta("u", "u", -17.776, -63.196, 0.0, {"cascarilla_arroz": 2000, "residuo_tomate": 800})
    o = evaluar_planta(p, Lote("verduras", 500, *LOS_POZOS))
    assert o.acepta_kg == 0 and "no está publicada" in o.explicacion
    p.capacidad_libre_kg = 3000  # la planta reporta su capacidad
    assert evaluar_planta(p, Lote("verduras", 500, *LOS_POZOS)).acepta_kg == pytest.approx(500, abs=1)


def lombricultura(capacidad=0.0):
    return Planta(
        "lombri",
        "Lombricultura",
        -17.79635,
        -63.20437,
        capacidad,
        recibe="restos de frutas y verduras del mercado",
        mezcla=False,
        recibe_materiales=["verduras", "fruta"],
        solo_origenes=["relation/1"],
    )


def test_lombricultura_recibe_sin_mezcla_hasta_su_capacidad():
    lote = Lote("verduras", 800, -17.79635, -63.20437, origen_id="relation/1")
    assert evaluar_planta(lombricultura(), lote).acepta_kg == 0
    o = evaluar_planta(lombricultura(500), lote)
    assert o.acepta_kg == 500 and not o.acepta_todo and o.cn is None
    assert o.mezcla_kg == {"verduras": 500} and "lombricultura" in o.explicacion


def test_lombricultura_solo_recibe_lo_que_dice_su_fuente():
    p = lombricultura(5000)
    otro_mercado = evaluar_planta(p, Lote("verduras", 100, *LOS_POZOS, origen_id="way/9"))
    assert otro_mercado.acepta_kg == 0 and "origen" in otro_mercado.explicacion
    aserrin = evaluar_planta(p, Lote("aserrin", 100, *LOS_POZOS, origen_id="relation/1"))
    assert aserrin.acepta_kg == 0 and "No recibe este residuo" in aserrin.explicacion


def test_la_recepcion_no_supera_lo_enviado(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from minka import api

    monkeypatch.setattr(api, "REGISTRO", tmp_path / "registro.json")
    cliente = TestClient(api.app)
    e = cliente.post(
        "/api/conecta/entregas",
        json={"origen": "Mercado", "material": "verduras", "kg": 100, "planta_id": "jardin-botanico"},
    ).json()
    ruta = f"/api/conecta/entregas/{e['id']}/recibir"
    assert cliente.post(ruta, json={"kg_recibidos": 500}).status_code == 422
    recibida = cliente.post(ruta, json={"kg_recibidos": 92.5}).json()
    assert recibida["estado"] == "recibida" and recibida["kg_recibidos"] == 92.5


def test_la_entrega_descuenta_lo_comprometido_del_reporte(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from minka import api

    monkeypatch.setattr(api, "REGISTRO", tmp_path / "registro.json")
    monkeypatch.setattr(api, "REPORTES", {})
    cliente = TestClient(api.app)
    reporte = {"capacidad_libre_kg": 3000, "stock": {"poda_arbustos": 700, "residuo_tomate": 300}}
    assert cliente.put("/api/conecta/plantas/jardin-botanico/reporte", json=reporte).status_code == 200
    lote = {"material": "verduras", "kg": 1000, "lat": -17.7968, "lon": -63.1815}
    paso = cliente.post("/api/conecta/asignar", json=lote).json()["plan"][0]
    assert paso["planta_id"] == "jardin-botanico" and paso["acepta_kg"] == 1000
    cliente.post(
        "/api/conecta/entregas",
        json={
            "origen": "Mercado",
            "material": "verduras",
            "kg": 1000,
            "planta_id": "jardin-botanico",
            "mezcla_kg": paso["mezcla_kg"],
        },
    )
    planta = next(
        p for p in cliente.get("/api/conecta/plantas").json()["plantas"] if p["id"] == "jardin-botanico"
    )
    usado = paso["mezcla_kg"]
    assert planta["capacidad_libre_kg"] == round(3000 - sum(usado.values()), 1)
    assert planta["stock"]["poda_arbustos"] == round(700 - usado["poda_arbustos"], 1)
    # El material seco que quedó no alcanza para otro lote igual: no se ofrece dos veces.
    assert cliente.post("/api/conecta/asignar", json=lote).json()["aceptado_kg"] < 1000
