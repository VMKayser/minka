#!/usr/bin/env python3
"""Fotos de ENTRENAMIENTO para ajustar Minka Visión, separadas de las de prueba.

- Mismas categorías de Wikimedia Commons que la prueba, más búsquedas para pasto y cascarilla.
- Se excluyen las 56 fotos de prueba y cualquier foto de un autor que tenga fotos en la prueba,
  para que no entren fotos casi iguales (misma persona, mismo lugar) en los dos conjuntos.
- Solo CC0, dominio público, CC BY y CC BY-SA. La etiqueta sale de la categoría o del título que
  escribió una persona.

Salida: data/raw/vision_entrenamiento/ (ignorado por git) y data/vision/entrenamiento.json
Uso: python3 scripts/descargar_entrenamiento_vision.py
"""

import json
import random
import re
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from descargar_fotos_vision import CATEGORIAS, LICENCIAS, UA, archivos, info, pedir  # noqa: E402

RAIZ = Path(__file__).resolve().parents[1]
FOTOS = RAIZ / "data" / "raw" / "vision_entrenamiento"
SALIDA = RAIZ / "data" / "vision" / "entrenamiento.json"
PRUEBA = RAIZ / "data" / "vision" / "manifiesto.json"
POR_CLASE = 24
# Clases sin categoría útil en Commons: búsqueda de archivos y filtro por título.
BUSQUEDAS = {
    "pasto": (["grass clippings", "mown grass", "cut grass", "lawn clippings"], r"grass|lawn|césped|pasto"),
    "cascarilla_arroz": (
        ["rice husk", "rice hulls", "rice husks", "paddy husk"],
        r"husk|hull|cascarilla|chaff",
    ),
}
# Títulos que muestran otra cosa (máquinas, el proceso de pelar, platos, objetos), no el residuo.
EXCLUIR = {
    "cascarilla_arroz": (
        r"machine|mill|huller|husker|husking|hulling|removing|device"
        r"|doll|relief|curry|fried|barn|museum|biochar|husked"
    ),
}


def valida(clase: str, titulo: str) -> bool:
    patron = EXCLUIR.get(clase)
    return not (patron and re.search(patron, titulo, re.I))


def buscar(consulta: str) -> list[str]:
    d = pedir({"action": "query", "list": "search", "srnamespace": 6, "srlimit": 50, "srsearch": consulta})
    return [
        r["title"] for r in d["query"]["search"] if r["title"].lower().endswith((".jpg", ".jpeg", ".png"))
    ]


def main():
    prueba = json.loads(PRUEBA.read_text(encoding="utf-8"))
    titulos_prueba = {f["titulo"] for f in prueba}
    autores_prueba = {f["autor"] for f in prueba if f["autor"]}
    rng = random.Random(11)
    FOTOS.mkdir(parents=True, exist_ok=True)
    salida = []
    clases = {
        **{k: ("categoria", v) for k, v in CATEGORIAS.items()},
        **{k: ("busqueda", v) for k, v in BUSQUEDAS.items()},
    }
    for clase, (modo, fuente) in clases.items():
        candidatos = []
        if modo == "categoria":
            for c in fuente:
                candidatos += archivos(c)
                time.sleep(1)
        else:
            consultas, patron = fuente
            for q in consultas:
                candidatos += [t for t in buscar(q) if re.search(patron, t, re.I) and valida(clase, t)]
                time.sleep(1)
        candidatos = sorted(set(candidatos) - titulos_prueba)
        rng.shuffle(candidatos)
        elegidos = 0
        for i in range(0, len(candidatos), 20):
            if elegidos >= POR_CLASE:
                break
            lote = candidatos[i : i + 20]
            datos = info(lote)
            time.sleep(1)
            for titulo in lote:
                d = datos.get(titulo)
                if elegidos >= POR_CLASE or not d or not d["miniatura"] or not LICENCIAS.match(d["licencia"]):
                    continue
                if d["autor"] in autores_prueba:
                    continue
                nombre = f"{clase}_{elegidos:02d}.jpg"
                try:
                    with urllib.request.urlopen(
                        urllib.request.Request(d["miniatura"], headers=UA), timeout=60
                    ) as r:
                        (FOTOS / nombre).write_bytes(r.read())
                except Exception as e:
                    print(f"  {titulo}: {e}")
                    continue
                time.sleep(0.5)
                salida.append({"archivo": nombre, "clase": clase, "titulo": titulo, **d})
                elegidos += 1
        print(f"{clase}: {elegidos} fotos")
    SALIDA.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(salida)} fotos de entrenamiento; manifiesto en {SALIDA.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
