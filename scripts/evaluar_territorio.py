#!/usr/bin/env python3
"""Evalúa la segmentación de botaderos (umbral sin IA frente a Random Forest) y estima el crecimiento.

Entradas:
  data/raw/s2/<sitio>/<año>.npz                 compuestos (scripts/descargar_sentinel.py)
  data/referencia/osm_landfill_santa_cruz.geojson  contornos dibujados por personas en OSM
  data/referencia/poligonos_equipo.geojson      contornos dibujados por el equipo (opcional)
    Propiedades útiles: sitio_id (si no, se asigna el sitio más cercano a menos de 1 km)
    y anio_imagen (año de la imagen sobre la que se dibujó; por defecto 2024).

Salidas (data/resultados/territorio/):
  evaluacion.json     métricas por sitio y resumen, dejando un sitio fuera cada vez
  contornos.geojson   referencia, umbral y RF de cada sitio evaluado, y contorno estimado de cada sitio y año
  crecimiento.json    área estimada por año, esquinas de la imagen y fechas de las escenas de cada sitio
  imagenes/<sitio>/<año>.jpg  color natural Sentinel-2, mismo estiramiento para todos los años del sitio

Uso: backend/.venv/bin/python scripts/evaluar_territorio.py
"""

import argparse
import json
import sys
from dataclasses import replace
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))

from minka.territorio.imagenes import esquinas_lonlat, estiramiento, jpeg, rgb_uint8  # noqa: E402
from minka.territorio.indices import caracteristicas, caracteristicas_swir  # noqa: E402
from minka.territorio.segmentacion import (  # noqa: E402
    Chip,
    area_ha,
    centro_px,
    entrenar_rf,
    evaluar,
    mascara_rf,
    motivo_revision,
    poligonos,
    rasterizar,
)
from minka.territorio.sentinel import cargar  # noqa: E402
from minka.territorio.sitios import cargar_sitios, distancia_m  # noqa: E402

S2 = RAIZ / "data" / "raw" / "s2"
REFS = [
    RAIZ / "data" / "referencia" / "osm_landfill_santa_cruz.geojson",
    RAIZ / "data" / "referencia" / "poligonos_equipo.geojson",
]
SALIDA = RAIZ / "data" / "resultados" / "territorio"
AREA_MINIMA_HA = 0.5
ANIO_POR_DEFECTO = 2024
RADIO_MAX_SWIR_PX = 100  # 1 km alrededor de la coordenada para evitar explosiones >40 ha


def geodesica_ha(geom: dict) -> float:
    from pyproj import Geod
    from shapely.geometry import shape

    return abs(Geod(ellps="WGS84").geometry_area_perimeter(shape(geom))[0]) / 1e4


def redondear(geom: dict, dec: int = 6) -> dict:
    def r(c):
        return [round(c[0], dec), round(c[1], dec)] if isinstance(c[0], float) else [r(x) for x in c]

    if not geom.get("coordinates"):
        return geom
    return {"type": geom["type"], "coordinates": r(geom["coordinates"])}


def chip_de(sitio, anio: int, d: dict | None = None) -> Chip | None:
    ruta = S2 / sitio.id / f"{anio}.npz"
    if d is None:
        if not ruta.exists():
            return None
        d = cargar(ruta)
    return Chip(
        sitio_id=sitio.id,
        nombre=sitio.municipio,
        X=caracteristicas(d["bandas"]),
        centro=centro_px(sitio.lat, sitio.lon, d["epsg"], d["transform"]),
        epsg=d["epsg"],
        transform=d["transform"],
        anio=anio,
        extra={"bandas": d["bandas"]},
    )


def referencias(sitios):
    from shapely.geometry import shape

    por_id = {s.id: s for s in sitios}
    elegidas, descartadas = {}, []
    for ruta in REFS:
        if not ruta.exists():
            continue
        for f in json.loads(ruta.read_text(encoding="utf-8"))["features"]:
            p, geom = f.get("properties", {}), f["geometry"]
            punto = shape(geom).representative_point()
            sitio = por_id.get(p.get("sitio_id"))
            if sitio is None:
                d, sitio = min((distancia_m(punto.y, punto.x, s.lat, s.lon), s) for s in sitios)
                if d > 1000:
                    descartadas.append(
                        {
                            "ref": p.get("osm_id") or p.get("nombre"),
                            "motivo": f"a {d:,.0f} m del sitio más cercano",
                        }
                    )
                    continue
            ha = geodesica_ha(geom)
            if ha < AREA_MINIMA_HA:
                descartadas.append(
                    {
                        "ref": p.get("osm_id") or sitio.municipio,
                        "motivo": f"{ha:.2f} ha, menos de {AREA_MINIMA_HA} ha",
                    }
                )
                continue
            # El contorno del equipo reemplaza al de OSM si ambos existen.
            elegidas[sitio.id] = (
                sitio,
                geom,
                int(p.get("anio_imagen", ANIO_POR_DEFECTO)),
                p.get("fuente", ruta.stem),
                ha,
            )
    return list(elegidas.values()), descartadas


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sin-vanguardia", action="store_true", help="omite la comparación con DINOv2")
    args = parser.parse_args()

    sitios = cargar_sitios()
    refs, descartadas = referencias(sitios)
    chips = []
    for sitio, geom, anio, fuente, ha in refs:
        c = chip_de(sitio, anio)
        if c is None:
            descartadas.append({"ref": sitio.municipio, "motivo": f"falta el compuesto {anio}"})
            continue
        c.referencia = rasterizar(geom, c.epsg, c.transform, c.X.shape[1:])
        if area_ha(c.referencia) < 0.95 * ha:
            descartadas.append(
                {
                    "ref": sitio.municipio,
                    "motivo": "el contorno sale del recorte de 3,2 km",
                }
            )
            continue
        c.extra.update({"fuente": fuente, "geometria": geom})
        chips.append(c)

    print(f"Sitios con referencia utilizable: {len(chips)}")
    for d in descartadas:
        print(f"  descartado {d['ref']}: {d['motivo']}")
    if len(chips) < 2:
        sys.exit("Hacen falta al menos 2 sitios con referencia para evaluar.")

    SALIDA.mkdir(parents=True, exist_ok=True)
    ev_base = evaluar(chips)
    # Variante mejorada: 19 características físicas (13 base + SWIR NBR/B11-B12 + vecindario 7×7)
    # con recorte a 1 km del centro. Regla fijada antes de elegir: reemplaza al RF base solo si mejora
    # la IoU mediana y gana en más de la mitad de los sitios en la misma validación LOSO.
    chips_swir = [replace(c, X=caracteristicas_swir(c.extra["bandas"])) for c in chips]
    ev_swir = evaluar(chips_swir, radio_max_px=RADIO_MAX_SWIR_PX)
    iou_base = [f["iou_rf"] for f in ev_base["por_sitio"]]
    iou_swir = [f["iou_rf"] for f in ev_swir["por_sitio"]]
    gana = sum(b > a for a, b in zip(iou_base, iou_swir, strict=True))
    usar_swir = float(np.median(iou_swir)) > float(np.median(iou_base)) and gana > len(chips) / 2

    ev, chips_activos = (ev_swir, chips_swir) if usar_swir else (ev_base, chips)
    radio_activo = RADIO_MAX_SWIR_PX if usar_swir else None

    comparacion = {
        "regla": "RF SWIR + vecindario 7×7 reemplaza al RF base solo si mejora la IoU mediana y gana en"
        " más de la mitad de los sitios (misma validación dejando un sitio fuera).",
        "umbral_sin_ia": {
            "iou_mediana": ev["resumen"]["iou_mediana_umbral"],
            "error_area_mediano_pct": ev["resumen"]["error_area_mediano_pct_umbral"],
        },
        "rf_base": {
            "iou_mediana": float(np.median(iou_base)),
            "iou_media": float(np.mean(iou_base)),
            "error_area_mediano_pct": ev_base["resumen"]["error_area_mediano_pct_rf"],
        },
        "rf_swir": {
            "iou_mediana": float(np.median(iou_swir)),
            "iou_media": float(np.mean(iou_swir)),
            "error_area_mediano_pct": ev_swir["resumen"]["error_area_mediano_pct_rf"],
            "sitios_donde_gana_al_rf": gana,
        },
        "n_sitios": len(chips),
        "modelo_usado": "rf_swir" if usar_swir else "rf_base",
    }
    print(
        f"IoU mediana: RF base {comparacion['rf_base']['iou_mediana']:.3f}"
        f" · RF SWIR {comparacion['rf_swir']['iou_mediana']:.3f} (gana en {gana} de {len(chips)})"
        f" → se usa {comparacion['modelo_usado']}"
    )

    # Referencia de IA de vanguardia (DINOv2 ViT-S/14 de Meta AI en RGB, mismo protocolo LOSO)
    van = None
    if not args.sin_vanguardia:
        from minka.territorio.vanguardia import evaluar_dinov2

        print("Evaluando IA de vanguardia (DINOv2 ViT-S/14 en RGB, mismo LOSO)...")
        van = evaluar_dinov2(chips, [c.extra["bandas"] for c in chips], radio_max_px=RADIO_MAX_SWIR_PX)
        gana_minka = sum(
            a["iou_rf"] > b["iou_vanguardia"] for a, b in zip(ev["por_sitio"], van["por_sitio"], strict=True)
        )
        comparacion["vanguardia_dinov2"] = {
            "modelo": van["modelo"],
            "modelo_id": van["modelo_id"],
            "licencia": van["licencia"],
            "iou_mediana": van["iou_mediana"],
            "iou_media": van["iou_media"],
            "error_area_mediano_pct": van["error_area_mediano_pct"],
            "sitios_donde_gana_minka": gana_minka,
        }
        ev["resumen"]["modelo_vanguardia"] = van["modelo"]
        ev["resumen"]["iou_mediana_vanguardia"] = van["iou_mediana"]
        ev["resumen"]["error_area_mediano_pct_vanguardia"] = van["error_area_mediano_pct"]
        print(
            f"IA vanguardia ({van['modelo']}): IoU mediana {van['iou_mediana']:.3f} · "
            f"error área {van['error_area_mediano_pct']:.0f} % · Minka gana en {gana_minka}/{len(chips)}"
        )

    ev["comparacion_modelos"] = comparacion
    contornos = []
    van_por_id = {f["sitio_id"]: f for f in van["por_sitio"]} if van else {}
    for fila, c in zip(ev["por_sitio"], chips_activos, strict=True):
        m_u, m_r = fila.pop("_mascaras")
        contornos += [
            {
                "type": "Feature",
                "properties": {
                    "sitio_id": c.sitio_id,
                    "capa": "referencia",
                    "fuente": c.extra["fuente"],
                },
                "geometry": c.extra["geometria"],
            },
            {
                "type": "Feature",
                "properties": {"sitio_id": c.sitio_id, "capa": "umbral"},
                "geometry": redondear(poligonos(m_u, c.epsg, c.transform)),
            },
            {
                "type": "Feature",
                "properties": {"sitio_id": c.sitio_id, "capa": "rf"},
                "geometry": redondear(poligonos(m_r, c.epsg, c.transform)),
            },
        ]
        if c.sitio_id in van_por_id:
            vf = van_por_id[c.sitio_id]
            fila["area_vanguardia_ha"] = vf["area_vanguardia_ha"]
            fila["iou_vanguardia"] = vf["iou_vanguardia"]
            fila["error_area_pct_vanguardia"] = vf["error_area_pct_vanguardia"]
            contornos.append(
                {
                    "type": "Feature",
                    "properties": {
                        "sitio_id": c.sitio_id,
                        "capa": "vanguardia",
                        "modelo": van["modelo"],
                    },
                    "geometry": redondear(poligonos(vf["_mascara"], c.epsg, c.transform)),
                }
            )
    ev["descartadas"] = descartadas
    (SALIDA / "evaluacion.json").write_text(json.dumps(ev, ensure_ascii=False, indent=1), encoding="utf-8")
    r = ev["resumen"]
    print(f"IoU mediana: umbral {r['iou_mediana_umbral']:.3f} · Minka IA {r['iou_mediana_rf']:.3f}")
    print(
        f"Error de área mediano: umbral {r['error_area_mediano_pct_umbral']:.0f} %"
        f" · Minka IA {r['error_area_mediano_pct_rf']:.0f} %"
    )
    wp = f" (Wilcoxon p = {r['wilcoxon_p']:.4f})" if r.get("wilcoxon_p") is not None else ""
    print(f"Minka IA gana en {r['sitios_donde_gana_rf']} de {r['n_sitios']} sitios{wp}. {r['nota']}")

    # Crecimiento: modelo elegido, entrenado con todas las referencias, aplicado a cada sitio y año.
    modelo = entrenar_rf(chips_activos)
    crecimiento = {}
    for s in sitios:
        datos = {int(r.stem): cargar(r) for r in sorted((S2 / s.id).glob("*.npz"))}
        if not datos:
            continue
        limites = estiramiento([d["bandas"] for d in datos.values()])
        serie, escenas = {}, {}
        for anio, d in datos.items():
            c = chip_de(s, anio, d)
            if usar_swir:
                c = replace(c, X=caracteristicas_swir(d["bandas"]))
            m = mascara_rf(modelo, c, radio_max_px=radio_activo)
            serie[anio] = round(area_ha(m), 2)
            escenas[anio] = [e["fecha"] for e in d["escenas"]]
            destino = SALIDA / "imagenes" / s.id / f"{anio}.jpg"
            destino.parent.mkdir(parents=True, exist_ok=True)
            destino.write_bytes(jpeg(rgb_uint8(d["bandas"], limites)))
            contornos.append(
                {
                    "type": "Feature",
                    "properties": {"sitio_id": s.id, "capa": "estimado", "anio": anio},
                    "geometry": redondear(poligonos(m, c.epsg, c.transform)),
                }
            )
        alto, ancho = d["bandas"].shape[1:]
        crecimiento[s.id] = {
            "municipio": s.municipio,
            "tipo": s.tipo,
            "area_ha_por_anio": serie,
            "revisar": motivo_revision(serie, s.coordenada_dudosa),
            "esquinas": esquinas_lonlat(d["epsg"], d["transform"], ancho, alto),
            "escenas": escenas,
        }
    err = r["error_area_mediano_pct_rf"]
    (SALIDA / "crecimiento.json").write_text(
        json.dumps(
            {
                "error_area_mediano_pct": err,
                "nota": "Tendencia estimada por IA; validar con el técnico.",
                "sitios": crecimiento,
            },
            ensure_ascii=False,
            indent=1,
        ),
        encoding="utf-8",
    )
    (SALIDA / "contornos.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": contornos}, ensure_ascii=False),
        encoding="utf-8",
    )
    revisar = sum(1 for c in crecimiento.values() if c["revisar"])
    print(f"Estimaciones por revisar: {revisar} de {len(crecimiento)}")
    print(f"Crecimiento estimado para {len(crecimiento)} sitios. Resultados en {SALIDA.relative_to(RAIZ)}/")


if __name__ == "__main__":
    np.seterr(all="ignore")
    main()
