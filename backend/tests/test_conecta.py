import numpy as np
import pytest

from minka.conecta import Lote, Planta, asignar, distancia_km, evaluar_planta
from minka.mezcla import MATERIALES, Rangos

LOS_POZOS = (-17.778514, -63.177588)


def planta(id_, lat, lon, capacidad, **stock):
    return Planta(id_, id_, lat, lon, capacidad, stock)


def test_distancia_usa_factor_de_ruta():
    # 1 grado de latitud ≈ 111 km en línea recta
    assert distancia_km(0, 0, 1, 0) == pytest.approx(111.2 * 1.3, rel=0.01)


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
        assert p.capacidad_libre_kg > 0 and not p.stock
