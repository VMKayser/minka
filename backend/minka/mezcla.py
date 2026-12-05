"""Minka Mezcla: cuánto residuo orgánico aceptar hoy y con qué mezcla.

Usa el método del Anexo 1 de la Guía para el Aprovechamiento de Residuos Sólidos
Orgánicos (MMAyA), con pesos húmedos:

    C/N de la mezcla = suma de C / suma de N
    humedad          = suma de agua / suma de peso

La guía ajusta a mano hasta caer en los rangos (C/N 20-30, humedad 40-60 %).
Aquí se resuelve como programa lineal: se maximizan los kg de residuo entrante
aceptados, respetando los rangos, el stock de cada material y la capacidad de la
planta. No usa IA: es un balance de masas exacto y auditable.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from scipy.optimize import linprog

CORNELL = "Cornell On-Farm Composting Handbook, Apéndice A, Tabla A.1"


@dataclass(frozen=True)
class Material:
    """Perfil de un material. %N en base seca y humedad en base húmeda."""

    clave: str
    nombre: str
    n_pct: float
    cn: float
    humedad_pct: float
    fuente: str = CORNELL

    @property
    def n_por_kg(self) -> float:
        """kg de nitrógeno por kg húmedo."""
        return (1 - self.humedad_pct / 100) * self.n_pct / 100

    @property
    def c_por_kg(self) -> float:
        """kg de carbono por kg húmedo."""
        return self.n_por_kg * self.cn

    @property
    def agua_por_kg(self) -> float:
        return self.humedad_pct / 100


def _m(clave: str, nombre: str, n: float, cn: float, h: float) -> Material:
    return Material(clave, nombre, n, cn, h)


# Valores típicos o promedio de la Tabla A.1. Reemplazar por mediciones locales en el piloto.
MATERIALES: dict[str, Material] = {
    m.clave: m
    for m in (
        _m("verduras", "Verduras de mercado", 2.7, 19, 87),
        _m("fruta", "Residuos de fruta", 1.4, 40, 80),
        _m("residuo_tomate", "Residuo de tomate", 4.5, 11, 62),
        _m("pasto", "Pasto cortado", 3.4, 17, 82),
        _m("cascarilla_arroz", "Cascarilla de arroz", 0.3, 121, 14),
        _m("hojas_secas", "Hojas secas", 0.9, 54, 38),
        _m("poda_arbustos", "Poda de arbustos", 1.0, 53, 15),
        _m("aserrin", "Aserrín", 0.24, 442, 39),
    )
}


@dataclass(frozen=True)
class Rangos:
    """Rangos recomendados del Anexo 1 de la guía del MMAyA."""

    cn_min: float = 20
    cn_max: float = 30
    humedad_min: float = 40
    humedad_max: float = 60


@dataclass(frozen=True)
class Disponible:
    """Un material disponible hoy. `entrante` marca el residuo que se quiere aceptar."""

    material: Material
    kg: float
    entrante: bool = False


@dataclass
class Resultado:
    kg: dict[str, float]
    aceptado_kg: float
    total_kg: float
    cn: float | None
    humedad_pct: float | None
    cumple: bool
    limitantes: list[str] = field(default_factory=list)


def propiedades(mezcla: list[tuple[Material, float]]) -> tuple[float | None, float | None]:
    """C/N y humedad (%) de una mezcla dada en kg húmedos, como la planilla del Anexo 1."""
    peso = sum(kg for _, kg in mezcla)
    if peso <= 0:
        return None, None
    n = sum(m.n_por_kg * kg for m, kg in mezcla)
    c = sum(m.c_por_kg * kg for m, kg in mezcla)
    agua = sum(m.agua_por_kg * kg for m, kg in mezcla)
    return c / n, 100 * agua / peso


def cumple_rangos(cn: float | None, humedad: float | None, r: Rangos, tol: float = 1e-6) -> bool:
    if cn is None or humedad is None:
        return False
    return (r.cn_min - tol <= cn <= r.cn_max + tol) and (
        r.humedad_min - tol <= humedad <= r.humedad_max + tol
    )


_EXPLICACION = {
    "cn_min": "Falta carbono: sumar material seco rico en carbono (cascarilla, hojas, poda).",
    "cn_max": "Falta nitrógeno: sumar material rico en N (residuo de tomate, pasto).",
    "humedad_max": "Exceso de agua: sumar material seco.",
    "humedad_min": "Mezcla demasiado seca: regar o sumar residuo húmedo.",
    "capacidad": "La planta llegó a su capacidad diaria.",
}


def _resultado(disponibles: list[Disponible], kg: np.ndarray, r: Rangos) -> Resultado:
    mezcla = [(d.material, float(x)) for d, x in zip(disponibles, kg, strict=True) if x > 1e-6]
    cn, humedad = propiedades(mezcla)
    return Resultado(
        kg={d.material.clave: round(float(x), 1) for d, x in zip(disponibles, kg, strict=True)},
        aceptado_kg=float(sum(x for d, x in zip(disponibles, kg, strict=True) if d.entrante)),
        total_kg=float(kg.sum()),
        cn=cn,
        humedad_pct=humedad,
        cumple=cumple_rangos(cn, humedad, r),
    )


def optimizar(
    disponibles: list[Disponible],
    capacidad_kg: float,
    rangos: Rangos = Rangos(),
    costo_secos: float = 1e-3,
) -> Resultado:
    """Máximos kg de residuo entrante aceptables hoy, y la mezcla que lo logra.

    `costo_secos` es una penalización pequeña para no gastar secos sin necesidad.
    """
    n = np.array([d.material.n_por_kg for d in disponibles])
    c = np.array([d.material.c_por_kg for d in disponibles])
    agua = np.array([d.material.agua_por_kg for d in disponibles])
    r = rangos

    # Todas las restricciones en forma A @ kg <= b.
    filas = {
        "cn_min": -(c - r.cn_min * n),
        "cn_max": c - r.cn_max * n,
        "humedad_max": agua - r.humedad_max / 100,
        "humedad_min": r.humedad_min / 100 - agua,
        "capacidad": np.ones(len(disponibles)),
    }
    b = [0, 0, 0, 0, capacidad_kg]
    objetivo = np.array([-1.0 if d.entrante else costo_secos for d in disponibles])
    cotas = [(0, d.kg) for d in disponibles]

    sol = linprog(objetivo, A_ub=np.vstack(list(filas.values())), b_ub=b, bounds=cotas, method="highs")
    if sol.status != 0:
        raise RuntimeError(f"El optimizador no encontró solución: {sol.message}")

    res = _resultado(disponibles, sol.x, r)
    for nombre, precio in zip(filas, sol.ineqlin.marginals, strict=True):
        if abs(precio) > 1e-9:
            res.limitantes.append(_EXPLICACION[nombre])
    for d, x, precio in zip(disponibles, sol.x, sol.upper.marginals, strict=True):
        if not d.entrante and abs(precio) > 1e-9 and x >= d.kg - 1e-6:
            res.limitantes.append(f"Se acabó el stock de {d.material.nombre.lower()}.")
    if res.aceptado_kg >= sum(d.kg for d in disponibles if d.entrante) - 1e-6:
        res.limitantes = ["Se aceptó todo el residuo entrante."]
    return res


def receta_fija(
    disponibles: list[Disponible],
    proporciones: dict[str, float],
    capacidad_kg: float,
    rangos: Rangos = Rangos(),
) -> Resultado:
    """Línea base sin optimizar: escala una receta fija hasta agotar un material o la capacidad.

    Si la receta no cumple los rangos con los materiales del día, `cumple` es False y
    lo aceptado no cuenta como aprovechamiento correcto.
    """
    stock = {d.material.clave: d.kg for d in disponibles}
    escala = capacidad_kg / sum(proporciones.values())
    for clave, p in proporciones.items():
        escala = min(escala, stock.get(clave, 0) / p)
    kg = np.array([proporciones.get(d.material.clave, 0) * escala for d in disponibles])
    return _resultado(disponibles, kg, rangos)


def escenario_demo() -> tuple[list[Disponible], float, dict[str, float]]:
    """Escenario ilustrativo: llegan 5 t de verduras del mercado a una planta de 7 t/día."""
    M = MATERIALES
    disponibles = [
        Disponible(M["verduras"], 5000, entrante=True),
        Disponible(M["cascarilla_arroz"], 2000),
        Disponible(M["hojas_secas"], 1000),
        Disponible(M["residuo_tomate"], 800),
    ]
    receta = {"verduras": 100, "cascarilla_arroz": 62, "residuo_tomate": 40}
    return disponibles, 7000, receta


def _mostrar(titulo: str, r: Resultado) -> None:
    print(f"\n{titulo}")
    print(f"  Residuo aceptado: {r.aceptado_kg:,.0f} kg | mezcla total {r.total_kg:,.0f} kg")
    if r.cn is not None:
        print(f"  C/N {r.cn:.1f} | humedad {r.humedad_pct:.1f} % | cumple rangos: {r.cumple}")
    for clave, kg in r.kg.items():
        print(f"    {clave:<18} {kg:>9,.0f} kg")
    for texto in r.limitantes:
        print(f"  - {texto}")


if __name__ == "__main__":
    disponibles, capacidad, receta = escenario_demo()
    _mostrar("Receta fija (100 : 62 : 40)", receta_fija(disponibles, receta, capacidad))
    _mostrar("Minka Mezcla (optimizada)", optimizar(disponibles, capacidad))
