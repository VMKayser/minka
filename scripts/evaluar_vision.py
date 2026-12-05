#!/usr/bin/env python3
"""Evalúa Minka Visión: CLIP sin entrenamiento (IA) frente a histograma de color (sin IA).

Las dos se miden en las mismas fotos.

Fotos y etiquetas: data/vision/manifiesto.json (scripts/descargar_fotos_vision.py). La etiqueta es la
categoría de Wikimedia Commons asignada por personas.
- CLIP elige entre las 9 clases de Minka (incluye pasto y cascarilla, que no tienen fotos de prueba).
- La línea base de color se evalúa dejando una foto fuera: el promedio de cada clase se calcula sin ella.

Salida: data/resultados/vision/evaluacion.json
Uso: backend/.venv/bin/python scripts/evaluar_vision.py
"""

import json
import sys
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))

from minka.vision import (  # noqa: E402
    CLASES,
    MODELO,
    centroides,
    histograma_color,
    metricas,
    sugerir_clip,
    sugerir_color,
)

FOTOS = RAIZ / "data" / "raw" / "vision"
MANIFIESTO = RAIZ / "data" / "vision" / "manifiesto.json"
SALIDA = RAIZ / "data" / "resultados" / "vision" / "evaluacion.json"


def main():
    from PIL import Image

    fotos = json.loads(MANIFIESTO.read_text(encoding="utf-8"))
    fotos = [f for f in fotos if (FOTOS / f["archivo"]).exists()]
    reales = [f["clase"] for f in fotos]
    imagenes = [Image.open(FOTOS / f["archivo"]).convert("RGB") for f in fotos]

    pred_clip, top3 = [], []
    for img in imagenes:
        s = sugerir_clip(img)
        pred_clip.append(s[0][0])
        top3.append([c for c, _ in s[:3]])

    vectores = np.stack([histograma_color(img) for img in imagenes])
    pred_color = []
    for i in range(len(fotos)):
        resto = [j for j in range(len(fotos)) if j != i]
        cents = centroides(vectores[resto], [reales[j] for j in resto])
        pred_color.append(sugerir_color(vectores[i], cents))

    m_clip, m_color = metricas(reales, pred_clip), metricas(reales, pred_color)
    m_clip["top3"] = float(np.mean([r in t for r, t in zip(reales, top3, strict=True)]))
    resultado = {
        "modelo": f"open_clip {MODELO[0]} ({MODELO[1]}), sin entrenamiento propio",
        "linea_base": "Histograma de color HSV y promedio más cercano, dejando una foto fuera",
        "n_fotos": len(fotos),
        "clases_evaluadas": sorted(set(reales)),
        "clases_sin_fotos": sorted(set(CLASES) - set(reales)),
        "ia": m_clip,
        "sin_ia": m_color,
        "por_foto": [
            {"archivo": f["archivo"], "clase": r, "clip": pc, "color": po, "pagina": f["pagina"]}
            for f, r, pc, po in zip(fotos, reales, pred_clip, pred_color, strict=True)
        ],
        "nota": "Fotos de Wikimedia Commons, no de mercados de Santa Cruz: falta probar con fotos locales.",
    }
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(resultado, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Fotos: {len(fotos)}")
    print(f"CLIP (IA): acierto {m_clip['acierto']:.0%} · F1 {m_clip['f1_macro']:.2f}", end="")
    print(f" · entre las 3 primeras {m_clip['top3']:.0%}")
    print(f"Color (sin IA): acierto {m_color['acierto']:.0%} · F1 {m_color['f1_macro']:.2f}")
    for c in sorted(set(reales)):
        ok_clip = m_clip["confusion"][c].get(c, 0)
        ok_color = m_color["confusion"][c].get(c, 0)
        print(f"  {c:16s} CLIP {ok_clip}/8 · color {ok_color}/8")


if __name__ == "__main__":
    main()
