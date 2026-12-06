"""Minka Conecta (BIO MATCH): a qué planta conviene llevar un lote de residuo orgánico.

Para cada planta, Mezcla calcula cuántos kg del lote puede aceptar hoy sin salir de los rangos de
C/N y humedad, con su capacidad libre y los materiales que tiene para mezclar. Después se reparte
el lote de la planta más cercana a la más lejana: cada una recibe lo que puede aceptar. Como lo
que acepta una planta no depende de las otras, este orden acepta el máximo posible y recorre la
menor distancia por kg.

Línea base sin Minka: mandar todo el lote a la planta más cercana; lo que no acepta se bota.
Como Minka empieza por esa misma planta, nunca acepta menos que la línea base.

Si una planta no publicó su capacidad, no recibe nada hasta que la reporte. Si no hace compost
(lombricultura), Minka no calcula su mezcla: la guía MMAyA no trae rangos para lombrices, así que
recibe solo los materiales y orígenes que dice su fuente, hasta la capacidad que reporte.
"""

from __future__ import annotations

import json
import math
from dataclasses import asdict, dataclass, field
from pathlib import Path

from minka.mezcla import MATERIALES, Disponible, Rangos, fmt_es, optimizar

# Solo si no hay ruta calculada: distancia por carretera ≈ FACTOR_RUTA veces la línea recta.
# 1,38 es la mediana medida en las 166 rutas OSRM de mercados a plantas (data/conecta/rutas_osrm.json).
FACTOR_RUTA = 1.38
MINIMO_KG = 0.5
RANGOS_GUIA = Rangos()


# Materiales que una planta suele tener para mezclar (estructurantes y fuentes de nitrógeno).
PARA_MEZCLAR = ("hojas_secas", "poda_arbustos", "cascarilla_arroz", "aserrin", "residuo_tomate", "pasto")


@dataclass
class Planta:
    id: str
    nombre: str
    lat: float
    lon: float
    capacidad_libre_kg: float
    stock: dict[str, float] = field(default_factory=dict)  # lo reporta la planta; vacío = sin reporte
    operador: str = ""
    metodo: str = ""
    recibe: str = ""
    capacidad_kg_dia: float | None = None
    operando_kg_dia: float | None = None
    capacidad_nota: str = ""
    ubicacion_fuente: str = ""
    fuentes: list[dict] = field(default_factory=list)
    mezcla: bool = True  # False: no hace compost (p. ej. lombricultura) y Minka no calcula su mezcla
    recibe_materiales: list[str] | None = None  # None: cualquier residuo que Mezcla pueda aceptar
    solo_origenes: list[str] | None = None  # ids OSM de los mercados de los que recibe; None: todos


@dataclass
class Lote:
    material: str
    kg: float
    lat: float
    lon: float
    origen: str = ""
    origen_id: str = ""  # id del mercado en OSM, para usar su ruta por carretera


@dataclass
class Opcion:
    planta_id: str
    nombre: str
    distancia_km: float
    acepta_kg: float
    acepta_todo: bool
    cn: float | None
    humedad_pct: float | None
    mezcla_kg: dict[str, float]
    explicacion: str
    necesitaria_kg: dict[str, float] = field(default_factory=dict)
    aceptaria_kg: float | None = None  # lo que aceptaría si consiguiera necesitaria_kg
    distancia_fuente: str = "estimada"  # "ruta" (OSRM por carretera) o "estimada" (línea recta × FACTOR_RUTA)
    minutos: float | None = None
    ruta: list | None = None  # [[lon, lat], ...] por carretera


def cargar_rutas(ruta: Path) -> dict:
    """Rutas por carretera calculadas con scripts/calcular_rutas_conecta.py (OSRM sobre OSM)."""
    if not ruta.exists():
        return {}
    return json.loads(ruta.read_text(encoding="utf-8")).get("rutas", {})


def tramo(lote: Lote, planta: Planta, rutas: dict | None) -> tuple[float, str, float | None, list | None]:
    """Distancia del lote a la planta: por carretera si hay ruta calculada; si no, estimada."""
    r = (rutas or {}).get(f"{lote.origen_id}|{planta.id}")
    if r:
        return r["km"], "ruta", r["min"], r["geometria"]
    return distancia_km(lote.lat, lote.lon, planta.lat, planta.lon), "estimada", None, None


def distancia_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h)) * FACTOR_RUTA


def cargar_plantas(ruta: Path) -> tuple[list[Planta], str]:
    """Plantas del archivo. La capacidad libre por defecto es la capacidad publicada menos lo que ya opera."""
    datos = json.loads(ruta.read_text(encoding="utf-8"))
    plantas = []
    for p in datos["plantas"]:
        p = dict(p)
        if "capacidad_libre_kg" not in p:
            p["capacidad_libre_kg"] = (p.get("capacidad_kg_dia") or 0) - (p.get("operando_kg_dia") or 0)
        plantas.append(Planta(**p))
    return plantas, datos.get("nota", "")


def necesitaria(
    planta: Planta, lote: Lote, kg: float, rangos: Rangos = RANGOS_GUIA
) -> tuple[dict[str, float], float]:
    """Material extra mínimo para aceptar el lote, si la planta pudiera conseguirlo (sale de Mezcla)."""
    disponibles = [Disponible(MATERIALES[lote.material], kg, entrante=True)]
    for clave in PARA_MEZCLAR:
        if clave != lote.material:
            disponibles.append(
                Disponible(MATERIALES[clave], planta.stock.get(clave, 0) + 1e6, entrante=False)
            )
    r = optimizar(disponibles, planta.capacidad_libre_kg, rangos)
    extra = {c: v - planta.stock.get(c, 0) for c, v in r.kg.items() if c != lote.material}
    return {c: round(v, 0) for c, v in extra.items() if v >= 1}, round(r.aceptado_kg, 1)


def evaluar_planta(
    planta: Planta,
    lote: Lote,
    kg: float | None = None,
    rangos: Rangos = RANGOS_GUIA,
    rutas: dict | None = None,
) -> Opcion:
    """Cuántos kg del lote acepta la planta hoy, con qué mezcla y por qué."""
    kg = lote.kg if kg is None else kg
    km, fuente, minutos, geometria = tramo(lote, planta, rutas)
    opcion = dict(
        planta_id=planta.id,
        nombre=planta.nombre,
        distancia_km=round(km, 1),
        distancia_fuente=fuente,
        minutos=minutos,
        ruta=geometria,
    )
    sin_capacidad = (
        "No puede recibirlo hoy. Su capacidad no está publicada: "
        "la planta tiene que reportar cuántos kg puede recibir."
        if planta.capacidad_kg_dia is None
        else "No puede recibirlo hoy. No tiene capacidad libre."
    )
    no_recibe = None
    if planta.recibe_materiales is not None and lote.material not in planta.recibe_materiales:
        no_recibe = f"No recibe este residuo. Según su fuente, recibe: {planta.recibe}."
    elif planta.solo_origenes is not None and lote.origen_id not in planta.solo_origenes:
        no_recibe = f"No recibe residuos de este origen. Según su fuente, recibe: {planta.recibe}."
    if no_recibe or not planta.mezcla:
        acepta = 0.0 if no_recibe else min(kg, max(planta.capacidad_libre_kg, 0.0))
        acepta = acepta if acepta >= MINIMO_KG else 0.0
        todo = acepta >= kg - MINIMO_KG
        sin_mezcla = "Minka no calcula su mezcla: la guía MMAyA no trae rangos para lombricultura."
        if no_recibe:
            explicacion = no_recibe
        elif acepta == 0:
            explicacion = sin_capacidad
        elif todo:
            explicacion = f"Acepta los {fmt_es(kg)} kg sin mezcla. {sin_mezcla}"
        else:
            explicacion = (
                f"Acepta {fmt_es(acepta)} de {fmt_es(kg)} kg. Es su capacidad libre de hoy. {sin_mezcla}"
            )
        return Opcion(
            **opcion,
            acepta_kg=round(acepta, 1),
            acepta_todo=todo,
            cn=None,
            humedad_pct=None,
            mezcla_kg={lote.material: round(acepta, 1)} if acepta else {},
            explicacion=explicacion,
        )
    disponibles = [Disponible(MATERIALES[lote.material], kg, entrante=True)]
    disponibles += [
        Disponible(MATERIALES[clave], v, entrante=False)
        for clave, v in planta.stock.items()
        if v > 0 and clave != lote.material
    ]
    r = optimizar(disponibles, planta.capacidad_libre_kg, rangos)
    acepta = r.aceptado_kg if r.aceptado_kg >= MINIMO_KG else 0.0
    sin_reporte = not any(v > 0 for v in planta.stock.values())
    todo = acepta >= kg - MINIMO_KG
    secos = sum(v for c, v in r.kg.items() if c != lote.material)
    if todo:
        con_secos = f": mezcla con {fmt_es(secos)} kg de su material para quedar dentro de los rangos."
        explicacion = f"Acepta los {fmt_es(kg)} kg" + (con_secos if secos else ".")
    elif planta.capacidad_libre_kg <= 0:
        explicacion = sin_capacidad
    else:
        motivo = next((t for t in r.limitantes if not t.startswith("Se aceptó")), "sin capacidad libre")
        if sin_reporte and acepta == 0:
            motivo = "La planta no reportó material para mezclar hoy."
        inicio = "No puede recibirlo hoy" if acepta == 0 else f"Acepta {fmt_es(acepta)} de {fmt_es(kg)} kg"
        explicacion = f"{inicio}. {motivo}"
    falta, aceptaria = ({}, None)
    if not todo and planta.capacidad_libre_kg > 0:
        falta, aceptaria = necesitaria(planta, lote, kg, rangos)
    return Opcion(
        **opcion,
        acepta_kg=round(acepta, 1),
        acepta_todo=todo,
        cn=r.cn,
        humedad_pct=r.humedad_pct,
        mezcla_kg={c: round(v, 1) for c, v in r.kg.items() if v > 0},
        explicacion=explicacion,
        necesitaria_kg=falta,
        aceptaria_kg=aceptaria,
    )


def asignar(
    lote: Lote, plantas: list[Planta], rangos: Rangos = RANGOS_GUIA, rutas: dict | None = None
) -> dict:
    if lote.material not in MATERIALES:
        raise ValueError(f"Material desconocido: {lote.material}")
    opciones = sorted(
        (evaluar_planta(p, lote, rangos=rangos, rutas=rutas) for p in plantas), key=lambda o: o.distancia_km
    )
    por_id = {p.id: p for p in plantas}
    restante, plan = lote.kg, []
    for o in opciones:
        if restante < MINIMO_KG:
            break
        parte = evaluar_planta(por_id[o.planta_id], lote, kg=restante, rangos=rangos, rutas=rutas)
        if parte.acepta_kg >= MINIMO_KG:
            plan.append(parte)
            restante -= parte.acepta_kg
    cercana = min(opciones, key=lambda o: o.distancia_km) if opciones else None
    aceptado = lote.kg - max(restante, 0.0)
    base = cercana.acepta_kg if cercana else 0.0
    return {
        "lote": asdict(lote),
        "opciones": [asdict(o) for o in opciones],
        "plan": [asdict(o) for o in plan],
        "aceptado_kg": round(aceptado, 1),
        "sobrante_kg": round(max(restante, 0.0), 1),
        "km_totales": round(sum(o.distancia_km for o in plan), 1),
        "un_solo_viaje": next((asdict(o) for o in opciones if o.acepta_todo), None),
        "linea_base": None
        if cercana is None
        else {
            "planta_id": cercana.planta_id,
            "nombre": cercana.nombre,
            "distancia_km": cercana.distancia_km,
            "acepta_kg": cercana.acepta_kg,
        },
        "mejora_kg": round(aceptado - base, 1),
    }
