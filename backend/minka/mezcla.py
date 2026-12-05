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
MMAYA = "Guía para el Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA, 2010)"
LB_YD3_A_KG_M3 = 0.593276421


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
            "Residuos de fruta",
            1.4,
            40,
            80,
            categoria="residuo_humedo",
            rango_cn="20-49",
            rango_humedad="62-88%",
            nota_manejo="C/N más alto que las verduras: combinar con fuente rica en N y seco.",
        ),
        _m(
            "residuo_tomate",
            "Residuo de tomate",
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
            "Estiércol bovino",
            2.4,
            19,
            81,
            categoria="estiercol",
            densidad_lb_yd3=1458,
            rango_cn="11-30",
            rango_humedad="67-87%",
            nota_manejo="Requiere control sanitario y fase termófila verificada antes de uso agrícola.",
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


def resumen_mezcla(kg_por_material: dict[str, float], rangos: Rangos = Rangos()) -> dict:
    """Calcula balance fisicoquímico completo, porcentajes y alertas de una mezcla dada."""
    pares = [(MATERIALES[k], float(v)) for k, v in kg_por_material.items() if float(v) > 1e-6]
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
        alertas.append(f"C/N bajo ({cn:.1f} < {rangos.cn_min:.0f}): exceso de nitrógeno; riesgo de amoníaco.")
    if cn is not None and cn > rangos.cn_max + 1e-6:
        alertas.append(
            f"C/N alto ({cn:.1f} > {rangos.cn_max:.0f}): falta nitrógeno; descomposición más lenta."
        )
    if humedad_pct > rangos.humedad_max + 1e-6:
        alertas.append(
            f"Exceso de humedad ({humedad_pct:.1f} % > {rangos.humedad_max:.0f} %): riesgo anaeróbico."
        )
    if humedad_pct < rangos.humedad_min - 1e-6:
        alertas.append(f"Mezcla seca ({humedad_pct:.1f} % < {rangos.humedad_min:.0f} %): actividad lenta.")
    if frac_est_pct < 15.0:
        alertas.append(f"Bajo estructurante seco ({frac_est_pct:.1f} %): riesgo de compactación y bajo O₂.")
    if any(m.clave == "estiercol_bovino" for m, _ in pares):
        alertas.append(
            "Incluye estiércol: asegurar fase termófila (≥55 °C) y control sanitario previo al uso."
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


def _pasos_y_control(tipo: str, resumen: dict, nota_especifica: str) -> tuple[list[str], list[dict]]:
    """Genera paso a paso de armado y plan de control operativo basado en MMAyA pp. 19-22, 38."""
    kg = resumen["kg"]
    pcts = resumen["porcentajes"]
    detalle_ingredientes = ", ".join(
        f"{MATERIALES[k].nombre}: {v:,.0f} kg ({pcts[k]:.1f}%)" for k, v in kg.items() if v > 0
    )
    hum_txt = f"{resumen['humedad_pct']:.1f} %" if resumen["humedad_pct"] is not None else "—"
    cn_txt = f"{resumen['cn']:.1f}" if resumen["cn"] is not None else "—"
    pasos = [
        (
            "1. Recepción y triaje (MMAyA, p. 20): extender el residuo entrante en playa de descarga y "
            "retirar plásticos, vidrios, metales o impropios antes de pesar."
        ),
        (
            f"2. Homogeneización de tamaño (MMAyA, p. 19): picar o chipear los materiales gruesos "
            f"(10 a 50 mm) para favorecer el aireado sin pulverizar (<3 mm). {nota_especifica}"
        ),
        (
            f"3. Armado de la pila según fórmula optimizada ({detalle_ingredientes or 'sin mezcla válida'}): "
            "alternar capas húmedas con estructurante seco o mezclar con pala hasta lograr textura uniforme."
        ),
        (
            "4. Verificación inicial de campo (MMAyA, p. 20): comprobar prueba de puño (sin escurrimiento "
            f"de agua libre; humedad objetivo calculada {hum_txt}, C/N {cn_txt})."
        ),
        (
            "5. Monitoreo y volteos (MMAyA, pp. 20, 38): medir temperatura del núcleo diariamente, "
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
