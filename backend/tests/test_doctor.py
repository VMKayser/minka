import pytest

from minka.doctor import diagnosticar_pila, evaluar_doctor_vs_reglas, obtener_control_operativo


def test_doctor_diagnostica_con_citas_y_calcula_correccion_mezcla():
    r = diagnosticar_pila(
        "La pila desprende mal olor a podrido y falta aire",
        humedad_pct=74.0,
        temperatura_c=35.0,
        masa_lote_kg=1000.0,
        dia_proceso=10,
    )
    assert r["estado"] == "orientacion"
    assert r["pagina"] == 38
    assert r["citas"]
    assert r["correccion_mezcla"]["requiere_ajuste_humedad"] is True
    assert r["correccion_mezcla"]["accion"] == "agregar_seco"
    assert r["correccion_mezcla"]["kg_agregar"] > 400
    assert r["intervencion_lab"]["tipo"] == "agregar_seco"


def test_doctor_negacion_parcial_y_total():
    r_total = diagnosticar_pila("La pila está sin olor y todo normal hoy")
    assert r_total["estado"] == "abstencion"
    assert r_total["pagina"] is None

    r_parcial = diagnosticar_pila("Pila sin olor pero con moscas en superficie")
    assert r_parcial["estado"] == "orientacion"
    assert r_parcial["diagnostico_id"] == "moscas_superficie"
    assert "anaeróbica" not in r_parcial["hipotesis"].lower()


def test_doctor_nunca_identifica_bacterias_ni_acepta_contradicciones():
    r_bact = diagnosticar_pila("¿Qué bacteria o salmonella tiene si huele mal?")
    assert r_bact["estado"] == "orientacion"
    assert "salmonella" not in r_bact["hipotesis"].lower()
    assert "laboratorio" in r_bact["hipotesis"].lower()

    r_solo_bact = diagnosticar_pila("¿Qué bacteria es?")
    assert r_solo_bact["estado"] == "abstencion"

    r_contra = diagnosticar_pila("La pila está fría y seca", humedad_pct=82.0, temperatura_c=56.0)
    assert r_contra["estado"] == "abstencion"
    assert r_contra["pagina"] is None


def test_doctor_valida_entradas():
    with pytest.raises(ValueError):
        diagnosticar_pila("olor", humedad_pct=105.0)
    with pytest.raises(ValueError):
        diagnosticar_pila("olor", masa_lote_kg=-5.0)


def test_plan_de_control_y_evaluacion_supera_reglas_simples():
    ctrl = obtener_control_operativo()
    assert len(ctrl["pasos"]) == 4
    ev = evaluar_doctor_vs_reglas()
    assert ev["aciertos_doctor"] > ev["aciertos_baseline"]
    assert ev["exactitud_doctor_pct"] == 100.0
