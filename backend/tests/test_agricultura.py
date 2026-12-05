import pytest

from minka.territorio.agricultura import (
    calcular_dosis_agricola,
    cargar_zonas_agricolas,
    priorizar_zonas_agricolas,
)


def test_zonas_agricolas_reales_cargan_con_incertidumbre():
    datos = cargar_zonas_agricolas()
    assert len(datos["zonas"]) >= 1
    p = priorizar_zonas_agricolas(compost_disponible_kg=1000.0)
    assert len(p["zonas"]) >= 4
    nombres = {z["municipio"] for z in p["zonas"]}
    assert {"Warnes", "Montero", "La Guardia", "Cotoca"} <= nombres
    for z in p["zonas"]:
        if z["soc_0_5cm_g_kg"] is not None:
            assert z["soc_0_5cm_ic"] is not None
            assert z["soc_0_5cm_ic"][0] <= z["soc_0_5cm_g_kg"] <= z["soc_0_5cm_ic"][1]
        else:
            # No imputa valores ausentes en píxeles urbanos
            assert z["soc_0_5cm_ic"] is None


def test_dosis_agricolas_mmaya_y_abstencion():
    t = calcular_dosis_agricola("tomate", 10000.0, compost_disponible_kg=1700.0)
    assert t["kg_min"] == 17000.0
    assert t["pagina"] == 53
    assert t["superficie_cubierta_lote_m2"] == pytest.approx(1000.0)

    c = calcular_dosis_agricola("citricos", 500.0)
    assert c["kg_min"] == 1000.0
    assert c["pagina"] == 53

    j = calcular_dosis_agricola("jardin", 40.0)
    assert j["kg_min"] == 40.0
    assert j["kg_max"] == 80.0
    assert j["pagina"] == 38
    assert "flores de corte" in j["nota"].lower()

    g = calcular_dosis_agricola("general", 100.0)
    assert g["kg_min"] is None
    assert g["estado"] == "abstencion"

    with pytest.raises(ValueError):
        calcular_dosis_agricola("tomate", 0.0)
