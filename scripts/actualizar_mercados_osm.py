#!/usr/bin/env python3
"""Trae de OpenStreetMap los mercados (amenity=marketplace) de Santa Cruz de la Sierra, para Minka Conecta.

Los mercados son generadores grandes de residuo orgánico. Solo se guardan nombre y ubicación.
Datos © OpenStreetMap contributors, ODbL 1.0.

Uso: python3 scripts/actualizar_mercados_osm.py
"""

import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
DESTINO = RAIZ / "data" / "conecta" / "mercados_osm.geojson"
SERVIDORES = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)
CONSULTA = """[out:json][timeout:90];
nwr["amenity"="marketplace"]["name"](-17.92,-63.30,-17.65,-63.02);
out center tags;"""
# Solo mercados de alimentos: fuera ferias de computación, supermercados y centros comerciales.
INCLUIR = re.compile(r"mercado|abasto|pozos", re.I)
EXCLUIR = re.compile(r"computaci|centro comercial|hiper|makro", re.I)
# Los dos Abasto abastecen a la planta del Jardín Botánico; en OSM no figuran como marketplace con ese nombre.
ADICIONALES = [
    ("relation/5966029", "Mercado Abasto (Antiguo Abasto)", -63.20437, -17.79635),
    ("way/540861435", "Mercado Nuevo Abasto (Abasto Sud)", -63.230953, -17.849799),
]


def pedir() -> list[dict]:
    datos = urllib.parse.urlencode({"data": CONSULTA}).encode()
    for intento in range(6):
        url = SERVIDORES[intento % len(SERVIDORES)]
        try:
            pedido = urllib.request.Request(url, data=datos, headers={"User-Agent": "minka-hackathon/0.1"})
            with urllib.request.urlopen(pedido, timeout=120) as r:
                return json.load(r)["elements"]
        except Exception as e:  # servidor ocupado: probar otro con espera creciente
            print(f"{url}: {e}")
            time.sleep(5 * 2**intento)
    raise SystemExit("Ningún servidor Overpass respondió.")


def main():
    features, vistos = [], set()
    for e in pedir():
        c = e.get("center") or {"lat": e.get("lat"), "lon": e.get("lon")}
        nombre = e["tags"]["name"].strip()
        if (
            c["lat"] is None
            or nombre.lower() in vistos
            or not INCLUIR.search(nombre)
            or EXCLUIR.search(nombre)
        ):
            continue
        vistos.add(nombre.lower())
        features.append(
            {
                "type": "Feature",
                "properties": {"id": f"{e['type']}/{e['id']}", "nombre": nombre},
                "geometry": {"type": "Point", "coordinates": [round(c["lon"], 6), round(c["lat"], 6)]},
            }
        )
    ids = {i for i, *_ in ADICIONALES}
    features = [f for f in features if f["properties"]["id"] not in ids]
    for i, nombre, lon, lat in ADICIONALES:
        features.append(
            {
                "type": "Feature",
                "properties": {"id": i, "nombre": nombre},
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
            }
        )
    features.sort(key=lambda f: f["properties"]["nombre"])
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    salida = {
        "type": "FeatureCollection",
        "attribution": "© OpenStreetMap contributors, ODbL 1.0",
        "features": features,
    }
    DESTINO.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(features)} mercados guardados en {DESTINO.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
