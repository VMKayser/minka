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
