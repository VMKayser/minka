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

import json
import re
import unicodedata
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

CORNELL = "Cornell On-Farm Composting Handbook, Apéndice A, Tabla A.1"
URL_CORNELL = (
    "https://ecommons.cornell.edu/server/api/core/bitstreams/e842ee1c-3814-4195-817f-cdd36bd28e37/content"
)
MMAYA = "Guía para el Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA, 2010)"
URL_MMAYA = "https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf"
LB_YD3_A_KG_M3 = 0.593276421
_CORNELL_JSON = Path(__file__).resolve().parents[2] / "data" / "processed" / "cornell_materiales.json"
_CATALOGO_CORNELL_CACHE: dict | None = None


@dataclass(frozen=True)
class Material:
    """Perfil de un material. %N en base seca, humedad en base húmeda y densidad opcional."""

    clave: str
    nombre: str
    n_pct: float
    cn: float
    humedad_pct: float
    fuente: str = CORNELL
    categoria: str = "residuo_humedo"
    densidad_kg_m3: float | None = None
    rango_cn: str | None = None
    rango_humedad: str | None = None
    nota_manejo: str = ""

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

    @property
    def seco_por_kg(self) -> float:
        return 1 - self.humedad_pct / 100


def _m(
    clave: str,
    nombre: str,
    n: float,
    cn: float,
    h: float,
    *,
    categoria: str = "residuo_humedo",
    densidad_lb_yd3: float | None = None,
    rango_cn: str | None = None,
    rango_humedad: str | None = None,
    nota_manejo: str = "",
) -> Material:
    densidad = round(densidad_lb_yd3 * LB_YD3_A_KG_M3, 1) if densidad_lb_yd3 else None
    return Material(
        clave=clave,
        nombre=nombre,
        n_pct=n,
        cn=cn,
        humedad_pct=h,
        fuente=CORNELL,
        categoria=categoria,
        densidad_kg_m3=densidad,
        rango_cn=rango_cn,
        rango_humedad=rango_humedad,
        nota_manejo=nota_manejo,
    )


# Valores típicos o promedio de la Tabla A.1. Reemplazar por mediciones locales en el piloto.
MATERIALES: dict[str, Material] = {
    m.clave: m
    for m in (
        _m(
            "verduras",
            "Verduras de mercado",
            2.7,
            19,
            87,
            categoria="residuo_humedo",
            densidad_lb_yd3=1585,
            nota_manejo="Alta humedad: mezclar con estructurante seco el mismo día de recepción.",
        ),
        _m(
            "fruta",
            "Frutas y cáscaras (cítricos / naranja)",
            1.4,
            40,
            80,
            categoria="residuo_humedo",
            rango_cn="20-49",
            rango_humedad="62-88%",
            nota_manejo=(
                "Perfil Cornell Fruit wastes: C/N más alto que verduras; si lleva mucha cáscara de naranja "
                "o cítricos, dosificar junto a hojas secas/poda y fuente rica en N para evitar acidez."
            ),
        ),
        _m(
            "residuo_tomate",
            "Tomate y resto hortícola",
            4.5,
            11,
            62,
            categoria="rico_nitrogeno",
            nota_manejo="Rico en nitrógeno; aporta N cuando se usan frutas o estructurantes altos en C.",
        ),
        _m(
            "pasto",
            "Pasto cortado",
            3.4,
            17,
            82,
            categoria="rico_nitrogeno",
            rango_cn="9-25",
            nota_manejo="Se compacta rápido si va solo; intercalar con poda o cascarilla (MMAyA, p. 19).",
        ),
        _m(
            "poda_verde",
            "Flores y poda verde",
            3.1,
            16,
            70,
            categoria="rico_nitrogeno",
            densidad_lb_yd3=1296,
            nota_manejo="Perfil Cornell Tree trimmings. Triturar tallos gruesos a 10-50 mm (MMAyA, p. 19).",
        ),
        _m(
            "cascarilla_arroz",
            "Cascarilla de arroz",
            0.3,
            121,
            14,
            categoria="estructurante_seco",
            densidad_lb_yd3=202,
            rango_cn="113-1120",
            rango_humedad="7-12%",
            nota_manejo="Seco local abundante en Santa Cruz; alta porosidad y lenta degradación de sílice.",
        ),
        _m(
            "hojas_secas",
            "Hojas secas",
            0.9,
            54,
            38,
            categoria="estructurante_seco",
            rango_cn="40-80",
            nota_manejo="Aporta carbono moderado y estructura; evitar compactación húmeda.",
        ),
        _m(
            "poda_arbustos",
            "Poda de arbustos",
            1.0,
            53,
            15,
            categoria="estructurante_seco",
            densidad_lb_yd3=429,
            nota_manejo="Estructurante clave para aireación; chipear/triturar entre 10 y 50 mm.",
        ),
        _m(
            "paja",
            "Paja seca",
            0.7,
            80,
            12,
            categoria="estructurante_seco",
            rango_cn="48-150",
            rango_humedad="4-27%",
            nota_manejo="Estructurante liviano; favorece intercambio gaseoso en la pila.",
        ),
        _m(
            "aserrin",
            "Aserrín (madera no tratada)",
            0.24,
            442,
            39,
            categoria="estructurante_seco",
            densidad_lb_yd3=410,
            rango_cn="200-750",
            rango_humedad="19-65%",
            nota_manejo=(
                "Carbono muy alto y partícula fina (<3 mm): dosificar con moderación para no compactar."
            ),
        ),
        _m(
            "carton",
            "Cartón corrugado sin tintas",
            0.10,
            563,
            8,
            categoria="estructurante_seco",
            densidad_lb_yd3=259,
            nota_manejo="Trocear en piezas de 20-50 mm; útil para absorber exceso de agua.",
        ),
        _m(
            "estiercol_bovino",
            "Bosta / estiércol de vaca (bovino)",
            2.4,
            19,
            81,
            categoria="estiercol",
            densidad_lb_yd3=1458,
            rango_cn="11-30",
            rango_humedad="67-87%",
            nota_manejo="Requiere control sanitario y fase termófila verificada antes de uso agrícola.",
        ),
        _m(
            "estiercol_equino",
            "Bosta / estiércol de caballo (equino)",
            1.6,
            30,
            72,
            categoria="estiercol",
            densidad_lb_yd3=1379,
            rango_cn="22-50",
            rango_humedad="59-79%",
            nota_manejo=(
                "Perfil Cornell Horse - general: C/N 30 equilibrado; aporta fibra y aireación, "
                "madurar con fase termófila ≥55 °C."
            ),
        ),
        _m(
            "gallinaza",
            "Estiércol / cama de ave (gallinaza)",
            2.7,
            14,
            37,
            categoria="estiercol",
            densidad_lb_yd3=864,
            rango_cn="12-15",
            rango_humedad="22-46%",
            nota_manejo=(
                "Perfil Cornell Broiler litter: muy concentrado en N; usar en proporción moderada "
                "para evitar picos de amoníaco."
            ),
        ),
        Material(
            clave="tierra_cobertura",
            nombre="Tierra negra / cobertura mineral (inóculo)",
            n_pct=0.0,
            cn=0.0,
            humedad_pct=12.0,
            fuente=MMAYA,
            categoria="cobertura_mineral",
            nota_manejo=(
                "No aporta C/N orgánico en Cornell Tabla A.1; según MMAyA (pp. 21, 35, 37-38) se usa "
                "solo como capa fina / inóculo (≤3 % en pila activa para no enfriar la fase termófila; "
                "el excedente se mezcla 1:1 tras madurar)."
            ),
        ),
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


def fmt_es(valor: float, decimales: int = 0) -> str:
    """Número como se lee en Bolivia: punto de miles y coma decimal (1.234,5)."""
    return f"{valor:,.{decimales}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def _lim(valor: float) -> str:
    """Límite de un rango: sin decimales si es entero (20), con uno si no (22,5)."""
    return fmt_es(valor, 0 if float(valor).is_integer() else 1)


_EXPLICACION = {
    "cn_min": "Falta carbono: sumar material seco rico en carbono (cascarilla, hojas, poda).",
    "cn_max": "Falta nitrógeno: sumar material rico en N (residuo de tomate, pasto).",
    "humedad_max": "Exceso de agua: sumar material seco.",
    "humedad_min": "Mezcla demasiado seca: regar o sumar residuo húmedo.",
    "capacidad": "La planta llegó a su capacidad diaria.",
}

_EXPLICACION_CAPACIDAD = {
    "cn_min": "Tope operativo por C/N mínimo: para sumar más material rico en N hace falta carbono seco.",
    "cn_max": (
        "Tope operativo por C/N máximo: para procesar más carbono/húmedos "
        "haría falta un aporte rico en N (tomate, pasto)."
    ),
    "humedad_max": (
        "Tope operativo por humedad máxima segura: para recibir más residuo húmedo "
        "habría que sumar material seco."
    ),
    "humedad_min": (
        "Tope operativo por humedad mínima: para sumar más material seco haría falta residuo húmedo o riego."
    ),
    "capacidad": "La planta llegó a su capacidad diaria configurada.",
}


def _cargar_cornell_json() -> dict:
    global _CATALOGO_CORNELL_CACHE
    if _CATALOGO_CORNELL_CACHE is None:
        if _CORNELL_JSON.exists():
            _CATALOGO_CORNELL_CACHE = json.loads(_CORNELL_JSON.read_text(encoding="utf-8"))
        else:
            _CATALOGO_CORNELL_CACHE = {"fuente": CORNELL, "url": URL_CORNELL, "materiales": []}
    return _CATALOGO_CORNELL_CACHE


def _norm_busqueda(texto: str) -> str:
    s = unicodedata.normalize("NFD", (texto or "").strip().lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", s)).strip()


_STOPWORDS_MAT = {
    "de",
    "del",
    "la",
    "el",
    "los",
    "las",
    "y",
    "e",
    "o",
    "en",
    "con",
    "sin",
    "para",
    "por",
    "un",
    "una",
    "unos",
    "unas",
    "residuo",
    "residuos",
    "desecho",
    "desechos",
    "resto",
    "restos",
    "material",
    "materiales",
    "waste",
    "wastes",
    "basura",
    "organico",
    "organica",
}
_GENERICOS_MAT = {
    "cascara",
    "cascaras",
    "cascarilla",
    "estiercol",
    "hoja",
    "hojas",
    "paja",
    "bagazo",
    "pulpa",
    "torta",
    "harina",
    "polvo",
    "lodo",
    "lodos",
}


def _tokens_signif(texto_norm: str) -> list[str]:
    out = []
    for t in texto_norm.split():
        if len(t) < 2 or t in _STOPWORDS_MAT:
            continue
        if len(t) > 4 and t.endswith("s") and not t.endswith(("is", "us", "ss")):
            t = t[:-1]
        out.append(t)
    return out


def buscar_material_referencia(consulta: str) -> dict:
    """Busca un material por nombre en la Tabla A.1 de Cornell sin inventar datos faltantes."""
    datos = _cargar_cornell_json()
    q = _norm_busqueda(consulta)
    fuente = datos.get("fuente", CORNELL)
    url = datos.get("url", URL_CORNELL)
    if not q:
        return {
            "encontrado": False,
            "completo": False,
            "consulta": consulta,
            "material": None,
            "faltantes": [],
            "fuente": fuente,
            "url": url,
            "mensaje": "Escribe el nombre del material para buscarlo en Cornell Tabla A.1.",
        }

    mejor_item = None
    mejor_score = 0.0
    toks_q_all = _tokens_signif(q)
    set_q = set(toks_q_all)
    if set_q:
        for item in datos.get("materiales", []):
            candidatos = [
                item.get("nombre_es", ""),
                item.get("nombre_cornell", ""),
                *(item.get("aliases") or []),
            ]
            score = 0.0
            for cand in candidatos:
                cn = _norm_busqueda(cand)
                if not cn:
                    continue
                if cn == q:
                    score = max(score, 1.0)
                    continue
                toks_c = set(_tokens_signif(cn))
                if not toks_c:
                    continue
                comunes = set_q & toks_c
                comunes_spec = comunes - _GENERICOS_MAT
                if comunes_spec:
                    if toks_c <= set_q:
                        score = max(score, 0.92)
                    jaccard = len(comunes) / len(set_q | toks_c)
                    score = max(score, 0.56 + 0.40 * jaccard)
                if len(toks_q_all) == 1 and toks_q_all[0] not in _GENERICOS_MAT and len(q) >= 4:
                    if q in cn:
                        score = max(score, 0.86)
                    ratio = SequenceMatcher(None, q, cn).ratio()
                    if ratio >= 0.82:
                        score = max(score, ratio)
                elif comunes_spec:
                    ratio = SequenceMatcher(None, q, cn).ratio()
                    if ratio >= 0.82:
                        score = max(score, ratio)
            if score > mejor_score:
                mejor_score = score
                mejor_item = item

    if mejor_item is None or mejor_score < 0.72:
        return {
            "encontrado": False,
            "completo": False,
            "consulta": consulta.strip(),
            "material": None,
            "faltantes": ["n_pct", "cn", "humedad_pct"],
            "fuente": fuente,
            "url": url,
            "mensaje": (
                f"No hay datos publicados para «{consulta.strip()}» en Cornell Tabla A.1 ni en la "
                "Guía MMAyA. Minka no inventa propiedades: puedes ingresar %N, C/N y % humedad "
                "manualmente si los conoces."
            ),
        }

    faltantes = []
    if mejor_item.get("n_pct") is None:
        faltantes.append("n_pct")
    if mejor_item.get("cn") is None:
        faltantes.append("cn")
    if mejor_item.get("humedad_pct") is None:
        faltantes.append("humedad_pct")
    completo = len(faltantes) == 0

    nombres_falt = {"n_pct": "% N", "cn": "C/N", "humedad_pct": "% humedad"}
    if completo:
        msg = (
            f"Referencia encontrada en Cornell Tabla A.1 ({mejor_item['nombre_cornell']}): "
            f"%N {mejor_item['n_pct']} · C/N {mejor_item['cn']} · Humedad {mejor_item['humedad_pct']} %."
        )
    else:
        lista_f = ", ".join(nombres_falt[f] for f in faltantes)
        msg = (
            f"Encontrado en Cornell Tabla A.1 ({mejor_item['nombre_cornell']}), pero la tabla original omite "
            f"{lista_f} ('-'/'--'). Minka no inventa valores: ingrésalo manualmente para usar este material."
        )

    return {
        "encontrado": True,
        "completo": completo,
        "consulta": consulta.strip(),
        "material": mejor_item,
        "faltantes": faltantes,
        "fuente": fuente,
        "url": url,
        "mensaje": msg,
    }


def _reemplazar_limitantes_seguros(
    res: Resultado, filas: dict[str, np.ndarray], marginals, disponibles: list[Disponible], sol_x
) -> None:
    if not res.cumple:
        return
    notas: list[str] = []
    for nombre, precio in zip(filas, marginals, strict=True):
        if abs(precio) > 1e-9:
            notas.append(_EXPLICACION_CAPACIDAD[nombre])
    for d, x, precio in zip(disponibles, sol_x, strict=True):
        _ = x
        if not d.entrante and abs(precio) > 1e-9:
            notas.append(f"Se aprovechó todo el inventario de {d.material.nombre.lower()}.")
    res.limitantes = list(dict.fromkeys(notas)) or res.limitantes


def optimizar_segura(
    disponibles: list[Disponible],
    capacidad_kg: float,
    rangos: Rangos = Rangos(),
    costo_secos: float = 1e-4,
    receta_base: dict[str, float] | None = None,
) -> Resultado:
    """Optimiza manteniendo margen preventivo anti-anaeróbico cuando sigue superando la línea base."""
    opt_exacta = optimizar(disponibles, capacidad_kg, rangos, costo_secos=1e-3)
    if not opt_exacta.cumple:
        return opt_exacta

    base_aceptado = 0.0
    if (
        receta_base
        and all(receta_base.get(k, 0) > 0 for k in receta_base)
        and all(k in {d.material.clave for d in disponibles} for k in receta_base)
    ):
        base_fija = receta_fija(disponibles, receta_base, capacidad_kg, rangos)
        if base_fija.cumple:
            base_aceptado = base_fija.aceptado_kg

    # Si el rango admite margen operativo seguro, evitar quedar al filo exacto de humedad/CN
    if (rangos.humedad_max - rangos.humedad_min >= 8.0) and (rangos.cn_max - rangos.cn_min >= 4.0):
        r_seg = Rangos(
            cn_min=min(rangos.cn_min + 0.5, rangos.cn_max - 1.0),
            cn_max=max(rangos.cn_min + 1.0, rangos.cn_max - 0.5),
            humedad_min=min(rangos.humedad_min + 2.0, rangos.humedad_max - 2.0),
            humedad_max=max(rangos.humedad_min + 2.0, rangos.humedad_max - 1.0),
        )
        try:
            opt_seg = optimizar(disponibles, capacidad_kg, r_seg, costo_secos=costo_secos)
            if opt_seg.cumple and opt_seg.aceptado_kg > 0:
                supera_base = base_aceptado <= 0 or opt_seg.aceptado_kg >= base_aceptado + 1e-3
                retiene_suficiente = opt_seg.aceptado_kg >= 0.80 * opt_exacta.aceptado_kg
                if supera_base and retiene_suficiente:
                    opt_seg.limitantes = [
                        (
                            f"Margen operativo preventivo del equipo (humedad ≤{_lim(r_seg.humedad_max)} % "
                            f"y C/N ≤{_lim(r_seg.cn_max)}) para reducir el riesgo de falta de aire."
                        )
                    ]
                    return opt_seg
        except RuntimeError:
            pass

    entrante_kg = sum(d.kg for d in disponibles if d.entrante)
    if entrante_kg > 1e-6 and opt_exacta.aceptado_kg >= entrante_kg - 1e-6:
        opt_exacta.limitantes = ["Se aceptó todo el residuo entrante dentro de rangos seguros."]
    return opt_exacta


def _resultado(disponibles: list[Disponible], kg: np.ndarray, r: Rangos) -> Resultado:
    mezcla = [(d.material, float(x)) for d, x in zip(disponibles, kg, strict=True) if x > 1e-6]
    cn, humedad = propiedades(mezcla)
    por_clave: dict[str, float] = {}
    for d, x in zip(disponibles, kg, strict=True):
        por_clave[d.material.clave] = por_clave.get(d.material.clave, 0.0) + float(x)
    return Resultado(
        # + 0.0 evita "-0.0" en la respuesta cuando el optimizador devuelve un cero negativo
        kg={clave: round(v, 1) + 0.0 for clave, v in por_clave.items()},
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
    entrante_kg = sum(d.kg for d in disponibles if d.entrante)
    if entrante_kg <= 1e-6:
        res.limitantes = [
            "Ningún material está marcado como entrante: marca el residuo que quieres aceptar hoy."
        ]
    elif res.aceptado_kg >= entrante_kg - 1e-6:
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
    stock: dict[str, float] = {}
    for d in disponibles:
        stock[d.material.clave] = stock.get(d.material.clave, 0.0) + d.kg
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


def perfil_bioquimico_material(mat: Material) -> dict:
    """Describe función física y grupos bioquímicos cualitativos (sin inventar cinéticas individuales)."""
    nom = (mat.nombre or "").lower()
    if mat.categoria == "cobertura_mineral":
        return {
            "funcion": "Cobertura mineral e inóculo microbiano superficial (MMAyA pp. 21, 35, 37).",
            "compuestos_dominantes": ["minerales_arcilla", "humus_residual"],
            "clase_degradacion_conceptual": "mineral_inerte",
            "nota": "Aporta peso térmico y microorganismos nativos; dosis alta compacta y enfría la pila.",
        }
    if mat.clave in ("cascarilla_arroz", "poda_arbustos", "aserrin", "carton", "paja"):
        comp = (
            ["celulosa", "hemicelulosa", "lignina", "silice"]
            if mat.clave == "cascarilla_arroz"
            else ["celulosa", "hemicelulosa", "lignina"]
        )
        return {
            "funcion": "Estructurante carbonado: aporta porosidad para el ingreso de O₂ y absorbe humedad.",
            "compuestos_dominantes": comp,
            "clase_degradacion_conceptual": "lignocelulosa_lenta",
            "nota": (
                "La lignocelulosa (celulosa, hemicelulosa y lignina) suele degradarse más lento "
                "que los azúcares simples; sostiene la estructura porosa durante el proceso."
            ),
        }
    if mat.clave == "hojas_secas":
        return {
            "funcion": "Carbono estructurante intermedio para equilibrar humedad y C/N.",
            "compuestos_dominantes": ["celulosa", "hemicelulosa", "cuticulas", "lignina_moderada"],
            "clase_degradacion_conceptual": "celulosa_intermedia",
            "nota": (
                "Hojas secas con C/N intermedio (Cornell ~54); su lignocelulosa se fragmenta gradualmente."
            ),
        }
    if mat.categoria == "estiercol":
        return {
            "funcion": "Fuente nitrogenada y aporte de microbiota activa (requiere higienización ≥55 °C).",
            "compuestos_dominantes": ["proteinas", "compuestos_nitrogenados", "carbohidratos", "fibra"],
            "clase_degradacion_conceptual": "nitrogenado_activo",
            "nota": "Compuestos nitrogenados participan en mineralización/amonificación (MMAyA pp. 19, 22).",
        }
    if "fruta" in nom or "naranja" in nom or mat.clave == "fruta":
        return {
            "funcion": (
                "Residuo húmedo rico en carbohidratos simples; aportar estructurante para evitar acidez."
            ),
            "compuestos_dominantes": ["azucares_simples", "carbohidratos", "pectinas", "agua_libre"],
            "clase_degradacion_conceptual": "azucares_y_pectinas_rapido",
            "nota": "Azúcares y carbohidratos solubles asimilables rápidamente en etapa inicial aeróbica.",
        }
    if mat.categoria == "rico_nitrogeno":
        return {
            "funcion": "Aporte rico en nitrógeno orgánico y agua celular para sostener síntesis microbiana.",
            "compuestos_dominantes": ["proteinas", "azucares_simples", "carbohidratos", "agua_celular"],
            "clase_degradacion_conceptual": "facil_degradacion_rico_n",
            "nota": (
                "Proteínas y carbohidratos solubles de rápida colonización inicial; en exceso (C/N < 20) "
                "aumentan riesgo de volatilización de NH₃ (MMAyA p. 19)."
            ),
        }
    return {
        "funcion": "Residuo orgánico húmedo rico en carbohidratos fácilmente fermentables.",
        "compuestos_dominantes": ["azucares_simples", "carbohidratos", "celulosa_blanda", "lipidos_menores"],
        "clase_degradacion_conceptual": "tejidos_blandos_rapido",
        "nota": "Tejidos vegetales tiernos con alta humedad libre; pierden estructura rápido al inicio.",
    }


def resumen_mezcla(
    kg_por_material: dict[str, float],
    rangos: Rangos = Rangos(),
    *,
    catalogo: dict[str, Material] | None = None,
) -> dict:
    """Calcula balance fisicoquímico completo, porcentajes y alertas de una mezcla dada."""
    cat = catalogo if catalogo is not None else MATERIALES
    pares = [(cat[k], float(v)) for k, v in kg_por_material.items() if float(v) > 1e-6 and k in cat]
    total_kg = sum(v for _, v in pares)
    if total_kg <= 0:
        return {
            "kg": dict(kg_por_material),
            "porcentajes": {k: 0.0 for k in kg_por_material},
            "total_kg": 0.0,
            "materia_seca_kg": 0.0,
            "agua_kg": 0.0,
            "carbono_kg": 0.0,
            "nitrogeno_kg": 0.0,
            "cn": None,
            "humedad_pct": None,
            "fraccion_estructurante_pct": 0.0,
            "densidad_estimada_kg_m3": None,
            "volumen_estimado_m3": None,
            "cumple": False,
            "estado": "vacia",
            "alertas": ["Agrega al menos un material mayor que cero para evaluar la mezcla."],
        }

    agua_kg = sum(m.agua_por_kg * v for m, v in pares)
    seco_kg = sum(m.seco_por_kg * v for m, v in pares)
    c_kg = sum(m.c_por_kg * v for m, v in pares)
    n_kg = sum(m.n_por_kg * v for m, v in pares)
    cn = (c_kg / n_kg) if n_kg > 0 else None
    humedad_pct = 100.0 * agua_kg / total_kg
    estructurante_kg = sum(v for m, v in pares if m.categoria == "estructurante_seco")
    frac_est_pct = 100.0 * estructurante_kg / total_kg

    volumen_conocido = 0.0
    peso_con_densidad = 0.0
    for m, v in pares:
        if m.densidad_kg_m3 and m.densidad_kg_m3 > 0:
            volumen_conocido += v / m.densidad_kg_m3
            peso_con_densidad += v
    if peso_con_densidad >= 0.999 * total_kg and volumen_conocido > 0:
        densidad_est = round(total_kg / volumen_conocido, 1)
        volumen_est = round(volumen_conocido, 2)
    else:
        densidad_est = None
        volumen_est = None

    alertas: list[str] = []
    if cn is not None and cn < rangos.cn_min - 1e-6:
        alertas.append(
            f"C/N bajo ({fmt_es(cn, 1)} < {_lim(rangos.cn_min)}): exceso de nitrógeno; riesgo de amoníaco."
        )
    if cn is not None and cn > rangos.cn_max + 1e-6:
        alertas.append(
            f"C/N alto ({fmt_es(cn, 1)} > {_lim(rangos.cn_max)}): falta nitrógeno; descomposición más lenta."
        )
    if humedad_pct > rangos.humedad_max + 1e-6:
        alertas.append(
            f"Exceso de humedad ({fmt_es(humedad_pct, 1)} % > {_lim(rangos.humedad_max)} %): "
            "riesgo anaeróbico."
        )
    if humedad_pct < rangos.humedad_min - 1e-6:
        alertas.append(
            f"Mezcla seca ({fmt_es(humedad_pct, 1)} % < {_lim(rangos.humedad_min)} %): actividad lenta."
        )
    if frac_est_pct < 15.0:
        alertas.append(
            f"Bajo estructurante seco ({fmt_es(frac_est_pct, 1)} %): riesgo de compactación y bajo O₂."
        )
    if any(m.categoria == "estiercol" for m, _ in pares):
        alertas.append(
            "Incluye estiércol: asegurar fase termófila (≥55 °C) y control sanitario previo al uso."
        )
    tierra_kg = sum(v for m, v in pares if m.clave == "tierra_cobertura")
    if total_kg > 0 and tierra_kg / total_kg > 0.10:
        alertas.append(
            "Exceso de tierra mineral (>10 %): puede compactar y enfriar la pila (MMAyA pp. 35, 37)."
        )

    cumple = cumple_rangos(cn, humedad_pct, rangos)
    if cumple and frac_est_pct >= 15.0:
        estado = "optima"
    elif cumple:
        estado = "aceptable_baja_estructura"
    elif humedad_pct > rangos.humedad_max + 1e-6:
        estado = "riesgo_humedad_anaerobica"
    elif humedad_pct < rangos.humedad_min - 1e-6:
        estado = "riesgo_sequedad"
    else:
        estado = "desequilibrio_cn"

    return {
        "kg": {k: round(float(v), 1) for k, v in kg_por_material.items()},
        "porcentajes": {k: round(100.0 * float(v) / total_kg, 1) for k, v in kg_por_material.items()},
        "total_kg": round(total_kg, 1),
        "materia_seca_kg": round(seco_kg, 2),
        "agua_kg": round(agua_kg, 2),
        "carbono_kg": round(c_kg, 2),
        "nitrogeno_kg": round(n_kg, 2),
        "cn": round(cn, 2) if cn is not None else None,
        "humedad_pct": round(humedad_pct, 2),
        "fraccion_estructurante_pct": round(frac_est_pct, 1),
        "densidad_estimada_kg_m3": densidad_est,
        "volumen_estimado_m3": volumen_est,
        "cumple": cumple,
        "estado": estado,
        "alertas": alertas,
    }


PERFILES_OBJETIVO: dict[str, dict] = {
    "general": {
        "titulo": "Mezcla general de mercado y poda",
        "entrantes": ["verduras", "fruta"],
        "complementos": ["cascarilla_arroz", "hojas_secas", "residuo_tomate", "poda_arbustos"],
        "por_que_juntos": (
            "Las verduras frescas (87 % humedad, C/N 19) y frutas (80 % humedad, C/N 40) aportan humedad "
            "y carbono de rápida degradación, pero colapsarían en anaerobiosis solas. Al combinarlas con "
            "cascarilla de arroz (14 % humedad, C/N 121), hojas secas (C/N 54) y residuo de tomate (4,5 % N) "
            "se logra humedad 50-58 %, porosidad de aireación y relación C/N equilibrada (24-28)."
        ),
        "notas_especificas": (
            "Retirar plásticos y etiquetas al ingreso; picar piezas grandes entre 10 y 50 mm (MMAyA, p. 19)."
        ),
    },
    "verduras": {
        "titulo": "Especial para restos de verduras",
        "entrantes": ["verduras"],
        "complementos": ["cascarilla_arroz", "hojas_secas", "residuo_tomate", "poda_arbustos"],
        "por_que_juntos": (
            "Las verduras de mercado tienen 87 % de agua y C/N 19. Necesitan abundante material "
            "seco estructurante (cascarilla de arroz + hojas secas/poda) para absorber exceso de "
            "agua sin disparar el C/N por encima de 30, usando un aporte menor de N si hace falta."
        ),
        "notas_especificas": (
            "Si solo se usa cascarilla de arroz para bajar a 60 % de humedad, el C/N sube a ~50; por eso "
            "es clave equilibrar con hojas secas (C/N 54) o un refuerzo nitrogenado."
        ),
    },
    "fruta": {
        "titulo": "Especial para restos de frutas",
        "entrantes": ["fruta"],
        "complementos": ["residuo_tomate", "pasto", "cascarilla_arroz", "poda_arbustos", "hojas_secas"],
        "por_que_juntos": (
            "A diferencia de las verduras (C/N 19), los residuos de fruta tienen un C/N promedio de 40 "
            "con 80 % de humedad. Si se mezclan solo con paja o cascarilla, el C/N sube demasiado y el "
            "proceso se ralentiza. Por eso la fruta va mejor junto a un aportador húmedo rico en N "
            "(residuo de tomate o pasto verde) y un estructurante seco liviano (cascarilla/poda)."
        ),
        "notas_especificas": (
            "Con cítricos abundantes, vigilar pH inicial (puede bajar de 5,5) y airear con volteos "
            "tempranos para evitar fermentación ácida."
        ),
    },
    "flores": {
        "titulo": "Especial para flores y poda floral/verde",
        "entrantes": ["poda_verde"],
        "complementos": ["poda_arbustos", "hojas_secas", "cascarilla_arroz", "aserrin"],
        "por_que_juntos": (
            "Los restos florales y poda verde (perfil Cornell Tree trimmings: 70 % humedad, C/N 16) "
            "son ricos en nitrógeno y más densos. Van mejor junto a poda de arbustos triturada (C/N 53) "
            "y hojas secas o cascarilla para subir el C/N a 24-28 y evitar compactación de pétalos."
        ),
        "notas_especificas": (
            "Retirar alambres, espumas florales o cintas sintéticas; triturar tallos a 10–50 mm "
            "(MMAyA, p. 19)."
        ),
    },
    "pasto": {
        "titulo": "Especial para pasto y áreas verdes",
        "entrantes": ["pasto"],
        "complementos": ["poda_arbustos", "hojas_secas", "paja", "cascarilla_arroz", "residuo_tomate"],
        "por_que_juntos": (
            "El pasto cortado (82 % humedad, C/N 17) tiende a apelmazarse en láminas impermeables y "
            "al deshidratarlo solo con secos sube el C/N por encima de 30. Requiere estructurantes rígidos "
            "(poda de arbustos, paja o cascarilla) junto a hojas secas y un aporte de N menos húmedo "
            "(como residuo de tomate) para mantener C/N 22–28 y buena aireación."
        ),
        "notas_especificas": (
            "Alternar capas delgadas de pasto con capas secas o mezclar homogéneamente el mismo día."
        ),
    },
}


def _pasos_y_control(
    tipo: str,
    resumen: dict,
    nota_especifica: str,
    *,
    catalogo: dict[str, Material] | None = None,
) -> tuple[list[str], list[dict]]:
    """Genera paso a paso de armado y plan de control operativo basado en MMAyA pp. 19-22, 38."""
    cat = catalogo if catalogo is not None else MATERIALES
    kg = resumen["kg"]
    pcts = resumen["porcentajes"]
    detalle_ingredientes = ", ".join(
        f"{cat[k].nombre}: {fmt_es(v)} kg ({fmt_es(pcts[k], 1)} %)"
        for k, v in kg.items()
        if v > 0 and k in cat
    )
    hum_txt = f"{fmt_es(resumen['humedad_pct'], 1)} %" if resumen["humedad_pct"] is not None else "—"
    cn_txt = fmt_es(resumen["cn"], 1) if resumen["cn"] is not None else "—"
    pasos = [
        (
            "Recepción y triaje (MMAyA, p. 20): extender el residuo entrante en playa de descarga y "
            "retirar plásticos, vidrios, metales o impropios antes de pesar."
        ),
        (
            f"Homogeneización de tamaño (MMAyA, p. 19): picar o chipear los materiales gruesos "
            f"(10 a 50 mm) para favorecer el aireado sin pulverizar (<3 mm). {nota_especifica}"
        ),
        (
            f"Armado de la pila según fórmula optimizada ({detalle_ingredientes or 'sin mezcla válida'}): "
            "alternar capas húmedas con estructurante seco o mezclar con pala hasta lograr textura uniforme."
        ),
        (
            "Verificación inicial de campo (MMAyA, p. 20): comprobar prueba de puño (sin escurrimiento "
            f"de agua libre; humedad objetivo calculada {hum_txt}, C/N {cn_txt})."
        ),
        (
            "Monitoreo y volteos (MMAyA, pp. 20, 38): medir temperatura del núcleo diariamente, "
            "voltear al superar 60-65 °C o si falta oxígeno, y proteger de lluvias intensas."
        ),
    ]
    plan_control = [
        {
            "etapa": "Día 0 · Armado",
            "frecuencia": "Al conformar el lote",
            "variables": f"Humedad ({hum_txt}), C/N ({cn_txt}), retiro de impropios",
            "criterio_ok": "Prueba de puño húmeda sin gotear; altura inicial 1,2–1,5 m",
            "alerta_si": "Escurre agua libre o hay restos frescos descubiertos en superficie",
        },
        {
            "etapa": "Días 1–3 · Fase mesófila",
            "frecuencia": "Cada 24 h",
            "variables": "Temperatura núcleo (25→45 °C), olor superficial, presencia de moscas",
            "criterio_ok": "Ascenso sostenido de temperatura sin olor ácido ni putrefacción",
            "alerta_si": "No supera 35 °C o desprende olor fétido/amoníaco -> consultar Bio Doctor",
        },
        {
            "etapa": "Días 4–28 · Fase termófila",
            "frecuencia": "Cada 24–48 h (volteo cada 4–7 días)",
            "variables": "Temperatura (45–65 °C), humedad (40–60 %), aireación",
            "criterio_ok": "Mantiene 50–62 °C varios días para higienización sin secarse <40 %",
            "alerta_si": "Sube >65 °C (voltear/airear) o cae humedad <35 % (regar homogéneo)",
        },
        {
            "etapa": "Días 29–56 · Enfriamiento y maduración",
            "frecuencia": "2 veces por semana",
            "variables": "Estabilidad térmica tras volteo, pH (7–8), olor a tierra húmeda",
            "criterio_ok": "Temperatura estable cercana al ambiente y color oscuro (MMAyA, pp. 21-22)",
            "alerta_si": "Vuelve a calentar fuerte al voltear o humedad >35 % antes de embolsar",
        },
    ]
    return pasos, plan_control


USOS_CULTIVO: dict[str, dict] = {
    "verduras": {
        "clave": "verduras",
        "titulo": "Verduras y hortalizas (tomate, pimentón, lechuga)",
        "rangos_objetivo": Rangos(cn_min=23, cn_max=27, humedad_min=48, humedad_max=60),
        "max_estiercol_frac": 0.35,
        "preferencias": {
            "residuo_tomate": 1.04,
            "verduras": 1.04,
            "hojas_secas": 1.03,
            "poda_arbustos": 1.02,
        },
        "si_cambia_por_planta": (
            "Para hortalizas, el equipo propone arrancar con C/N 23–27 y humedad 48–60 % a partir de "
            "la guía MMAyA (pp. 19–20). El objetivo operativo de la fase caliente es ≥55 °C. "
            "Un C/N final <20 es un indicador de madurez (MMAyA, p. 22)."
        ),
        "dosis_referencia": (
            "MMAyA (p. 53) indica 17,0 t/ha (1,7 kg/m²) para tomate y pimentón 6 semanas antes del "
            "trasplante, y la misma dosis anual en superficie para hortalizas. Para huertos indica "
            "1–3 kg/m² (p. 38)."
        ),
        "notas_especificas": (
            "Verificar estabilidad térmica y ausencia de olor a amoníaco antes de trasplantar; "
            "si lleva estiércol, completar maduración mínima (MMAyA pp. 20-21, 53)."
        ),
    },
    "flores": {
        "clave": "flores",
        "titulo": "Flores y jardín ornamental (macetas y viveros)",
        "rangos_objetivo": Rangos(cn_min=25, cn_max=30, humedad_min=45, humedad_max=60),
        "max_estiercol_frac": 0.20,
        "preferencias": {"poda_verde": 1.05, "hojas_secas": 1.05, "poda_arbustos": 1.04, "gallinaza": 0.85},
        "si_cambia_por_planta": (
            "Para macetas y viveros, el equipo prioriza hojas y poda para limitar el aporte de estiércol. "
            "Propone ≤20 % de estiércol fresco, C/N inicial 25–30 y humedad 45–60 % a partir de las "
            "pautas generales de MMAyA (pp. 19–20)."
        ),
        "dosis_referencia": (
            "Guía MMAyA Cuadro 6 (p. 38): 1–2 kg/m² en jardines o capa de 2 cm en macetas (35 % vol. en "
            "almácigos, p. 53). Referencia ornamental general, no prescripción de floricultura."
        ),
        "notas_especificas": (
            "Tamizar al finalizar la maduración (MMAyA p. 20) y evitar compost inmaduro o salino en macetas."
        ),
    },
    "frutas": {
        "clave": "frutas",
        "titulo": "Frutas y árboles frutales (cítricos, mango, etc.)",
        "rangos_objetivo": Rangos(cn_min=25, cn_max=30, humedad_min=45, humedad_max=60),
        "max_estiercol_frac": 0.35,
        "preferencias": {"fruta": 1.04, "poda_arbustos": 1.04, "hojas_secas": 1.03, "estiercol_equino": 1.02},
        "si_cambia_por_planta": (
            "Para frutales, el equipo propone combinar poda, hojas secas y cáscaras. El C/N inicial "
            "25–30 y la humedad 45–60 % son criterios del equipo a partir de MMAyA (pp. 19–20)."
        ),
        "dosis_referencia": (
            "Guía MMAyA (p. 53 y Cuadro 6 p. 38): 20,0 t/ha en frutos agrios/cítricos (+8 kg/árbol si es "
            "plantación nueva; mezcla 1:1 con tierra al plantar) o capa de 2 cm tras cosecha; "
            "13,0 t/ha en frutos de semilla grande cada 2 años."
        ),
        "notas_especificas": (
            "Si tu pila incluye mucha cáscara de cítricos, asegurar suficiente estructurante y volteo "
            "temprano para disipar acidez inicial."
        ),
    },
    "arroz": {
        "clave": "arroz",
        "titulo": "Arroz (suelos arroceros / Santa Cruz)",
        "rangos_objetivo": Rangos(cn_min=25, cn_max=30, humedad_min=48, humedad_max=60),
        "max_estiercol_frac": 0.35,
        "preferencias": {"cascarilla_arroz": 1.07, "paja": 1.05, "estiercol_bovino": 1.03},
        "si_cambia_por_planta": (
            "Para arroz, el equipo propone usar cascarilla o paja y arrancar con C/N 25–30 y humedad "
            "48–60 % a partir de MMAyA (pp. 19–20). La dosis de compost terminado figura en la p. 53."
        ),
        "dosis_referencia": "Guía MMAyA Anexo 2 (p. 53): referencia 20,0 t/ha (2,0 kg/m²).",
        "notas_especificas": (
            "El equipo propone mantener la cascarilla húmeda durante la fase activa para que se descomponga."
        ),
    },
    "maiz": {
        "clave": "maiz",
        "titulo": "Maíz",
        "rangos_objetivo": Rangos(cn_min=23, cn_max=28, humedad_min=48, humedad_max=60),
        "max_estiercol_frac": 0.40,
        "preferencias": {"estiercol_bovino": 1.04, "residuo_tomate": 1.04, "paja": 1.03},
        "si_cambia_por_planta": (
            "Para maíz, el equipo propone C/N inicial 23–28 y humedad 48–60 % a partir de MMAyA "
            "(pp. 19–20). Combinar el material leñoso con un aporte de nitrógeno."
        ),
        "dosis_referencia": (
            "Guía MMAyA Anexo 2 (p. 53): 8,0 t/ha (0,8 kg/m²); la guía señala que la mitad de la "
            "composta puede aplicarse junto a los fertilizantes."
        ),
        "notas_especificas": (
            "Evitar exceder aserrín sin compensar con nitrógeno (estiércol, pasto o tomate) para no "
            "bloquear el N al sembrar maíz."
        ),
    },
    "pastos": {
        "clave": "pastos",
        "titulo": "Pastos y forraje (praderas / césped)",
        "rangos_objetivo": Rangos(cn_min=22, cn_max=28, humedad_min=50, humedad_max=60),
        "max_estiercol_frac": 0.45,
        "preferencias": {"pasto": 1.05, "estiercol_bovino": 1.04, "estiercol_equino": 1.04},
        "si_cambia_por_planta": (
            "Para pastos, el equipo propone C/N inicial 22–28 y humedad 50–60 % a partir de MMAyA "
            "(pp. 19–20). Combinar el pasto o el estiércol con material seco."
        ),
        "dosis_referencia": (
            "Guía MMAyA (p. 53 y p. 38): 17,0 t/ha en pastos cada 2 años en superficie; en césped de "
            "nueva plantación 2–3 kg/m² (mantenimiento 0,5–1 kg/m²)."
        ),
        "notas_especificas": (
            "Tamizar para mantenimiento del césped (MMAyA, p. 38). El equipo propone vigilar el olor a "
            "amoníaco durante los primeros 10 días."
        ),
    },
    "general": {
        "clave": "general",
        "titulo": "Uso agrícola general (sin cultivo específico)",
        "rangos_objetivo": Rangos(cn_min=20, cn_max=30, humedad_min=40, humedad_max=60),
        "max_estiercol_frac": 0.40,
        "preferencias": {},
        "si_cambia_por_planta": (
            "La planilla general de MMAyA (p. 52) usa C/N inicial 20–30 y humedad 40–60 %. "
            "La guía describe una humedad de 35–60 % para el proceso (p. 20) y un C/N final <20 "
            "como indicador de madurez (p. 22)."
        ),
        "dosis_referencia": (
            "Se recomienda definir el cultivo específico o analizar el suelo antes de fijar dosis "
            "final en campo (MMAyA pp. 38, 53)."
        ),
        "notas_especificas": (
            "Retirar plásticos y etiquetas al ingreso; picar gruesos 10–50 mm y asegurar fase termófila."
        ),
    },
}


def interpretar_uso_cultivo(texto_o_clave: str) -> tuple[str, str | None]:
    """Mapea texto libre o clave de cultivo a un perfil de mezcla del equipo."""
    limpio = (
        (texto_o_clave or "")
        .lower()
        .strip()
        .replace("á", "a")
        .replace("é", "e")
        .replace("í", "i")
        .replace("ó", "o")
        .replace("ú", "u")
    )
    if limpio in USOS_CULTIVO:
        return limpio, None
    for clave, v in USOS_CULTIVO.items():
        tit_norm = (
            v["titulo"]
            .lower()
            .replace("á", "a")
            .replace("é", "e")
            .replace("í", "i")
            .replace("ó", "o")
            .replace("ú", "u")
        )
        if limpio == tit_norm:
            return clave, None
    reglas = [
        ("flores", ["flor", "rosa", "clavel", "orquidea", "maceta", "jardin", "vivero", "ornamental"]),
        ("arroz", ["arroz", "chaco arrocero"]),
        ("maiz", ["maiz", "choclo", "cereal", "trigo", "cebada"]),
        ("pastos", ["pasto", "forraje", "alfalfa", "cesped", "pradera", "potrero"]),
        (
            "frutas",
            [
                "fruta",
                "frutal",
                "citrico",
                "naranja",
                "limon",
                "mandarina",
                "mango",
                "papaya",
                "fresa",
                "uva",
            ],
        ),
        (
            "verduras",
            [
                "verdura",
                "hortaliza",
                "tomate",
                "lechuga",
                "pimenton",
                "huerto",
                "papa",
                "zanahoria",
                "cebolla",
            ],
        ),
    ]
    for clave, palabras in reglas:
        if any(p in limpio for p in palabras):
            tit = USOS_CULTIVO[clave]["titulo"]
            return clave, f"Interpretado '{texto_o_clave}' dentro de '{tit}'."
    return (
        "general",
        (
            f"Minka no tiene un perfil específico para '{texto_o_clave}'. "
            "La referencia general es C/N 20–30 (MMAyA, p. 52)."
        )
        if limpio
        else None,
    )


def _fusionar_disponibles(disponibles: list[Disponible]) -> list[Disponible]:
    acum: dict[str, tuple[Material, float, bool]] = {}
    for d in disponibles:
        if d.kg <= 0:
            continue
        k = d.material.clave
        if k in acum:
            mat_prev, kg_prev, ent_prev = acum[k]
            acum[k] = (mat_prev, kg_prev + float(d.kg), ent_prev or d.entrante)
        else:
            acum[k] = (d.material, float(d.kg), d.entrante)
    return [Disponible(m, kg, ent) for m, kg, ent in acum.values()]


def _resolver_lp_stock(
    activos: list[Disponible],
    capacidad_kg: float,
    rangos: Rangos,
    objetivo_maximize: np.ndarray,
    *,
    limite_estiercol_frac: float | None = None,
    cotas_override: list[tuple[float, float]] | None = None,
    filas_extra: list[np.ndarray] | None = None,
    b_extra: list[float] | None = None,
) -> np.ndarray | None:
    m = len(activos)
    if m == 0:
        return None
    n = np.array([d.material.n_por_kg for d in activos], dtype=float)
    c_arr = np.array([d.material.c_por_kg for d in activos], dtype=float)
    agua = np.array([d.material.agua_por_kg for d in activos], dtype=float)

    filas = [
        -(c_arr - (rangos.cn_min + 0.08 if rangos.cn_max - rangos.cn_min > 0.5 else rangos.cn_min) * n),
        c_arr - (rangos.cn_max - 0.08 if rangos.cn_max - rangos.cn_min > 0.5 else rangos.cn_max) * n,
        agua
        - (rangos.humedad_max - 0.08 if rangos.humedad_max - rangos.humedad_min > 0.5 else rangos.humedad_max)
        / 100.0,
        (rangos.humedad_min + 0.08 if rangos.humedad_max - rangos.humedad_min > 0.5 else rangos.humedad_min)
        / 100.0
        - agua,
        np.ones(m, dtype=float),
    ]
    b: list[float] = [0.0, 0.0, 0.0, 0.0, float(capacidad_kg)]

    # Límites biológicos/agronómicos por seguridad operativa en la pila
    for idx, d in enumerate(activos):
        if d.material.clave == "tierra_cobertura":
            fila = np.full(m, -0.03, dtype=float)
            fila[idx] += 1.0
            filas.append(fila)
            b.append(0.0)
        elif d.material.clave == "gallinaza":
            fila = np.full(m, -0.22, dtype=float)
            fila[idx] += 1.0
            filas.append(fila)
            b.append(0.0)

    if limite_estiercol_frac is not None and any(d.material.categoria == "estiercol" for d in activos):
        fila_est = np.array(
            [
                (1.0 - limite_estiercol_frac)
                if d.material.categoria == "estiercol"
                else -limite_estiercol_frac
                for d in activos
            ],
            dtype=float,
        )
        filas.append(fila_est)
        b.append(0.0)

    if filas_extra and b_extra:
        filas.extend(filas_extra)
        b.extend(b_extra)

    cotas = cotas_override if cotas_override is not None else [(0.0, float(d.kg)) for d in activos]
    sol = linprog(-objetivo_maximize, A_ub=np.vstack(filas), b_ub=b, bounds=cotas, method="highs")
    if sol.status != 0 or float(sol.x.sum()) <= 1e-6:
        return None
    return np.maximum(0.0, sol.x)


def _es_distinta(x: np.ndarray, previas: list[np.ndarray]) -> bool:
    tot_x = float(x.sum())
    for p in previas:
        diff = float(np.abs(x - p).sum())
        ref = max(tot_x, float(p.sum()), 1.0)
        if diff <= max(12.0, 0.06 * ref):
            return False
    return True


def _diagnosticar_infactibilidad(
    activos: list[Disponible], rangos: Rangos, *, sobrante: bool = False
) -> list[str]:
    """Por qué no hay receta. Con `sobrante`, habla de lo que queda al final de un plan, no del inventario."""
    if not activos:
        return ["Agrega al menos un material mayor que cero en tu inventario."]
    cns = [d.material.cn for d in activos if d.material.n_pct > 0]
    hums = [d.material.humedad_pct for d in activos]
    msgs: list[str] = []
    if max(hums) < rangos.humedad_min:
        sujeto = "Lo que sobra está muy seco" if sobrante else "Todos tus materiales están muy secos"
        msgs.append(
            f"{sujeto} (máx. {fmt_es(max(hums))} % < {_lim(rangos.humedad_min)} %): "
            "agregar residuos frescos (verduras, fruta) o agua."
        )
    elif min(hums) > rangos.humedad_max:
        sujeto = "Lo que sobra está demasiado húmedo" if sobrante else "Materiales demasiado húmedos"
        msgs.append(
            f"{sujeto} (mín. {fmt_es(min(hums))} % > {_lim(rangos.humedad_max)} %): "
            "agregar material seco estructurante (cascarilla de arroz, hojas secas, poda o aserrín)."
        )
    if cns and max(cns) < rangos.cn_min:
        msgs.append(
            f"Falta carbono (C/N máximo disponible {fmt_es(max(cns), 1)} < {_lim(rangos.cn_min)}): "
            "agregar hojas secas, paja, poda de arbustos, cascarilla o aserrín."
        )
    elif cns and min(cns) > rangos.cn_max:
        msgs.append(
            f"Falta nitrógeno (C/N mínimo disponible {fmt_es(min(cns), 1)} > {_lim(rangos.cn_max)}): "
            "agregar tomate, pasto verde, verduras, gallinaza o bosta de vaca/caballo."
        )
    if not msgs:
        stocks = "lo que sobra" if sobrante else "los stocks actuales"
        msgs.append(
            f"La proporción entre agua, carbono y nitrógeno de {stocks} no permite caer "
            f"simultáneamente en C/N {_lim(rangos.cn_min)}–{_lim(rangos.cn_max)} y humedad "
            f"{_lim(rangos.humedad_min)}–{_lim(rangos.humedad_max)} %; suma estructurante seco o aporte de N."
        )
    return msgs


def _simular_secuencia(
    activos: list[Disponible],
    capacidad_kg: float,
    rangos: Rangos,
    politica_pasos: list[tuple[str, float, np.ndarray, dict[int, float] | None]],
    *,
    preferencias: dict[str, float] | None = None,
    limite_estiercol_frac: float | None = None,
) -> dict | None:
    """Ejecuta una cadena secuencial donde cada receta consume únicamente lo sobrante de la anterior."""
    catalogo = {d.material.clave: d.material for d in activos}
    total_inicial = sum(d.kg for d in activos)
    restante = [float(d.kg) for d in activos]
    min_lote = min(5.0, max(0.5, total_inicial * 0.04))
    lotes: list[dict] = []
    usado_acum = [0.0 for _ in activos]

    for idx_paso, (etiqueta_paso, cap_paso, pesos_paso, tope_frac_stock) in enumerate(
        politica_pasos, start=1
    ):
        stock_disponible_paso = sum(restante)
        if stock_disponible_paso < min_lote:
            break

        disp_actual = [Disponible(d.material, restante[i], d.entrante) for i, d in enumerate(activos)]
        cap_efectiva = min(float(capacidad_kg), float(cap_paso))
        cotas = []
        for i, rem in enumerate(restante):
            if tope_frac_stock and i in tope_frac_stock:
                cotas.append((0.0, min(rem, max(0.0, float(activos[i].kg) * tope_frac_stock[i]))))
            else:
                cotas.append((0.0, rem))

        x = _resolver_lp_stock(
            disp_actual,
            cap_efectiva,
            rangos,
            pesos_paso,
            limite_estiercol_frac=limite_estiercol_frac,
            cotas_override=cotas,
        )
        if x is None or float(x.sum()) < min_lote:
            continue

        kg_dict: dict[str, float] = {}
        for i, d in enumerate(activos):
            val = min(restante[i], round(float(x[i]), 1))
            if val >= 0.4:
                kg_dict[d.material.clave] = val

        res = resumen_mezcla(kg_dict, rangos, catalogo=catalogo)
        if not res["cumple"] or res["total_kg"] < min_lote:
            continue

        for i, d in enumerate(activos):
            usado = kg_dict.get(d.material.clave, 0.0)
            usado_acum[i] += usado
            restante[i] = round(max(0.0, restante[i] - usado), 1)

        sobra_paso = {d.material.clave: restante[i] for i, d in enumerate(activos) if restante[i] >= 0.4}
        lotes.append(
            {
                "lote_num": len(lotes) + 1,
                "titulo": etiqueta_paso,
                "resumen": res,
                "aprovechamiento_paso_pct": round(100.0 * res["total_kg"] / total_inicial, 1)
                if total_inicial > 0
                else 0.0,
                "sobrante_tras_lote": sobra_paso,
                "total_sobrante_tras_lote_kg": round(sum(restante), 1),
            }
        )

        # Limpieza final automática si en el último paso programado aún queda mezcla válida
        if idx_paso == len(politica_pasos):
            for _extra in range(3):
                if sum(restante) < min_lote:
                    break
                disp_ex = [Disponible(d.material, restante[i], d.entrante) for i, d in enumerate(activos)]
                prefs = preferencias or {}
                w_ex = np.array([prefs.get(d.material.clave, 1.0) for d in activos], dtype=float)
                x_ex = _resolver_lp_stock(
                    disp_ex,
                    float(capacidad_kg),
                    rangos,
                    w_ex,
                    limite_estiercol_frac=limite_estiercol_frac,
                )
                if x_ex is None or float(x_ex.sum()) < min_lote:
                    break
                kg_ex = {
                    d.material.clave: min(restante[i], round(float(x_ex[i]), 1))
                    for i, d in enumerate(activos)
                    if min(restante[i], round(float(x_ex[i]), 1)) >= 0.4
                }
                res_ex = resumen_mezcla(kg_ex, rangos, catalogo=catalogo)
                if not res_ex["cumple"] or res_ex["total_kg"] < min_lote:
                    break
                for i, d in enumerate(activos):
                    u_ex = kg_ex.get(d.material.clave, 0.0)
                    usado_acum[i] += u_ex
                    restante[i] = round(max(0.0, restante[i] - u_ex), 1)
                lotes.append(
                    {
                        "lote_num": len(lotes) + 1,
                        "titulo": "Receta de cierre (aprovecha el último sobrante válido)",
                        "resumen": res_ex,
                        "aprovechamiento_paso_pct": round(100.0 * res_ex["total_kg"] / total_inicial, 1),
                        "sobrante_tras_lote": {
                            d.material.clave: restante[i] for i, d in enumerate(activos) if restante[i] >= 0.4
                        },
                        "total_sobrante_tras_lote_kg": round(sum(restante), 1),
                    }
                )

    if not lotes:
        return None

    total_usado = round(sum(lt["resumen"]["total_kg"] for lt in lotes), 1)
    aprov_pct = round(min(100.0, 100.0 * total_usado / total_inicial), 1) if total_inicial > 0 else 0.0
    sobrante_final = {d.material.clave: restante[i] for i, d in enumerate(activos) if restante[i] >= 0.4}
    rem_activos = [
        Disponible(d.material, restante[i], d.entrante) for i, d in enumerate(activos) if restante[i] >= 0.4
    ]
    nota_sobrante = (
        _diagnosticar_infactibilidad(rem_activos, rangos, sobrante=True)[0]
        if rem_activos
        else "Todo el material ingresado fue aprovechado dentro de los rangos objetivo."
    )
    return {
        "n_recetas": len(lotes),
        "total_usado_kg": total_usado,
        "total_inicial_kg": round(total_inicial, 1),
        "aprovechamiento_total_pct": aprov_pct,
        "desperdicio_pct": round(max(0.0, 100.0 - aprov_pct), 1),
        "total_sobrante_kg": round(sum(restante), 1),
        "sobrante_final_kg": sobrante_final,
        "nota_sobrante": nota_sobrante,
        "lotes": lotes,
    }


def _firma_plan(plan: dict) -> list[tuple[str, float]]:
    if not plan["lotes"]:
        return []
    prim = plan["lotes"][0]["resumen"]["kg"]
    return sorted((k, round(v, 0)) for k, v in prim.items() if v > 0.5)


def generar_planes_secuenciales(
    disponibles: list[Disponible],
    capacidad_kg: float,
    rangos: Rangos = Rangos(),
    *,
    max_planes: int = 4,
    preferencias: dict[str, float] | None = None,
    limite_estiercol_frac: float | None = None,
) -> list[dict]:
    """Compara distintos planes de división en recetas sucesivas donde cada una usa lo que sobró."""
    activos = _fusionar_disponibles(disponibles)
    if not activos:
        return []
    total_inicial = sum(d.kg for d in activos)
    prefs = preferencias or {}
    w_base = np.array(
        [prefs.get(d.material.clave, 1.0) + (0.04 if d.entrante else 0.0) for d in activos],
        dtype=float,
    )

    x_max = _resolver_lp_stock(
        activos, total_inicial, rangos, w_base, limite_estiercol_frac=limite_estiercol_frac
    )
    if x_max is None or float(x_max.sum()) <= 1.0:
        return []
    max_compostable = float(x_max.sum())

    # Pesos alternativos para dividir el aprovechamiento en lotes distintos
    w_fibra_sec = np.array(
        [
            (1.6 if d.material.clave in {"aserrin", "cascarilla_arroz", "carton", "paja"} else 1.0)
            * prefs.get(d.material.clave, 1.0)
            for d in activos
        ],
        dtype=float,
    )
    w_hojas_primero = np.array(
        [
            (
                0.25
                if d.material.clave in {"aserrin", "cascarilla_arroz", "carton"}
                else (1.5 if d.material.clave in {"hojas_secas", "poda_arbustos"} else 1.0)
            )
            * prefs.get(d.material.clave, 1.0)
            for d in activos
        ],
        dtype=float,
    )
    w_estiercol_fruta = np.array(
        [
            (
                1.5
                if d.material.categoria in {"estiercol", "residuo_humedo"}
                else (0.7 if d.material.clave == "hojas_secas" else 1.0)
            )
            * prefs.get(d.material.clave, 1.0)
            for d in activos
        ],
        dtype=float,
    )

    # Reservas de stock en primeros pasos para evitar desperdicio en el último lote
    reserva_aserrin = {
        i: 0.40 for i, d in enumerate(activos) if d.material.clave in {"hojas_secas", "poda_arbustos"}
    }
    sin_aserrin_ini = {
        i: 0.15
        for i, d in enumerate(activos)
        if d.material.clave in {"aserrin", "cascarilla_arroz", "carton"}
    }
    reserva_3_tercios = {
        i: round(max(0.20, min(0.45, (x_max[i] / max(d.kg, 1.0)) * 0.42)), 2) for i, d in enumerate(activos)
    }
    reserva_3_dos = {
        i: round(max(0.30, min(0.65, (x_max[i] / max(d.kg, 1.0)) * 0.55)), 2) for i, d in enumerate(activos)
    }

    cap_tercio = max(5.0, max_compostable / 3.0)
    cap_mitad = max(5.0, max_compostable * 0.52)
    cap_cuarenta = max(5.0, max_compostable * 0.42)

    estrategias = [
        (
            "Plan equilibrado en 3 recetas sucesivas",
            "Dosifica N y carbono desde la Receta 1 para que las Recetas 2 y 3 aprovechen lo restante.",
            [
                ("Receta 1 · Carga equilibrada inicial", cap_tercio, w_base, reserva_3_tercios),
                ("Receta 2 · Con lo sobrante de la 1", cap_tercio, w_base, reserva_3_dos),
                ("Receta 3 · Agota lo que sobró de la 1 y 2", total_inicial, w_base, None),
            ],
        ),
        (
            "Plan con aserrín/secos densos en Receta 1 → hojas en siguientes",
            "Integra primero aserrín o cascarilla reservando hojas para rescatar el resto después.",
            [
                (
                    "Receta 1 · Integra secos lentos (aserrín/cascarilla)",
                    cap_cuarenta,
                    w_fibra_sec,
                    reserva_aserrin,
                ),
                ("Receta 2 · Con las hojas y húmedos que sobraron", cap_cuarenta, w_base, None),
                ("Receta 3 · Aprovechamiento del sobrante restante", total_inicial, w_base, None),
            ],
        ),
        (
            "Plan con hojas/poda en Receta 1 → aserrín y resto en siguientes",
            "Arma primero mezcla con hojas/verdes sin gastar aserrín y lo consume en la Receta 2.",
            [
                ("Receta 1 · Hojas y verdes primero", cap_cuarenta, w_hojas_primero, sin_aserrin_ini),
                ("Receta 2 · Suma el aserrín/cascarilla que sobró", cap_cuarenta, w_fibra_sec, None),
                ("Receta 3 · Rescate final con lo que aún queda", total_inicial, w_base, None),
            ],
        ),
        (
            "Plan en 2 pilas grandes consecutivas",
            "Divide en dos pilas grandes sucesivas: la segunda absorbe todo lo aprovechable restante.",
            [
                ("Receta 1 · Primer lote principal", cap_mitad, w_estiercol_fruta, reserva_3_dos),
                ("Receta 2 · Segundo lote con todo el sobrante", total_inicial, w_base, None),
            ],
        ),
    ]

    planes_ok: list[dict] = []
    firmas_vistas: list[list[tuple[str, float]]] = []
    for nombre, descripcion, pasos_pol in estrategias:
        plan = _simular_secuencia(
            activos,
            capacidad_kg,
            rangos,
            pasos_pol,
            preferencias=preferencias,
            limite_estiercol_frac=limite_estiercol_frac,
        )
        if not plan:
            continue
        firma = _firma_plan(plan)
        es_dup = False
        for fp in firmas_vistas:
            if len(fp) == len(firma):
                fmap = dict(fp)
                cmap = dict(firma)
                d_tot = sum(abs(fmap.get(k, 0.0) - cmap.get(k, 0.0)) for k in set(fmap) | set(cmap))
                if d_tot < max(8.0, 0.04 * plan["total_usado_kg"]):
                    es_dup = True
        if es_dup and len(planes_ok) >= 1:
            continue
        firmas_vistas.append(firma)
        plan["nombre"] = nombre
        plan["descripcion"] = descripcion
        planes_ok.append(plan)

    # Ordenar de mayor a menor % de material aprovechado (menor desperdicio)
    planes_ok.sort(key=lambda p: (-p["aprovechamiento_total_pct"], p["n_recetas"]))
    for idx, p in enumerate(planes_ok[:max_planes], start=1):
        p["id"] = idx
        p["es_mas_optimo"] = idx == 1
    return planes_ok[:max_planes]


def generar_combinaciones(
    disponibles: list[Disponible],
    capacidad_kg: float,
    rangos: Rangos = Rangos(),
    *,
    max_recetas: int = 5,
    preferencias: dict[str, float] | None = None,
    limite_estiercol_frac: float | None = None,
) -> dict:
    """Genera múltiples recetas de composta factibles maximizando el aprovechamiento de los materiales."""
    if capacidad_kg <= 0:
        raise ValueError("capacidad_kg debe ser mayor que cero.")

    activos = _fusionar_disponibles(disponibles)
    catalogo = {d.material.clave: d.material for d in activos}
    total_disponible = sum(d.kg for d in activos)
    prefs = preferencias or {}

    if not activos:
        return {
            "recetas": [],
            "planes": [],
            "total_disponible_kg": 0.0,
            "capacidad_kg": float(capacidad_kg),
            "diagnostico": _diagnosticar_infactibilidad(activos, rangos),
        }

    # Pesos base: prioriza aprovechar el total disponible y dar ligero plus al material marcado entrante
    w_global = np.array(
        [prefs.get(d.material.clave, 1.0) + (0.04 if d.entrante else 0.0) for d in activos],
        dtype=float,
    )
    recetas_cand: list[tuple[str, str, np.ndarray]] = []
    sols_previas: list[np.ndarray] = []

    # 1. Máximo aprovechamiento global del inventario
    x1 = _resolver_lp_stock(
        activos, capacidad_kg, rangos, w_global, limite_estiercol_frac=limite_estiercol_frac
    )
    if x1 is not None:
        sols_previas.append(x1)
        recetas_cand.append(
            (
                "Máximo aprovechamiento del inventario",
                "Usa la mayor cantidad total posible de tus materiales dentro de los rangos objetivo.",
                x1,
            )
        )

    # 2. Mezcla diversificada (limita dominancia de un solo ingrediente al 50% si hay >=3 materiales)
    if len(activos) >= 3:
        for max_parte in (0.45, 0.58):
            filas_div = []
            b_div = []
            for idx in range(len(activos)):
                if activos[idx].material.clave == "tierra_cobertura":
                    continue
                fila = np.full(len(activos), -max_parte, dtype=float)
                fila[idx] += 1.0
                filas_div.append(fila)
                b_div.append(0.0)
            x_div = _resolver_lp_stock(
                activos,
                capacidad_kg,
                rangos,
                w_global,
                limite_estiercol_frac=limite_estiercol_frac,
                filas_extra=filas_div,
                b_extra=b_div,
            )
            if x_div is not None and _es_distinta(x_div, sols_previas):
                sols_previas.append(x_div)
                recetas_cand.append(
                    (
                        "Fórmula diversificada multi-material",
                        "Reparte la pila combinando más materiales juntos sin concentrar en uno solo.",
                        x_div,
                    )
                )
                break

    # 3. Margen operativo seguro (zona central de C/N y humedad)
    cn_centro = 0.5 * (rangos.cn_min + rangos.cn_max)
    hum_centro = 0.5 * (rangos.humedad_min + rangos.humedad_max)
    rangos_seguros = Rangos(
        cn_min=min(cn_centro - 1.5, rangos.cn_min + 2.0),
        cn_max=max(cn_centro + 1.5, rangos.cn_max - 2.0),
        humedad_min=min(hum_centro - 3.0, rangos.humedad_min + 4.0),
        humedad_max=max(hum_centro + 3.0, rangos.humedad_max - 4.0),
    )
    x_seg = _resolver_lp_stock(
        activos, capacidad_kg, rangos_seguros, w_global, limite_estiercol_frac=limite_estiercol_frac
    )
    if x_seg is not None and _es_distinta(x_seg, sols_previas):
        sols_previas.append(x_seg)
        recetas_cand.append(
            (
                "Equilibrio seguro (margen central)",
                "Deja margen operativo frente a variaciones de humedad sin quedar al borde C/N o % agua.",
                x_seg,
            )
        )

    # 4. Priorizando rescate de residuos marcados como entrantes (si existen)
    if any(d.entrante for d in activos) and any(not d.entrante for d in activos):
        w_ent = np.array(
            [(1.5 if d.entrante else 0.15) * prefs.get(d.material.clave, 1.0) for d in activos],
            dtype=float,
        )
        x_ent = _resolver_lp_stock(
            activos, capacidad_kg, rangos, w_ent, limite_estiercol_frac=limite_estiercol_frac
        )
        if x_ent is not None and _es_distinta(x_ent, sols_previas):
            sols_previas.append(x_ent)
            recetas_cand.append(
                (
                    "Prioridad máxima al residuo entrante",
                    "Maximiza aceptar residuos entrantes usando el mínimo material seco necesario.",
                    x_ent,
                )
            )

    # 5. Alternativas rotando materiales principales de la solución 1
    if x1 is not None and len(activos) >= 3:
        indices_ordenados = sorted(
            [
                i
                for i in range(len(activos))
                if x1[i] > 5.0 and activos[i].material.clave != "tierra_cobertura"
            ],
            key=lambda i: x1[i],
            reverse=True,
        )
        for idx_rot in indices_ordenados[:4]:
            if len(recetas_cand) >= max_recetas + 2:
                break
            cotas_rot = [(0.0, float(d.kg)) for d in activos]
            cotas_rot[idx_rot] = (0.0, round(float(x1[idx_rot]) * 0.25, 2))
            x_rot = _resolver_lp_stock(
                activos,
                capacidad_kg,
                rangos,
                w_global,
                limite_estiercol_frac=limite_estiercol_frac,
                cotas_override=cotas_rot,
            )
            if x_rot is not None and _es_distinta(x_rot, sols_previas):
                sols_previas.append(x_rot)
                nombre_rot = activos[idx_rot].material.nombre
                recetas_cand.append(
                    (
                        f"Alternativa reduciendo {nombre_rot}",
                        f"Fórmula distinta reduciendo a ≤25 % el uso de {nombre_rot.lower()}.",
                        x_rot,
                    )
                )

    recetas_out: list[dict] = []
    for idx, (nombre, enfoque, x) in enumerate(recetas_cand, start=1):
        kg_dict = {d.material.clave: round(float(v), 1) for d, v in zip(activos, x, strict=True) if v > 0.4}
        res = resumen_mezcla(kg_dict, rangos, catalogo=catalogo)
        if not res["cumple"] or res["total_kg"] <= 0:
            continue
        tot = res["total_kg"]
        sobrante = {
            d.material.clave: round(max(0.0, d.kg - kg_dict.get(d.material.clave, 0.0)), 1) for d in activos
        }
        sobrante_no_cero = {k: v for k, v in sobrante.items() if v > 0.4}
        recetas_out.append(
            {
                "id": idx,
                "nombre": nombre,
                "enfoque": enfoque,
                "resumen": res,
                "aprovechamiento_stock_pct": round(min(100.0, 100.0 * tot / total_disponible), 1)
                if total_disponible > 0
                else 0.0,
                "uso_capacidad_pct": round(min(100.0, 100.0 * tot / capacidad_kg), 1),
                "sobrante_kg": sobrante_no_cero,
                "total_sobrante_kg": round(max(0.0, total_disponible - tot), 1),
            }
        )

    recetas_out.sort(key=lambda r: (-r["resumen"]["total_kg"], r["id"]))
    recetas_out = recetas_out[:max_recetas]
    for i, r in enumerate(recetas_out, start=1):
        r["id"] = i

    planes = generar_planes_secuenciales(
        disponibles,
        capacidad_kg,
        rangos,
        max_planes=4,
        preferencias=preferencias,
        limite_estiercol_frac=limite_estiercol_frac,
    )
    diagnostico = [] if (recetas_out or planes) else _diagnosticar_infactibilidad(activos, rangos)
    return {
        "recetas": recetas_out,
        "planes": planes,
        "total_disponible_kg": round(total_disponible, 1),
        "capacidad_kg": float(capacidad_kg),
        "diagnostico": diagnostico,
    }


def _interpretar_ajuste_regional(
    rangos_base: Rangos,
    prefs_base: dict[str, float],
    contexto: dict | None,
) -> tuple[Rangos, dict[str, float], dict | None]:
    """Ajusta rangos y preferencias de pila según clima real (NASA POWER) y suelo (SoilGrids)."""
    if not contexto or not contexto.get("encontrado"):
        return rangos_base, dict(prefs_base), None

    clasif = contexto["clasificacion"]
    clima = contexto["clima"]
    suelo = contexto["suelo"]

    cn_min = rangos_base.cn_min
    cn_max = rangos_base.cn_max
    hum_min = rangos_base.humedad_min
    hum_max = rangos_base.humedad_max
    prefs = dict(prefs_base)
    motivos = [
        "Los límites por clima y suelo son criterios del equipo. MMAyA explica cómo influyen el C/N, "
        "el agua y la aireación (pp. 19–20) y cómo corregir una pila seca o mojada (p. 38)."
    ]

    termico = clasif["clima_termico"]
    hidrico = clasif["clima_hidrico"]

    if termico == "frío":
        hum_max = min(hum_max, 56.0)
        cn_max = min(cn_max, 28.0)
        if cn_min >= cn_max:
            cn_min = max(20.0, cn_max - 4.0)
        for k in ("residuo_tomate", "pasto", "estiercol_equino"):
            prefs[k] = round(prefs.get(k, 1.0) + 0.04, 3)
        motivos.append(
            f"Clima frío (T media {clima['t2m_c']} °C, mín. {clima['t2m_min_c']} °C): "
            f"el equipo propone humedad ≤{_lim(hum_max)} % y C/N ≤{_lim(cn_max)}. Prioriza materiales "
            "ricos en nitrógeno y propone vigilar si la pila alcanza ≥55 °C."
        )
    elif termico == "cálido" and hidrico == "húmedo / lluvioso":
        hum_max = min(hum_max, 57.0)
        for k in ("cascarilla_arroz", "poda_arbustos", "hojas_secas", "paja"):
            prefs[k] = round(prefs.get(k, 1.0) + 0.04, 3)
        motivos.append(
            f"Clima cálido y húmedo/lluvioso (T {clima['t2m_c']} °C, HR {clima['rh2m_pct']} %, "
            f"{clima['precip_anual_mm']} mm/año): el equipo propone humedad inicial ≤{_lim(hum_max)} % "
            "y más material seco para mantener la pila aireada."
        )
    else:
        motivos.append(
            f"Clima {termico} {hidrico} (T media {clima['t2m_c']} °C, HR {clima['rh2m_pct']} %, "
            f"{clima['precip_anual_mm']} mm/año): se mantiene ventana térmica equilibrada."
        )

    if hidrico == "seco / semiárido":
        hum_min = max(hum_min, 48.0)
        if hum_min >= hum_max:
            hum_min = max(44.0, hum_max - 4.0)
        motivos.append(
            f"Baja humedad ambiental / lluvia ({clima['rh2m_pct']} % HR, "
            f"{clima['precip_anual_mm']} mm/año): el equipo propone arrancar con humedad ≥{_lim(hum_min)} % "
            "y proteger la pila del viento. La planilla general usa 40 % como mínimo inicial (MMAyA, p. 52)."
        )

    textura = clasif["suelo_textura"]
    if "arcilloso" in textura or "alta" in clasif["suelo_compactacion"]:
        for k in ("poda_arbustos", "cascarilla_arroz", "hojas_secas"):
            prefs[k] = round(prefs.get(k, 1.0) + 0.03, 3)
        cn_min = max(cn_min, 24.0)
        motivos.append(
            f"Suelo receptor compacto/arcilloso (arcilla {suelo.get('arcilla_pct')} %, densidad "
            f"{suelo.get('densidad_aparente_kg_dm3')} kg/dm³): el equipo propone más fibra y "
            f"C/N inicial ≥{_lim(cn_min)}."
        )
    elif "arenoso" in textura:
        cn_min = max(cn_min, 24.0)
        for k in ("hojas_secas", "poda_arbustos", "estiercol_bovino"):
            prefs[k] = round(prefs.get(k, 1.0) + 0.03, 3)
        motivos.append(
            f"Suelo receptor arenoso (arena {suelo.get('arena_pct')} %): el equipo propone C/N inicial "
            f"≥{_lim(cn_min)} y aplicar compost maduro para favorecer la retención de agua."
        )

    if clasif.get("suelo_bajo_carbono"):
        motivos.append(
            f"Carbono orgánico del suelo de {suelo.get('soc_g_kg')} g/kg. El equipo considera bajo un valor "
            "inferior a 15 g/kg. MMAyA (p. 53) aconseja aumentar la dosis de compost en suelos desgastados."
        )

    if clasif["suelo_ph_tipo"] == "ácido":
        motivos.append(
            f"Suelo ácido (pH {suelo.get('ph')}): moderar cáscaras cítricas frescas y aplicar "
            "solo compost maduro (pH 7–8, MMAyA p. 22)."
        )
    elif clasif["suelo_ph_tipo"] == "alcalino":
        motivos.append(
            f"Suelo alcalino (pH {suelo.get('ph')}): moderar estiércoles frescos salinos "
            "y asegurar maduración completa."
        )

    r_ajustado = Rangos(cn_min=cn_min, cn_max=cn_max, humedad_min=hum_min, humedad_max=hum_max)
    resumen_ajuste = {
        "departamento": contexto["departamento"],
        "municipio": contexto["municipio"],
        "municipio_datos": contexto["municipio_datos"],
        "es_referencia_cercana": contexto["es_referencia_cercana"],
        "distancia_referencia_km": contexto["distancia_referencia_km"],
        "nota_busqueda": contexto["nota_busqueda"],
        "lat": contexto["lat"],
        "lon": contexto["lon"],
        "clima": clima,
        "suelo": suelo,
        "clasificacion": clasif,
        "rangos_modificados": r_ajustado != rangos_base,
        "explicacion_ajuste": " ".join(motivos),
        "fuentes": contexto["fuentes"],
    }
    return r_ajustado, prefs, resumen_ajuste


def recomendar_para_uso(
    uso: str,
    disponibles: list[Disponible],
    capacidad_kg: float = 7000.0,
    rangos_base: Rangos | None = None,
    *,
    departamento: str | None = None,
    region: str | None = None,
    consultar_en_vivo: bool = False,
) -> dict:
    """Calcula la mejor composta para cultivo + región de Bolivia con los materiales disponibles."""
    if capacidad_kg <= 0:
        raise ValueError("capacidad_kg debe ser mayor que cero.")
    activos = _fusionar_disponibles(disponibles)
    if not activos:
        raise ValueError("Agrega al menos un material con cantidad mayor que cero en tu inventario.")

    clave_uso, nota_mapeo = interpretar_uso_cultivo(uso)
    perfil = USOS_CULTIVO[clave_uso]
    r_cultivo: Rangos = (
        rangos_base if (clave_uso == "general" and rangos_base is not None) else perfil["rangos_objetivo"]
    )

    contexto_reg = None
    if (departamento and departamento.strip()) or (region and region.strip()):
        from minka.territorio.regiones import resolver_contexto_regional

        contexto_reg = resolver_contexto_regional(departamento, region, consultar_en_vivo=consultar_en_vivo)

    r_ideal, prefs_ideal, info_regional = _interpretar_ajuste_regional(
        r_cultivo, perfil["preferencias"], contexto_reg
    )

    combo = generar_combinaciones(
        activos,
        capacidad_kg,
        r_ideal,
        max_recetas=4,
        preferencias=prefs_ideal,
        limite_estiercol_frac=perfil["max_estiercol_frac"],
    )
    uso_fallback = False
    rangos_aplicados = r_ideal
    if not combo["recetas"] and r_ideal != Rangos():
        uso_fallback = True
        rangos_aplicados = Rangos()
        combo = generar_combinaciones(
            activos,
            capacidad_kg,
            rangos_aplicados,
            max_recetas=4,
            preferencias=prefs_ideal,
            limite_estiercol_frac=None,
        )

    catalogo = {d.material.clave: d.material for d in activos}
    principal = combo["recetas"][0] if combo["recetas"] else None
    # Sin receta dentro de los rangos no hay pila que armar: antes se describía el inventario crudo
    # como "fórmula optimizada". El diagnóstico dice qué material falta.
    pasos, plan_control = (
        _pasos_y_control(clave_uso, principal["resumen"], perfil["notas_especificas"], catalogo=catalogo)
        if principal
        else ([], [])
    )
    if info_regional and principal:
        clasif_reg = info_regional["clasificacion"]
        pasos.append(
            f"Adaptación para {info_regional['municipio']} ({info_regional['departamento']}): "
            f"{clasif_reg['clima_etiqueta']} · suelo {clasif_reg['suelo_textura']}. "
            f"{info_regional['explicacion_ajuste']}"
        )

    fuentes_det = [
        {"nombre": CORNELL, "url": URL_CORNELL, "licencia": "Publicación académica"},
        {"nombre": MMAYA, "url": URL_MMAYA, "licencia": "Publicación pública oficial"},
    ]
    if info_regional:
        fuentes_det.extend(info_regional["fuentes"])

    return {
        "uso_clave": clave_uso,
        "uso_ingresado": uso,
        "titulo": perfil["titulo"],
        "nota_mapeo": nota_mapeo,
        "uso_fallback_rangos_generales": uso_fallback,
        "rangos_objetivo": {
            "cn_min": rangos_aplicados.cn_min,
            "cn_max": rangos_aplicados.cn_max,
            "humedad_min": rangos_aplicados.humedad_min,
            "humedad_max": rangos_aplicados.humedad_max,
        },
        "si_cambia_por_planta": perfil["si_cambia_por_planta"],
        "dosis_referencia": perfil["dosis_referencia"],
        "notas_especificas": perfil["notas_especificas"],
        "contexto_regional": info_regional,
        "recetas": combo["recetas"],
        "planes": combo["planes"],
        "receta_principal": principal,
        "diagnostico": combo["diagnostico"],
        "paso_a_paso": pasos,
        "plan_control": plan_control,
        "fuentes": [f["nombre"] for f in fuentes_det],
        "fuentes_detalladas": fuentes_det,
    }


def recomendar_combinacion(
    tipo: str = "general",
    peso_entrante_kg: float = 1000.0,
    capacidad_kg: float = 7000.0,
    stock_disponible: dict[str, float] | None = None,
    rangos: Rangos = Rangos(cn_min=22, cn_max=28, humedad_min=48, humedad_max=56),
    min_estructurante_frac: float = 0.20,
) -> dict:
    """Calcula con linprog la mejor combinación real para un tipo de residuo o en general."""
    clave_tipo = tipo.lower().strip()
    if clave_tipo not in PERFILES_OBJETIVO:
        raise ValueError(f"Tipo '{tipo}' no soportado. Opciones válidas: {', '.join(PERFILES_OBJETIVO)}.")
    if peso_entrante_kg <= 0 or capacidad_kg <= 0:
        raise ValueError("peso_entrante_kg y capacidad_kg deben ser mayores que cero.")

    perfil = PERFILES_OBJETIVO[clave_tipo]
    entrantes = perfil["entrantes"]
    complementos = perfil["complementos"]

    disponibles: list[Disponible] = []
    if len(entrantes) == 1:
        disponibles.append(Disponible(MATERIALES[entrantes[0]], peso_entrante_kg, entrante=True))
    else:
        mitad = peso_entrante_kg / len(entrantes)
        for c in entrantes:
            disponibles.append(Disponible(MATERIALES[c], mitad, entrante=True))

    stock_ref = stock_disponible or {}
    for c in complementos:
        if c in entrantes:
            continue
        disp_kg = float(stock_ref.get(c, capacidad_kg))
        disponibles.append(Disponible(MATERIALES[c], max(0.0, disp_kg), entrante=False))

    n = np.array([d.material.n_por_kg for d in disponibles])
    c_arr = np.array([d.material.c_por_kg for d in disponibles])
    agua = np.array([d.material.agua_por_kg for d in disponibles])
    es_est = np.array([1.0 if d.material.categoria == "estructurante_seco" else 0.0 for d in disponibles])

    filas = [
        -(c_arr - rangos.cn_min * n),
        c_arr - rangos.cn_max * n,
        agua - rangos.humedad_max / 100.0,
        rangos.humedad_min / 100.0 - agua,
        np.ones(len(disponibles)),
        min_estructurante_frac - es_est,
    ]
    b = [0.0, 0.0, 0.0, 0.0, capacidad_kg, 0.0]
    pesos_preferencia = {
        "cascarilla_arroz": 0.0006,
        "hojas_secas": 0.0008,
        "poda_arbustos": 0.001,
        "paja": 0.0011,
        "residuo_tomate": 0.0015,
        "pasto": 0.0015,
        "aserrin": 0.004,
    }
    objetivo = np.array(
        [-1.0 if d.entrante else pesos_preferencia.get(d.material.clave, 0.002) for d in disponibles]
    )
    cotas = [(0.0, d.kg) for d in disponibles]
    sol = linprog(objetivo, A_ub=np.vstack(filas), b_ub=b, bounds=cotas, method="highs")

    rangos_oficiales = Rangos()
    if sol.status != 0 or float(sol.x.sum()) <= 1e-6:
        opt_amplio = optimizar(disponibles, capacidad_kg, rangos_oficiales)
        resumen = resumen_mezcla(opt_amplio.kg, rangos_oficiales)
        aceptado = opt_amplio.aceptado_kg
        rango_usado = rangos_oficiales
    else:
        kg_dict = {d.material.clave: round(float(x), 1) for d, x in zip(disponibles, sol.x, strict=True)}
        resumen = resumen_mezcla(kg_dict, rangos_oficiales)
        aceptado = float(sum(x for d, x in zip(disponibles, sol.x, strict=True) if d.entrante))
        rango_usado = rangos

    pasos, plan_control = _pasos_y_control(clave_tipo, resumen, perfil["notas_especificas"])
    return {
        "tipo": clave_tipo,
        "titulo": perfil["titulo"],
        "aceptado_kg": round(aceptado, 1),
        "rangos_objetivo": {
            "cn_min": rango_usado.cn_min,
            "cn_max": rango_usado.cn_max,
            "humedad_min": rango_usado.humedad_min,
            "humedad_max": rango_usado.humedad_max,
        },
        "resumen": resumen,
        "por_que_juntos": perfil["por_que_juntos"],
        "notas_especificas": perfil["notas_especificas"],
        "paso_a_paso": pasos,
        "plan_control": plan_control,
        "fuentes": [CORNELL, MMAYA],
    }


def calcular_correccion(
    masa_actual_kg: float,
    humedad_actual_pct: float,
    cn_actual: float | None = None,
    material_seco_clave: str = "cascarilla_arroz",
    rangos: Rangos = Rangos(),
) -> dict:
    """Calcula cantidad exacta de material seco o agua para corregir humedad fuera de rango."""
    if masa_actual_kg <= 0:
        raise ValueError("masa_actual_kg debe ser mayor que cero.")
    if not (0 <= humedad_actual_pct <= 100):
        raise ValueError("humedad_actual_pct debe estar entre 0 y 100.")
    if material_seco_clave not in MATERIALES:
        raise ValueError(f"Material desconocido: {material_seco_clave}")

    mat = MATERIALES[material_seco_clave]
    h_actual = humedad_actual_pct / 100.0
    h_seco = mat.agua_por_kg

    if humedad_actual_pct > rangos.humedad_max:
        h_obj = min(0.55, rangos.humedad_max / 100.0)
        if h_obj <= h_seco:
            raise ValueError(f"El material '{mat.nombre}' no es suficientemente seco para reducir humedad.")
        kg_agregar = masa_actual_kg * (h_actual - h_obj) / (h_obj - h_seco)
        agua_final = masa_actual_kg * h_actual + kg_agregar * h_seco
        masa_final = masa_actual_kg + kg_agregar
        accion = "agregar_seco"
        material_clave = mat.clave
        material_nombre = mat.nombre
    elif humedad_actual_pct < rangos.humedad_min:
        h_obj = max(0.50, rangos.humedad_min / 100.0)
        kg_agregar = masa_actual_kg * (h_obj - h_actual) / (1.0 - h_obj)
        agua_final = masa_actual_kg * h_actual + kg_agregar
        masa_final = masa_actual_kg + kg_agregar
        accion = "agregar_agua"
        material_clave = "agua"
        material_nombre = "Agua limpia (riego gradual)"
    else:
        return {
            "requiere_ajuste_humedad": False,
            "accion": "mantener",
            "material_clave": None,
            "material_nombre": None,
            "kg_agregar": 0.0,
            "humedad_resultante_pct": round(humedad_actual_pct, 1),
            "masa_final_kg": round(masa_actual_kg, 1),
            "cn_estimado_resultante": round(cn_actual, 1) if cn_actual is not None else None,
            "nota": "La humedad actual ya está dentro del rango objetivo (40–60 %).",
        }

    humedad_res = 100.0 * agua_final / masa_final
    cn_res = None
    if cn_actual is not None and cn_actual > 0:
        if accion == "agregar_agua":
            cn_res = round(cn_actual, 1)
        else:
            # Si C/N actual es conocido y asumimos ~2% N base seca típico si no se desglosó lote
            seco_actual = masa_actual_kg * (1.0 - h_actual)
            n_est_actual = seco_actual * 0.02
            c_est_actual = n_est_actual * cn_actual
            c_total = c_est_actual + kg_agregar * mat.c_por_kg
            n_total = n_est_actual + kg_agregar * mat.n_por_kg
            cn_res = round(c_total / n_total, 1) if n_total > 0 else None

    return {
        "requiere_ajuste_humedad": True,
        "accion": accion,
        "material_clave": material_clave,
        "material_nombre": material_nombre,
        "kg_agregar": round(kg_agregar, 1),
        "humedad_resultante_pct": round(humedad_res, 1),
        "masa_final_kg": round(masa_final, 1),
        "cn_estimado_resultante": cn_res,
        "nota": (
            f"Cálculo determinista por balance de masa ({MMAYA}, Anexo 1). "
            "Verificar con prueba de puño durante el volteo."
        ),
    }


def _mostrar(titulo: str, r: Resultado, base: Resultado | None = None) -> None:
    print(f"\n{titulo}")
    print(f"  Residuo aceptado: {fmt_es(r.aceptado_kg)} kg | mezcla total {fmt_es(r.total_kg)} kg")
    if base and base.cumple and base.aceptado_kg > 0:
        mejora = r.aceptado_kg - base.aceptado_kg
        print(f"  Mejora frente a la fija: {fmt_es(mejora)} kg ({fmt_es(100 * mejora / base.aceptado_kg)} %)")
    if r.cn is not None:
        print(
            f"  C/N {fmt_es(r.cn, 1)} | humedad {fmt_es(r.humedad_pct, 1)} % "
            f"| cumple rangos: {'sí' if r.cumple else 'no'}"
        )
    for clave, kg in r.kg.items():
        print(f"    {clave:<18} {fmt_es(kg):>9} kg")
    for texto in r.limitantes:
        print(f"  - {texto}")


if __name__ == "__main__":
    from minka.impacto import simular_balance_escenario

    disponibles, capacidad, receta = escenario_demo()
    fija = receta_fija(disponibles, receta, capacidad)
    segura = optimizar_segura(disponibles, capacidad, receta_base=receta)
    print(f"Escenario ilustrativo · capacidad {fmt_es(capacidad)} kg/día")
    for d in disponibles:
        print(f"  {d.material.nombre}: {fmt_es(d.kg)} kg")
    proporciones = " : ".join(fmt_es(p) for p in receta.values())
    _mostrar(f"Receta fija ({proporciones})", fija)
    _mostrar("Minka sin margen", optimizar(disponibles, capacidad), fija)
    _mostrar("Minka con margen (web)", segura, fija)
    impacto = simular_balance_escenario(
        residuo_disponible_kg=sum(d.kg for d in disponibles if d.entrante),
        aceptado_optimizado_kg=segura.aceptado_kg,
        aceptado_base_kg=fija.aceptado_kg,
    )
    print(
        f"\nImpacto estimado: {fmt_es(impacto['desvio_adicional_kg_dia'], 1)} kg/día, "
        f"{fmt_es(impacto['desvio_adicional_proyectado_t_anio'], 1)} t/año."
    )
    print(impacto["supuestos"][0])
