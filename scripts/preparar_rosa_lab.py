#!/usr/bin/env python3
"""Extrae los datos experimentales de Rosa et al. (2024) y métricas químicas de LCMS (2024).

Fuentes:
  - Rosa et al. (2024), DOI 10.17632/bbwfrkr97n.1, CC BY 4.0 (data/raw/compost/rosa-2024.xlsx)
  - LCMS-food waste compost FCFS-NEW (2024), DOI 10.17632/mszr2gddgj.1, CC BY 4.0 (lcms-2024.zip)
"""

import io
import json
import statistics
import zipfile
from pathlib import Path

from openpyxl import load_workbook

RAIZ = Path(__file__).resolve().parents[1]
RAW = RAIZ / "data" / "raw" / "compost"
SALIDA_ROSA = RAIZ / "data" / "processed" / "rosa_compostaje.json"
SALIDA_LCMS = RAIZ / "data" / "processed" / "lcms_quimica.json"


def extraer_rosa() -> dict:
    wb = load_workbook(RAW / "rosa-2024.xlsx", data_only=True)
    muestreos = ["1 sampling", "2 sampling", "3sampling", "4 sampling", "5 sampling"]
    volumenes = {}
    for row in list(wb["volume"].iter_rows(values_only=True))[1:]:
        if row[0] is None:
            continue
        clave = str(row[0]).strip()
        v_ini = float(row[1])
        v_fin = float(row[2])
        volumenes[clave] = {
            "inicial_l": v_ini,
            "final_l": v_fin,
            "reduccion_pct": round(100.0 * (v_ini - v_fin) / v_ini, 2),
        }

    tratamientos: dict[str, list[dict]] = {}
    for idx_m, hoja in enumerate(muestreos, start=1):
        rows = list(wb[hoja].iter_rows(values_only=True))
        por_t: dict[str, list[tuple]] = {}
        for r in rows[1:]:
            if r[0] is None:
                continue
            por_t.setdefault(str(r[0]).strip(), []).append(r)
        for tid, filas in sorted(por_t.items()):

            def prom(col: int, grupo: list[tuple] = filas) -> float | None:
                vals = [float(f[col]) for f in grupo if f[col] is not None]
                return round(statistics.mean(vals), 3) if vals else None

            tratamientos.setdefault(tid, []).append(
                {
                    "muestreo": idx_m,
                    "ph": prom(2),
                    "ce_us_cm": prom(3),
                    "humedad_pct": prom(4),
                    "materia_mineral_pct": prom(5),
                    "materia_seca_pct": prom(6),
                    "fosforo_pct": prom(7),
                    "carbono_organico_pct": prom(8),
                    "nitrogeno_total_pct": prom(9),
                    "cn": prom(10),
                    "indice_germinacion_lechuga_pct": prom(11),
                    "indice_germinacion_cockspur_pct": prom(12),
                }
            )

    return {
        "doi": "10.17632/bbwfrkr97n.1",
        "titulo": (
            "Quantitative Analysis of Composting of Gastronomic Sector Waste: Raw Data (Rosa et al., 2024)"
        ),
        "fuente": "https://data.mendeley.com/datasets/bbwfrkr97n/1",
        "licencia": "https://creativecommons.org/licenses/by/4.0/",
        "nota": (
            "Seis tratamientos (t1-t6) con residuos gastronómicos en 5 muestreos. "
            "Promedio de réplicas sin imputación."
        ),
        "volumenes": volumenes,
        "tratamientos": tratamientos,
    }


def extraer_lcms_quimica() -> dict:
    with zipfile.ZipFile(RAW / "lcms-2024.zip") as z:
        wb = load_workbook(io.BytesIO(z.read("env.xlsx")), data_only=True)
    rows = list(wb["env"].iter_rows(values_only=True))
    cols = [str(c) for c in rows[0][1:]]
    matriz = {str(r[0]): dict(zip(cols, r[1:], strict=True)) for r in rows[1:] if r[0]}

    def resumir(prefijo: str) -> list[dict]:
        etapas = []
        for etapa in range(1, 5):
            claves = [f"{prefijo}{etapa}_{rep}" for rep in (1, 2, 3)]
            item = {"etapa": etapa}
            for var, mapa in matriz.items():
                vals = [float(mapa[c]) for c in claves if c in mapa and mapa[c] is not None]
                item[var] = round(statistics.mean(vals), 3) if vals else None
            etapas.append(item)
        return etapas

    return {
        "doi": "10.17632/mszr2gddgj.1",
        "titulo": "LCMS-food waste compost FCFS-NEW (2024)",
        "fuente": "https://data.mendeley.com/datasets/mszr2gddgj/1",
        "licencia": "https://creativecommons.org/licenses/by/4.0/",
        "unidades": {
            "Temperature": "°C",
            "MC": "%",
            "EC": "mS/cm",
            "TC": "g/kg",
            "TN": "g/kg",
            "NH4+-N": "mg/kg",
            "NO3--N": "mg/kg",
            "GI": "%",
        },
        "tratamientos": {"CS": resumir("CS"), "LS": resumir("LS")},
    }


def main() -> None:
    SALIDA_ROSA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA_ROSA.write_text(json.dumps(extraer_rosa(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    SALIDA_LCMS.write_text(
        json.dumps(extraer_lcms_quimica(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Generado {SALIDA_ROSA} y {SALIDA_LCMS}")


if __name__ == "__main__":
    main()
