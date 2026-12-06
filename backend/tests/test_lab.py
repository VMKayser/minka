import pytest

from minka.lab import (
    EscenarioSimulacion,
    Intervencion,
    evaluar_calibracion,
    simular_pila,
    simular_referencia_kmswc,
)
from minka.mezcla import recomendar_combinacion


def test_mezcla_balanceada_56_dias_alcanza_termofila_y_estabiliza():
    rec = recomendar_combinacion("general", peso_entrante_kg=1000)
    kg = rec["resumen"]["kg"]
    sim = simular_pila(EscenarioSimulacion(kg=kg, dias=56, clima="santa_cruz_seco"))
    rf = sim["resultado_final"]
    assert len(sim["frames"]) == 57
    assert len(sim["frames"][0]["capas_temp_c"]) == 6
    assert rf["temp_maxima_c"] >= 48.0
    assert rf["dias_termofilos"] >= 4
    assert rf["estado_final"] == "compost_estabilizado_estimado"
    assert rf["reduccion_volumen_pct"] > 10.0
    assert rf["certifica_madurez"] is False


def test_mezcla_muy_humeda_falla_por_anaerobiosis():
    kg = {"verduras": 1900.0, "cascarilla_arroz": 100.0}
    sim = simular_pila(EscenarioSimulacion(kg=kg, dias=56, aireacion="pasiva_baja"))
    rf = sim["resultado_final"]
    assert rf["estado_final"] == "fallo_anaerobico_humedad"
    assert rf["dias_hipoxicos"] >= 3
    assert rf["alertas"]


def test_mezcla_muy_seca_falla_por_fria_y_seca():
    kg = {"cascarilla_arroz": 1700.0, "verduras": 300.0}
    sim = simular_pila(EscenarioSimulacion(kg=kg, dias=56))
    rf = sim["resultado_final"]
    assert rf["estado_final"] == "fallo_fria_seca"
    assert rf["temp_maxima_c"] < 42.0


def test_intervencion_en_dia_10_conserva_historia_previa():
    kg = {"verduras": 1600.0, "cascarilla_arroz": 400.0}
    base = simular_pila(EscenarioSimulacion(kg=kg, dias=28))
    corregida = simular_pila(
        EscenarioSimulacion(
            kg=kg,
            dias=28,
            intervenciones=(
                Intervencion(dia=10, tipo="agregar_seco", cantidad=500.0, material_clave="cascarilla_arroz"),
            ),
        )
    )
    # Días 0..9 idénticos antes de la intervención del día 10
    for d in range(10):
        assert base["frames"][d]["temp_c"] == corregida["frames"][d]["temp_c"]
        assert base["frames"][d]["masa_humeda_kg"] == corregida["frames"][d]["masa_humeda_kg"]
    # Día 10 refleja los 500 kg agregados y mejora oxígeno/humedad después
    assert corregida["frames"][10]["masa_humeda_kg"] > base["frames"][10]["masa_humeda_kg"]
    assert corregida["resultado_final"]["oxigeno_final_pct"] >= base["resultado_final"]["oxigeno_final_pct"]


def test_lluvia_nasa_power_afecta_pila_descubierta():
    kg = recomendar_combinacion("verduras", peso_entrante_kg=1000)["resumen"]["kg"]
    cubierta = simular_pila(
        EscenarioSimulacion(kg=kg, dias=56, clima="santa_cruz_lluvioso", protegida_lluvia=True)
    )
    descubierta = simular_pila(
        EscenarioSimulacion(kg=kg, dias=56, clima="santa_cruz_lluvioso", protegida_lluvia=False)
    )
    assert (
        descubierta["resultado_final"]["humedad_final_pct"]
        >= cubierta["resultado_final"]["humedad_final_pct"]
    )


def test_referencia_kmswc_y_calibracion_sin_red():
    ref = simular_referencia_kmswc(1000.0, 55.0)
    assert len(ref["dias"]) == 29
    assert max(ref["temperaturas"]) > 45.0

    ev = evaluar_calibracion(reajustar=False)
    assert len(ev["folds"]) == 2
    assert ev["resumen_promedio"]["mae_calibrado_c"] < ev["resumen_promedio"]["mae_kmswc_sin_calibrar_c"]
    assert ev["resumen_promedio"]["mae_calibrado_c"] < ev["resumen_promedio"]["mae_ambiente_c"]


def test_simular_pila_con_region_bolivia_y_material_personalizado():
    from minka.mezcla import Material

    naranja = Material(
        clave="custom_naranja",
        nombre="Cáscara de naranja (Cornell Tabla A.1)",
        n_pct=1.4,
        cn=40.0,
        humedad_pct=80.0,
        fuente="Cornell",
        categoria="residuo_humedo",
    )
    kg = {"custom_naranja": 500.0, "hojas_secas": 600.0, "residuo_tomate": 400.0}
    sim_pot = simular_pila(
        EscenarioSimulacion(
            kg=kg,
            dias=14,
            clima="santa_cruz_seco",
            personalizados=(naranja,),
            departamento="Potosí",
            region="Potosí",
        )
    )
    sim_scz = simular_pila(
        EscenarioSimulacion(
            kg=kg,
            dias=14,
            clima="santa_cruz_seco",
            personalizados=(naranja,),
            departamento="Santa Cruz",
            region="San Ignacio de Velasco",
        )
    )
    assert sim_pot["contexto_regional"]["municipio"] == "Potosí"
    assert sim_pot["frames"][0]["temp_ambiente_c"] < 14.0
    avg_pot = sum(f["temp_ambiente_c"] for f in sim_pot["frames"]) / len(sim_pot["frames"])
    avg_scz = sum(f["temp_ambiente_c"] for f in sim_scz["frames"]) / len(sim_scz["frames"])
    assert avg_pot < 11.0
    assert avg_scz > avg_pot + 10.0
    assert sim_pot["parametros_iniciales"]["total_kg"] == pytest.approx(1500.0, abs=0.5)


def test_auto_duracion_estima_dias_hasta_maduracion():
    kg_opt = {"verduras": 2538.0, "cascarilla_arroz": 800.0, "hojas_secas": 1000.0, "residuo_tomate": 800.0}
    scz = simular_pila(EscenarioSimulacion(kg=kg_opt, clima="santa_cruz_seco", auto_duracion=True))
    sop = simular_pila(
        EscenarioSimulacion(
            kg=kg_opt,
            clima="templado_25c",
            departamento="Chuquisaca",
            region="Sopachuy",
            auto_duracion=True,
        )
    )
    mala = simular_pila(
        EscenarioSimulacion(
            kg={"verduras": 2300.0, "cascarilla_arroz": 100.0},
            aireacion="pasiva_baja",
            auto_duracion=True,
        )
    )
    assert scz["estimacion_duracion"]["dia_listo_estimado"] is not None
    assert sop["estimacion_duracion"]["dia_listo_estimado"] is not None
    assert sop["estimacion_duracion"]["dia_listo_estimado"] > scz["estimacion_duracion"]["dia_listo_estimado"]
    assert sop["frames"][-1]["progreso_compost_pct"] >= 95.0
    assert mala["estimacion_duracion"]["dia_listo_estimado"] is None
    # Verificar variables cinéticas e instantáneas calculadas en cada frame
    f_pico = max(scz["frames"], key=lambda f: f["temp_c"])
    assert scz["parametros_iniciales"]["carbono_inicial_kg"] > 0
    assert scz["parametros_iniciales"]["nitrogeno_inicial_kg"] > 0
    assert f_pico["tasa_degradacion_kg_dia"] > 0
    assert f_pico["agua_evaporada_acum_kg"] > 0
    assert 0.0 <= f_pico["factores_cineticos"]["f_oxigeno"] <= 1.0
    # Diferencia física real entre mezcla seca y húmeda en factores cinéticos
    assert mala["frames"][-1]["factores_cineticos"]["factor_porosidad"] < 1.0
