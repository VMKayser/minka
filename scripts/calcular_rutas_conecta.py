#!/usr/bin/env python3
"""Distancia y ruta por carretera de cada mercado a cada planta, para Minka Conecta.

Usa el ruteador OSRM (servidor público de demostración, router.project-osrm.org) sobre los caminos de
OpenStreetMap. Se calcula una vez y se guarda, para que la demo no dependa de internet. Se respeta el
límite de uso del servidor público: una consulta por segundo.

Salida: data/conecta/rutas_osrm.json
Uso: python3 scripts/calcular_rutas_conecta.py [--solo-faltantes]
"""

import argparse
import json
import math
import statistics
import time
import urllib.request
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
MERCADOS = RAIZ / "data" / "conecta" / "mercados_osm.geojson"
PLANTAS = RAIZ / "data" / "conecta" / "plantas.json"
SALIDA = RAIZ / "data" / "conecta" / "rutas_osrm.json"
OSRM = "https://router.project-osrm.org/route/v1/driving/{},{};{},{}?overview=simplified&geometries=geojson"
UA = {"User-Agent": "minka-hackathon/0.1 (https://github.com/VMKayser/minka)"}


def linea_recta_km(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    h = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    )
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def ruta(lon1, lat1, lon2, lat2):
    for intento in range(4):
        try:
            pedido = urllib.request.Request(OSRM.format(lon1, lat1, lon2, lat2), headers=UA)
            with urllib.request.urlopen(pedido, timeout=60) as r:
                d = json.load(r)
            if d.get("code") == "Ok" and d["routes"]:
                return d["routes"][0]
            return None
        except Exception as e:
            print(f"  reintento {intento + 1}: {e}")
            time.sleep(3 * (intento + 1))
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--solo-faltantes", action="store_true", help="conserva las rutas ya calculadas y pide solo las nuevas"
    )
    args = parser.parse_args()
    mercados = json.loads(MERCADOS.read_text(encoding="utf-8"))["features"]
    plantas = json.loads(PLANTAS.read_text(encoding="utf-8"))["plantas"]
    previas = {}
    if args.solo_faltantes and SALIDA.exists():
        previas = json.loads(SALIDA.read_text(encoding="utf-8")).get("rutas", {})
    rutas, factores, fallidas = {}, [], []
    for m in mercados:
        lon, lat = m["geometry"]["coordinates"]
        for p in plantas:
            # Una planta que solo recibe de ciertos mercados no necesita ruta desde los demás.
            if p.get("solo_origenes") is not None and m["properties"]["id"] not in p["solo_origenes"]:
                continue
            clave = f"{m['properties']['id']}|{p['id']}"
            recta = linea_recta_km(lat, lon, p["lat"], p["lon"])
            if clave in previas:
                rutas[clave] = previas[clave]
                if recta > 0.3:
                    factores.append(previas[clave]["km"] / recta)
                continue
            r = ruta(lon, lat, p["lon"], p["lat"])
            time.sleep(1.1)
            if r is None:
                fallidas.append(clave)
                continue
            km = r["distance"] / 1000
            if recta > 0.3:
                factores.append(km / recta)
            rutas[clave] = {
                "km": round(km, 2),
                "min": round(r["duration"] / 60, 1),
                "geometria": [[round(x, 5), round(y, 5)] for x, y in r["geometry"]["coordinates"]],
            }
        print(f"{m['properties']['nombre']}: listo")
    salida = {
        "fuente": "OSRM (router.project-osrm.org) sobre OpenStreetMap;"
        " datos © OpenStreetMap contributors, ODbL 1.0",
        "fecha": date.today().isoformat(),
        "nota": "Ruta en auto hasta el punto de cada planta. Los minutos son del ruteador, sin tráfico.",
        "factor_medido": round(statistics.median(factores), 2),
        "fallidas": fallidas,
        "rutas": rutas,
    }
    SALIDA.write_text(json.dumps(salida, ensure_ascii=False), encoding="utf-8")
    print(f"{len(rutas)} rutas; {len(fallidas)} fallidas", end="; ")
    print(f"carretera / línea recta (mediana) = {salida['factor_medido']}")


if __name__ == "__main__":
    main()
