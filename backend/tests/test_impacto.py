import pytest

from minka.impacto import calcular_impacto_lote, simular_balance_escenario


def test_impacto_tres_niveles_sin_doble_conteo_y_delta_negativo():
    vacio = calcular_impacto_lote()
    assert vacio["adicional_kg"] is None
    assert vacio["estado"] == "sin_datos"

    doble = calcular_impacto_lote(
        estimado_kg=500.0,
        recibido_kg=900.0,
        verificado_kg=600.0,
        base_kg=250.0,
        destino="Vivero municipal",
    )
    assert doble["adicional_kg"] == 350.0
    assert doble["estado"] == "verificado_comparable"

    sin_base = calcular_impacto_lote(recibido_kg=400.0, verificado_kg=300.0, destino="Parcela")
    assert sin_base["adicional_kg"] is None
    assert sin_base["estado"] == "verificado_sin_base"

    negativo = calcular_impacto_lote(recibido_kg=500.0, verificado_kg=200.0, base_kg=350.0, destino="Parcela")
    assert negativo["adicional_kg"] == -150.0

    with pytest.raises(ValueError):
        calcular_impacto_lote(recibido_kg=100.0, verificado_kg=120.0, destino="Parcela")
    with pytest.raises(ValueError):
        calcular_impacto_lote(verificado_kg=50.0, destino="Parcela")
    with pytest.raises(ValueError):
        calcular_impacto_lote(recibido_kg=100.0, verificado_kg=50.0, destino="   ")


def test_balance_escenario_no_suma_agua_evaporada():
    b = simular_balance_escenario(
        residuo_disponible_kg=5000.0,
        aceptado_optimizado_kg=2538.0,
        aceptado_base_kg=2000.0,
        secos_usados_kg=2000.0,
        agua_perdida_kg=1200.0,
        materia_degradada_kg=600.0,
        compost_final_kg=2738.0,
    )
    assert b["desvio_adicional_kg_dia"] == pytest.approx(538.0)
    assert b["rechazado_minka_kg_dia"] == pytest.approx(2462.0)
    assert b["reduccion_disposicion_pct"] > 15.0
