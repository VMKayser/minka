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


def test_resultados_de_territorio_tienen_forma_valida():
    ev = cliente.get("/api/territorio/evaluacion").json()
    assert "resumen" in ev or ev == {"disponible": False}
    assert cliente.get("/api/territorio/contornos").json()["type"] == "FeatureCollection"
    assert "sitios" in cliente.get("/api/territorio/crecimiento").json()


def test_conecta_asigna_y_registra_entrega():
    mercados = cliente.get("/api/conecta/mercados").json()["features"]
    assert mercados
    lon, lat = mercados[0]["geometry"]["coordinates"]
    r = cliente.post("/api/conecta/asignar", json={"material": "verduras", "kg": 300, "lat": lat, "lon": lon})
    assert r.status_code == 200
    assert r.json()["aceptado_kg"] >= r.json()["linea_base"]["acepta_kg"]
    assert (
        cliente.post("/api/conecta/asignar", json={"material": "x", "kg": 1, "lat": 0, "lon": 0}).status_code
        == 422
    )
    e = cliente.post(
        "/api/conecta/entregas",
        json={"origen": "Mercado", "material": "verduras", "kg": 100, "planta_id": "jardin-botanico"},
    ).json()
    assert e["estado"] == "pendiente"
    recibida = cliente.post(f"/api/conecta/entregas/{e['id']}/recibir", json={"kg_recibidos": 95}).json()
    assert recibida["estado"] == "recibida" and recibida["kg_recibidos"] == 95


def test_conecta_usa_el_reporte_de_la_planta():
    lote = {"material": "verduras", "kg": 1000, "lat": -17.79635, "lon": -63.20437}
    cliente.put("/api/conecta/plantas/jardin-botanico/reporte", json={"stock": {}})
    sin = cliente.post("/api/conecta/asignar", json=lote).json()
    jb = next(o for o in sin["opciones"] if o["planta_id"] == "jardin-botanico")
    assert jb["acepta_kg"] == 0 and jb["necesitaria_kg"]
    r = cliente.put(
        "/api/conecta/plantas/jardin-botanico/reporte",
        json={"stock": {"hojas_secas": 800, "residuo_tomate": 300}},
    )
    assert r.status_code == 200
    con = cliente.post("/api/conecta/asignar", json=lote).json()
    assert next(o for o in con["opciones"] if o["planta_id"] == "jardin-botanico")["acepta_kg"] > 0
    assert cliente.put("/api/conecta/plantas/no-existe/reporte", json={"stock": {}}).status_code == 404
    assert (
        cliente.put("/api/conecta/plantas/jardin-botanico/reporte", json={"stock": {"oro": 1}}).status_code
        == 422
    )
    cliente.put("/api/conecta/plantas/jardin-botanico/reporte", json={"stock": {}})
