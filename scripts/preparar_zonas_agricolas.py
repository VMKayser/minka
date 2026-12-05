#!/usr/bin/env python3
"""Consulta SoilGrids (ISRIC) y ESA WorldCover para los municipios prioritarios de Santa Cruz.

Guarda la tabla consolidada en data/processed/zonas_agricolas_scz.json con sus
intervalos de incertidumbre (Q0.05 - Q0.95) y fuentes (CC BY 4.0).
"""

import json
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import rasterio
from pyproj import Geod
from rasterio.windows import from_bounds

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))

from minka.territorio.sitios import cargar_sitios  # noqa: E402

SALIDA = RAIZ / "data" / "processed" / "zonas_agricolas_scz.json"
TES = (
    "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
    "ESA_WorldCover_10m_2021_v200_S18W066_Map.tif"
)
# Puntos prioritarios: 4 botaderos Tipo A del inventario + centro de referencia Santa Cruz
PUNTOS_OBJETIVO = ["santa-cruz-warnes", "santa-cruz-montero", "santa-cruz-la-guardia", "santa-cruz-cotoca"]


def consultar_soilgrids(lat: float, lon: float) -> dict:
    params = {
        "lon": round(lon, 5),
        "lat": round(lat, 5),
        "property": ["soc", "phh2o", "bdod", "clay", "sand"],
        "depth": ["0-5cm", "5-15cm", "15-30cm"],
        "value": ["mean", "Q0.05", "Q0.95"],
    }
    url = "https://rest.isric.org/soilgrids/v2.0/properties/query?" + urlencode(params, doseq=True)
    with urlopen(Request(url, headers={"User-Agent": "Minka/1.0"}), timeout=40) as resp:
        raw = json.load(resp)

    capas = {}
    for layer in raw["properties"]["layers"]:
        factor = layer["unit_measure"]["d_factor"]
        unidades = layer["unit_measure"]["mapped_units"]
        profundidades = {}
        for d in layer["depths"]:
            profundidades[d["label"]] = {
                k: round(v / factor, 3) if v is not None else None for k, v in d["values"].items()
            }
        capas[layer["name"]] = {"unidad": unidades, "profundidades": profundidades}
    return {"url": url, "propiedades": capas}


def medir_worldcover_area(lat: float, lon: float, delta_deg: float = 0.045) -> dict:
    # Ventana aprox. 10 km x 10 km centrada en la zona (delta=0.045° ~ 5 km de radio)
    limites = (lon - delta_deg, lat - delta_deg, lon + delta_deg, lat + delta_deg)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT=40):
        with rasterio.open("/vsicurl/" + TES) as tesela:
            ventana = from_bounds(*limites, transform=tesela.transform).round_offsets().round_lengths()
            clase = tesela.read(1, window=ventana)
            transform = tesela.window_transform(ventana)

    cultivo = clase == 40
    geod = Geod(ellps="WGS84")
    area_m2 = 0.0
    for y, fila in enumerate(cultivo):
        cnt = int(fila.sum())
        if cnt == 0:
            continue
        x0, y0 = transform * (0, y)
        x1, y1 = transform * (1, y + 1)
        metros, _ = geod.polygon_area_perimeter([x0, x1, x1, x0], [y0, y0, y1, y1])
        area_m2 += abs(metros) * cnt

    return {
        "limites": [round(x, 5) for x in limites],
        "ha_agricolas_en_cuadrante": round(area_m2 / 10_000.0, 2),
        "pixeles_agricolas": int(cultivo.sum()),
        "pixeles_totales": int(clase.size),
        "porcentaje_agricola": round(100.0 * float(cultivo.mean()), 2),
    }


def main() -> None:
    sitios = {s.id: s for s in cargar_sitios("Santa Cruz")}
    zonas = []
    for sid in PUNTOS_OBJETIVO:
        s = sitios[sid]
        print(f"Procesando {s.municipio} ({s.lat}, {s.lon})...")
        suelo = consultar_soilgrids(s.lat, s.lon)
        cobertura = medir_worldcover_area(s.lat, s.lon)
        zonas.append(
            {
                "id": s.id,
                "municipio": s.municipio,
                "tipo": s.tipo,
                "poblacion": s.poblacion,
                "lat": s.lat,
                "lon": s.lon,
                "soilgrids": suelo,
                "worldcover": cobertura,
            }
        )

    # Incluye también Santa Cruz / Área Metropolitana
    scz_lat, scz_lon = -17.7833, -63.1821
    print(f"Procesando Santa Cruz Metropolitano ({scz_lat}, {scz_lon})...")
    zonas.append(
        {
            "id": "santa-cruz-metropolitano",
            "municipio": "Santa Cruz de la Sierra (área metropolitana)",
            "tipo": "Planta Municipal",
            "poblacion": 1600000,
            "lat": scz_lat,
            "lon": scz_lon,
            "soilgrids": consultar_soilgrids(scz_lat, scz_lon),
            "worldcover": medir_worldcover_area(scz_lat, scz_lon),
        }
    )

    salida = {
        "fuentes": [
            (
                "ISRIC SoilGrids v2.0 (250 m, CC BY 4.0) — estimación orientativa, "
                "no reemplaza análisis de laboratorio"
            ),
            (
                "ESA WorldCover 2021 v200 (10 m, clase 40 cropland, CC BY 4.0) — "
                "cobertura preliminar, no catastro de propietarios"
            ),
        ],
        "licencia": "CC BY 4.0",
        "tesela_worldcover": TES,
        "zonas": zonas,
    }
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(salida, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Guardado en {SALIDA}")


if __name__ == "__main__":
    main()
