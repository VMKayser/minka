"""Recorta WorldCover y consulta SoilGrids en una ventana de ejemplo próxima a Montero."""

import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import numpy as np
import rasterio
from pyproj import Geod
from rasterio.windows import from_bounds

RAIZ = Path(__file__).resolve().parents[1]
LONGITUD, LATITUD = -63.19, -17.29
TES = (
    "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
    "ESA_WorldCover_10m_2021_v200_S18W066_Map.tif"
)


def preparar():
    originales = RAIZ / "data/raw/agricultura"
    salida = RAIZ / "data/processed"
    originales.mkdir(parents=True, exist_ok=True)
    salida.mkdir(parents=True, exist_ok=True)
    parametros = {
        "lon": LONGITUD,
        "lat": LATITUD,
        "property": ["soc", "phh2o"],
        "depth": "0-5cm",
        "value": ["mean", "Q0.05", "Q0.95"],
    }
    consulta = "https://rest.isric.org/soilgrids/v2.0/properties/query?" + urlencode(parametros, doseq=True)
    with urlopen(Request(consulta, headers={"User-Agent": "Minka/1.0"}), timeout=35) as respuesta:
        suelo = json.load(respuesta)
    (originales / "soilgrids.json").write_text(json.dumps(suelo), encoding="utf-8")
    resumen = {}
    for capa in suelo["properties"]["layers"]:
        escala = capa["unit_measure"]["d_factor"]
        resumen[capa["name"]] = {
            k: v / escala if v is not None else None for k, v in capa["depths"][0]["values"].items()
        }
    limites = (LONGITUD - 0.015, LATITUD - 0.015, LONGITUD + 0.015, LATITUD + 0.015)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT=35):
        with rasterio.open("/vsicurl/" + TES) as tesela:
            if tesela.crs.to_epsg() != 4326:
                raise ValueError("Revisar proyección de la tesela.")
            ventana = from_bounds(*limites, transform=tesela.transform).round_offsets().round_lengths()
            clase = tesela.read(1, window=ventana)
            transformacion = tesela.window_transform(ventana)
    with rasterio.open(
        originales / "worldcover.tif",
        "w",
        driver="GTiff",
        width=clase.shape[1],
        height=clase.shape[0],
        count=1,
        dtype=clase.dtype,
        crs="EPSG:4326",
        transform=transformacion,
        compress="deflate",
    ) as recorte:
        recorte.write(clase, 1)
    cultivo = clase == 40
    geod = Geod(ellps="WGS84")
    area_m2 = 0.0
    for y, fila in enumerate(cultivo):
        x0, y0 = transformacion * (0, y)
        x1, y1 = transformacion * (1, y + 1)
        metros, _ = geod.polygon_area_perimeter([x0, x1, x1, x0], [y0, y0, y1, y1])
        area_m2 += abs(metros) * int(fila.sum())
    rgb = np.where(cultivo[:, :, None], [47, 107, 69], [226, 222, 211]).astype("uint8")
    with rasterio.open(
        salida / "cobertura.png",
        "w",
        driver="PNG",
        width=clase.shape[1],
        height=clase.shape[0],
        count=3,
        dtype="uint8",
    ) as png:
        png.write(rgb.transpose(2, 0, 1))
    datos = {
        "lat": LATITUD,
        "lon": LONGITUD,
        "limites": limites,
        "ha_agricolas": area_m2 / 10000,
        "pixeles_agricolas": int(cultivo.sum()),
        "pixeles_validos": int((clase != 0).sum()),
        "profundidad_cm": [0, 5],
        "suelo": resumen,
        "soilgrids": consulta,
        "worldcover": TES,
        "licencia": "CC BY 4.0",
    }
    (salida / "zona_agricola.json").write_text(json.dumps(datos, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    preparar()
