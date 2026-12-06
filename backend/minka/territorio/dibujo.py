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
from fastapi.responses import Response
from pydantic import BaseModel, Field

from minka.territorio.imagenes import (
    RGB,
    SWIR,
    estiramiento,
    jpeg,
    marcar_centro,
    recorte_central,
    rgb_uint8,
    serie_espectral,
)
from minka.territorio.sentinel import cargar
from minka.territorio.sitios import cargar_sitios, distancia_m

RAIZ = Path(__file__).resolve().parents[3]
ARCHIVO = Path(
    os.environ.get("MINKA_POLIGONOS_EQUIPO", RAIZ / "data" / "referencia" / "poligonos_equipo.geojson")
)
REFERENCIA_OSM = RAIZ / "data" / "referencia" / "osm_landfill_santa_cruz.geojson"
S2 = Path(os.environ.get("MINKA_S2_DIR", RAIZ / "data" / "raw" / "s2"))
ANIOS = (2018, 2020, 2022, 2024, 2026)
FONDOS = ("Esri World Imagery", "Sentinel-2")
MODOS_VISTA = {"swir": SWIR, "rgb": RGB}
AREA_MIN_HA, AREA_MAX_HA = 0.1, 200.0
AREA_MIN_EVAL_HA = 0.5
# En una copia pública (MINKA_SOLO_LECTURA=1) nadie de afuera puede cambiar la referencia de la evaluación.
SOLO_LECTURA = os.environ.get("MINKA_SOLO_LECTURA", "") not in ("", "0")
AVISO_SOLO_LECTURA = (
    "Esta versión pública es de solo lectura: "
    "los contornos de referencia los dibuja el equipo en su copia local."
)


def _permitir_escritura() -> None:
    if SOLO_LECTURA:
        raise HTTPException(403, AVISO_SOLO_LECTURA)


DISTANCIA_MAX_M = 3000
META_WILCOXON = 6
META_OBJETIVO = 12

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


def _sitios_con_osm(sitios: list) -> set[str]:
    """Sitios que ya tienen contorno usable (>= 0,5 ha, <= 1 km) en OpenStreetMap."""
    if not REFERENCIA_OSM.exists():
        return set()
    from shapely.geometry import shape

    usables = set()
    for f in json.loads(REFERENCIA_OSM.read_text(encoding="utf-8")).get("features", []):
        geom = f.get("geometry")
        if not geom or geom.get("type") != "Polygon":
            continue
        coords = geom["coordinates"][0]
        if area_ha(coords) < AREA_MIN_EVAL_HA:
            continue
        punto = shape(geom).representative_point()
        d, sitio = min((distancia_m(punto.y, punto.x, s.lat, s.lon), s) for s in sitios)
        if d <= 1000:
            usables.add(sitio.id)
    return usables


@router.get("/prioridades")
def prioridades() -> dict:
    """Cola priorizada de botaderos para dibujar a mano (4 Tipo A primero, luego Tipo B por población)."""
    sitios = cargar_sitios()
    con_osm = _sitios_con_osm(sitios)
    equipo = {f["properties"]["sitio_id"]: f["properties"] for f in leer().get("features", [])}
    candidatos = [s for s in sitios if not s.coordenada_dudosa and s.tipo in ("A", "B")]
    candidatos.sort(key=lambda s: (0 if s.tipo == "A" else 1, -s.poblacion))

    filas = []
    for s in candidatos:
        eq = equipo.get(s.id)
        tiene_osm = s.id in con_osm
        tiene_equipo = eq is not None
        # Un contorno de menos de 0,5 ha no entra en la evaluación (a 10 m por píxel no se mide bien).
        equipo_evaluable = tiene_equipo and (eq.get("area_ha") or 0) >= AREA_MIN_EVAL_HA
        filas.append(
            {
                "sitio_id": s.id,
                "municipio": s.municipio,
                "tipo": s.tipo,
                "poblacion": s.poblacion,
                "tiene_osm": tiene_osm,
                "tiene_equipo": tiene_equipo,
                "listo": tiene_osm or tiene_equipo,
                "evaluable": tiene_osm or equipo_evaluable,
                "area_equipo_ha": eq.get("area_ha") if eq else None,
            }
        )
    # Solo cuentan los contornos que entran en la evaluación, para coincidir con evaluacion.json.
    evaluables = {i for i, p in equipo.items() if (p.get("area_ha") or 0) >= AREA_MIN_EVAL_HA}
    listos_todos = len(con_osm | evaluables)
    return {
        "meta_wilcoxon": META_WILCOXON,
        "meta_objetivo": META_OBJETIVO,
        "solo_lectura": SOLO_LECTURA,
        "total_listos": listos_todos,
        "faltan_wilcoxon": max(0, META_WILCOXON - listos_todos),
        "faltan_objetivo": max(0, META_OBJETIVO - listos_todos),
        "sitios": filas,
    }


def _compuestos_sitio(sitio_id: str) -> dict[int, dict]:
    carpeta = S2 / sitio_id
    if not carpeta.exists():
        return {}
    datos = {}
    for anio in ANIOS:
        ruta = carpeta / f"{anio}.npz"
        if ruta.exists():
            datos[anio] = cargar(ruta)
    return datos


@router.get("/{sitio_id}/espectral")
def espectral(sitio_id: str) -> dict:
    """Serie temporal de NDVI y BSI en los 300×300 m centrales del sitio (sin IA)."""
    sitio = next((s for s in cargar_sitios() if s.id == sitio_id), None)
    if sitio is None:
        raise HTTPException(404, f"Sitio desconocido: {sitio_id}")
    compuestos = _compuestos_sitio(sitio_id)
    if not compuestos:
        return {"sitio_id": sitio_id, "municipio": sitio.municipio, "disponible": False, "anios": []}
    bandas = {anio: d["bandas"] for anio, d in compuestos.items()}
    serie = serie_espectral(bandas)
    for fila in serie:
        fila["fechas"] = [e["fecha"] for e in compuestos[fila["anio"]].get("escenas", [])]
    return {"sitio_id": sitio_id, "municipio": sitio.municipio, "disponible": True, "anios": serie}


@router.get("/{sitio_id}/vista/{anio}.jpg")
def vista_recorte(sitio_id: str, anio: int, modo: str = "swir", completo: bool = False) -> Response:
    """Vista Sentinel-2 en falso color SWIR o RGB (recorte 1,2 km o chip completo para el mapa)."""
    if anio not in ANIOS:
        raise HTTPException(422, f"El año debe ser uno de {ANIOS}")
    if modo not in MODOS_VISTA:
        raise HTTPException(422, f"Modo desconocido: {modo} (usar swir o rgb)")
    sitio = next((s for s in cargar_sitios() if s.id == sitio_id), None)
    if sitio is None:
        raise HTTPException(404, f"Sitio desconocido: {sitio_id}")
    compuestos = _compuestos_sitio(sitio_id)
    if anio not in compuestos:
        raise HTTPException(404, f"No hay compuesto Sentinel-2 local para {sitio_id} en {anio}")
    canales = MODOS_VISTA[modo]
    # Estiramiento común 1–99 % sobre la zona central para máximo contraste en el botadero.
    muestra = [recorte_central(d["bandas"], radio_px=80 if completo else 60) for d in compuestos.values()]
    limites = estiramiento(muestra, canales=canales)
    if completo:
        img = rgb_uint8(compuestos[anio]["bandas"], limites, canales=canales)
    else:
        img = marcar_centro(
            rgb_uint8(recorte_central(compuestos[anio]["bandas"], radio_px=60), limites, canales=canales)
        )
    return Response(
        content=jpeg(img, calidad=88 if completo else 85),
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.put("/{sitio_id}")
def guardar(sitio_id: str, c: ContornoIn) -> dict:
    from shapely.geometry import Polygon

    _permitir_escritura()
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
    _permitir_escritura()
    datos = leer()
    antes = len(datos["features"])
    datos["features"] = [f for f in datos["features"] if f["properties"].get("sitio_id") != sitio_id]
    if len(datos["features"]) == antes:
        raise HTTPException(404, "Este sitio no tiene contorno del equipo.")
    escribir(datos)
    return {"borrado": sitio_id}
