"""API de Minka. Correr con: uvicorn minka.api:app --reload (desde backend/)."""

from __future__ import annotations

import json
from dataclasses import asdict
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from minka.doctor import diagnosticar_pila, evaluar_doctor_vs_reglas, obtener_control_operativo
from minka.impacto import calcular_impacto_lote, simular_balance_escenario
from minka.lab import (
    EscenarioSimulacion,
    Intervencion,
    cargar_datos_referencia,
    evaluar_calibracion,
    simular_pila,
)
from minka.mezcla import (
    MATERIALES,
    PERFILES_OBJETIVO,
    Disponible,
    Rangos,
    escenario_demo,
    optimizar,
    receta_fija,
    recomendar_combinacion,
    resumen_mezcla,
)
from minka.territorio.agricultura import calcular_dosis_agricola, priorizar_zonas_agricolas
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


# ---------- BIO FORMULA (Mezcla ampliada) ----------


class BalanceIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    kg: dict[str, float]


class RecomendarIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    tipo: str = "general"
    peso_entrante_kg: float = Field(default=1000.0, gt=0)
    capacidad_kg: float = Field(default=7000.0, gt=0)
    stock_disponible: dict[str, float] | None = None


@app.get("/api/mezcla/perfiles")
def mezcla_perfiles() -> list[dict]:
    return [
        {"clave": k, "titulo": v["titulo"], "por_que_juntos": v["por_que_juntos"]}
        for k, v in PERFILES_OBJETIVO.items()
    ]


@app.post("/api/mezcla/balance")
def mezcla_balance(datos: BalanceIn) -> dict:
    desconocidos = [k for k in datos.kg if k not in MATERIALES]
    if desconocidos:
        raise HTTPException(422, f"Materiales desconocidos: {', '.join(desconocidos)}")
    if any(v < 0 for v in datos.kg.values()):
        raise HTTPException(422, "Los kilogramos deben ser mayores o iguales a cero.")
    return resumen_mezcla(datos.kg)


@app.post("/api/mezcla/recomendar")
def mezcla_recomendar(datos: RecomendarIn) -> dict:
    try:
        return recomendar_combinacion(
            tipo=datos.tipo,
            peso_entrante_kg=datos.peso_entrante_kg,
            capacidad_kg=datos.capacidad_kg,
            stock_disponible=datos.stock_disponible,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


# ---------- BIO TWIN (Lab 3D) ----------


class IntervencionIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    dia: int = Field(ge=0, le=90)
    tipo: Literal["volteo", "agregar_agua", "agregar_seco", "lluvia_fuerte", "ajustar_aireacion"]
    cantidad: float = Field(default=0.0, ge=0.0)
    material_clave: str = "cascarilla_arroz"


class SimularIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    kg: dict[str, float]
    dias: int = Field(default=56, ge=7, le=90)
    aireacion: Literal["pasiva_baja", "normal", "forzada"] = "normal"
    clima: Literal["templado_25c", "santa_cruz_seco", "santa_cruz_lluvioso"] = "santa_cruz_seco"
    protegida_lluvia: bool = True
    intervenciones: list[IntervencionIn] = Field(default_factory=list)


@app.get("/api/lab/referencias")
def lab_referencias() -> dict:
    return cargar_datos_referencia()


@app.get("/api/lab/calibracion")
def lab_calibracion() -> dict:
    return evaluar_calibracion(reajustar=False)


@app.post("/api/lab/simular")
def lab_simular(datos: SimularIn) -> dict:
    desconocidos = [k for k in datos.kg if k not in MATERIALES]
    if desconocidos:
        raise HTTPException(422, f"Materiales desconocidos: {', '.join(desconocidos)}")
    if any(v < 0 for v in datos.kg.values()):
        raise HTTPException(422, "Los kilogramos deben ser mayores o iguales a cero.")
    try:
        esc = EscenarioSimulacion(
            kg=datos.kg,
            dias=datos.dias,
            aireacion=datos.aireacion,
            clima=datos.clima,
            protegida_lluvia=datos.protegida_lluvia,
            intervenciones=tuple(
                Intervencion(
                    dia=iv.dia,
                    tipo=iv.tipo,
                    cantidad=iv.cantidad,
                    material_clave=iv.material_clave,
                )
                for iv in datos.intervenciones
            ),
        )
        return simular_pila(esc)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


# ---------- BIO DOCTOR ----------


class DoctorIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    texto: str
    humedad_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    temperatura_c: float | None = None
    masa_lote_kg: float | None = Field(default=None, gt=0.0)
    cn_actual: float | None = Field(default=None, gt=0.0)
    material_seco_clave: str = "cascarilla_arroz"
    dia_proceso: int | None = Field(default=None, ge=0, le=90)


@app.get("/api/doctor/control")
def doctor_control() -> dict:
    return obtener_control_operativo()


@app.get("/api/doctor/evaluacion")
def doctor_evaluacion() -> dict:
    return evaluar_doctor_vs_reglas()


@app.post("/api/doctor/diagnosticar")
def doctor_diagnosticar(datos: DoctorIn) -> dict:
    if datos.material_seco_clave not in MATERIALES:
        raise HTTPException(422, f"Material seco desconocido: {datos.material_seco_clave}")
    try:
        return diagnosticar_pila(
            datos.texto,
            humedad_pct=datos.humedad_pct,
            temperatura_c=datos.temperatura_c,
            masa_lote_kg=datos.masa_lote_kg,
            cn_actual=datos.cn_actual,
            material_seco_clave=datos.material_seco_clave,
            dia_proceso=datos.dia_proceso,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


# ---------- BIO TERRA · AGRICULTURA ----------


class DosisIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    cultivo: str
    superficie_m2: float = Field(gt=0.0)
    compost_disponible_kg: float | None = Field(default=None, ge=0.0)
    zona_id: str | None = None


@app.get("/api/territorio/agricultura/zonas")
def agricultura_zonas(compost_disponible_kg: float | None = None) -> dict:
    return priorizar_zonas_agricolas(compost_disponible_kg=compost_disponible_kg)


@app.post("/api/territorio/agricultura/dosis")
def agricultura_dosis(datos: DosisIn) -> dict:
    try:
        return calcular_dosis_agricola(
            cultivo=datos.cultivo,
            superficie_m2=datos.superficie_m2,
            compost_disponible_kg=datos.compost_disponible_kg,
            zona_id=datos.zona_id,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


# ---------- BIO IMPACT ----------


class ImpactoLoteIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    estimado_kg: float | None = Field(default=None, ge=0.0)
    recibido_kg: float | None = Field(default=None, ge=0.0)
    verificado_kg: float | None = Field(default=None, ge=0.0)
    base_kg: float | None = Field(default=None, ge=0.0)
    destino: str | None = None


class ImpactoEscenarioIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    residuo_disponible_kg: float = Field(ge=0.0)
    aceptado_optimizado_kg: float = Field(ge=0.0)
    aceptado_base_kg: float = Field(ge=0.0)
    secos_usados_kg: float = Field(default=0.0, ge=0.0)
    agua_perdida_kg: float = Field(default=0.0, ge=0.0)
    materia_degradada_kg: float = Field(default=0.0, ge=0.0)
    compost_final_kg: float | None = Field(default=None, ge=0.0)


@app.post("/api/impacto/lote")
def impacto_lote(datos: ImpactoLoteIn) -> dict:
    try:
        return calcular_impacto_lote(
            estimado_kg=datos.estimado_kg,
            recibido_kg=datos.recibido_kg,
            verificado_kg=datos.verificado_kg,
            base_kg=datos.base_kg,
            destino=datos.destino,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/impacto/escenario")
def impacto_escenario(datos: ImpactoEscenarioIn) -> dict:
    try:
        return simular_balance_escenario(
            residuo_disponible_kg=datos.residuo_disponible_kg,
            aceptado_optimizado_kg=datos.aceptado_optimizado_kg,
            aceptado_base_kg=datos.aceptado_base_kg,
            secos_usados_kg=datos.secos_usados_kg,
            agua_perdida_kg=datos.agua_perdida_kg,
            materia_degradada_kg=datos.materia_degradada_kg,
            compost_final_kg=datos.compost_final_kg,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


if FRONTEND.exists():
    app.mount("/static", StaticFiles(directory=FRONTEND), name="static")

    @app.get("/", include_in_schema=False)
    def inicio() -> FileResponse:
        return FileResponse(FRONTEND / "index.html")
