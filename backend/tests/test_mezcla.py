import numpy as np
import pytest

from minka.mezcla import (
    MATERIALES,
    Disponible,
    Rangos,
    escenario_demo,
    optimizar,
    propiedades,
    receta_fija,
    recomendar_para_uso,
)

M = MATERIALES


def test_planilla_reproduce_ejemplo_calculado_a_mano():
    # 100 kg verduras + 62 kg cascarilla + 40 kg residuo de tomate (documento técnico del equipo).
    cn, humedad = propiedades([(M["verduras"], 100), (M["cascarilla_arroz"], 62), (M["residuo_tomate"], 40)])
    assert cn == pytest.approx(28.07, abs=0.01)
    assert humedad == pytest.approx(59.64, abs=0.01)


def test_optimizador_respeta_rangos_stock_y_capacidad():
    disponibles, capacidad, _ = escenario_demo()
    r = optimizar(disponibles, capacidad)
    assert r.cumple
    assert r.total_kg <= capacidad + 1e-6
    for d in disponibles:
        assert r.kg[d.material.clave] <= d.kg + 0.1


def test_verduras_solas_no_se_pueden_compostar():
    r = optimizar([Disponible(M["verduras"], 1000, entrante=True)], 7000)
    assert r.aceptado_kg == pytest.approx(0, abs=1e-6)
    assert r.limitantes


def test_verduras_con_solo_cascarilla_no_alcanza():
    # Para bajar la humedad a 60 % hacen falta ~0,59 kg de cascarilla por kg de verdura,
    # y entonces el C/N sube a ~50. Sin una fuente de nitrógeno no hay mezcla válida.
    cn, humedad = propiedades([(M["verduras"], 1), (M["cascarilla_arroz"], 0.587)])
    assert humedad == pytest.approx(60, abs=0.1)
    assert cn > 45
    r = optimizar([Disponible(M["verduras"], 1000, True), Disponible(M["cascarilla_arroz"], 5000)], 7000)
    assert r.aceptado_kg == pytest.approx(0, abs=1e-6)


def test_optimizador_nunca_acepta_menos_que_una_receta_fija_valida():
    rng = np.random.default_rng(2026)
    receta = {"verduras": 100, "cascarilla_arroz": 62, "residuo_tomate": 40}
    comparados = 0
    for _ in range(200):
        disponibles = [
            Disponible(M["verduras"], rng.uniform(500, 8000), entrante=True),
            Disponible(M["cascarilla_arroz"], rng.uniform(0, 4000)),
            Disponible(M["hojas_secas"], rng.uniform(0, 2000)),
            Disponible(M["residuo_tomate"], rng.uniform(0, 2000)),
        ]
        capacidad = rng.uniform(2000, 10000)
        fija = receta_fija(disponibles, receta, capacidad)
        opt = optimizar(disponibles, capacidad)
        assert opt.cumple or opt.aceptado_kg == pytest.approx(0, abs=1e-6)
        if fija.cumple:
            comparados += 1
            assert opt.aceptado_kg >= fija.aceptado_kg - 1e-3
    assert comparados > 50


def test_rangos_configurables():
    disponibles, capacidad, _ = escenario_demo()
    estricto = optimizar(disponibles, capacidad, Rangos(cn_min=25, cn_max=30, humedad_min=50, humedad_max=55))
    normal = optimizar(disponibles, capacidad)
    assert estricto.aceptado_kg <= normal.aceptado_kg + 1e-6


def test_recomendaciones_por_tipo_y_general():
    from minka.mezcla import PERFILES_OBJETIVO, recomendar_combinacion

    for tipo in PERFILES_OBJETIVO:
        rec = recomendar_combinacion(tipo, peso_entrante_kg=1000, capacidad_kg=7000)
        res = rec["resumen"]
        assert rec["aceptado_kg"] > 0
        assert res["cumple"], f"{tipo} debería cumplir rangos: {res}"
        assert 20 <= res["cn"] <= 30
        assert 40 <= res["humedad_pct"] <= 60
        assert res["fraccion_estructurante_pct"] >= 15.0
        assert len(rec["paso_a_paso"]) >= 4
        assert len(rec["plan_control"]) >= 4
        assert sum(res["porcentajes"].values()) == pytest.approx(100.0, abs=0.5)


def test_fruta_y_verdura_recomiendan_combinaciones_distintas():
    from minka.mezcla import recomendar_combinacion

    rec_verdura = recomendar_combinacion("verduras", peso_entrante_kg=1000)
    rec_fruta = recomendar_combinacion("fruta", peso_entrante_kg=1000)
    kg_v = {k: v for k, v in rec_verdura["resumen"]["kg"].items() if v > 0}
    kg_f = {k: v for k, v in rec_fruta["resumen"]["kg"].items() if v > 0}
    assert kg_v != kg_f
    # Fruta (C/N=40) necesita aporte nitrogenado adicional (residuo_tomate o pasto)
    assert kg_f.get("residuo_tomate", 0) > 0 or kg_f.get("pasto", 0) > 0


def test_calcular_correccion_exceso_y_falta_de_humedad():
    from minka.mezcla import calcular_correccion

    alta = calcular_correccion(1000, 74.0, cn_actual=22.0, material_seco_clave="cascarilla_arroz")
    assert alta["requiere_ajuste_humedad"] is True
    assert alta["accion"] == "agregar_seco"
    assert alta["kg_agregar"] > 400
    assert alta["humedad_resultante_pct"] <= 60.0

    baja = calcular_correccion(1000, 30.0)
    assert baja["requiere_ajuste_humedad"] is True
    assert baja["accion"] == "agregar_agua"
    assert baja["humedad_resultante_pct"] >= 40.0

    ok = calcular_correccion(1000, 52.0)
    assert ok["requiere_ajuste_humedad"] is False
    assert ok["kg_agregar"] == 0.0


def test_generar_combinaciones_multiples_aprovecha_varios_materiales():
    from minka.mezcla import generar_combinaciones

    stock = [
        Disponible(M["fruta"], 600, entrante=True),
        Disponible(M["residuo_tomate"], 350, entrante=True),
        Disponible(M["estiercol_bovino"], 400),
        Disponible(M["estiercol_equino"], 350),
        Disponible(M["hojas_secas"], 700),
        Disponible(M["aserrin"], 300),
        Disponible(M["tierra_cobertura"], 300),
    ]
    res = generar_combinaciones(stock, capacidad_kg=5000, max_recetas=5)
    recetas = res["recetas"]
    assert len(recetas) >= 3
    for r in recetas:
        rs = r["resumen"]
        assert rs["cumple"]
        assert 20 <= rs["cn"] <= 30
        assert 40 <= rs["humedad_pct"] <= 60
        assert rs["total_kg"] <= 5000.0
        # Tierra mineral no excede 8% del lote
        tierra_kg = rs["kg"].get("tierra_cobertura", 0.0)
        assert tierra_kg <= 0.085 * rs["total_kg"]
        for d in stock:
            assert rs["kg"].get(d.material.clave, 0.0) <= d.kg + 0.2
    # Verificar que efectivamente son recetas distintas
    firma0 = recetas[0]["resumen"]["kg"]
    firma1 = recetas[1]["resumen"]["kg"]
    assert firma0 != firma1


def test_recomendar_para_uso_adapta_segun_planta_con_mismo_stock():
    from minka.mezcla import interpretar_uso_cultivo, recomendar_para_uso

    uso_fl, nota = interpretar_uso_cultivo("quiero sembrar rosas y claveles en maceta")
    assert uso_fl == "flores" and nota is not None

    stock = [
        Disponible(M["verduras"], 600, entrante=True),
        Disponible(M["fruta"], 400, entrante=True),
        Disponible(M["residuo_tomate"], 300),
        Disponible(M["estiercol_bovino"], 600),
        Disponible(M["gallinaza"], 400),
        Disponible(M["cascarilla_arroz"], 500),
        Disponible(M["hojas_secas"], 600),
        Disponible(M["poda_arbustos"], 500),
    ]
    rec_flores = recomendar_para_uso("rosas", stock, capacidad_kg=4000)
    rec_arroz = recomendar_para_uso("arroz", stock, capacidad_kg=4000)
    assert rec_flores["uso_clave"] == "flores"
    assert rec_arroz["uso_clave"] == "arroz"
    assert rec_flores["recetas"] and rec_arroz["recetas"]

    # Para flores limita fracción total de estiércol <= 20% dentro del rango objetivo
    p_fl = rec_flores["receta_principal"]["resumen"]
    est_fl = p_fl["kg"].get("estiercol_bovino", 0.0) + p_fl["kg"].get("gallinaza", 0.0)
    assert est_fl <= 0.21 * p_fl["total_kg"]
    assert not any(p.startswith("1. ") for p in rec_flores["paso_a_paso"])


def test_generar_planes_secuenciales_usa_lo_que_sobro():
    from minka.mezcla import generar_planes_secuenciales

    stock = [
        Disponible(M["residuo_tomate"], 50, entrante=True),
        Disponible(M["hojas_secas"], 100),
        Disponible(M["aserrin"], 20),
    ]
    planes = generar_planes_secuenciales(stock, capacidad_kg=500, max_planes=4)
    assert len(planes) >= 2
    # Ordenados de mayor a menor aprovechamiento total
    assert planes[0]["es_mas_optimo"] is True
    assert planes[0]["aprovechamiento_total_pct"] >= planes[-1]["aprovechamiento_total_pct"]
    for p in planes:
        disponible = {"residuo_tomate": 50.0, "hojas_secas": 100.0, "aserrin": 20.0}
        usado_sum = {"residuo_tomate": 0.0, "hojas_secas": 0.0, "aserrin": 0.0}
        for lote in p["lotes"]:
            assert lote["resumen"]["cumple"]
            for k, v in lote["resumen"]["kg"].items():
                assert v <= disponible[k] + 0.15
                disponible[k] = round(max(0.0, disponible[k] - v), 1)
                usado_sum[k] += v
        for k in usado_sum:
            assert (
                usado_sum[k]
                <= (50.0 if k == "residuo_tomate" else 100.0 if k == "hojas_secas" else 20.0) + 0.2
            )


def test_busqueda_material_cornell_y_faltantes_honestos():
    from minka.mezcla import buscar_material_referencia

    naranja = buscar_material_referencia("cáscara de naranja")
    assert naranja["encontrado"] is True and naranja["completo"] is True
    assert naranja["material"]["nombre_cornell"] == "Fruit wastes"
    assert naranja["material"]["humedad_pct"] == 80.0
    assert "cornell" in naranja["url"].lower()

    cafe = buscar_material_referencia("borra de café")
    assert cafe["encontrado"] is True and cafe["completo"] is False
    assert set(cafe["faltantes"]) == {"n_pct", "humedad_pct"}

    raro = buscar_material_referencia("residuo inexistente xyz")
    assert raro["encontrado"] is False and raro["completo"] is False


def test_ajuste_regional_bolivia_cambia_por_clima_y_suelo():
    stock = [
        Disponible(M["verduras"], 600, entrante=True),
        Disponible(M["fruta"], 400, entrante=True),
        Disponible(M["residuo_tomate"], 350),
        Disponible(M["cascarilla_arroz"], 500),
        Disponible(M["hojas_secas"], 600),
        Disponible(M["poda_arbustos"], 400),
    ]
    potosi = recomendar_para_uso(
        "verduras", stock, 4000, departamento="Potosí", region="Potosí", consultar_en_vivo=False
    )
    scz = recomendar_para_uso(
        "verduras",
        stock,
        4000,
        departamento="Santa Cruz",
        region="San Ignacio de Velasco",
        consultar_en_vivo=False,
    )
    sop = recomendar_para_uso(
        "frutas", stock, 4000, departamento="Chuquisaca", region="sopachui", consultar_en_vivo=False
    )
    # Potosí (frío/seco) ajusta humedad máx <= 56 y C/N <= 28
    assert potosi["contexto_regional"]["clasificacion"]["clima_termico"] == "frío"
    assert potosi["rangos_objetivo"]["humedad_max"] <= 56.0
    # San Ignacio de Velasco (cálido, suelo arenoso y ácido) detecta arena >= 50 % y pH ácido
    assert scz["contexto_regional"]["clasificacion"]["clima_termico"] == "cálido"
    assert "arenoso" in scz["contexto_regional"]["clasificacion"]["suelo_textura"]
    # Sopachuy empareja incluso escrito "sopachui"
    assert sop["contexto_regional"]["municipio"] == "Sopachuy"
    assert any(f["url"].startswith("https://") for f in potosi["fuentes_detalladas"])


def test_filas_repetidas_del_mismo_material_se_suman():
    # Antes la última fila pisaba a la anterior: mostraba 300 kg de verduras y contaba 800 aceptados.
    partida = [
        Disponible(M["verduras"], 500, entrante=True),
        Disponible(M["verduras"], 300, entrante=True),
        Disponible(M["cascarilla_arroz"], 2000),
        Disponible(M["residuo_tomate"], 800),
    ]
    junta = [
        Disponible(M["verduras"], 800, entrante=True),
        Disponible(M["cascarilla_arroz"], 2000),
        Disponible(M["residuo_tomate"], 800),
    ]
    a, b = optimizar(partida, 7000), optimizar(junta, 7000)
    assert a.kg["verduras"] == pytest.approx(a.aceptado_kg, abs=0.1)
    assert a.aceptado_kg == pytest.approx(b.aceptado_kg, abs=0.1)
    assert a.total_kg == pytest.approx(sum(a.kg.values()), abs=0.5)


def test_sin_entrante_no_dice_que_se_acepto_todo():
    r = optimizar([Disponible(M["verduras"], 500), Disponible(M["hojas_secas"], 500)], 1000)
    assert r.aceptado_kg == 0
    assert not any(t.startswith("Se aceptó todo") for t in r.limitantes)
    assert "entrante" in r.limitantes[0]
    assert all(str(v) != "-0.0" for v in r.kg.values())


def test_los_textos_usan_formato_boliviano():
    # "1,000 kg" se lee como un kilo en Bolivia: miles con punto y decimales con coma.
    from minka.mezcla import _pasos_y_control, fmt_es, resumen_mezcla

    assert fmt_es(1234.5) == "1.234"
    assert fmt_es(1234.56, 1) == "1.234,6"
    res = resumen_mezcla({"verduras": 4000, "hojas_secas": 1000})
    assert res["alertas"][0].startswith("Exceso de humedad (77,2 % > 60 %)")
    pasos, _ = _pasos_y_control("verduras", res, "")
    assert "Verduras de mercado: 4.000 kg (80,0 %)" in pasos[2]


def test_sin_receta_posible_no_hay_paso_a_paso():
    # Antes describía el inventario crudo (fuera de rango) como "fórmula optimizada".
    sin_solucion = [Disponible(M["verduras"], 5000, entrante=True), Disponible(M["hojas_secas"], 1000)]
    r = recomendar_para_uso("general", sin_solucion, 7000)
    assert r["receta_principal"] is None
    assert r["paso_a_paso"] == [] and r["plan_control"] == []
    assert r["diagnostico"]
