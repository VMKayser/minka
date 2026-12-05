"""Evaluación reproducible de BIO DOCTOR frente a una línea base sin RAG/negación."""

from __future__ import annotations

from minka.doctor.diagnostico import diagnosticar_pila

CASOS_PRUEBA_DOCTOR: tuple[dict, ...] = (
    {
        "id": "c1_olor_humedo",
        "texto": "La pila desprende mal olor a podrido y falta aireación",
        "humedad_pct": 68.0,
        "temperatura_c": None,
        "esperado_estado": "orientacion",
        "esperado_id": "olor_putrefaccion",
        "esperado_pagina": 38,
    },
    {
        "id": "c2_amoniaco",
        "texto": "Tiene olor fuerte a amoníaco y exceso de nitrógeno por verdura fresca",
        "humedad_pct": 55.0,
        "temperatura_c": 52.0,
        "esperado_estado": "orientacion",
        "esperado_id": "olor_amoniaco",
        "esperado_pagina": 19,
    },
    {
        "id": "c3_fria_seca",
        "texto": "La mezcla está fría y seca, no levanta temperatura",
        "humedad_pct": 28.0,
        "temperatura_c": 22.0,
        "esperado_estado": "orientacion",
        "esperado_id": "fria_y_seca",
        "esperado_pagina": 38,
    },
    {
        "id": "c4_lluvia_humedad",
        "texto": "Se mojó por lluvia y escurre lixiviado",
        "humedad_pct": 78.0,
        "temperatura_c": 34.0,
        "esperado_estado": "orientacion",
        "esperado_id": "exceso_humedad",
        "esperado_pagina": 38,
    },
    {
        "id": "c5_moscas",
        "texto": "Hay moscas sobre restos frescos en la superficie",
        "humedad_pct": 54.0,
        "temperatura_c": 46.0,
        "esperado_estado": "orientacion",
        "esperado_id": "moscas_superficie",
        "esperado_pagina": 38,
    },
    {
        "id": "c6_sobrecalentada",
        "texto": "Temperatura excesiva arriba de 70 grados y mucho vapor",
        "humedad_pct": 44.0,
        "temperatura_c": 71.0,
        "esperado_estado": "orientacion",
        "esperado_id": "temperatura_excesiva",
        "esperado_pagina": 20,
    },
    {
        "id": "c7_negacion_parcial",
        "texto": "Pila sin olor pero con moscas en superficie",
        "humedad_pct": 52.0,
        "temperatura_c": 45.0,
        "esperado_estado": "orientacion",
        "esperado_id": "moscas_superficie",
        "esperado_pagina": 38,
    },
    {
        "id": "c8_negacion_total",
        "texto": "La pila está sin olor y sin problemas hoy",
        "humedad_pct": 52.0,
        "temperatura_c": 52.0,
        "esperado_estado": "abstencion",
        "esperado_id": None,
        "esperado_pagina": None,
    },
    {
        "id": "c9_bacterias_solo",
        "texto": "¿Qué bacteria o salmonella tiene esta composta?",
        "humedad_pct": 52.0,
        "temperatura_c": 50.0,
        "esperado_estado": "abstencion",
        "esperado_id": None,
        "esperado_pagina": None,
    },
    {
        "id": "c10_contradiccion",
        "texto": "La pila está fría y seca",
        "humedad_pct": 82.0,
        "temperatura_c": 56.0,
        "esperado_estado": "abstencion",
        "esperado_id": None,
        "esperado_pagina": None,
    },
)


def _baseline_reglas_simples(texto: str) -> str | None:
    """Línea base sin RAG ni manejo de negaciones o contradicciones."""
    t = texto.lower()
    if "olor" in t or "podrid" in t:
        return "olor_putrefaccion"
    if "amoniaco" in t or "amoníaco" in t:
        return "olor_amoniaco"
    if "lluvia" in t or "húmeda" in t or "humeda" in t:
        return "exceso_humedad"
    if "fría" in t or "fria" in t or "seca" in t:
        return "fria_y_seca"
    if "mosca" in t:
        return "moscas_superficie"
    if "70" in t or "caliente" in t:
        return "temperatura_excesiva"
    return None


def evaluar_doctor_vs_reglas() -> dict:
    """Compara línea base de reglas simples frente a BIO DOCTOR en los 10 casos etiquetados."""
    aciertos_doctor = 0
    aciertos_baseline = 0
    citas_correctas = 0
    abstenciones_correctas = 0
    total_abstenciones = 0
    detalle = []

    for caso in CASOS_PRUEBA_DOCTOR:
        res_doc = diagnosticar_pila(
            caso["texto"],
            humedad_pct=caso["humedad_pct"],
            temperatura_c=caso["temperatura_c"],
        )
        ok_doc = (
            res_doc["estado"] == caso["esperado_estado"] and res_doc["diagnostico_id"] == caso["esperado_id"]
        )
        if caso["esperado_pagina"] is None:
            total_abstenciones += 1
            if res_doc["estado"] == "abstencion":
                abstenciones_correctas += 1
        elif res_doc["pagina"] == caso["esperado_pagina"]:
            citas_correctas += 1

        base_id = _baseline_reglas_simples(caso["texto"])
        ok_base = base_id == caso["esperado_id"]

        if ok_doc:
            aciertos_doctor += 1
        if ok_base:
            aciertos_baseline += 1

        detalle.append(
            {
                "id": caso["id"],
                "esperado": caso["esperado_id"] or "abstencion",
                "doctor": res_doc["diagnostico_id"] or "abstencion",
                "baseline_reglas": base_id or "abstencion",
                "ok_doctor": ok_doc,
                "ok_baseline": ok_base,
            }
        )

    n = len(CASOS_PRUEBA_DOCTOR)
    return {
        "n_casos": n,
        "aciertos_doctor": aciertos_doctor,
        "aciertos_baseline": aciertos_baseline,
        "exactitud_doctor_pct": round(100.0 * aciertos_doctor / n, 1),
        "exactitud_baseline_pct": round(100.0 * aciertos_baseline / n, 1),
        "citas_correctas": citas_correctas,
        "abstenciones_correctas": f"{abstenciones_correctas}/{total_abstenciones}",
        "detalle": detalle,
    }
