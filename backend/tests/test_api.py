from fastapi.testclient import TestClient

from minka.api import app

cliente = TestClient(app)


def test_salud_y_pagina():
    assert cliente.get("/api/salud").json() == {"ok": True}
    assert cliente.get("/").status_code == 200


def test_mezcla_demo_mejora_sobre_receta_fija():
    demo = cliente.get("/api/mezcla/demo").json()
    r = cliente.post("/api/mezcla", json=demo).json()
    assert r["optimizada"]["cumple"]
    assert r["receta_fija"]["cumple"]
    assert r["mejora_kg"] > 0


def test_material_desconocido_es_error_claro():
    r = cliente.post(
        "/api/mezcla", json={"disponibles": [{"clave": "plastico", "kg": 10}], "capacidad_kg": 100}
    )
    assert r.status_code == 422
    assert "plastico" in r.text


def test_sitios_de_santa_cruz():
    sitios = cliente.get("/api/territorio/sitios").json()["features"]
    assert len(sitios) == 49
    tipos = [s["properties"]["tipo"] for s in sitios]
    assert tipos.count("A") == 4
    dudosos = {s["properties"]["municipio"] for s in sitios if s["properties"]["coordenada_dudosa"]}
    assert dudosos == {"Mineros", "Urubichá"}


def test_referencia_osm_sin_sitios_fuera_de_alcance():
    nombres = [
        f["properties"]["nombre"].lower()
        for f in cliente.get("/api/territorio/referencia").json()["features"]
    ]
    assert not any("normand" in n or "junos" in n for n in nombres)


def test_sin_referencia_valida_no_se_atribuye_mejora():
    demo = cliente.get("/api/mezcla/demo").json()
    for receta in (None, {}, {"desconocida": 1}, {"verduras": 1}):
        respuesta = cliente.post("/api/mezcla", json={**demo, "receta": receta})
        assert respuesta.status_code == 200
        resultado = respuesta.json()
        assert resultado["optimizada"]["aceptado_kg"] > 0
        assert resultado["mejora_kg"] is None
        assert resultado["mejora_pct"] is None


def test_mejora_compara_solo_entrantes_con_una_base_valida():
    demo = cliente.get("/api/mezcla/demo").json()
    resultado = cliente.post("/api/mezcla", json=demo).json()
    base = resultado["receta_fija"]["aceptado_kg"]
    diferencia = resultado["optimizada"]["aceptado_kg"] - base
    assert abs(resultado["mejora_kg"] - diferencia) < 1e-6
    assert abs(resultado["mejora_pct"] - 100 * diferencia / base) < 1e-6
