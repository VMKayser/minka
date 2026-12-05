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
    UMBRAL_PLASTICO,
    alerta_plastico,
    caracteristicas,
    cargar_sonda,
    centroides,
    combinar,
    histograma_color,
    metricas,
    probs_ajustadas,
    probs_sin_ajuste,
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

    sonda = cargar_sonda()
    probs = {"sin_ajuste": [], "ajustada": [], "combinada": []}
    for img in imagenes:
        v = caracteristicas(img)
        p0 = probs_sin_ajuste(v)
        probs["sin_ajuste"].append(p0)
        if sonda:
            p1 = probs_ajustadas(v, sonda)
            probs["ajustada"].append(p1)
            probs["combinada"].append(combinar(p0, p1))

    def evaluar(lista):
        orden = [sorted(p.items(), key=lambda x: -x[1]) for p in lista]
        m = metricas(reales, [o[0][0] for o in orden])
        m["top3"] = float(np.mean([r in [c for c, _ in o[:3]] for r, o in zip(reales, orden, strict=True)]))
        return m, [o[0][0] for o in orden]

    m_clip, pred_clip = evaluar(probs["sin_ajuste"])
    variantes = {"ia": m_clip}
    if sonda:
        variantes["ia_ajustada"], _ = evaluar(probs["ajustada"])
        variantes["ia_combinada"], pred_comb = evaluar(probs["combinada"])
    usada = probs["combinada"] if sonda else probs["sin_ajuste"]
    plastico = [alerta_plastico(p) for p in usada]
    es_plastico = [r == "no_organico" for r in reales]
    alerta = {
        "regla": f"probabilidad de no orgánico >= {UMBRAL_PLASTICO:.0%}, fijada antes de evaluar",
        "plasticos_detectados": sum(a and e for a, e in zip(plastico, es_plastico, strict=True)),
        "plasticos": sum(es_plastico),
        "falsas_alarmas": sum(a and not e for a, e in zip(plastico, es_plastico, strict=True)),
        "organicos": len(reales) - sum(es_plastico),
    }

    vectores = np.stack([histograma_color(img) for img in imagenes])
    pred_color = []
    for i in range(len(fotos)):
        resto = [j for j in range(len(fotos)) if j != i]
        cents = centroides(vectores[resto], [reales[j] for j in resto])
        pred_color.append(sugerir_color(vectores[i], cents))

    m_color = metricas(reales, pred_color)
    resultado = {
        "modelo": f"open_clip {MODELO[0]} ({MODELO[1]}), sin entrenamiento propio",
        "modelo_en_la_web": "promedio de CLIP sin ajustar y CLIP ajustado" if sonda else "CLIP sin ajustar",
        "linea_base": "Histograma de color HSV y promedio más cercano, dejando una foto fuera",
        "n_fotos": len(fotos),
        "clases_evaluadas": sorted(set(reales)),
        "clases_sin_fotos": sorted(set(CLASES) - set(reales)),
        **variantes,
        "sin_ia": m_color,
        "alerta_plastico": alerta,
        "por_foto": [
            {
                "archivo": f["archivo"],
                "clase": r,
                "clip": pc,
                "combinada": pred_comb[i] if sonda else None,
                "color": po,
                "pagina": f["pagina"],
            }
            for i, (f, r, pc, po) in enumerate(zip(fotos, reales, pred_clip, pred_color, strict=True))
        ],
        "nota": "Fotos de Wikimedia Commons, no de mercados de Santa Cruz: falta probar con fotos locales.",
    }
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(resultado, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Fotos: {len(fotos)}")
    print(f"Color (sin IA): acierto {m_color['acierto']:.0%} · F1 {m_color['f1_macro']:.2f}")
    for k, m in variantes.items():
        print(f"{k:13s}: acierto {m['acierto']:.0%} · F1 {m['f1_macro']:.2f}", end="")
        print(f" · entre las 3 primeras {m['top3']:.0%}")
    print(f"Aviso de plástico: {alerta['plasticos_detectados']}/{alerta['plasticos']} plásticos", end="")
    print(f" · {alerta['falsas_alarmas']}/{alerta['organicos']} falsas alarmas")
    for c in sorted(set(reales)):
        fila = " · ".join(f"{k} {m['confusion'][c].get(c, 0)}/8" for k, m in variantes.items())
        print(f"  {c:16s} {fila} · color {m_color['confusion'][c].get(c, 0)}/8")


if __name__ == "__main__":
    main()
