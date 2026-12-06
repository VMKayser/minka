"""API de Minka. Correr con: uvicorn minka.api:app --reload (desde backend/)."""

from __future__ import annotations

import json
import os
from dataclasses import asdict
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, model_validator

from minka.conecta import Lote, asignar, cargar_plantas, cargar_rutas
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
    CORNELL,
    MATERIALES,
    MMAYA,
    PERFILES_OBJETIVO,
    URL_CORNELL,
    URL_MMAYA,
    USOS_CULTIVO,
    Disponible,
    Material,
    Rangos,
    buscar_material_referencia,
    escenario_demo,
    generar_combinaciones,
    optimizar_segura,
    perfil_bioquimico_material,
    receta_fija,
    recomendar_combinacion,
    recomendar_para_uso,
    resumen_mezcla,
)
from minka.territorio.agricultura import calcular_dosis_agricola, priorizar_zonas_agricolas
from minka.territorio.dibujo import router as router_dibujo
from minka.territorio.regiones import listar_regiones_por_departamento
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


@app.middleware("http")
async def web_siempre_actual(request, call_next):
    """La página y /static se revalidan en cada visita; si no, el navegador muestra una versión vieja."""
    respuesta = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        respuesta.headers["Cache-Control"] = "no-cache"
    return respuesta


class DisponibleIn(BaseModel):
    clave: str
    kg: float = Field(ge=0)
    entrante: bool = False
    nombre: str | None = None
    n_pct: float | None = Field(default=None, ge=0.0, le=20.0)
    cn: float | None = Field(default=None, ge=0.0, le=1500.0)
    humedad_pct: float | None = Field(default=None, ge=0.0, le=99.0)


class PersonalizadoIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    clave: str
    nombre: str
    n_pct: float = Field(ge=0.0, le=20.0)
    cn: float = Field(ge=0.0, le=1500.0)
    humedad_pct: float = Field(ge=0.0, le=99.0)
    origen: str | None = None


def _material_desde_custom(
    clave: str,
    nombre: str,
    n_pct: float,
    cn: float,
    humedad_pct: float,
    origen: str | None = None,
) -> Material:
    cat = "estructurante_seco" if humedad_pct < 45 else "residuo_humedo"
    nom_limpio = nombre.strip()
    etiqueta = nom_limpio if "(" in nom_limpio else f"{nom_limpio} ({origen or 'ingresado'})"
    fuente = (
        "Cornell On-Farm Composting Handbook, Tabla A.1"
        if origen == "Cornell Tabla A.1"
        else "Dato ingresado por el usuario"
    )
    return Material(
        clave=clave,
        nombre=etiqueta,
        n_pct=float(n_pct),
        cn=float(cn),
        humedad_pct=float(humedad_pct),
        fuente=fuente,
        categoria=cat,
    )


def _catalogo_con_personalizados(
    customs: list[PersonalizadoIn],
) -> tuple[dict[str, Material], dict[str, Material]]:
    extra = {
        c.clave: _material_desde_custom(c.clave, c.nombre, c.n_pct, c.cn, c.humedad_pct, c.origen)
        for c in customs
        if c.nombre.strip()
    }
    return {**MATERIALES, **extra}, extra


def _construir_disponibles(items: list[DisponibleIn]) -> list[Disponible]:
    desconocidos: list[str] = []
    disponibles: list[Disponible] = []
    for d in items:
        if d.clave in MATERIALES:
            mat = MATERIALES[d.clave]
        elif (
            d.nombre
            and d.nombre.strip()
            and d.n_pct is not None
            and d.cn is not None
            and d.humedad_pct is not None
        ):
            mat = _material_desde_custom(d.clave, d.nombre, d.n_pct, d.cn, d.humedad_pct)
        else:
            desconocidos.append(d.clave)
            continue
        disponibles.append(Disponible(mat, d.kg, d.entrante))
    if desconocidos:
        raise HTTPException(422, f"Materiales desconocidos: {', '.join(desconocidos)}")
    return disponibles


class RangosIn(BaseModel):
    cn_min: float = 20
    cn_max: float = 30
    humedad_min: float = 40
    humedad_max: float = 60

    @model_validator(mode="after")
    def _minimo_bajo_maximo(self) -> RangosIn:
        # Con el mínimo sobre el máximo no hay mezcla posible y el optimizador culparía al material.
        if self.cn_min >= self.cn_max:
            raise ValueError("El C/N mínimo tiene que ser menor que el máximo.")
        if self.humedad_min >= self.humedad_max:
            raise ValueError("La humedad mínima tiene que ser menor que la máxima.")
        return self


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
    return [{**asdict(m), "perfil_quimico": perfil_bioquimico_material(m)} for m in MATERIALES.values()]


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
    disponibles = _construir_disponibles(datos.disponibles)
    if not any(d.kg > 0 for d in disponibles):
        raise HTTPException(422, "Agrega al menos un material con cantidad mayor que cero.")
    rangos = Rangos(**datos.rangos.model_dump())
    opt = optimizar_segura(disponibles, datos.capacidad_kg, rangos, receta_base=datos.receta)
    fija = None
    if datos.receta and all(datos.receta.get(k, 0) > 0 for k in datos.receta):
        if all(k in {d.material.clave for d in disponibles} for k in datos.receta):
            fija = receta_fija(disponibles, datos.receta, datos.capacidad_kg, rangos)
    base = fija.aceptado_kg if fija and fija.cumple and fija.aceptado_kg > 0 else None
    combos = generar_combinaciones(disponibles, datos.capacidad_kg, rangos, max_recetas=5)
    return {
        "optimizada": asdict(opt),
        "receta_fija": asdict(fija) if fija else None,
        "rangos": asdict(rangos),
        "mejora_kg": opt.aceptado_kg - base if base is not None else None,
        "mejora_pct": (opt.aceptado_kg / base - 1) * 100 if base is not None else None,
        "combinaciones": combos["recetas"],
        "planes": combos["planes"],
        "diagnostico_combinaciones": combos["diagnostico"],
        "fuentes": [
            {"nombre": CORNELL, "url": URL_CORNELL, "licencia": "Publicación académica"},
            {"nombre": MMAYA, "url": URL_MMAYA, "licencia": "Publicación pública oficial"},
        ],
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
    # Mezcla del plan (residuo + material de la planta): se descuenta del reporte de la planta.
    mezcla_kg: dict[str, float] = Field(default_factory=dict)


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


def _descontar_del_reporte(planta, entrega: EntregaIn) -> None:
    """Lo comprometido en una entrega ya no está libre hoy: se resta de la capacidad y del material
    que la planta reportó, para no ofrecer dos veces lo mismo. La planta lo corrige al volver a reportar."""
    mezcla = {k: v for k, v in entrega.mezcla_kg.items() if v > 0} or {entrega.material: entrega.kg}
    stock = dict(planta.stock)
    for clave, kg in mezcla.items():
        propio = kg - entrega.kg if clave == entrega.material else kg  # lo que puso la planta de su stock
        if propio > 0 and clave in stock:
            stock[clave] = round(stock[clave] - propio, 1)
    REPORTES[planta.id] = {
        "capacidad_libre_kg": round(max(0.0, planta.capacidad_libre_kg - sum(mezcla.values())), 1),
        "stock": {k: v for k, v in stock.items() if v > 0},
    }


@app.post("/api/conecta/entregas")
def conecta_registrar(entrega: EntregaIn) -> dict:
    from datetime import datetime

    plantas, _ = plantas_de_hoy()
    planta = next((p for p in plantas if p.id == entrega.planta_id), None)
    if planta is None:
        raise HTTPException(404, "Planta no encontrada")
    if entrega.material not in MATERIALES or any(k not in MATERIALES for k in entrega.mezcla_kg):
        raise HTTPException(422, "Material desconocido en la entrega")
    _descontar_del_reporte(planta, entrega)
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
    if recepcion.kg_recibidos > entrega["kg"] + 1e-6:
        # Lo recibido alimenta "lo desviado del botadero": no puede superar lo enviado.
        raise HTTPException(422, f"La planta no puede recibir más de lo enviado ({entrega['kg']:g} kg).")
    entrega.update(estado="recibida", kg_recibidos=recepcion.kg_recibidos)
    _guardar_registro()
    return entrega


# Imágenes Sentinel-2 por sitio y año (scripts/evaluar_territorio.py). Sin ellas, solo hay contornos.
app.mount("/imagenes", StaticFiles(directory=RESULTADOS / "imagenes", check_dir=False), name="imagenes")

# ---------- BIO FORMULA (Mezcla ampliada) ----------


class CombinacionesIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    disponibles: list[DisponibleIn]
    capacidad_kg: float = Field(gt=0)
    rangos: RangosIn = RangosIn()
    max_recetas: int = Field(default=5, ge=1, le=8)


class UsoCultivoIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    uso: str = "general"
    disponibles: list[DisponibleIn]
    capacidad_kg: float = Field(default=7000.0, gt=0)
    rangos: RangosIn | None = None
    departamento: str | None = None
    region: str | None = None


@app.get("/api/mezcla/buscar-material")
def mezcla_buscar_material(q: str = "") -> dict:
    return buscar_material_referencia(q)


@app.get("/api/regiones/bolivia")
def regiones_bolivia() -> dict:
    return listar_regiones_por_departamento()


@app.post("/api/mezcla/combinaciones")
def mezcla_combinaciones(datos: CombinacionesIn) -> dict:
    disponibles = _construir_disponibles(datos.disponibles)
    rangos = Rangos(**datos.rangos.model_dump())
    return generar_combinaciones(disponibles, datos.capacidad_kg, rangos, max_recetas=datos.max_recetas)


@app.get("/api/mezcla/usos")
def mezcla_usos() -> list[dict]:
    return [
        {
            "clave": k,
            "titulo": v["titulo"],
            "si_cambia_por_planta": v["si_cambia_por_planta"],
            "dosis_referencia": v["dosis_referencia"],
        }
        for k, v in USOS_CULTIVO.items()
    ]


@app.post("/api/mezcla/uso")
def mezcla_uso(datos: UsoCultivoIn) -> dict:
    disponibles = _construir_disponibles(datos.disponibles)
    r_base = Rangos(**datos.rangos.model_dump()) if datos.rangos else None
    try:
        return recomendar_para_uso(
            datos.uso,
            disponibles,
            datos.capacidad_kg,
            rangos_base=r_base,
            departamento=datos.departamento,
            region=datos.region,
            consultar_en_vivo=True,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


class BalanceIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    kg: dict[str, float]
    personalizados: list[PersonalizadoIn] = Field(default_factory=list)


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
    catalogo, _ = _catalogo_con_personalizados(datos.personalizados)
    desconocidos = [k for k in datos.kg if k not in catalogo]
    if desconocidos:
        raise HTTPException(422, f"Materiales desconocidos: {', '.join(desconocidos)}")
    if any(v < 0 for v in datos.kg.values()):
        raise HTTPException(422, "Los kilogramos deben ser mayores o iguales a cero.")
    return resumen_mezcla(datos.kg, catalogo=catalogo)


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
    dia: int = Field(ge=0, le=120)
    tipo: Literal["volteo", "agregar_agua", "agregar_seco", "lluvia_fuerte", "ajustar_aireacion"]
    cantidad: float = Field(default=0.0, ge=0.0)
    material_clave: str = "cascarilla_arroz"


class SimularIn(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    kg: dict[str, float]
    dias: int = Field(default=56, ge=7, le=120)
    aireacion: Literal["pasiva_baja", "normal", "forzada"] = "normal"
    clima: Literal["templado_25c", "santa_cruz_seco", "santa_cruz_lluvioso"] = "santa_cruz_seco"
    protegida_lluvia: bool = True
    intervenciones: list[IntervencionIn] = Field(default_factory=list)
    personalizados: list[PersonalizadoIn] = Field(default_factory=list)
    departamento: str | None = None
    region: str | None = None
    auto_duracion: bool = False


@app.get("/api/lab/referencias")
def lab_referencias() -> dict:
    return cargar_datos_referencia()


@app.get("/api/lab/calibracion")
def lab_calibracion() -> dict:
    return evaluar_calibracion(reajustar=False)


@app.post("/api/lab/simular")
def lab_simular(datos: SimularIn) -> dict:
    catalogo, extra = _catalogo_con_personalizados(datos.personalizados)
    desconocidos = [k for k in datos.kg if k not in catalogo]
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
            personalizados=tuple(extra.values()),
            departamento=datos.departamento,
            region=datos.region,
            consultar_clima_en_vivo=True,
            auto_duracion=datos.auto_duracion,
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
