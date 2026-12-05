#!/usr/bin/env python3
"""Trae de OpenStreetMap los contornos landuse=landfill del departamento de Santa Cruz (Bolivia).

Se corre después de que el equipo sube sus contornos en OSM. Reemplaza
data/referencia/osm_landfill_santa_cruz.geojson. Datos © OpenStreetMap contributors, ODbL 1.0.

Uso: python3 scripts/actualizar_referencias_osm.py
"""

import json
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
DESTINO = RAIZ / "data" / "referencia" / "osm_landfill_santa_cruz.geojson"
OVERPASS = "https://overpass-api.de/api/interpreter"
# Bolivia, departamento de Santa Cruz (admin_level 4). El filtro de latitud descarta Santa Cruz, Argentina.
CONSULTA = """[out:json][timeout:90];
area["name"="Santa Cruz"]["admin_level"="4"]->.a;
(way["landuse"="landfill"](area.a););
out geom tags;"""
# Fuera de alcance según la convocatoria: rellenos con conflictos específicos.
EXCLUIR_NOMBRES = ("normand", "junos", "k'ara", "kara kara")


def main():
    datos = urllib.parse.urlencode({"data": CONSULTA}).encode()
    pedido = urllib.request.Request(OVERPASS, data=datos, headers={"User-Agent": "minka-hackathon/0.1"})
    with urllib.request.urlopen(pedido, timeout=120) as r:
        elementos = json.load(r)["elements"]

    features, excluidos = [], 0
    for e in elementos:
        geom = e.get("geometry") or []
        nombre = e.get("tags", {}).get("name", "")
        if len(geom) < 4 or sum(p["lat"] for p in geom) / len(geom) < -23:
            continue
        if any(x in nombre.lower() for x in EXCLUIR_NOMBRES):
            excluidos += 1
            continue
        coords = [[p["lon"], p["lat"]] for p in geom]
        if coords[0] != coords[-1]:
            coords.append(coords[0])
        props = {"osm_id": f"way/{e['id']}", "nombre": nombre, "fuente": "OpenStreetMap (ODbL)"}
        for clave in ("minka:sitio_id", "minka:anio_imagen"):
            if clave in e.get("tags", {}):
                props[clave.split(":", 1)[1]] = e["tags"][clave]
        features.append(
            {"type": "Feature", "properties": props, "geometry": {"type": "Polygon", "coordinates": [coords]}}
        )

    salida = {
        "type": "FeatureCollection",
        "attribution": "© OpenStreetMap contributors, ODbL 1.0",
        "features": features,
    }
    DESTINO.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    ruta = DESTINO.relative_to(RAIZ)
    print(f"{len(features)} contornos guardados en {ruta} ({excluidos} excluidos por alcance)")


if __name__ == "__main__":
    main()
