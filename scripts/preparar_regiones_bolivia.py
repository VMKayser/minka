#!/usr/bin/env python3
"""Pre-descarga datos reales de clima (NASA POWER) y suelo (ISRIC SoilGrids v2.0) para Bolivia.

Usa exclusivamente fuentes abiertas listadas en README.md / data/README.md y los municipios con
coordenadas validadas del Inventario Nacional de Botaderos (`data/inventario/botaderos_301.csv`)
y `zonas_agricolas_scz.json`.

Salida: `data/processed/regiones_bolivia_clima_suelo.json`.
"""

from __future__ import annotations

import json
import sys
import time
from datetime import datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))

from minka.territorio.regiones import (  # noqa: E402
    FUENTE_BOTADEROS,
    FUENTE_NASA,
    FUENTE_SOILGRIDS,
    REGIONES_CACHE_JSON,
    URL_BOTADEROS,
    ZONAS_SCZ_JSON,
    _normalizar_txt,
    cargar_municipios_bolivia,
    consultar_nasa_poder,
    consultar_soilgrids_punto,
)

# Municipios representativos de los 9 departamentos (capitales + zonas clave pedidas o productivas)
OBJETIVOS_CLAVE = [
    ("Santa Cruz", "Santa Cruz de la Sierra"),
    ("Santa Cruz", "San Ignacio de Velasco"),
    ("Santa Cruz", "Warnes"),
    ("Santa Cruz", "Montero"),
    ("Santa Cruz", "Cotoca"),
    ("Santa Cruz", "La Guardia"),
    ("Santa Cruz", "Vallegrande"),
    ("Santa Cruz", "Camiri"),
    ("Santa Cruz", "San José de Chiquitos"),
    ("Chuquisaca", "Sucre"),
    ("Chuquisaca", "Sopachuy"),
    ("Chuquisaca", "Monteagudo"),
    ("Chuquisaca", "Camargo"),
    ("Potosí", "Potosí"),
    ("Potosí", "Uyuni"),
    ("Potosí", "Tupiza"),
    ("Potosí", "Villazón"),
    ("Potosí", "Llallagua"),
    ("La Paz", "Achocalla"),
    ("La Paz", "Caranavi"),
    ("La Paz", "Achacachi"),
    ("La Paz", "Copacabana"),
    ("La Paz", "Coroico"),
    ("La Paz", "Sorata"),
    ("Cochabamba", "Quillacollo"),
    ("Cochabamba", "Sacaba"),
    ("Cochabamba", "Punata"),
    ("Cochabamba", "Villa Tunari"),
    ("Oruro", "Oruro"),
    ("Oruro", "Challapata"),
    ("Tarija", "Tarija"),
    ("Tarija", "Yacuiba"),
    ("Tarija", "Bermejo"),
    ("Beni", "Trinidad"),
    ("Beni", "San Ignacio de Moxos"),
    ("Beni", "Riberalta"),
    ("Pando", "Cobija"),
    ("Pando", "Porvenir"),
]


def _suelo_desde_scz_cache() -> dict[str, dict]:
    if not ZONAS_SCZ_JSON.exists():
        return {}
    datos = json.loads(ZONAS_SCZ_JSON.read_text(encoding="utf-8"))
    out = {}
    for z in datos.get("zonas", []):
        props = z.get("soilgrids", {}).get("propiedades", {})
        if not props:
            continue

        def _val(prop: str, src: dict = props) -> float | None:
            d = src.get(prop, {}).get("profundidades", {})
            v = (d.get("0-5cm") or {}).get("mean")
            return v if v is not None else (d.get("5-15cm") or {}).get("mean")

        clay = _val("clay")
        sand = _val("sand")
        silt = (
            round(max(0.0, 100.0 - float(clay or 0) - float(sand or 0)), 1)
            if (clay is not None and sand is not None)
            else None
        )
        key = _normalizar_txt(z["municipio"].split("(")[0])
        out[key] = {
            "arcilla_pct": clay,
            "arena_pct": sand,
            "limo_pct": silt,
            "densidad_aparente_kg_dm3": _val("bdod"),
            "soc_g_kg": _val("soc"),
            "ph": _val("phh2o"),
            "url_fuente": z["soilgrids"].get("url"),
        }
    return out


def main() -> None:
    catalogo = {
        (_normalizar_txt(m["departamento"]), _normalizar_txt(m["municipio"])): m
        for m in cargar_municipios_bolivia()
    }
    scz_suelos = _suelo_desde_scz_cache()

    regiones_out = []
    for dept, mun in OBJETIVOS_CLAVE:
        key = (_normalizar_txt(dept), _normalizar_txt(mun))
        m = catalogo.get(key)
        if m is None:
            print(f"[OMITIDO] No encontrado en catálogo: {dept} - {mun}")
            continue
        print(f"Consultando {m['departamento']} / {m['municipio']} ({m['lat']}, {m['lon']})...")
        clima = None
        for intento in range(3):
            try:
                clima = consultar_nasa_poder(m["lat"], m["lon"], timeout=15.0)
                break
            except Exception as exc:
                print(f"  reintento NASA ({intento + 1}): {exc}")
                time.sleep(1.0)
        if clima is None:
            print(f"  [ERROR] Sin NASA POWER para {m['municipio']}")
            continue

        suelo = scz_suelos.get(_normalizar_txt(m["municipio"]))
        if suelo is None:
            for intento in range(3):
                try:
                    suelo = consultar_soilgrids_punto(m["lat"], m["lon"], timeout=20.0)
                    break
                except Exception as exc:
                    print(f"  reintento SoilGrids ({intento + 1}): {exc}")
                    time.sleep(1.5)
        if suelo is None:
            suelo = {
                "arcilla_pct": None,
                "arena_pct": None,
                "limo_pct": None,
                "densidad_aparente_kg_dm3": None,
                "soc_g_kg": None,
                "ph": None,
                "url_fuente": None,
            }

        regiones_out.append(
            {
                "departamento": m["departamento"],
                "municipio": m["municipio"],
                "poblacion": m["poblacion"],
                "lat": m["lat"],
                "lon": m["lon"],
                "clima": clima,
                "suelo": suelo,
            }
        )
        time.sleep(0.25)

    salida = {
        "generado": datetime.now().isoformat(timespec="seconds"),
        "fuentes": [
            {"nombre": FUENTE_NASA, "url": "https://power.larc.nasa.gov/", "licencia": "Acceso abierto"},
            {
                "nombre": FUENTE_SOILGRIDS,
                "url": "https://docs.isric.org/globaldata/soilgrids/",
                "licencia": "CC BY 4.0",
            },
            {"nombre": FUENTE_BOTADEROS, "url": URL_BOTADEROS, "licencia": "Publicación pública oficial"},
        ],
        "nota": (
            "Climatología multianual real de NASA POWER y propiedades edafológicas a 0-5 cm "
            "(respaldo 5-15 cm) de ISRIC SoilGrids v2.0 (250 m). Estimación territorial "
            "orientativa; no sustituye análisis de laboratorio."
        ),
        "regiones": regiones_out,
    }
    REGIONES_CACHE_JSON.parent.mkdir(parents=True, exist_ok=True)
    REGIONES_CACHE_JSON.write_text(json.dumps(salida, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Guardado {len(regiones_out)} regiones en {REGIONES_CACHE_JSON}")


if __name__ == "__main__":
    main()
