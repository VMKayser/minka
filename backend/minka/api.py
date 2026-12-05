"""API de Minka. Correr con: uvicorn minka.api:app --reload (desde backend/)."""

from __future__ import annotations

import json
from dataclasses import asdict

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from minka.mezcla import MATERIALES, Disponible, Rangos, escenario_demo, optimizar, receta_fija
from minka.territorio.sitios import RAIZ, cargar_sitios, como_geojson

FRONTEND = RAIZ / "frontend"
REFERENCIA_OSM = RAIZ / "data" / "referencia" / "osm_landfill_santa_cruz.geojson"
RESULTADOS = RAIZ / "data" / "resultados" / "territorio"

app = FastAPI(title="Minka", version="0.1.0")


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
    base = fija.aceptado_kg if fija and fija.cumple else 0.0
    return {
        "optimizada": asdict(opt),
        "receta_fija": asdict(fija) if fija else None,
        "rangos": asdict(rangos),
        "mejora_kg": opt.aceptado_kg - base,
        "mejora_pct": (opt.aceptado_kg / base - 1) * 100 if base > 0 else None,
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


# Imágenes Sentinel-2 por sitio y año (scripts/evaluar_territorio.py). Sin ellas, solo hay contornos.
app.mount("/imagenes", StaticFiles(directory=RESULTADOS / "imagenes", check_dir=False), name="imagenes")

if FRONTEND.exists():
    app.mount("/static", StaticFiles(directory=FRONTEND), name="static")

    @app.get("/", include_in_schema=False)
    def inicio() -> FileResponse:
        return FileResponse(FRONTEND / "index.html")
