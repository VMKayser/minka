"""Módulo Territorio · Agricultura (BIO TERRA AGRICULTURA).

Integra:
1. Datos reales de suelo ISRIC SoilGrids v2.0 (250 m, 0-5/5-15/15-30 cm + Q0.05/Q0.95)
   y cobertura agrícola ESA WorldCover 2021 (10 m, clase 40) para Santa Cruz.
2. Dosis orientativas de compost por cultivo basadas en la Guía MMAyA (pp. 38, 53),
   con abstención explícita para ``general`` y advertencia de no prescripción local.
3. Priorización multicriterio de zonas candidatas frente a selección solo por distancia.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
ZONAS_SCZ_PATH = RAIZ / "data" / "processed" / "zonas_agricolas_scz.json"
ZONA_MONTERO_PATH = RAIZ / "data" / "processed" / "zona_agricola.json"

FUENTE_MMAYA = "Guía para el Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA, 2010)"
URL_MMAYA = "https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf"
FUENTE_SUELOS = "ISRIC SoilGrids v2.0 (250 m, CC BY 4.0) + ESA WorldCover 2021 (10 m, CC BY 4.0)"

ADVERTENCIA_REFERENCIA = (
    "Dato estrictamente orientativo de referencia; la dosis real depende del análisis de laboratorio "
    "del compost y del suelo (SoilGrids 250 m no sustituye análisis agronómico ni confirma compradores)."
)

# Cultivos verificados directamente en MMAyA Cuadro 6 (p. 38) y Anexo 2 (p. 53)
DOSIS_MMAYA: dict[str, dict] = {
    "tomate": {
        "nombre": "Tomate y pimentón",
        "t_ha": 17.0,
        "kg_m2_min": 1.7,
        "kg_m2_max": 1.7,
        "pagina": 53,
        "nota": (
            "Guía MMAyA (p. 53): referencia 17,0 t/ha (1,7 kg/m²), enterrar 6 semanas antes del trasplante."
        ),
    },
    "citricos": {
        "nombre": "Cítricos (frutos agrios)",
        "t_ha": 20.0,
        "kg_m2_min": 2.0,
        "kg_m2_max": 2.0,
        "pagina": 53,
        "nota": (
            "Guía MMAyA (p. 53): referencia 20,0 t/ha (2,0 kg/m²); "
            "si es plantación nueva, 8 kg adicionales/árbol."
        ),
    },
    "hortalizas": {
        "nombre": "Hortalizas",
        "t_ha": 17.0,
        "kg_m2_min": 1.7,
        "kg_m2_max": 1.7,
        "pagina": 53,
        "nota": "Guía MMAyA (p. 53): referencia 17,0 t/ha (1,7 kg/m²), enterrar anualmente en superficie.",
    },
    "maiz": {
        "nombre": "Maíz",
        "t_ha": 8.0,
        "kg_m2_min": 0.8,
        "kg_m2_max": 0.8,
        "pagina": 53,
        "nota": "Guía MMAyA (p. 53): referencia 8,0 t/ha (0,8 kg/m²).",
    },
    "pastos": {
        "nombre": "Pastos",
        "t_ha": 17.0,
        "kg_m2_min": 1.7,
        "kg_m2_max": 1.7,
        "pagina": 53,
        "nota": "Guía MMAyA (p. 53): referencia 17,0 t/ha (1,7 kg/m²) cada 2 años en superficie.",
    },
    "arroz": {
        "nombre": "Arroz",
        "t_ha": 20.0,
        "kg_m2_min": 2.0,
        "kg_m2_max": 2.0,
        "pagina": 53,
        "nota": "Guía MMAyA (p. 53): referencia 20,0 t/ha (2,0 kg/m²).",
    },
    "jardin": {
        "nombre": "Jardín ornamental / áreas verdes",
        "t_ha": None,
        "kg_m2_min": 1.0,
        "kg_m2_max": 2.0,
        "pagina": 38,
        "nota": (
            "Guía MMAyA (p. 38, Cuadro 6): referencia 1,0–2,0 kg/m²; "
            "no es prescripción específica de flores de corte."
        ),
    },
}


def cargar_zonas_agricolas() -> dict:
    """Carga zonas agrícolas reales de Santa Cruz procesadas desde SoilGrids + WorldCover."""
    if ZONAS_SCZ_PATH.exists():
        return json.loads(ZONAS_SCZ_PATH.read_text(encoding="utf-8"))
    if ZONA_MONTERO_PATH.exists():
        m = json.loads(ZONA_MONTERO_PATH.read_text(encoding="utf-8"))
        return {
            "fuentes": [FUENTE_SUELOS],
            "licencia": "CC BY 4.0",
            "zonas": [
                {
                    "id": "santa-cruz-montero",
                    "municipio": "Montero",
                    "tipo": "A",
                    "lat": m["lat"],
                    "lon": m["lon"],
                    "soilgrids": {
                        "propiedades": {
                            "soc": {"unidad": "g/kg", "profundidades": {"0-5cm": m["suelo"]["soc"]}},
                            "phh2o": {"unidad": "-", "profundidades": {"0-5cm": m["suelo"]["phh2o"]}},
                        }
                    },
                    "worldcover": {
                        "ha_agricolas_en_cuadrante": round(m["ha_agricolas"], 2),
                        "porcentaje_agricola": round(
                            100 * m["pixeles_agricolas"] / max(1, m["pixeles_validos"]), 2
                        ),
                    },
                }
            ],
        }
    return {"fuentes": [FUENTE_SUELOS], "licencia": "CC BY 4.0", "zonas": []}


def _distancia_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 2)


def priorizar_zonas_agricolas(
    compost_disponible_kg: float | None = None,
    origen_lat: float = -17.7833,
    origen_lon: float = -63.1821,
) -> dict:
    """Evalúa zonas agrícolas cercanas comparando distancia pura frente a ranking multicriterio."""
    datos = cargar_zonas_agricolas()
    zonas_raw = datos.get("zonas", [])
    filas = []

    for z in zonas_raw:
        props = z.get("soilgrids", {}).get("propiedades", {})
        soc_05 = props.get("soc", {}).get("profundidades", {}).get("0-5cm", {})
        soc_15 = props.get("soc", {}).get("profundidades", {}).get("5-15cm", {})
        ph_05 = props.get("phh2o", {}).get("profundidades", {}).get("0-5cm", {})
        bdod_05 = props.get("bdod", {}).get("profundidades", {}).get("0-5cm", {})
        wc = z.get("worldcover", {})
        ha_agr = float(wc.get("ha_agricolas_en_cuadrante") or 0.0)
        dist_km = _distancia_km(origen_lat, origen_lon, float(z["lat"]), float(z["lon"]))
        soc_mean = soc_05.get("mean")
        soc_q05 = soc_05.get("Q0.05")
        soc_q95 = soc_05.get("Q0.95")

        # Índice multicriterio (0-100): superficie agrícola (45%) + menor SOC (35%) + cercanía (20%)
        score_area = min(1.0, ha_agr / 5000.0)
        score_soc = max(0.0, min(1.0, (45.0 - float(soc_mean)) / 30.0)) if soc_mean is not None else 0.0
        score_dist = max(0.0, 1.0 - dist_km / 80.0)
        puntaje = round(100.0 * (0.45 * score_area + 0.35 * score_soc + 0.20 * score_dist), 1)

        filas.append(
            {
                "id": z["id"],
                "municipio": z["municipio"],
                "tipo": z.get("tipo"),
                "lat": z["lat"],
                "lon": z["lon"],
                "distancia_recta_km": dist_km,
                "ha_agricolas_cuadrante": ha_agr,
                "porcentaje_agricola": wc.get("porcentaje_agricola"),
                "soc_0_5cm_g_kg": soc_mean,
                "soc_0_5cm_ic": [soc_q05, soc_q95] if soc_q05 is not None else None,
                "soc_5_15cm_g_kg": soc_15.get("mean"),
                "ph_0_5cm": ph_05.get("mean"),
                "densidad_aparente_kg_dm3": bdod_05.get("mean"),
                "puntaje_multicriterio": puntaje,
                "cobertura_lote_ha_ref_17t": round((compost_disponible_kg / 1000.0) / 17.0, 4)
                if compost_disponible_kg and compost_disponible_kg > 0
                else None,
                "estado_evidencia": "estimacion_satelital_y_suelo_por_validar",
            }
        )

    ranking_multicriterio = sorted(filas, key=lambda x: x["puntaje_multicriterio"], reverse=True)
    ranking_distancia = sorted(filas, key=lambda x: x["distancia_recta_km"])

    return {
        "fuentes": datos.get("fuentes", [FUENTE_SUELOS]),
        "licencia": datos.get("licencia", "CC BY 4.0"),
        "criterio_multicriterio": (
            "45 % superficie agrícola (WorldCover 10 m) + 35 % menor carbono orgánico inicial "
            "(SoilGrids SOC 0-5 cm) + 20 % cercanía geodésica en línea recta (distancia vial real pendiente)."
        ),
        "zonas": ranking_multicriterio,
        "comparacion_baseline": {
            "top_solo_distancia": ranking_distancia[0]["municipio"] if ranking_distancia else None,
            "top_multicriterio": ranking_multicriterio[0]["municipio"] if ranking_multicriterio else None,
        },
        "nota": ADVERTENCIA_REFERENCIA,
    }


def calcular_dosis_agricola(
    cultivo: str,
    superficie_m2: float,
    compost_disponible_kg: float | None = None,
    zona_id: str | None = None,
) -> dict:
    """Calcula dosis referencial por cultivo y superficie o se abstiene para cultivo general."""
    if not math.isfinite(superficie_m2) or superficie_m2 <= 0:
        raise ValueError("superficie_m2 debe ser mayor que cero.")
    if compost_disponible_kg is not None and (
        not math.isfinite(compost_disponible_kg) or compost_disponible_kg < 0
    ):
        raise ValueError("compost_disponible_kg debe ser mayor o igual a cero.")

    clave = cultivo.lower().strip()
    if clave == "general":
        return {
            "cultivo": "general",
            "superficie_m2": superficie_m2,
            "kg_min": None,
            "kg_max": None,
            "superficie_cubierta_lote_m2": None,
            "cobertura_demanda_pct": None,
            "estado": "abstencion",
            "nota": (
                "Abstención: no se calcula dosis para cultivo 'general' sin especificar el cultivo "
                f"ni contar con análisis de suelo y compost. {ADVERTENCIA_REFERENCIA}"
            ),
            "fuente": FUENTE_MMAYA,
            "url": URL_MMAYA,
            "pagina": None,
            "zona": None,
        }

    if clave not in DOSIS_MMAYA:
        raise ValueError(f"Cultivo no reconocido: '{cultivo}'. Opciones: {', '.join(DOSIS_MMAYA)}, general.")

    cfg = DOSIS_MMAYA[clave]
    kg_min = round(cfg["kg_m2_min"] * superficie_m2, 2)
    kg_max = round(cfg["kg_m2_max"] * superficie_m2, 2)

    superficie_cubierta = None
    cobertura_pct = None
    if compost_disponible_kg is not None and compost_disponible_kg > 0:
        dosis_media = (cfg["kg_m2_min"] + cfg["kg_m2_max"]) / 2.0
        superficie_cubierta = round(compost_disponible_kg / dosis_media, 1)
        cobertura_pct = round(min(100.0, 100.0 * compost_disponible_kg / max(1e-6, kg_min)), 1)

    zona_info = None
    if zona_id:
        for z in priorizar_zonas_agricolas(compost_disponible_kg)["zonas"]:
            if z["id"] == zona_id:
                zona_info = z
                break

    return {
        "cultivo": clave,
        "nombre_cultivo": cfg["nombre"],
        "superficie_m2": superficie_m2,
        "kg_min": kg_min,
        "kg_max": kg_max,
        "superficie_cubierta_lote_m2": superficie_cubierta,
        "cobertura_demanda_pct": cobertura_pct,
        "estado": "referencia_agronomica",
        "nota": f"{cfg['nota']} {ADVERTENCIA_REFERENCIA}",
        "fuente": FUENTE_MMAYA,
        "url": URL_MMAYA,
        "pagina": cfg["pagina"],
        "zona": zona_info,
    }
