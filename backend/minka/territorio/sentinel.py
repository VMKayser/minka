"""Compuestos Sentinel-2 L2A de época seca por sitio y año (Microsoft Planetary Computer).

Para cada sitio se arma una grilla de 10 m en la zona UTM local, centrada en la coordenada
del inventario. Se eligen las escenas menos nubosas de mayo a agosto, se enmascaran nubes y
sombras con la capa SCL y se toma la mediana por píxel.

Desde la línea base de procesamiento 04.00 (enero de 2022), ESA suma 1000 a los números
digitales (BOA_ADD_OFFSET = -1000). Se corrige para que 2018 y 2026 sean comparables.

Necesita red. Las pruebas no importan este módulo.
"""

from __future__ import annotations

import math
import warnings
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np

BANDAS = ("B02", "B03", "B04", "B08", "B11", "B12")
SCL_INVALIDO = (0, 1, 3, 8, 9, 10, 11)  # sin dato, saturado, sombra, nubes, cirros, nieve
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"
GDAL_REMOTO = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "GDAL_HTTP_MERGE_CONSECUTIVE_RANGES": "YES",
    "GDAL_HTTP_MULTIPLEX": "YES",
    "GDAL_HTTP_VERSION": "2",
    "VSI_CACHE": "TRUE",
}


@dataclass(frozen=True)
class Grilla:
    epsg: int
    transform: tuple[float, ...]  # affine (a, b, c, d, e, f)
    ancho: int
    alto: int


def grilla_sitio(lat: float, lon: float, mitad_m: float = 1600, resolucion: float = 10) -> Grilla:
    from pyproj import Transformer

    zona = int((lon + 180) // 6) + 1
    epsg = (32700 if lat < 0 else 32600) + zona
    x, y = Transformer.from_crs(4326, epsg, always_xy=True).transform(lon, lat)
    x0 = math.floor((x - mitad_m) / resolucion) * resolucion
    y1 = math.ceil((y + mitad_m) / resolucion) * resolucion
    n = int(round(2 * mitad_m / resolucion))
    return Grilla(epsg, (resolucion, 0.0, x0, 0.0, -resolucion, y1), n, n)


def _offset(item) -> float:
    base = item.properties.get("s2:processing_baseline", "0")
    try:
        return -1000.0 if float(base) >= 4.0 else 0.0
    except ValueError:
        return 0.0


def _leer(href: str, g: Grilla, remuestreo) -> np.ndarray:
    import rasterio
    from affine import Affine
    from rasterio.vrt import WarpedVRT

    with (
        rasterio.Env(**GDAL_REMOTO),
        rasterio.open(href) as src,
        WarpedVRT(
            src,
            crs=f"EPSG:{g.epsg}",
            transform=Affine(*g.transform),
            width=g.ancho,
            height=g.alto,
            resampling=remuestreo,
            src_nodata=0,
            nodata=0,
        ) as vrt,
    ):
        return vrt.read(1)


def buscar_escenas(lat: float, lon: float, anio: int, max_escenas: int = 3, max_nubes: float = 20):
    import planetary_computer
    import pystac_client

    cat = pystac_client.Client.open(STAC, modifier=planetary_computer.sign_inplace)
    busqueda = cat.search(
        collections=["sentinel-2-l2a"],
        intersects={"type": "Point", "coordinates": [lon, lat]},
        datetime=f"{anio}-05-15/{anio}-08-31",
        query={"eo:cloud_cover": {"lt": max_nubes}},
        max_items=40,
    )
    items = sorted(busqueda.items(), key=lambda it: it.properties.get("eo:cloud_cover", 100))
    return items[:max_escenas]


def compuesto(lat: float, lon: float, anio: int, max_escenas: int = 3) -> dict | None:
    """Mediana de reflectancia (6 bandas) sin nubes. None si no hay escenas útiles."""
    from rasterio.enums import Resampling

    g = grilla_sitio(lat, lon)
    escenas = buscar_escenas(lat, lon, anio, max_escenas)
    pilas, usadas = [], []
    for it in escenas:
        with ThreadPoolExecutor(len(BANDAS) + 1) as ex:
            f_scl = ex.submit(_leer, it.assets["SCL"].href, g, Resampling.nearest)
            f_bandas = [ex.submit(_leer, it.assets[b].href, g, Resampling.bilinear) for b in BANDAS]
            scl = f_scl.result()
            dns = [f.result().astype("float32") for f in f_bandas]
        valido = ~np.isin(scl, SCL_INVALIDO)
        if valido.mean() < 0.3:
            continue
        off = _offset(it)
        capas = []
        for dn in dns:
            valido &= dn > 0
            capas.append((dn + off) / 10000.0)
        pila = np.stack(capas)
        pila[:, ~valido] = np.nan
        pilas.append(pila)
        usadas.append(
            {"id": it.id, "fecha": it.properties["datetime"][:10], "nubes": it.properties["eo:cloud_cover"]}
        )
    if not pilas:
        return None
    todo = np.stack(pilas)
    with np.errstate(all="ignore"), warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        mediana = np.nanmedian(todo, axis=0).astype("float32")
    return {
        "bandas": mediana,
        "n_obs": np.isfinite(todo[:, 0]).sum(axis=0).astype("uint8"),
        "epsg": g.epsg,
        "transform": np.array(g.transform),
        "escenas": usadas,
    }


def guardar(destino: Path, datos: dict) -> None:
    import json

    destino.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        destino,
        bandas=datos["bandas"],
        n_obs=datos["n_obs"],
        epsg=datos["epsg"],
        transform=datos["transform"],
        escenas=json.dumps(datos["escenas"]),
    )


def cargar(ruta: Path) -> dict:
    import json

    z = np.load(ruta)
    return {
        "bandas": z["bandas"],
        "n_obs": z["n_obs"],
        "epsg": int(z["epsg"]),
        "transform": tuple(float(v) for v in z["transform"]),
        "escenas": json.loads(str(z["escenas"])),
    }
