"""API de Minka. Correr con: uvicorn minka.api:app --reload (desde backend/)."""

from __future__ import annotations

import json
import os
from dataclasses import asdict
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from minka.conecta import Lote, asignar, cargar_plantas, cargar_rutas
from minka.mezcla import MATERIALES, Disponible, Rangos, escenario_demo, optimizar, receta_fija
from minka.territorio.dibujo import router as router_dibujo
from minka.territorio.sitios import RAIZ, cargar_sitios, como_geojson
from minka.vision.router import router as router_vision

FRONTEND = RAIZ / "frontend"
REFERENCIA_OSM = RAIZ / "data" / "referencia" / "osm_landfill_santa_cruz.geojson"
RESULTADOS = RAIZ / "data" / "resultados" / "territorio"
PLANTAS = RAIZ / "data" / "conecta" / "plantas.json"
MERCADOS = RAIZ / "data" / "conecta" / "mercados_osm.geojson"

app = FastAPI(title="Minka", version="0.1.0")
app.include_router(router_vision)
app.include_router(router_dibujo)


class DisponibleIn(BaseModel):
    clave: str
    kg: float = Field(ge=0)
    entrante: bool = False


class RangosIn(BaseModel):
    cn_min: float = 20
    cn_max: float = 30
    humedad_min: float = 40
    humedad_max: float = 60


class MezclaIn(BaseModel):
    disponibles: list[DisponibleIn]
    capacidad_kg: float = Field(gt=0)
    rangos: RangosIn = RangosIn()
    receta: dict[str, float] | None = None


@app.get("/api/salud")
def salud() -> dict:
    return {"ok": True}


@app.get("/api/materiales")
def materiales() -> list[dict]:
    return [asdict(m) for m in MATERIALES.values()]


@app.get("/api/mezcla/demo")
def mezcla_demo() -> dict:
    disponibles, capacidad, receta = escenario_demo()
    return {
        "disponibles": [{"clave": d.material.clave, "kg": d.kg, "entrante": d.entrante} for d in disponibles],
        "capacidad_kg": capacidad,
        "receta": receta,
    }


@app.post("/api/mezcla")
def mezcla(datos: MezclaIn) -> dict:
    desconocidos = [d.clave for d in datos.disponibles if d.clave not in MATERIALES]
    if desconocidos:
        raise HTTPException(422, f"Materiales desconocidos: {', '.join(desconocidos)}")
    disponibles = [Disponible(MATERIALES[d.clave], d.kg, d.entrante) for d in datos.disponibles]
    rangos = Rangos(**datos.rangos.model_dump())
    opt = optimizar(disponibles, datos.capacidad_kg, rangos)
    fija = None
    if datos.receta and all(datos.receta.get(k, 0) > 0 for k in datos.receta):
        if all(k in {d.clave for d in datos.disponibles} for k in datos.receta):
            fija = receta_fija(disponibles, datos.receta, datos.capacidad_kg, rangos)
    base = fija.aceptado_kg if fija and fija.cumple and fija.aceptado_kg > 0 else None
    return {
        "optimizada": asdict(opt),
        "receta_fija": asdict(fija) if fija else None,
        "rangos": asdict(rangos),
        "mejora_kg": opt.aceptado_kg - base if base is not None else None,
        "mejora_pct": (opt.aceptado_kg / base - 1) * 100 if base is not None else None,
    }


@app.get("/api/territorio/sitios")
def sitios(departamento: str = "Santa Cruz") -> dict:
    return como_geojson(cargar_sitios(departamento))


@app.get("/api/territorio/referencia")
def referencia() -> dict:
    return json.loads(REFERENCIA_OSM.read_text(encoding="utf-8"))


def _resultado(nombre: str, vacio: dict) -> dict:
    ruta = RESULTADOS / nombre
    return json.loads(ruta.read_text(encoding="utf-8")) if ruta.exists() else vacio


@app.get("/api/territorio/evaluacion")
def evaluacion() -> dict:
    """Umbral sin IA frente a Random Forest, dejando un sitio fuera (scripts/evaluar_territorio.py)."""
    return _resultado("evaluacion.json", {"disponible": False})


@app.get("/api/territorio/contornos")
def contornos() -> dict:
    return _resultado("contornos.geojson", {"type": "FeatureCollection", "features": []})


@app.get("/api/territorio/crecimiento")
def crecimiento() -> dict:
    return _resultado("crecimiento.json", {"sitios": {}})


# ---------- Conecta ----------


class LoteIn(BaseModel):
    material: str
    kg: float = Field(gt=0, le=100_000)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    origen: str = ""
    origen_id: str = ""


class EntregaIn(BaseModel):
    origen: str
    material: str
    kg: float = Field(gt=0, le=100_000)
    planta_id: str
    planta: str = ""
    distancia_km: float = 0


class ReporteIn(BaseModel):
    """Lo que la planta reporta hoy: capacidad libre y material disponible para mezclar (kg)."""

    capacidad_libre_kg: float | None = Field(default=None, ge=0, le=1_000_000)
    stock: dict[str, float] = Field(default_factory=dict)


class RecepcionIn(BaseModel):
    kg_recibidos: float = Field(ge=0, le=100_000)


# Reportes de las plantas y entregas: se guardan en un archivo local (ignorado por git) para que
# sobrevivan a un reinicio del servidor. En producción irían a una base de datos.
REGISTRO = Path(os.environ.get("MINKA_REGISTRO_CONECTA", RAIZ / "data" / "conecta" / "registro_local.json"))


def _cargar_registro() -> tuple[list[dict], dict[str, dict]]:
    try:
        d = json.loads(REGISTRO.read_text(encoding="utf-8"))
        return list(d.get("entregas", [])), dict(d.get("reportes", {}))
    except (FileNotFoundError, json.JSONDecodeError):
        return [], {}


def _guardar_registro() -> None:
    REGISTRO.parent.mkdir(parents=True, exist_ok=True)
    tmp = REGISTRO.with_suffix(".tmp")
    tmp.write_text(
        json.dumps({"entregas": ENTREGAS, "reportes": REPORTES}, ensure_ascii=False, indent=1), "utf-8"
    )
    tmp.replace(REGISTRO)


ENTREGAS, REPORTES = _cargar_registro()


RUTAS_OSRM = RAIZ / "data" / "conecta" / "rutas_osrm.json"
_RUTAS: dict | None = None


def rutas_osrm() -> dict:
    global _RUTAS
    if not _RUTAS:
        _RUTAS = cargar_rutas(RUTAS_OSRM)
    return _RUTAS


def plantas_de_hoy():
    plantas, nota = cargar_plantas(PLANTAS)
    for p in plantas:
        r = REPORTES.get(p.id, {})
        if r.get("capacidad_libre_kg") is not None:
            p.capacidad_libre_kg = r["capacidad_libre_kg"]
        p.stock = dict(r.get("stock", {}))
    return plantas, nota


@app.get("/api/conecta/plantas")
def conecta_plantas() -> dict:
    plantas, nota = plantas_de_hoy()
    return {"nota": nota, "plantas": [asdict(p) for p in plantas]}


@app.put("/api/conecta/plantas/{planta_id}/reporte")
def conecta_reporte(planta_id: str, reporte: ReporteIn) -> dict:
    plantas, _ = cargar_plantas(PLANTAS)
    if planta_id not in {p.id for p in plantas}:
        raise HTTPException(404, "Planta no encontrada")
    desconocidos = [k for k in reporte.stock if k not in MATERIALES]
    if desconocidos or any(v < 0 for v in reporte.stock.values()):
        raise HTTPException(422, f"Stock inválido: {', '.join(desconocidos) or 'kg negativos'}")
    REPORTES[planta_id] = {
        "capacidad_libre_kg": reporte.capacidad_libre_kg,
        "stock": {k: v for k, v in reporte.stock.items() if v > 0},
    }
    _guardar_registro()
    return REPORTES[planta_id]


@app.get("/api/conecta/mercados")
def conecta_mercados() -> dict:
    """Mercados de Santa Cruz de la Sierra (OpenStreetMap, ODbL): generadores grandes de orgánico."""
    return json.loads(MERCADOS.read_text(encoding="utf-8"))


@app.post("/api/conecta/asignar")
def conecta_asignar(lote: LoteIn) -> dict:
    if lote.material not in MATERIALES:
        raise HTTPException(422, f"Material desconocido: {lote.material}")
    plantas, _ = plantas_de_hoy()
    return asignar(Lote(**lote.model_dump()), plantas, rutas=rutas_osrm())


@app.get("/api/conecta/entregas")
def conecta_entregas() -> list[dict]:
    return ENTREGAS


@app.post("/api/conecta/entregas")
def conecta_registrar(entrega: EntregaIn) -> dict:
    from datetime import datetime

    nueva = {
        "id": len(ENTREGAS) + 1,
        **entrega.model_dump(),
        "estado": "pendiente",
        "kg_recibidos": None,
        "creada": datetime.now().isoformat(timespec="minutes"),
    }
    ENTREGAS.append(nueva)
    _guardar_registro()
    return nueva


@app.post("/api/conecta/entregas/{id_entrega}/recibir")
def conecta_recibir(id_entrega: int, recepcion: RecepcionIn) -> dict:
    if not 1 <= id_entrega <= len(ENTREGAS):
        raise HTTPException(404, "Entrega no encontrada")
    entrega = ENTREGAS[id_entrega - 1]
    entrega.update(estado="recibida", kg_recibidos=recepcion.kg_recibidos)
    _guardar_registro()
    return entrega


# Imágenes Sentinel-2 por sitio y año (scripts/evaluar_territorio.py). Sin ellas, solo hay contornos.
app.mount("/imagenes", StaticFiles(directory=RESULTADOS / "imagenes", check_dir=False), name="imagenes")

if FRONTEND.exists():
    app.mount("/static", StaticFiles(directory=FRONTEND), name="static")

    @app.get("/", include_in_schema=False)
    def inicio() -> FileResponse:
        return FileResponse(FRONTEND / "index.html")
