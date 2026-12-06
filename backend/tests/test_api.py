from fastapi.testclient import TestClient

from minka.api import app

cliente = TestClient(app)


def test_salud_y_pagina():
    assert cliente.get("/api/salud").json() == {"ok": True}
    assert cliente.get("/").status_code == 200
    assert cliente.get("/static/styles.css").status_code == 200
    assert cliente.get("/static/lab3d.js").status_code == 200
    assert cliente.get("/static/lab_ciencia.js").status_code == 200
    mats = cliente.get("/api/materiales").json()
    assert mats and "perfil_quimico" in mats[0]
    assert "clase_degradacion_conceptual" in mats[0]["perfil_quimico"]
    assert cliente.get("/static/vision.js").status_code == 200
    assert cliente.get("/static/dibujo.js").status_code == 200
    assert cliente.get("/static/app.js").status_code == 200
    html = cliente.get("/").text
    assert 'id="lab-3d-hud"' in html
    assert 'id="ov-int-micro"' in html
    ciencia_js = cliente.get("/static/lab_ciencia.js").text
    assert 'id: "realista"' in ciencia_js and 'id: "integral"' in ciencia_js
    assert 'id: "temperatura"' not in ciencia_js


def test_mezcla_demo_mejora_sobre_receta_fija():
    demo = cliente.get("/api/mezcla/demo").json()
    r = cliente.post("/api/mezcla", json=demo).json()
    assert r["optimizada"]["cumple"]
    assert r["receta_fija"]["cumple"]
    assert r["mejora_kg"] > 0
    assert len(r["combinaciones"]) >= 1
    assert len(r["planes"]) >= 1

    custom_resp = cliente.post(
        "/api/mezcla/combinaciones",
        json={
            "disponibles": [
                {"clave": "fruta", "kg": 400, "entrante": True},
                {"clave": "hojas_secas", "kg": 500},
                {
                    "clave": "custom_1",
                    "kg": 150,
                    "nombre": "Borra",
                    "n_pct": 2.1,
                    "cn": 20,
                    "humedad_pct": 60,
                },
            ],
            "capacidad_kg": 3000,
        },
    )
    assert custom_resp.status_code == 200
    assert custom_resp.json()["recetas"]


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


def test_flujo_completo_formula_lab_doctor_agricultura_impacto():
    # 1. BIO FORMULA calcula múltiples combinaciones y adapta por cultivo destino
    stock_usuario = {
        "disponibles": [
            {"clave": "fruta", "kg": 600, "entrante": True},
            {"clave": "residuo_tomate", "kg": 350, "entrante": True},
            {"clave": "estiercol_bovino", "kg": 400},
            {"clave": "estiercol_equino", "kg": 350},
            {"clave": "hojas_secas", "kg": 700},
            {"clave": "aserrin", "kg": 300},
            {"clave": "tierra_cobertura", "kg": 250},
        ],
        "capacidad_kg": 5000,
    }
    combos = cliente.post("/api/mezcla/combinaciones", json=stock_usuario).json()
    assert len(combos["recetas"]) >= 3
    assert len(combos["planes"]) >= 2

    uso = cliente.post(
        "/api/mezcla/uso",
        json={"uso": "flores en maceta", **stock_usuario},
    ).json()
    assert uso["uso_clave"] == "flores"
    assert len(uso["planes"]) >= 1
    assert uso["receta_principal"]["resumen"]["cumple"]
    kg = uso["receta_principal"]["resumen"]["kg"]

    # 2. BIO TWIN simula 56 días en 6 capas
    sim = cliente.post("/api/lab/simular", json={"kg": kg, "dias": 56}).json()
    assert len(sim["frames"]) == 57
    assert sim["resultado_final"]["estado_final"] == "compost_estabilizado_estimado"
    assert sim["parametros_iniciales"]["carbono_inicial_kg"] > 0
    assert sim["parametros_iniciales"]["nitrogeno_inicial_kg"] > 0
    assert "factores_cineticos" in sim["frames"][5]
    assert "agua_evaporada_acum_kg" in sim["frames"][5]

    # 3. BIO DOCTOR diagnostica un síntoma con humedad excesiva y calcula corrección
    doc = cliente.post(
        "/api/doctor/diagnosticar",
        json={
            "texto": "La pila tiene mal olor y está muy húmeda",
            "humedad_pct": 74.0,
            "masa_lote_kg": 1000.0,
        },
    ).json()
    assert doc["estado"] == "orientacion"
    assert doc["pagina"] == 38
    assert doc["correccion_mezcla"]["kg_agregar"] > 400

    # 4. BIO TERRA AGRICULTURA consulta zonas y dosis con compost producido
    zonas = cliente.get(
        f"/api/territorio/agricultura/zonas?compost_disponible_kg={sim['resultado_final']['masa_final_kg']}"
    ).json()
    assert len(zonas["zonas"]) >= 4

    dosis = cliente.post(
        "/api/territorio/agricultura/dosis",
        json={"cultivo": "tomate", "superficie_m2": 1000, "compost_disponible_kg": 850},
    ).json()
    assert dosis["kg_min"] == 1700.0
    assert dosis["cobertura_demanda_pct"] == 50.0

    # 5. BIO IMPACT contabiliza el lote sin doble conteo
    imp = cliente.post(
        "/api/impacto/lote",
        json={
            "estimado_kg": 1000,
            "recibido_kg": 1000,
            "verificado_kg": 950,
            "base_kg": 500,
            "destino": "Montero",
        },
    ).json()
    assert imp["adicional_kg"] == 450.0
    assert imp["estado"] == "verificado_comparable"


def test_endpoints_referencia_y_evaluacion_modulos():
    perfiles = cliente.get("/api/mezcla/perfiles").json()
    assert isinstance(perfiles, list) and len(perfiles) >= 5
    usos = cliente.get("/api/mezcla/usos").json()
    assert isinstance(usos, list) and len(usos) >= 6
    refs = cliente.get("/api/lab/referencias").json()
    assert "lcms_temperaturas" in refs and "rosa_compostaje" in refs
    cal = cliente.get("/api/lab/calibracion").json()
    assert cal["resumen_promedio"]["mae_calibrado_c"] < cal["resumen_promedio"]["mae_kmswc_sin_calibrar_c"]
    ctrl = cliente.get("/api/doctor/control").json()
    assert "pasos" in ctrl
    ev_doc = cliente.get("/api/doctor/evaluacion").json()
    assert ev_doc["n_casos"] >= 10
    esc = cliente.post(
        "/api/impacto/escenario",
        json={
            "residuo_disponible_kg": 1000.0,
            "aceptado_optimizado_kg": 1000.0,
            "aceptado_base_kg": 620.0,
            "secos_usados_kg": 750.0,
            "agua_perdida_kg": 420.0,
            "materia_degradada_kg": 260.0,
            "compost_final_kg": 1070.0,
        },
    ).json()
    assert esc["desvio_adicional_kg_dia"] == 380.0


def test_la_web_no_queda_en_cache():
    assert cliente.get("/").headers["cache-control"] == "no-cache"
    assert cliente.get("/static/app.js").headers["cache-control"] == "no-cache"
    assert "cache-control" not in cliente.get("/api/materiales").headers


def test_endpoints_material_personalizado_y_regiones_bolivia():
    busq = cliente.get("/api/mezcla/buscar-material", params={"q": "cascara de naranja"}).json()
    assert busq["encontrado"] and busq["completo"]
    assert busq["material"]["cn"] == 40.0

    inexistente = cliente.get("/api/mezcla/buscar-material", params={"q": "material inventado 999"}).json()
    assert not inexistente["encontrado"]

    regiones = cliente.get("/api/regiones/bolivia").json()
    assert len(regiones["departamentos"]) == 9
    assert any(m["municipio"] == "Sopachuy" for m in regiones["por_departamento"]["Chuquisaca"])

    r_potosi = cliente.post(
        "/api/mezcla/uso",
        json={
            "uso": "rosas",
            "departamento": "Potosí",
            "region": "Potosí",
            "disponibles": [
                {"clave": "fruta", "kg": 500, "entrante": True},
                {"clave": "residuo_tomate", "kg": 350},
                {"clave": "hojas_secas", "kg": 600},
                {"clave": "poda_arbustos", "kg": 400},
            ],
            "capacidad_kg": 4000,
        },
    ).json()
    assert r_potosi["contexto_regional"]["municipio"] == "Potosí"
    assert r_potosi["rangos_objetivo"]["humedad_max"] <= 56.0
    assert r_potosi["fuentes_detalladas"]


def test_mezcla_rechaza_entradas_sin_solucion_posible():
    c = cliente
    base = [{"clave": "verduras", "kg": 500, "entrante": True}, {"clave": "hojas_secas", "kg": 500}]
    r = c.post("/api/mezcla", json={"disponibles": [], "capacidad_kg": 1000})
    assert r.status_code == 422 and "al menos un material" in r.json()["detail"]
    r = c.post("/api/mezcla", json={"disponibles": [{"clave": "verduras", "kg": 0}], "capacidad_kg": 1000})
    assert r.status_code == 422
    invertido = {"cn_min": 30, "cn_max": 20, "humedad_min": 40, "humedad_max": 60}
    r = c.post("/api/mezcla", json={"disponibles": base, "capacidad_kg": 1000, "rangos": invertido})
    assert r.status_code == 422 and "C/N mínimo" in r.json()["detail"][0]["msg"]
    r = c.post("/api/mezcla/combinaciones", json={"disponibles": [], "capacidad_kg": 1000})
    assert r.status_code == 200 and r.json()["planes"] == []


def test_lab_acepta_material_personalizado_y_region_bolivia():
    pers = [
        {
            "clave": "custom_1",
            "nombre": "Frutas y cáscaras (cáscara de naranja)",
            "n_pct": 1.4,
            "cn": 40.0,
            "humedad_pct": 80.0,
            "origen": "Cornell Tabla A.1",
        }
    ]
    kg = {"custom_1": 500, "hojas_secas": 600, "residuo_tomate": 400}
    bal = cliente.post("/api/mezcla/balance", json={"kg": kg, "personalizados": pers}).json()
    assert bal["total_kg"] == 1500

    sim = cliente.post(
        "/api/lab/simular",
        json={
            "kg": kg,
            "personalizados": pers,
            "dias": 14,
            "clima": "santa_cruz_seco",
            "departamento": "Potosí",
            "region": "Potosí",
            "auto_duracion": True,
        },
    ).json()
    ed = sim.get("estimacion_duracion")
    assert ed and ed["dias_simulados"] >= 35
    assert sim["contexto_regional"]["municipio"] == "Potosí"
    assert sim["parametros_iniciales"]["region"] == "Potosí"
    assert sim["frames"][0]["temp_ambiente_c"] < 14.0
