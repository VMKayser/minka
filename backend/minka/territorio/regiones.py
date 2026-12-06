"""Catálogo territorial de municipios de Bolivia, clima (NASA POWER) y suelo (ISRIC SoilGrids v2.0).

Usa exclusivamente fuentes abiertas ya listadas en README.md / data/README.md:
- Inventario Nacional de Botaderos (MMAyA / Helvetas, 2025): `data/inventario/botaderos_301.csv`
- NASA POWER Agroclimatology (acceso abierto): temperatura, humedad relativa y precipitación
- ISRIC SoilGrids v2.0 (CC BY 4.0): textura (arcilla, arena, limo), densidad aparente, SOC y pH
"""

from __future__ import annotations

import csv
import json
import math
import re
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

RAIZ = Path(__file__).resolve().parents[3]
BOTADEROS_CSV = RAIZ / "data" / "inventario" / "botaderos_301.csv"
ZONAS_SCZ_JSON = RAIZ / "data" / "processed" / "zonas_agricolas_scz.json"
REGIONES_CACHE_JSON = RAIZ / "data" / "processed" / "regiones_bolivia_clima_suelo.json"

FUENTE_BOTADEROS = "Inventario Nacional de Botaderos (MMAyA / Helvetas, 2025)"
URL_BOTADEROS = (
    "https://www.helvetas.org/Publications-PDFs/Latin-America/Bolivia/"
    "basura_cero/Publicaciones%202026/0312inventario%20de%20Botaderos_web.pdf"
)
FUENTE_NASA = "NASA POWER Agroclimatology (acceso abierto)"
URL_NASA_DOCS = "https://power.larc.nasa.gov/"
FUENTE_SOILGRIDS = "ISRIC SoilGrids v2.0 (250 m, CC BY 4.0)"
URL_SOILGRIDS_DOCS = "https://docs.isric.org/globaldata/soilgrids/"

_CACHE_MEMORIA: dict[str, dict] = {}


def _normalizar_txt(texto: str) -> str:
    txt = unicodedata.normalize("NFD", (texto or "").strip().lower())
    txt = "".join(ch for ch in txt if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", txt)).strip()


def _limpiar_coord(valor: str) -> float | None:
    m = re.search(r"-?\d+(?:[.,]\d+)?", str(valor or ""))
    if not m:
        return None
    try:
        return float(m.group(0).replace(",", "."))
    except ValueError:
        return None


def _limpiar_entero(valor: str) -> int:
    dig = re.sub(r"[^\d]", "", str(valor or ""))
    return int(dig) if dig else 0


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(min(1.0, math.sqrt(a))), 1)


def _titulo_municipio(raw: str) -> str:
    partes = str(raw or "").strip().split()
    minusculas = {"de", "del", "la", "las", "los", "y", "el", "en"}
    out = []
    for i, w in enumerate(partes):
        wl = w.lower()
        out.append(wl if i > 0 and wl in minusculas else wl.capitalize())
    return " ".join(out)


def cargar_municipios_bolivia() -> list[dict]:
    """Carga municipios únicos y coordenadas válidas dentro de Bolivia desde fuentes locales."""
    por_clave: dict[tuple[str, str], dict] = {}

    if ZONAS_SCZ_JSON.exists():
        try:
            zonas = json.loads(ZONAS_SCZ_JSON.read_text(encoding="utf-8")).get("zonas", [])
            for z in zonas:
                if z.get("id") == "santa-cruz-metropolitano":
                    lat, lon = float(z["lat"]), float(z["lon"])
                    clave = ("santa cruz", "santa cruz de la sierra")
                    por_clave[clave] = {
                        "departamento": "Santa Cruz",
                        "municipio": "Santa Cruz de la Sierra",
                        "poblacion": int(z.get("poblacion") or 1600000),
                        "lat": round(lat, 6),
                        "lon": round(lon, 6),
                        "fuente_coord": (
                            "ISRIC SoilGrids / Zona agrícola metropolitana "
                            "(data/processed/zonas_agricolas_scz.json)"
                        ),
                    }
        except (OSError, ValueError, KeyError, json.JSONDecodeError):
            pass

    if BOTADEROS_CSV.exists():
        with BOTADEROS_CSV.open("r", encoding="utf-8") as fh:
            for row in csv.DictReader(fh, delimiter=";"):
                dept = (row.get("departamento") or "").strip()
                mun_raw = (row.get("municipio") or "").strip()
                if not dept or not mun_raw:
                    continue
                lat = _limpiar_coord(row.get("lat", ""))
                lon = _limpiar_coord(row.get("lon", ""))
                if lat is None or lon is None:
                    continue
                # Filtro estricto de bounding box de Bolivia (ver data/README.md)
                if not (-23.5 <= lat <= -9.0 and -70.5 <= lon <= -57.0):
                    continue
                mun = _titulo_municipio(mun_raw)
                pob = _limpiar_entero(row.get("poblacion", ""))
                clave = (_normalizar_txt(dept), _normalizar_txt(mun))
                prev = por_clave.get(clave)
                if prev is None or pob > prev["poblacion"]:
                    por_clave[clave] = {
                        "departamento": dept,
                        "municipio": mun,
                        "poblacion": pob,
                        "lat": round(lat, 6),
                        "lon": round(lon, 6),
                        "fuente_coord": FUENTE_BOTADEROS,
                    }

    return sorted(por_clave.values(), key=lambda x: (x["departamento"], x["municipio"]))


def listar_regiones_por_departamento() -> dict:
    """Devuelve departamentos y municipios disponibles para el selector de la UI."""
    muns = cargar_municipios_bolivia()
    por_dept: dict[str, list[dict]] = {}
    for m in muns:
        por_dept.setdefault(m["departamento"], []).append(
            {
                "municipio": m["municipio"],
                "departamento": m["departamento"],
                "poblacion": m["poblacion"],
                "lat": m["lat"],
                "lon": m["lon"],
            }
        )
    cacheadas = _cargar_cache_disco()
    return {
        "departamentos": sorted(por_dept.keys()),
        "por_departamento": {k: por_dept[k] for k in sorted(por_dept.keys())},
        "total_municipios": len(muns),
        "total_precalculadas": len(cacheadas),
        "fuentes": [
            {"nombre": FUENTE_BOTADEROS, "url": URL_BOTADEROS, "licencia": "Publicación pública oficial"},
            {"nombre": FUENTE_NASA, "url": URL_NASA_DOCS, "licencia": "Acceso abierto (NASA)"},
            {"nombre": FUENTE_SOILGRIDS, "url": URL_SOILGRIDS_DOCS, "licencia": "CC BY 4.0"},
        ],
    }


def _clave_cache(dept: str, mun: str) -> str:
    return f"{_normalizar_txt(dept)}::{_normalizar_txt(mun)}"


def _cargar_cache_disco() -> dict[str, dict]:
    if not REGIONES_CACHE_JSON.exists():
        return {}
    try:
        datos = json.loads(REGIONES_CACHE_JSON.read_text(encoding="utf-8"))
        out = {}
        for item in datos.get("regiones", []):
            out[_clave_cache(item["departamento"], item["municipio"])] = item
        return out
    except (OSError, ValueError, KeyError, json.JSONDecodeError):
        return {}


def consultar_nasa_poder(lat: float, lon: float, timeout: float = 10.0) -> dict:
    """Consulta climatología multianual de NASA POWER para un punto exacto."""
    url = (
        "https://power.larc.nasa.gov/api/temporal/climatology/point"
        "?parameters=T2M,T2M_MIN,T2M_MAX,RH2M,PRECTOTCORR"
        f"&community=AG&longitude={round(lon, 4)}&latitude={round(lat, 4)}&format=JSON"
    )
    with urlopen(
        Request(url, headers={"User-Agent": "Minka/1.0 (NASA POWER climatology)"}), timeout=timeout
    ) as r:
        raw = json.load(r)
    p = raw["properties"]["parameter"]
    t2m = float(p["T2M"]["ANN"])
    t_min = float(p["T2M_MIN"]["ANN"])
    t_max = float(p["T2M_MAX"]["ANN"])
    rh = float(p["RH2M"]["ANN"])
    prec_dia = float(p["PRECTOTCORR"]["ANN"])
    prec_anual = round(prec_dia * 365.0, 1)

    # Identifica extremos mensuales para reportar estación más seca y más lluviosa
    meses = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")
    prec_mes = [float(p["PRECTOTCORR"].get(m, prec_dia)) * 30.4 for m in meses]
    t_mes = [float(p["T2M"].get(m, t2m)) for m in meses]
    return {
        "t2m_c": round(t2m, 2),
        "t2m_min_c": round(t_min, 2),
        "t2m_max_c": round(t_max, 2),
        "t2m_mes_frio_c": round(min(t_mes), 2),
        "t2m_mes_calido_c": round(max(t_mes), 2),
        "rh2m_pct": round(rh, 1),
        "precip_mm_dia": round(prec_dia, 2),
        "precip_anual_mm": prec_anual,
        "precip_mes_seco_mm": round(min(prec_mes), 1),
        "precip_mes_lluvioso_mm": round(max(prec_mes), 1),
        "url_fuente": url,
    }


def consultar_soilgrids_punto(lat: float, lon: float, timeout: float = 15.0) -> dict:
    """Consulta propiedades de suelo (0-5 cm con respaldo 5-15 cm) en ISRIC SoilGrids v2.0."""
    url = "https://rest.isric.org/soilgrids/v2.0/properties/query?" + urlencode(
        {
            "lon": round(lon, 5),
            "lat": round(lat, 5),
            "property": ["soc", "phh2o", "bdod", "clay", "sand", "silt"],
            "depth": ["0-5cm", "5-15cm"],
            "value": ["mean"],
        },
        doseq=True,
    )
    with urlopen(Request(url, headers={"User-Agent": "Minka/1.0 (SoilGrids query)"}), timeout=timeout) as r:
        raw = json.load(r)
    vals: dict[str, float | None] = {}
    for lyr in raw["properties"]["layers"]:
        df = lyr["unit_measure"]["d_factor"] or 1.0
        v0 = lyr["depths"][0]["values"].get("mean")
        v1 = lyr["depths"][1]["values"].get("mean") if len(lyr["depths"]) > 1 else None
        v = v0 if v0 is not None else v1
        vals[lyr["name"]] = round(float(v) / float(df), 2) if v is not None else None
    return {
        "arcilla_pct": vals.get("clay"),
        "arena_pct": vals.get("sand"),
        "limo_pct": vals.get("silt"),
        "densidad_aparente_kg_dm3": vals.get("bdod"),
        "soc_g_kg": vals.get("soc"),
        "ph": vals.get("phh2o"),
        "url_fuente": url,
    }


def clasificar_suelo_y_clima(clima: dict, suelo: dict) -> dict:
    """Clasifica clima y atributos físicos de suelo desde las mediciones reales."""
    t2m = clima.get("t2m_c")
    t_min = clima.get("t2m_min_c")
    rh = clima.get("rh2m_pct")
    prec = clima.get("precip_anual_mm")

    if t2m is not None and (t2m < 13.0 or (t_min is not None and t_min < 1.0 and t2m < 15.5)):
        termico = "frío"
    elif t2m is not None and t2m >= 21.5:
        termico = "cálido"
    else:
        termico = "templado"

    if prec is not None and (prec < 550.0 or (rh is not None and rh < 58.0)):
        hidrico = "seco / semiárido"
    elif (prec is not None and prec >= 1150.0) or (rh is not None and rh >= 72.0):
        hidrico = "húmedo / lluvioso"
    else:
        hidrico = "subhúmedo"

    arcilla = suelo.get("arcilla_pct")
    arena = suelo.get("arena_pct")
    limo = suelo.get("limo_pct")
    bdod = suelo.get("densidad_aparente_kg_dm3")
    soc = suelo.get("soc_g_kg")
    ph = suelo.get("ph")

    if arena is not None and arena >= 50.0:
        textura = "arenoso / muy poroso"
    elif arcilla is not None and arcilla >= 35.0:
        textura = "arcilloso / pesado"
    elif limo is not None and limo >= 45.0:
        textura = "limoso / franco-limoso"
    elif arcilla is not None or arena is not None:
        textura = "franco / equilibrado"
    else:
        textura = "sin dato de textura en píxel (área urbana)"

    if bdod is not None and bdod >= 1.38:
        compactacion = "alta (suelo compacto)"
    elif bdod is not None and bdod <= 1.18:
        compactacion = "baja (suelo suelto y poroso)"
    elif bdod is not None:
        compactacion = "moderada"
    else:
        compactacion = "sin dato de densidad aparente en píxel"

    if ph is None:
        ph_tipo = "sin dato de pH"
    elif ph < 5.8:
        ph_tipo = "ácido"
    elif ph > 7.8:
        ph_tipo = "alcalino"
    else:
        ph_tipo = "neutro a moderado"

    return {
        "clima_termico": termico,
        "clima_hidrico": hidrico,
        "clima_etiqueta": f"Clima {termico} y {hidrico}",
        "suelo_textura": textura,
        "suelo_compactacion": compactacion,
        "suelo_ph_tipo": ph_tipo,
        "suelo_bajo_carbono": bool(soc is not None and soc < 15.0),
    }


def _buscar_municipio_en_catalogo(
    departamento: str | None, region: str | None, catalogo: list[dict]
) -> tuple[dict | None, str | None]:
    dept_norm = _normalizar_txt(departamento or "")
    reg_norm = _normalizar_txt(region or "")
    pool = [m for m in catalogo if not dept_norm or _normalizar_txt(m["departamento"]) == dept_norm]
    if not pool:
        pool = catalogo
    if not reg_norm:
        elegido = max(pool, key=lambda m: m["poblacion"])
        return elegido, None

    # 1. Coincidencia exacta o por inclusión
    exactos = [m for m in pool if _normalizar_txt(m["municipio"]) == reg_norm]
    if exactos:
        return exactos[0], None
    parciales = [
        m
        for m in pool
        if reg_norm in _normalizar_txt(m["municipio"]) or _normalizar_txt(m["municipio"]) in reg_norm
    ]
    if parciales:
        return max(parciales, key=lambda m: len(_normalizar_txt(m["municipio"]))), None

    # 2. Aproximación difusa (ej. "sopachui" -> "Sopachuy", "potosi" -> "Potosí") dentro de Bolivia
    busqueda_global = pool if dept_norm else catalogo
    mejor = None
    mejor_ratio = 0.0
    for m in busqueda_global:
        ratio = SequenceMatcher(None, reg_norm, _normalizar_txt(m["municipio"])).ratio()
        if ratio > mejor_ratio:
            mejor_ratio = ratio
            mejor = m
    if mejor is not None and mejor_ratio >= 0.68:
        nota = f"Se emparejó «{region.strip()}» con {mejor['municipio']} ({mejor['departamento']})."
        return mejor, nota

    # 3. Sin coincidencia: usar municipio de mayor población en el departamento elegido
    if dept_norm and pool:
        respaldo = max(pool, key=lambda m: m["poblacion"])
        return (
            respaldo,
            f"«{region.strip()}» no figura en el Inventario Nacional (301 registros); se usa "
            f"la referencia más representativa del departamento: {respaldo['municipio']}.",
        )
    return None, None


def resolver_contexto_regional(
    departamento: str | None = None,
    region: str | None = None,
    *,
    consultar_en_vivo: bool = False,
) -> dict | None:
    """Devuelve datos reales de clima (NASA POWER) y suelo (SoilGrids) para la región solicitada."""
    if not (departamento and departamento.strip()) and not (region and region.strip()):
        return None

    catalogo = cargar_municipios_bolivia()
    municipio, nota_busqueda = _buscar_municipio_en_catalogo(departamento, region, catalogo)
    if municipio is None:
        return {
            "encontrado": False,
            "mensaje": (
                f"No se encontró «{region or departamento}» en el Inventario Nacional "
                "(301 municipios de Bolivia)."
            ),
        }

    clave = _clave_cache(municipio["departamento"], municipio["municipio"])
    cache_disco = _cargar_cache_disco()
    registro = _CACHE_MEMORIA.get(clave) or cache_disco.get(clave)
    es_referencia_cercana = False
    dist_ref_km = 0.0
    municipio_fuente = municipio["municipio"]

    if registro is None and consultar_en_vivo:
        try:
            clima_vivo = consultar_nasa_poder(municipio["lat"], municipio["lon"], timeout=8.0)
            suelo_vivo = consultar_soilgrids_punto(municipio["lat"], municipio["lon"], timeout=9.0)
            registro = {
                "departamento": municipio["departamento"],
                "municipio": municipio["municipio"],
                "poblacion": municipio["poblacion"],
                "lat": municipio["lat"],
                "lon": municipio["lon"],
                "clima": clima_vivo,
                "suelo": suelo_vivo,
            }
            _CACHE_MEMORIA[clave] = registro
        except Exception:
            registro = None

    if registro is None and cache_disco:
        # Busca el punto precalculado más cercano en el mismo departamento (o en el país si faltara)
        candidatos = [
            v
            for v in cache_disco.values()
            if _normalizar_txt(v["departamento"]) == _normalizar_txt(municipio["departamento"])
        ] or list(cache_disco.values())
        registro = min(
            candidatos,
            key=lambda v: _haversine_km(municipio["lat"], municipio["lon"], v["lat"], v["lon"]),
        )
        es_referencia_cercana = True
        dist_ref_km = _haversine_km(municipio["lat"], municipio["lon"], registro["lat"], registro["lon"])
        municipio_fuente = registro["municipio"]

    if registro is None:
        return {
            "encontrado": False,
            "mensaje": "No hay datos regionales locales precargados para esa zona.",
        }

    clima = registro["clima"]
    suelo = registro["suelo"]
    # Si un píxel urbano devuelve todos los campos SoilGrids en None, respalda al punto cercano
    if (
        suelo.get("arcilla_pct") is None
        and suelo.get("arena_pct") is None
        and suelo.get("soc_g_kg") is None
        and cache_disco
    ):
        con_suelo = [
            v
            for v in cache_disco.values()
            if v["suelo"].get("arcilla_pct") is not None and v["suelo"].get("soc_g_kg") is not None
        ]
        if con_suelo:
            cercano = min(
                con_suelo,
                key=lambda v: _haversine_km(municipio["lat"], municipio["lon"], v["lat"], v["lon"]),
            )
            dist_suelo = _haversine_km(municipio["lat"], municipio["lon"], cercano["lat"], cercano["lon"])
            suelo = dict(cercano["suelo"])
            suelo["nota_pixel_suelo"] = (
                "El centro urbano original devolvió píxel sin dato en SoilGrids; se muestra "
                f"el suelo agrícola más cercano ({cercano['municipio']}, a {dist_suelo} km)."
            )

    clasif = clasificar_suelo_y_clima(clima, suelo)
    notas = []
    if nota_busqueda:
        notas.append(nota_busqueda)
    if es_referencia_cercana:
        notas.append(
            f"Sin consulta en línea para {municipio['municipio']}: se muestran datos reales "
            f"del punto medido más cercano ({municipio_fuente}, a {dist_ref_km} km)."
        )
    if suelo.get("nota_pixel_suelo"):
        notas.append(suelo["nota_pixel_suelo"])

    return {
        "encontrado": True,
        "departamento": municipio["departamento"],
        "municipio": municipio["municipio"],
        "municipio_datos": municipio_fuente,
        "poblacion": municipio["poblacion"],
        "lat": municipio["lat"],
        "lon": municipio["lon"],
        "es_referencia_cercana": es_referencia_cercana,
        "distancia_referencia_km": dist_ref_km,
        "nota_busqueda": " ".join(notas) if notas else None,
        "clima": clima,
        "suelo": suelo,
        "clasificacion": clasif,
        "fuentes": [
            {
                "nombre": f"{FUENTE_NASA} — punto ({registro['lat']}, {registro['lon']})",
                "url": clima.get("url_fuente") or URL_NASA_DOCS,
                "licencia": "Acceso abierto (NASA)",
            },
            {
                "nombre": f"{FUENTE_SOILGRIDS} — punto ({registro['lat']}, {registro['lon']})",
                "url": suelo.get("url_fuente") or URL_SOILGRIDS_DOCS,
                "licencia": "CC BY 4.0 (ISRIC)",
            },
            {
                "nombre": municipio.get("fuente_coord") or FUENTE_BOTADEROS,
                "url": URL_BOTADEROS,
                "licencia": "Publicación pública oficial (MMAyA / Helvetas 2025)",
            },
        ],
    }
