#!/usr/bin/env python3
"""Arma el conjunto de prueba de Minka Visión con fotos de Wikimedia Commons de licencia libre.

La etiqueta de cada foto es la categoría de Commons en la que la puso una persona; no la decide un modelo.
Se toman hasta N fotos por clase al azar (semilla fija), solo JPEG/PNG y licencias CC0, dominio público,
CC BY o CC BY-SA. Guarda las fotos en data/raw/vision/ (ignorado por git) y el manifiesto con autor,
licencia y enlace en data/vision/manifiesto.json.

Uso: python3 scripts/descargar_fotos_vision.py
"""

import json
import random
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
FOTOS = RAIZ / "data" / "raw" / "vision"
MANIFIESTO = RAIZ / "data" / "vision" / "manifiesto.json"
API = "https://commons.wikimedia.org/w/api.php"
UA = {"User-Agent": "minka-hackathon/0.1 (https://github.com/VMKayser/minka)"}
POR_CLASE = 8
# clase de Minka -> categorías de Commons
CATEGORIAS = {
    "aserrin": ["Sawdust"],
    "hojas_secas": ["Fallen_leaves"],
    "poda_arbustos": ["Brushwood"],
    "fruta": ["Orange_peels", "Banana_peel"],
    "residuo_tomate": ["Tomatoes"],
    "verduras": ["Food_waste"],
    "no_organico": ["Plastic_waste"],
}
LICENCIAS = re.compile(r"^(CC0|Public domain|PD|CC BY(-SA)? [0-9.]+)", re.I)


def pedir(params: dict) -> dict:
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json"})
    for intento in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r)
        except Exception:
            time.sleep(3 * (intento + 1))
    raise SystemExit(f"Commons no respondió: {url}")


def archivos(categoria: str) -> list[str]:
    d = pedir(
        {
            "action": "query",
            "list": "categorymembers",
            "cmtitle": f"Category:{categoria}",
            "cmtype": "file",
            "cmlimit": 500,
        }
    )
    return [
        m["title"]
        for m in d["query"]["categorymembers"]
        if m["title"].lower().endswith((".jpg", ".jpeg", ".png"))
    ]


def info(titulos: list[str]) -> dict:
    d = pedir(
        {
            "action": "query",
            "titles": "|".join(titulos),
            "prop": "imageinfo",
            "iiprop": "url|extmetadata",
            "iiurlwidth": 512,
        }
    )
    salida = {}
    for p in d["query"]["pages"].values():
        if "imageinfo" not in p:
            continue
        ii = p["imageinfo"][0]
        meta = ii.get("extmetadata", {})

        def texto(k, meta=meta):
            return re.sub(r"<[^>]+>", "", meta.get(k, {}).get("value", "")).strip()

        salida[p["title"]] = {
            "miniatura": ii.get("thumburl"),
            "pagina": ii.get("descriptionurl"),
            "licencia": texto("LicenseShortName"),
            "autor": texto("Artist")[:120],
        }
    return salida


def main():
    rng = random.Random(7)
    FOTOS.mkdir(parents=True, exist_ok=True)
    manifiesto = []
    for clase, categorias in CATEGORIAS.items():
        candidatos = []
        for c in categorias:
            candidatos += [(c, t) for t in archivos(c)]
            time.sleep(1)
        rng.shuffle(candidatos)
        elegidos = 0
        for i in range(0, len(candidatos), 20):
            if elegidos >= POR_CLASE:
                break
            lote = candidatos[i : i + 20]
            datos = info([t for _, t in lote])
            time.sleep(1)
            for categoria, titulo in lote:
                d = datos.get(titulo)
                if elegidos >= POR_CLASE or not d or not d["miniatura"] or not LICENCIAS.match(d["licencia"]):
                    continue
                nombre = f"{clase}_{elegidos:02d}.jpg"
                with urllib.request.urlopen(
                    urllib.request.Request(d["miniatura"], headers=UA), timeout=60
                ) as r:
                    (FOTOS / nombre).write_bytes(r.read())
                time.sleep(0.5)
                manifiesto.append(
                    {"archivo": nombre, "clase": clase, "categoria_commons": categoria, "titulo": titulo, **d}
                )
                elegidos += 1
        print(f"{clase}: {elegidos} fotos")
    MANIFIESTO.parent.mkdir(parents=True, exist_ok=True)
    MANIFIESTO.write_text(json.dumps(manifiesto, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(manifiesto)} fotos; manifiesto en {MANIFIESTO.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
