"""Contornos de referencia dibujados a mano por el equipo en la web: /api/territorio/equipo.

Solo guarda lo que dibuja una persona. Ningún código de Minka genera ni corrige estos polígonos
(ver AGENTS.md, regla 4). scripts/evaluar_territorio.py los usa como referencia y reemplazan al
contorno de OSM del mismo sitio.
"""

import json
import os
from datetime import date
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from minka.territorio.sitios import cargar_sitios, distancia_m

RAIZ = Path(__file__).resolve().parents[3]
ARCHIVO = Path(
    os.environ.get("MINKA_POLIGONOS_EQUIPO", RAIZ / "data" / "referencia" / "poligonos_equipo.geojson")
)
ANIOS = (2018, 2020, 2022, 2024, 2026)
FONDOS = ("Esri World Imagery", "Sentinel-2")
AREA_MIN_HA, AREA_MAX_HA = 0.1, 200.0
DISTANCIA_MAX_M = 3000

router = APIRouter(prefix="/api/territorio/equipo", tags=["territorio"])


class ContornoIn(BaseModel):
    anio_imagen: int
    fondo: str
    coordenadas: list[tuple[float, float]] = Field(min_length=3, max_length=500)  # [lon, lat]
    fecha_fondo: str | None = Field(default=None, max_length=10)  # fecha de la foto Esri, si se conoce


def leer() -> dict:
    if not ARCHIVO.exists():
        return {"type": "FeatureCollection", "features": []}
    return json.loads(ARCHIVO.read_text(encoding="utf-8"))


def escribir(datos: dict) -> None:
    ARCHIVO.parent.mkdir(parents=True, exist_ok=True)
    tmp = ARCHIVO.with_suffix(".tmp")
    tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(ARCHIVO)


def area_ha(anillo: list[list[float]]) -> float:
    from pyproj import Geod
    from shapely.geometry import Polygon

    return abs(Geod(ellps="WGS84").geometry_area_perimeter(Polygon(anillo))[0]) / 1e4


@router.get("")
def listar() -> dict:
    return leer()


@router.put("/{sitio_id}")
def guardar(sitio_id: str, c: ContornoIn) -> dict:
    from shapely.geometry import Polygon

    sitio = next((s for s in cargar_sitios() if s.id == sitio_id), None)
    if sitio is None:
        raise HTTPException(404, f"Sitio desconocido: {sitio_id}")
    if c.anio_imagen not in ANIOS:
        raise HTTPException(422, f"El año de la imagen debe ser uno de {ANIOS}")
    if c.fondo not in FONDOS:
        raise HTTPException(422, f"Fondo desconocido: {c.fondo}")
    anillo = [[round(lon, 6), round(lat, 6)] for lon, lat in c.coordenadas]
    if anillo[0] != anillo[-1]:
        anillo.append(anillo[0])
    poligono = Polygon(anillo)
    if not poligono.is_valid:
        raise HTTPException(
            422, "El contorno se cruza consigo mismo. Deshaz puntos y vuelve a dibujar el borde."
        )
    ha = area_ha(anillo)
    if not AREA_MIN_HA <= ha <= AREA_MAX_HA:
        raise HTTPException(
            422, f"El contorno mide {ha:.2f} ha; debe estar entre {AREA_MIN_HA} y {AREA_MAX_HA:.0f} ha."
        )
    centro = poligono.representative_point()
    d = distancia_m(centro.y, centro.x, sitio.lat, sitio.lon)
    if d > DISTANCIA_MAX_M:
        raise HTTPException(
            422, f"El contorno está a {d / 1000:.1f} km del sitio. Revisa que dibujaste el botadero correcto."
        )
    nuevo = {
        "type": "Feature",
        "properties": {
            "sitio_id": sitio_id,
            "municipio": sitio.municipio,
            "anio_imagen": c.anio_imagen,
            "fondo": c.fondo,
            "fecha_fondo": c.fecha_fondo,
            "area_ha": round(ha, 2),
            "fuente": "Dibujado a mano por el equipo en Minka",
            "fecha": date.today().isoformat(),
        },
        "geometry": {"type": "Polygon", "coordinates": [anillo]},
    }
    datos = leer()
    datos["features"] = [f for f in datos["features"] if f["properties"].get("sitio_id") != sitio_id] + [
        nuevo
    ]
    escribir(datos)
    return nuevo


@router.delete("/{sitio_id}")
def borrar(sitio_id: str) -> dict:
    datos = leer()
    antes = len(datos["features"])
    datos["features"] = [f for f in datos["features"] if f["properties"].get("sitio_id") != sitio_id]
    if len(datos["features"]) == antes:
        raise HTTPException(404, "Este sitio no tiene contorno del equipo.")
    escribir(datos)
    return {"borrado": sitio_id}
