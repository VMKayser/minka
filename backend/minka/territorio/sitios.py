"""Sitios del Inventario Nacional de Botaderos (MMAyA/Helvetas, 2025).

Categorías del inventario según la población del municipio:
A > 100.000 hab. · B 10.000-100.000 · C 2.000-10.000 · R < 2.000.

Las coordenadas vienen de las fichas del inventario y algunas están mal (por ejemplo,
Urubichá repite casi la misma de Mineros). Se marcan como dudosas para revisión humana.
"""

from __future__ import annotations

import csv
import math
import re
from dataclasses import asdict, dataclass
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
INVENTARIO = RAIZ / "data" / "inventario" / "botaderos_301.csv"
DISTANCIA_DUDOSA_M = 1000

_MINUSCULAS = {"de", "del", "la", "las", "los", "y"}


@dataclass(frozen=True)
class Sitio:
    id: str
    departamento: str
    municipio: str
    poblacion: int
    tipo: str
    lat: float
    lon: float
    coordenada_dudosa: bool


def tipo_por_poblacion(poblacion: int) -> str:
    if poblacion > 100_000:
        return "A"
    if poblacion >= 10_000:
        return "B"
    if poblacion >= 2_000:
        return "C"
    return "R"


def nombre_limpio(texto: str) -> str:
    palabras = " ".join(texto.split()).title().split(" ")
    return " ".join(p.lower() if i and p.lower() in _MINUSCULAS else p for i, p in enumerate(palabras))


def distancia_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _id(departamento: str, municipio: str) -> str:
    base = f"{departamento}-{municipio}".lower()
    for a, b in zip("áéíóúñü ", "aeiounu-", strict=True):
        base = base.replace(a, b)
    return "".join(c for c in base if c.isalnum() or c == "-")


def _numero(texto: str) -> float | None:
    """Extrae la coordenada aunque la extracción del PDF haya dejado texto alrededor."""
    m = re.search(r"-?\d+\.\d+", texto or "")
    return float(m.group()) if m else None


def cargar_sitios(departamento: str | None = "Santa Cruz", ruta: Path = INVENTARIO) -> list[Sitio]:
    """Sitios con coordenadas legibles. Las filas sin coordenada se omiten."""
    with ruta.open(encoding="utf-8") as f:
        filas = list(csv.DictReader(f, delimiter=";"))
    todos = []
    for r in filas:
        lat, lon = _numero(r["lat"]), _numero(r["lon"])
        if lat is not None and lon is not None:
            todos.append(
                (
                    r["departamento"].strip(),
                    nombre_limpio(r["municipio"]),
                    int(re.sub(r"\D", "", r["poblacion"]) or 0),
                    lat,
                    lon,
                )
            )
    sitios = []
    for i, (dep, mun, pob, lat, lon) in enumerate(todos):
        if departamento and dep != departamento:
            continue
        dudosa = any(
            j != i and distancia_m(lat, lon, la, lo) < DISTANCIA_DUDOSA_M
            for j, (_, _, _, la, lo) in enumerate(todos)
        )
        sitios.append(Sitio(_id(dep, mun), dep, mun, pob, tipo_por_poblacion(pob), lat, lon, dudosa))
    return sitios


def como_geojson(sitios: list[Sitio]) -> dict:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {k: v for k, v in asdict(s).items() if k not in ("lat", "lon")},
                "geometry": {"type": "Point", "coordinates": [s.lon, s.lat]},
            }
            for s in sitios
        ],
    }
