"""Motor híbrido de diagnóstico y recuperación (RAG) para BIO DOCTOR.

Combina:
1. Análisis léxico-sintáctico en español con normalización sin tildes, detección de negaciones por
   cláusula y verificación de consistencia frente a mediciones numéricas de campo.
2. Recuperación RAG determinista (similitud coseno TF-IDF unigramas+bigramas) sobre casos
   estructurados y pasajes indexados por página de la guía oficial MMAyA (2010).
3. Integración con ``minka.mezcla.calcular_correccion`` para calcular cantidades exactas de material
   seco o agua cuando el lote tiene datos de masa y humedad fuera de rango.
4. Abstención explícita ante falta de evidencia, contradicciones o solicitudes de identificación de
   bacterias/patógenos a partir de síntomas visuales u olfativos.
"""

from __future__ import annotations

import math
import os
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass

from minka.doctor.conocimiento import (
    CASOS_DOCTOR,
    CORNELL_CONTROLS,
    FUENTE_GUIA_MMAYA,
    PASOS_CONTROL_MMAYA,
    URL_GUIA_MMAYA,
    CasoGuiaDoctor,
    cargar_fragmentos_mmaya,
)
from minka.mezcla import calcular_correccion

UMBRAL_SIMILITUD_DOCTOR = 0.22
HUMEDAD_BAJA_MAX_PCT = 35.0
HUMEDAD_EXCESO_MIN_PCT = 65.0
TEMP_FRIA_MAX_C = 28.0
TEMP_CONTRADICE_FRIA_MIN_C = 42.0
TEMP_EXCESIVA_MIN_C = 65.0

_STOPWORDS = frozenset(
    {
        "a",
        "al",
        "algo",
        "ante",
        "aqui",
        "asi",
        "buen",
        "buena",
        "cada",
        "como",
        "compost",
        "composta",
        "compostaje",
        "con",
        "cual",
        "cuando",
        "de",
        "del",
        "desde",
        "dia",
        "dias",
        "el",
        "en",
        "entre",
        "es",
        "esa",
        "ese",
        "eso",
        "esta",
        "estaba",
        "estan",
        "este",
        "esto",
        "fue",
        "ha",
        "hace",
        "hasta",
        "hay",
        "hoy",
        "la",
        "las",
        "le",
        "les",
        "lo",
        "los",
        "mas",
        "me",
        "mi",
        "mismo",
        "mucho",
        "muy",
        "nos",
        "nota",
        "o",
        "para",
        "parece",
        "pila",
        "pilas",
        "planta",
        "poco",
        "por",
        "porque",
        "presenta",
        "que",
        "se",
        "segun",
        "ser",
        "si",
        "siente",
        "sobre",
        "su",
        "sus",
        "tambien",
        "tan",
        "tener",
        "tiene",
        "tienen",
        "todo",
        "todos",
        "un",
        "una",
        "uno",
        "unos",
        "va",
        "vemos",
        "ver",
        "y",
        "ya",
    }
)

_SINONIMOS: dict[str, str] = {
    "olores": "olor",
    "olorcito": "olor",
    "fetida": "fetido",
    "fetidez": "fetido",
    "hedores": "hedor",
    "apestosa": "apesta",
    "apestar": "apesta",
    "podrido": "pudricion",
    "podrida": "pudricion",
    "anaerobica": "anaerobio",
    "anaerobicas": "anaerobio",
    "anaerobicos": "anaerobio",
    "amoniacal": "amoniaco",
    "amoniacales": "amoniaco",
    "frio": "fria",
    "frias": "fria",
    "frios": "fria",
    "helada": "fria",
    "seco": "seca",
    "secos": "seca",
    "secas": "seca",
    "reseca": "seca",
    "humedo": "humeda",
    "humedos": "humeda",
    "humedas": "humeda",
    "empapado": "empapada",
    "encharcado": "encharcada",
    "mojado": "mojada",
    "lluvias": "lluvia",
    "llovio": "lluvia",
    "riegos": "riego",
    "lixiviados": "lixiviado",
    "mosca": "moscas",
    "mosquitos": "moscas",
    "larva": "larvas",
    "gusano": "gusanos",
    "insecto": "insectos",
    "residuos": "restos",
    "desechos": "restos",
    "sobras": "restos",
    "descubiertos": "descubierta",
    "destapado": "destapada",
    "calor": "caliente",
    "sobrecalentamiento": "sobrecalentada",
    "sobrecalentado": "sobrecalentada",
    "compactado": "compactada",
    "apelmazado": "apelmazada",
    "microorganismos": "bacteria",
    "microorganismo": "bacteria",
    "bacterias": "bacteria",
    "patogeno": "bacteria",
    "patogenos": "bacteria",
    "salmonella": "bacteria",
    "coliformes": "bacteria",
    "hongos": "bacteria",
}

_CUES_NEGACION = frozenset(
    {
        "sin",
        "no",
        "ni",
        "ningun",
        "ninguna",
        "ninguno",
        "nunca",
        "jamas",
        "tampoco",
        "cero",
        "ausencia",
        "libre",
    }
)

_VERBOS_ESTADO = frozenset(
    {
        "hay",
        "tiene",
        "tienen",
        "esta",
        "estan",
        "es",
        "son",
        "presenta",
        "presentan",
        "parece",
        "siente",
        "muestra",
    }
)

_GRUPO_POR_TOKEN: dict[str, str] = {
    "olor": "olor",
    "mal_olor": "olor",
    "fetido": "olor",
    "hedor": "olor",
    "apesta": "olor",
    "pudricion": "olor",
    "amoniaco": "amoniaco",
    "fria": "fria",
    "baja_temperatura": "fria",
    "seca": "seca",
    "sequedad": "seca",
    "falta_humedad": "seca",
    "humeda": "exceso_humedad",
    "empapada": "exceso_humedad",
    "encharcada": "exceso_humedad",
    "mojada": "exceso_humedad",
    "lixiviado": "exceso_humedad",
    "exceso_humedad": "exceso_humedad",
    "mucha_humedad": "exceso_humedad",
    "muy_humeda": "exceso_humedad",
    "alta_humedad": "exceso_humedad",
    "moscas": "moscas",
    "larvas": "moscas",
    "gusanos": "moscas",
    "insectos": "moscas",
    "caliente": "caliente",
    "sobrecalentada": "caliente",
    "compactada": "compactacion",
    "apelmazada": "compactacion",
}

_REEMPLAZOS_NEUTROS: tuple[tuple[str, str], ...] = (
    (" sin problemas ", " "),
    (" sin novedades ", " "),
    (" todo normal ", " "),
    (" todo bien ", " "),
    (" humedad normal ", " "),
    (" humedad adecuada ", " "),
    (" temperatura normal ", " "),
    (" olor a tierra humeda ", " "),
    (" olor a tierra ", " "),
    (" sin olor ", " __neg_olor__ "),
    (" sin malos olores ", " __neg_olor__ "),
    (" sin mal olor ", " __neg_olor__ "),
    (" sin exceso de humedad ", " __neg_exceso_humedad__ "),
    (" sin moscas ", " __neg_moscas__ "),
)

_REEMPLAZOS_ESPECIALES: tuple[tuple[str, str], ...] = (
    (" no calienta ", " pila fria baja_temperatura "),
    (" no levanta temperatura ", " pila fria baja_temperatura "),
    (" no sube la temperatura ", " pila fria baja_temperatura "),
    (" baja temperatura ", " pila fria baja_temperatura "),
    (" sin aireacion ", " falta_aireacion oxigeno "),
    (" falta de aireacion ", " falta_aireacion oxigeno "),
    (" falta de aire ", " falta_aireacion oxigeno "),
    (" falta de oxigeno ", " falta_aireacion oxigeno "),
    (" poca aireacion ", " falta_aireacion oxigeno "),
    (" falta de humedad ", " falta_humedad seca "),
    (" poca humedad ", " falta_humedad seca "),
    (" baja humedad ", " falta_humedad seca "),
    (" mal olor ", " mal_olor olor "),
    (" malos olores ", " mal_olor olor "),
    (" huele mal ", " mal_olor olor "),
    (" olor a amoniaco ", " amoniaco olor "),
    (" exceso de humedad ", " exceso_humedad "),
    (" humedad excesiva ", " exceso_humedad "),
    (" mucha humedad ", " mucha_humedad "),
    (" muy humeda ", " muy_humeda humeda "),
    (" muy humedo ", " muy_humeda humeda "),
    (" alta humedad ", " alta_humedad "),
    (" restos en superficie ", " restos_superficie "),
    (" residuos en superficie ", " restos_superficie "),
    (" restos frescos ", " restos_frescos "),
    (" muy caliente ", " muy_caliente sobrecalentada "),
    (" temperatura alta ", " sobrecalentada caliente "),
    (" temperatura excesiva ", " sobrecalentada caliente "),
)


def _normalizar_sin_acentos(texto: str) -> str:
    descompuesto = unicodedata.normalize("NFKD", texto.lower())
    return "".join(c for c in descompuesto if not unicodedata.combining(c))


@dataclass
class _AnalisisTexto:
    tokens_positivos: list[str]
    afirmados: set[str]
    negados: set[str]
    consulta_bacterias: bool


def _analizar_texto(texto: str) -> _AnalisisTexto:
    norm = _normalizar_sin_acentos(texto).replace("\r", ".").replace("\n", ".")
    tokens_pos: list[str] = []
    afirmados: set[str] = set()
    negados: set[str] = set()
    consulta_bacterias = False

    for clausula in re.split(r"[.,;!:?]+", norm):
        palabras_base = re.findall(r"[a-z0-9_]+", clausula)
        if not palabras_base:
            continue
        espaciada = " " + " ".join(palabras_base) + " "
        for p, r in _REEMPLAZOS_NEUTROS:
            espaciada = espaciada.replace(p, r)
        for p, r in _REEMPLAZOS_ESPECIALES:
            espaciada = espaciada.replace(p, r)

        for sub in re.split(r"\s+(?:pero|aunque|sin embargo|mientras)\s+", espaciada.strip()):
            palabras = sub.split()
            negando = False
            despues_de_y = False
            pasos = 0
            sub_pos: list[str] = []

            for raw in palabras:
                if raw == "__neg_olor__":
                    negados.add("olor")
                    continue
                if raw == "__neg_exceso_humedad__":
                    negados.add("exceso_humedad")
                    continue
                if raw == "__neg_moscas__":
                    negados.add("moscas")
                    continue

                pal = _SINONIMOS.get(raw, raw)
                if pal == "bacteria":
                    consulta_bacterias = True
                if pal in _CUES_NEGACION:
                    negando = True
                    despues_de_y = False
                    pasos = 0
                    continue
                if pal == "y":
                    despues_de_y = True
                    continue
                if pal == "con" and negando:
                    negando = False
                    despues_de_y = False
                    continue
                if pal in _VERBOS_ESTADO:
                    if despues_de_y or pasos >= 2:
                        negando = False
                    despues_de_y = False
                    continue

                pasos += 1
                grupo = _GRUPO_POR_TOKEN.get(pal)
                if negando:
                    if grupo is not None:
                        negados.add(grupo)
                    continue
                if grupo is not None:
                    afirmados.add(grupo)
                if pal not in _STOPWORDS:
                    sub_pos.append(pal)

            if "restos" in sub_pos and "superficie" in sub_pos:
                sub_pos.append("restos_superficie")
            tokens_pos.extend(sub_pos)

    return _AnalisisTexto(tokens_pos, afirmados, negados, consulta_bacterias)


def _terminos(tokens: list[str]) -> list[str]:
    out = list(tokens)
    for i in range(len(tokens) - 1):
        out.append(f"{tokens[i]}_{tokens[i + 1]}")
    return out


class _IndiceRagDoctor:
    """Índice TF-IDF sobre casos estructurados y pasajes reales del PDF del MMAyA."""

    def __init__(self, casos: tuple[CasoGuiaDoctor, ...]) -> None:
        docs_tokens: list[tuple[str, Counter[str]]] = []
        df: Counter[str] = Counter()

        for caso in casos:
            for frase in caso.frases_referencia:
                toks = [_SINONIMOS.get(t, t) for t in frase.split() if t not in _STOPWORDS]
                cnt = Counter(_terminos(toks))
                docs_tokens.append((caso.identificador, cnt))
                for t in cnt:
                    df[t] += 1

        n_docs = len(docs_tokens)
        self._idf = {t: math.log((n_docs + 1) / (f + 1)) + 1.0 for t, f in df.items()}
        self._docs: list[tuple[str, dict[str, float], float]] = []
        for cid, cnt in docs_tokens:
            vec = {t: (1.0 + math.log(c)) * self._idf[t] for t, c in cnt.items()}
            norma = math.sqrt(sum(v * v for v in vec.values()))
            self._docs.append((cid, vec, norma))

        # Indexar también pasajes completos de conocimiento_mmaya.json para citas textuales
        self._pasajes = cargar_fragmentos_mmaya()

    def puntuar(self, tokens: list[str]) -> dict[str, float]:
        if not tokens:
            return {}
        cnt = Counter(_terminos(tokens))
        q_vec = {t: (1.0 + math.log(c)) * self._idf.get(t, 1.0) for t, c in cnt.items()}
        q_norm = math.sqrt(sum(v * v for v in q_vec.values()))
        if q_norm == 0.0:
            return {}

        mejores: dict[str, float] = {}
        for cid, d_vec, d_norm in self._docs:
            if d_norm == 0.0:
                continue
            prod = sum(w * d_vec[t] for t, w in q_vec.items() if t in d_vec)
            sim = prod / (q_norm * d_norm)
            if sim > mejores.get(cid, 0.0):
                mejores[cid] = sim
        return mejores

    def recuperar_pasaje_pdf(self, pagina: int) -> dict | None:
        for frag in self._pasajes:
            if frag.get("pagina") == pagina:
                return {"pagina": pagina, "titulo": frag.get("titulo"), "fuente": frag.get("fuente")}
        return None


_INDICE = _IndiceRagDoctor(CASOS_DOCTOR)
_CASOS_POR_ID = {c.identificador: c for c in CASOS_DOCTOR}


def _detectar_contradiccion(
    analisis: _AnalisisTexto,
    humedad_pct: float | None,
    temperatura_c: float | None,
) -> str | None:
    solape = sorted(analisis.afirmados & analisis.negados)
    if solape:
        return f"El reporte afirma y niega simultáneamente: {', '.join(solape)}."
    if "seca" in analisis.afirmados and "exceso_humedad" in analisis.afirmados:
        return "El texto describe condición seca y exceso de humedad simultáneamente."
    if "fria" in analisis.afirmados and "caliente" in analisis.afirmados:
        return "El texto describe pila fría y sobrecalentada simultáneamente."
    if humedad_pct is not None:
        if "seca" in analisis.afirmados and humedad_pct >= HUMEDAD_EXCESO_MIN_PCT:
            return (
                f"El texto indica sequedad pero humedad={humedad_pct:.1f} % "
                f"supera {HUMEDAD_EXCESO_MIN_PCT:.0f} %."
            )
        if "exceso_humedad" in analisis.afirmados and humedad_pct <= HUMEDAD_BAJA_MAX_PCT:
            return (
                f"El texto indica exceso de humedad pero humedad={humedad_pct:.1f} % "
                f"es <= {HUMEDAD_BAJA_MAX_PCT:.0f} %."
            )
        if "exceso_humedad" in analisis.negados and humedad_pct >= HUMEDAD_EXCESO_MIN_PCT:
            return f"El texto descarta exceso de humedad pero humedad={humedad_pct:.1f} % es alta."
        if "seca" in analisis.negados and humedad_pct <= HUMEDAD_BAJA_MAX_PCT:
            return f"El texto descarta sequedad pero humedad={humedad_pct:.1f} % es baja."
    if temperatura_c is not None:
        if "fria" in analisis.afirmados and temperatura_c >= TEMP_CONTRADICE_FRIA_MIN_C:
            return (
                f"El texto indica pila fría pero temperatura={temperatura_c:.1f} °C "
                "corresponde a fase térmica."
            )
        if "caliente" in analisis.afirmados and temperatura_c <= TEMP_FRIA_MAX_C:
            return f"El texto indica sobrecalentamiento pero temperatura={temperatura_c:.1f} °C es baja."
        if "fria" in analisis.negados and temperatura_c <= TEMP_FRIA_MAX_C:
            return (
                f"El texto descarta enfriamiento pero temperatura={temperatura_c:.1f} °C "
                f"es <= {TEMP_FRIA_MAX_C:.0f} °C."
            )
    return None


def _sintesis_llm_opcional(prompt_contexto: str) -> str | None:
    """Síntesis opcional solo si se configuró una clave en .env y el modo LLM está habilitado."""
    proveedor = os.getenv("MINKA_LLM_PROVIDER", "none").strip().lower()
    if proveedor in ("", "none"):
        return None
    # Mantiene abstención segura sin dependencias obligatorias de red
    return None


def diagnosticar_pila(
    texto: str,
    *,
    humedad_pct: float | None = None,
    temperatura_c: float | None = None,
    masa_lote_kg: float | None = None,
    cn_actual: float | None = None,
    material_seco_clave: str = "cascarilla_arroz",
    dia_proceso: int | None = None,
) -> dict:
    """Diagnostica problemas de compostaje con citas de la guía MMAyA y calcula corrección en kg."""
    if not isinstance(texto, str):
        raise ValueError("texto debe ser una cadena.")
    if humedad_pct is not None and (not math.isfinite(humedad_pct) or not (0.0 <= humedad_pct <= 100.0)):
        raise ValueError("humedad_pct debe estar entre 0 y 100.")
    if temperatura_c is not None and not math.isfinite(temperatura_c):
        raise ValueError("temperatura_c debe ser un número finito.")
    if masa_lote_kg is not None and (not math.isfinite(masa_lote_kg) or masa_lote_kg <= 0):
        raise ValueError("masa_lote_kg debe ser mayor que cero.")

    analisis = _analizar_texto(texto)
    contradiccion = _detectar_contradiccion(analisis, humedad_pct, temperatura_c)
    if contradiccion is not None:
        return {
            "estado": "abstencion",
            "diagnostico_id": None,
            "hipotesis": (
                f"Abstención por contradicción en los datos: {contradiccion} "
                "No se identifican bacterias a partir de síntomas."
            ),
            "verificar_primero": "Repetir mediciones de humedad (prueba de puño) y temperatura en núcleo.",
            "accion": "No aplicar correcciones hasta confirmar el estado real de la pila en campo.",
            "contraindicacion": "Evitar añadir agua o secos sobre lecturas contradictorias.",
            "control": "Registrar humedad, temperatura en 3 puntos, edad del lote y último volteo.",
            "citas": [],
            "fuente": FUENTE_GUIA_MMAYA,
            "url": URL_GUIA_MMAYA,
            "pagina": None,
            "correccion_mezcla": None,
            "intervencion_lab": None,
            "requiere_aprobacion_operador": True,
            "metodo": "RAG MMAyA + reglas verificables de consistencia (modo offline determinista)",
        }

    puntajes = _INDICE.puntuar(analisis.tokens_positivos)
    seleccionados = [
        cid
        for cid, sc in sorted(puntajes.items(), key=lambda kv: kv[1], reverse=True)
        if sc >= UMBRAL_SIMILITUD_DOCTOR
    ]

    # Reglas verificables por mediciones numéricas cuando no contradicen el texto
    if (
        humedad_pct is not None
        and humedad_pct >= HUMEDAD_EXCESO_MIN_PCT
        and "exceso_humedad" not in seleccionados
        and "exceso_humedad" not in analisis.negados
    ):
        seleccionados.append("exceso_humedad")
    if (
        humedad_pct is not None
        and humedad_pct <= HUMEDAD_BAJA_MAX_PCT
        and (temperatura_c is None or temperatura_c < 38.0)
        and "fria_y_seca" not in seleccionados
        and "seca" not in analisis.negados
    ):
        seleccionados.append("fria_y_seca")
    if (
        temperatura_c is not None
        and temperatura_c >= TEMP_EXCESIVA_MIN_C
        and "temperatura_excesiva" not in seleccionados
        and "caliente" not in analisis.negados
    ):
        seleccionados.append("temperatura_excesiva")
    if (
        temperatura_c is not None
        and temperatura_c <= TEMP_FRIA_MAX_C
        and (dia_proceso is None or dia_proceso <= 20)
        and "fria_y_seca" not in seleccionados
        and "fria" not in analisis.negados
    ):
        seleccionados.append("fria_y_seca")

    if not seleccionados:
        nota_bact = (
            " No se identifican bacterias ni patógenos a partir de síntomas de campo; "
            "para eso se requiere análisis microbiológico de laboratorio y verificar la etapa termófila."
            if analisis.consulta_bacterias
            else " Tampoco se realiza identificación de bacterias por síntomas."
        )
        return {
            "estado": "abstencion",
            "diagnostico_id": None,
            "hipotesis": (
                "Abstención por falta de evidencia operativa de fallos descritos en la guía." + nota_bact
            ),
            "verificar_primero": "Medir temperatura del núcleo, humedad (prueba de puño) y olor superficial.",
            "accion": (
                "Mantener el monitoreo rutinario y registrar observaciones concretas si aparece olor, "
                "exceso de agua, sequedad, sobrecalentamiento o moscas."
            ),
            "contraindicacion": "No aplicar intervenciones correctivas sin señal fuera de rango.",
            "control": "Continuar plan de control diario según MMAyA (pp. 19-22, 38).",
            "citas": [],
            "fuente": FUENTE_GUIA_MMAYA,
            "url": URL_GUIA_MMAYA,
            "pagina": None,
            "correccion_mezcla": None,
            "intervencion_lab": None,
            "requiere_aprobacion_operador": True,
            "metodo": "RAG MMAyA + reglas verificables (abstención segura)",
        }

    casos = [_CASOS_POR_ID[cid] for cid in seleccionados]
    nota_bact = (
        " Aviso sanitario: no es posible identificar bacterias ni patógenos por síntomas o apariencia; "
        "requiere análisis microbiológico de laboratorio."
        if analisis.consulta_bacterias
        else ""
    )

    correccion = None
    intervencion_lab = None
    if masa_lote_kg is not None and humedad_pct is not None:
        corr = calcular_correccion(
            masa_lote_kg,
            humedad_pct,
            cn_actual=cn_actual,
            material_seco_clave=material_seco_clave,
        )
        correccion = corr
        if corr["requiere_ajuste_humedad"]:
            if corr["accion"] == "agregar_seco":
                intervencion_lab = {
                    "dia": max(1, dia_proceso or 10),
                    "tipo": "agregar_seco",
                    "cantidad": corr["kg_agregar"],
                    "material_clave": corr["material_clave"],
                }
            elif corr["accion"] == "agregar_agua":
                intervencion_lab = {
                    "dia": max(1, dia_proceso or 10),
                    "tipo": "agregar_agua",
                    "cantidad": corr["kg_agregar"],
                    "material_clave": material_seco_clave,
                }
    if intervencion_lab is None and any(
        c.identificador in ("olor_putrefaccion", "temperatura_excesiva", "compactacion_y_tamano")
        for c in casos
    ):
        intervencion_lab = {
            "dia": max(1, dia_proceso or 10),
            "tipo": "volteo",
            "cantidad": 0.0,
            "material_clave": material_seco_clave,
        }

    citas = [
        {
            "id": c.identificador,
            "fuente": c.fuente,
            "pagina": c.pagina,
            "url": c.url,
            "pasaje": c.pasaje_citado,
            "respaldo_pdf": _INDICE.recuperar_pasaje_pdf(c.pagina),
        }
        for c in casos
    ]

    _ = _sintesis_llm_opcional(texto)

    return {
        "estado": "orientacion",
        "diagnostico_id": casos[0].identificador,
        "diagnosticos_detectados": [c.identificador for c in casos],
        "hipotesis": " | ".join(c.hipotesis for c in casos) + nota_bact,
        "verificar_primero": " | ".join(c.verificar_primero for c in casos),
        "accion": " | ".join(c.accion for c in casos),
        "contraindicacion": " | ".join(c.contraindicacion for c in casos),
        "control": " | ".join(c.control for c in casos)
        + " (No identifica bacterias específicas sin laboratorio).",
        "citas": citas,
        "fuente": casos[0].fuente,
        "url": casos[0].url,
        "pagina": casos[0].pagina,
        "correccion_mezcla": correccion,
        "intervencion_lab": intervencion_lab,
        "requiere_aprobacion_operador": True,
        "metodo": "RAG sobre guía MMAyA + balance determinista Minka Mezcla",
        "referencia_adicional": CORNELL_CONTROLS,
    }


def obtener_control_operativo() -> dict:
    """Devuelve el plan de control cronológico basado en MMAyA pp. 19-22, 38."""
    return {
        "pasos": [f"{p['paso']} ({p['pagina']}): {p['descripcion']}" for p in PASOS_CONTROL_MMAYA],
        "detalle": list(PASOS_CONTROL_MMAYA),
        "fuente": FUENTE_GUIA_MMAYA,
        "url": URL_GUIA_MMAYA,
    }
