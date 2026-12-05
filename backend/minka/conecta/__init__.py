"""Minka Conecta (BIO MATCH): a qué planta conviene llevar un lote de residuo orgánico.

Para cada planta, Mezcla calcula cuántos kg del lote puede aceptar hoy sin salir de los rangos de
C/N y humedad, con su capacidad libre y los materiales que tiene para mezclar. Después se reparte
el lote de la planta más cercana a la más lejana: cada una recibe lo que puede aceptar. Como lo
que acepta una planta no depende de las otras, este orden acepta el máximo posible y recorre la
menor distancia por kg.

Línea base sin Minka: mandar todo el lote a la planta más cercana; lo que no acepta se bota.
Como Minka empieza por esa misma planta, nunca acepta menos que la línea base.
"""

from __future__ import annotations

import json
import math
from dataclasses import asdict, dataclass, field
from pathlib import Path

from minka.mezcla import MATERIALES, Disponible, Rangos, optimizar

FACTOR_RUTA = 1.3  # distancia por carretera ≈ 1,3 veces la línea recta (supuesto)
MINIMO_KG = 0.5
RANGOS_GUIA = Rangos()


@dataclass
class Planta:
    id: str
    nombre: str
    lat: float
    lon: float
    capacidad_libre_kg: float
    stock: dict[str, float] = field(default_factory=dict)
    nota: str = ""


@dataclass
class Lote:
    material: str
    kg: float
    lat: float
    lon: float
    origen: str = ""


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


def distancia_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h)) * FACTOR_RUTA


def cargar_plantas(ruta: Path) -> tuple[list[Planta], str]:
    datos = json.loads(ruta.read_text(encoding="utf-8"))
    return [Planta(**p) for p in datos["plantas"]], datos.get("nota", "")


def evaluar_planta(
    planta: Planta, lote: Lote, kg: float | None = None, rangos: Rangos = RANGOS_GUIA
) -> Opcion:
    """Cuántos kg del lote acepta la planta hoy, con qué mezcla y por qué."""
    kg = lote.kg if kg is None else kg
    disponibles = [Disponible(MATERIALES[lote.material], kg, entrante=True)]
    disponibles += [
        Disponible(MATERIALES[clave], v, entrante=False)
        for clave, v in planta.stock.items()
        if v > 0 and clave != lote.material
    ]
    r = optimizar(disponibles, planta.capacidad_libre_kg, rangos)
    acepta = r.aceptado_kg if r.aceptado_kg >= MINIMO_KG else 0.0
    todo = acepta >= kg - MINIMO_KG
    secos = sum(v for c, v in r.kg.items() if c != lote.material)
    if todo:
        explicacion = f"Acepta los {kg:,.0f} kg" + (
            f": mezcla con {secos:,.0f} kg de su material para quedar dentro de los rangos." if secos else "."
        )
    else:
        motivo = next((t for t in r.limitantes if not t.startswith("Se aceptó")), "sin capacidad libre")
        inicio = "No puede recibirlo hoy" if acepta == 0 else f"Acepta {acepta:,.0f} de {kg:,.0f} kg"
        explicacion = f"{inicio}. {motivo}"
    return Opcion(
        planta_id=planta.id,
        nombre=planta.nombre,
        distancia_km=round(distancia_km(lote.lat, lote.lon, planta.lat, planta.lon), 1),
        acepta_kg=round(acepta, 1),
        acepta_todo=todo,
        cn=r.cn,
        humedad_pct=r.humedad_pct,
        mezcla_kg={c: round(v, 1) for c, v in r.kg.items() if v > 0},
        explicacion=explicacion,
    )


def asignar(lote: Lote, plantas: list[Planta], rangos: Rangos = RANGOS_GUIA) -> dict:
    if lote.material not in MATERIALES:
        raise ValueError(f"Material desconocido: {lote.material}")
    opciones = sorted((evaluar_planta(p, lote, rangos=rangos) for p in plantas), key=lambda o: o.distancia_km)
    por_id = {p.id: p for p in plantas}
    restante, plan = lote.kg, []
    for o in opciones:
        if restante < MINIMO_KG:
            break
        parte = evaluar_planta(por_id[o.planta_id], lote, kg=restante, rangos=rangos)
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
