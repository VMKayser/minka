"""Balance de masa y trazabilidad de desvío orgánico en 3 niveles (BIO IMPACT).

Reglas estrictas de contabilidad ambiental (README y Especificación Técnica):
1. Todas las masas de desvío corresponden exclusivamente a residuo orgánico entrante con
   destino útil, excluyendo agua añadida, agua evaporada, pérdidas de CO₂ y compost sin uso.
2. Nunca sumar los 3 niveles (estimado, recibido, verificado) entre sí para evitar doble conteo.
3. Solo existe adicionalidad calculada (``adicional_kg = verificado_kg - base_kg``) cuando hay
   ``verificado_kg`` y ``base_kg`` comparable; nunca asumir ``base_kg = 0`` por defecto.
"""

from __future__ import annotations

import math


def _validar_opcional(valor: float | None, nombre: str) -> float | None:
    if valor is None:
        return None
    if isinstance(valor, bool) or not math.isfinite(valor) or valor < 0.0:
        raise ValueError(f"{nombre} debe ser un número finito mayor o igual a cero.")
    return float(valor)


def calcular_impacto_lote(
    *,
    estimado_kg: float | None = None,
    recibido_kg: float | None = None,
    verificado_kg: float | None = None,
    base_kg: float | None = None,
    destino: str | None = None,
) -> dict:
    """Calcula trazabilidad en 3 niveles y adicionalidad estricta sin doble conteo."""
    est = _validar_opcional(estimado_kg, "estimado_kg")
    rec = _validar_opcional(recibido_kg, "recibido_kg")
    ver = _validar_opcional(verificado_kg, "verificado_kg")
    base = _validar_opcional(base_kg, "base_kg")
    dest = destino.strip() if isinstance(destino, str) and destino.strip() else None

    if ver is not None:
        if rec is None:
            raise ValueError("Para reportar verificado_kg se requiere recibido_kg.")
        if ver > rec + 1e-6:
            raise ValueError("verificado_kg no puede superar recibido_kg.")
        if dest is None:
            raise ValueError("Para reportar verificado_kg se requiere destino confirmado no vacío.")

    alcance = (
        "Solo se contabiliza residuo orgánico entrante con destino útil; se excluyen agua añadida, "
        "agua evaporada y peso del compost terminado. Los niveles 1, 2 y 3 no se suman entre sí."
    )

    adicional_kg = None
    if ver is not None:
        if base is not None:
            delta = round(ver - base, 3)
            adicional_kg = 0.0 if delta == 0.0 else delta
            estado = "verificado_comparable"
            nota = f"Desvío adicional = verificado_kg ({ver:,.1f}) - base_kg ({base:,.1f}). {alcance}"
        else:
            estado = "verificado_sin_base"
            nota = (
                "Existe residuo verificado con destino útil, pero sin base_kg comparable no se calcula "
                f"adicional_kg ni se asume base cero. {alcance}"
            )
    else:
        if rec is not None:
            estado = "recibido_sin_verificar"
        elif est is not None:
            estado = "solo_estimado"
        elif base is not None:
            estado = "solo_base"
        else:
            estado = "sin_datos"
        nota = (
            "Sin verificado_kg no se reporta adicional_kg como desvío real; "
            f"estimado y recibido permanecen separados. {alcance}"
        )

    return {
        "estimado_kg": est,
        "recibido_kg": rec,
        "verificado_kg": ver,
        "base_kg": base,
        "destino": dest,
        "adicional_kg": adicional_kg,
        "estado": estado,
        "niveles_evidencia": {
            "nivel_1_estimado": "estimado" if est is not None else "ausente",
            "nivel_2_recibido": "medido_en_bascula" if rec is not None else "ausente",
            "nivel_3_verificado": "verificado" if ver is not None else "pendiente_de_validacion",
        },
        "nota": nota,
    }


def simular_balance_escenario(
    *,
    residuo_disponible_kg: float,
    aceptado_optimizado_kg: float,
    aceptado_base_kg: float,
    secos_usados_kg: float = 0.0,
    agua_perdida_kg: float = 0.0,
    materia_degradada_kg: float = 0.0,
    compost_final_kg: float | None = None,
) -> dict:
    """Construye flujo de masa (Sankey/desvío) comparando línea base vs Minka sin doble conteo."""
    for nombre, val in (
        ("residuo_disponible_kg", residuo_disponible_kg),
        ("aceptado_optimizado_kg", aceptado_optimizado_kg),
        ("aceptado_base_kg", aceptado_base_kg),
        ("secos_usados_kg", secos_usados_kg),
        ("agua_perdida_kg", agua_perdida_kg),
        ("materia_degradada_kg", materia_degradada_kg),
    ):
        if not math.isfinite(val) or val < 0:
            raise ValueError(f"{nombre} debe ser >= 0.")

    rechazado_opt = max(0.0, residuo_disponible_kg - aceptado_optimizado_kg)
    rechazado_base = max(0.0, residuo_disponible_kg - aceptado_base_kg)
    desvio_adicional_dia = round(aceptado_optimizado_kg - aceptado_base_kg, 1)
    reduccion_disposicion_pct = (
        round(100.0 * desvio_adicional_dia / rechazado_base, 1) if rechazado_base > 0 else None
    )

    return {
        "estado_evidencia": "calculado_y_simulado_pendiente_pesaje_real",
        "linea_base_kg_dia": round(aceptado_base_kg, 1),
        "minka_aceptado_kg_dia": round(aceptado_optimizado_kg, 1),
        "desvio_adicional_kg_dia": desvio_adicional_dia,
        "desvio_adicional_proyectado_t_anio": round(desvio_adicional_dia * 365.0 / 1000.0, 1),
        "rechazado_base_kg_dia": round(rechazado_base, 1),
        "rechazado_minka_kg_dia": round(rechazado_opt, 1),
        "reduccion_disposicion_pct": reduccion_disposicion_pct,
        "balance_masa_pila": {
            "residuo_entrante_kg": round(aceptado_optimizado_kg, 1),
            "secos_locales_kg": round(secos_usados_kg, 1),
            "agua_evaporada_kg": round(agua_perdida_kg, 1),
            "materia_organica_co2_kg": round(materia_degradada_kg, 1),
            "compost_estimado_kg": round(compost_final_kg, 1) if compost_final_kg is not None else None,
        },
        "supuestos": [
            (
                "Proyección anual (×365 días) asume disponibilidad diaria equivalente; "
                "no equivale a pesaje verificado."
            ),
            "El agua evaporada y el compost terminado NO se suman a los kg de residuo orgánico desviado.",
        ],
    }
