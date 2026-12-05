#!/usr/bin/env python3
"""Ajusta Minka Visión sin entrenar desde cero: regresión logística sobre las características de CLIP.

- Entrena SOLO con data/vision/entrenamiento.json (scripts/descargar_entrenamiento_vision.py):
  fotos distintas de las 56 de prueba y de autores que no están en la prueba.
- El parámetro de regularización C se elige con validación cruzada dentro del entrenamiento.
  Las fotos de prueba no se miran aquí.

Salida: data/resultados/vision/sonda.json (pesos de la regresión, ~60 KB)
Uso: backend/.venv/bin/python scripts/entrenar_vision.py
"""

import json
import sys
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))
sys.path.insert(0, str(RAIZ / "scripts"))

from descargar_entrenamiento_vision import valida  # noqa: E402

from minka.vision import CLASES, MODELO, SONDA, caracteristicas  # noqa: E402

FOTOS = RAIZ / "data" / "raw" / "vision_entrenamiento"
MANIFIESTO = RAIZ / "data" / "vision" / "entrenamiento.json"


def main():
    from PIL import Image
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import GridSearchCV, StratifiedKFold

    fotos = [f for f in json.loads(MANIFIESTO.read_text(encoding="utf-8")) if (FOTOS / f["archivo"]).exists()]
    fotos = [f for f in fotos if f["clase"] in CLASES and valida(f["clase"], f["titulo"])]
    X = np.stack([caracteristicas(Image.open(FOTOS / f["archivo"]).convert("RGB")) for f in fotos])
    y = np.array([f["clase"] for f in fotos])
    busqueda = GridSearchCV(
        LogisticRegression(max_iter=5000, class_weight="balanced"),
        {"C": [0.3, 1, 3, 10, 30, 100]},
        cv=StratifiedKFold(5, shuffle=True, random_state=0),
        scoring="f1_macro",
    )
    busqueda.fit(X, y)
    m = busqueda.best_estimator_
    conteo = {c: int((y == c).sum()) for c in m.classes_}
    SONDA.parent.mkdir(parents=True, exist_ok=True)
    SONDA.write_text(
        json.dumps(
            {
                "modelo_base": f"open_clip {MODELO[0]} ({MODELO[1]})",
                "metodo": "Regresión logística sobre características de CLIP normalizadas",
                "clases": m.classes_.tolist(),
                "fotos_por_clase": conteo,
                "C": busqueda.best_params_["C"],
                "f1_validacion_cruzada_entrenamiento": round(float(busqueda.best_score_), 3),
                "coef": np.round(m.coef_, 5).tolist(),
                "intercepto": np.round(m.intercept_, 5).tolist(),
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print(f"Entrenado con {len(y)} fotos: {conteo}")
    c, f1 = busqueda.best_params_["C"], busqueda.best_score_
    print(f"C = {c} · F1 en validación cruzada (solo entrenamiento): {f1:.2f}")


if __name__ == "__main__":
    main()
