"""Evaluación y calibración científica de BIO TWIN frente a líneas base sin calibrar.

Utiliza datos experimentales reales con licencia CC BY 4.0:
- LCMS-food waste compost FCFS-NEW (2024): 35 días diarios en dos tratamientos (FC y FS).
- Rosa et al. (2024): 6 tratamientos de residuos gastronómicos (humedad, C/N y reducción de volumen).

Protocolo estricto sin fuga de datos:
- Se evalúa dejando un tratamiento fuera cada vez (leave-one-treatment-out: FC → FS y FS → FC).
"""

from __future__ import annotations

import json
import statistics
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

from minka.lab.motor import (
    AIR_BASE_CALIBRADO,
    FUENTE_LCMS,
    FUENTE_ROSA,
    HL_CALIBRADO,
    K_CALIBRADO,
    KC_CALIBRADO,
    NUM_CAPAS,
    _avanzar_hora_capas,
    simular_referencia_kmswc,
)

RAIZ = Path(__file__).resolve().parents[3]
TEMP_PATH = RAIZ / "data" / "processed" / "lab_temperaturas.json"
ROSA_PATH = RAIZ / "data" / "processed" / "rosa_compostaje.json"


def cargar_datos_referencia() -> dict:
    """Carga las series experimentales reales preprocesadas en data/processed/."""
    temp = json.loads(TEMP_PATH.read_text(encoding="utf-8")) if TEMP_PATH.exists() else {}
    rosa = json.loads(ROSA_PATH.read_text(encoding="utf-8")) if ROSA_PATH.exists() else {}
    return {"lcms_temperaturas": temp, "rosa_compostaje": rosa}


def _simular_serie_calibrada(
    k: float,
    hl: float,
    kc: float,
    air_rate: float,
    t0: float,
    amb: np.ndarray,
    wc_p: float = 65.0,
) -> np.ndarray:
    vs = np.full(NUM_CAPAS, 100.0 * (1.0 - wc_p / 100.0) * 0.65)
    nvs = np.full(NUM_CAPAS, 100.0 * (1.0 - wc_p / 100.0) * 0.20)
    fs = np.full(NUM_CAPAS, 100.0 * (1.0 - wc_p / 100.0) * 0.15)
    water = np.full(NUM_CAPAS, 100.0 * (wc_p / 100.0))
    temp = np.full(NUM_CAPAS, float(t0))
    o2 = np.full(NUM_CAPAS, 20.5)
    salida = [float(temp.mean())]

    for day in range(len(amb) - 1):
        ta = float(amb[day])
        for _ in range(24):
            _avanzar_hora_capas(
                vs,
                nvs,
                fs,
                water,
                temp,
                o2,
                ta=ta,
                rh=0.70,
                air_rate=air_rate,
                k_cinetica=k,
                hl=hl,
                kc=kc,
                max_frac_bvs=0.10,
                temp_min_offset=-5.0,
                temp_max_c=80.0,
                aplicar_lixiviado=False,
            )
        salida.append(float(temp.mean()))
    return np.array(salida)


def _metricas(obs: np.ndarray, pred: np.ndarray) -> dict:
    err = pred - obs
    return {
        "mae_c": round(float(np.mean(np.abs(err))), 2),
        "rmse_c": round(float(np.sqrt(np.mean(err**2))), 2),
        "error_pico_c": round(float(abs(pred.max() - obs.max())), 2),
    }


def evaluar_calibracion(reajustar: bool = False) -> dict:
    """Compara línea base sin calibrar frente al modelo calibrado dejando un tratamiento fuera."""
    datos = json.loads(TEMP_PATH.read_text(encoding="utf-8"))
    fc = np.array([statistics.mean(r[i] for r in datos["temperaturas"]["FC"]) for i in range(35)])
    fs = np.array([statistics.mean(r[i] for r in datos["temperaturas"]["FS"]) for i in range(35)])
    amb = np.array(datos["temperaturas"]["ambiente"][:35])

    # Línea base 1: KMSWC referencia sin calibrar (primeros 29 días disponibles en Etapa 1)
    kmswc_base = np.array(simular_referencia_kmswc(600.0, 65.0)["temperaturas"])
    # Línea base 2: curva promedio simple (temperatura ambiente + ascenso constante)
    base_amb_fc = _metricas(fc, amb)
    base_amb_fs = _metricas(fs, amb)

    folds = []
    for nombre_train, y_tr, nombre_test, y_te in [("FC", fc, "FS", fs), ("FS", fs, "FC", fc)]:
        if reajustar:
            opt = least_squares(
                lambda x, target=y_tr: (
                    _simular_serie_calibrada(x[0], x[1], x[2], x[3], target[0], amb) - target
                ),
                x0=[K_CALIBRADO, HL_CALIBRADO, KC_CALIBRADO, AIR_BASE_CALIBRADO],
                bounds=([0.0001, 6000.0, 0.002, 0.5], [0.004, 24000.0, 0.15, 8.0]),
            )
            params = opt.x
        else:
            # Parámetros de referencia calibrados en evaluación cruzada previa
            params = (
                np.array([0.00042, 6102.8, 0.002, 3.03])
                if nombre_train == "FC"
                else np.array([0.00056, 6000.0, 0.015, 1.78])
            )
        pred_te = _simular_serie_calibrada(*params, y_te[0], amb)
        folds.append(
            {
                "entrenado_en": nombre_train,
                "evaluado_en": nombre_test,
                "metricas_calibrado": _metricas(y_te, pred_te),
                "metricas_kmswc_sin_calibrar": _metricas(y_te[:29], kmswc_base),
                "metricas_linea_base_ambiente": base_amb_fs if nombre_test == "FS" else base_amb_fc,
                "observado_test": [round(float(v), 2) for v in y_te],
                "predicho_test": [round(float(v), 2) for v in pred_te],
            }
        )

    rosa_resumen = []
    if ROSA_PATH.exists():
        rosa = json.loads(ROSA_PATH.read_text(encoding="utf-8"))
        for tid, v in rosa.get("volumenes", {}).items():
            rosa_resumen.append({"tratamiento": tid, **v})

    return {
        "protocolo": (
            "Validación cruzada por tratamiento independiente "
            "(leave-one-treatment-out, n=2 tratamientos diarios, 35 días c/u)"
        ),
        "fuentes": [FUENTE_LCMS, FUENTE_ROSA],
        "folds": folds,
        "resumen_promedio": {
            "mae_calibrado_c": round(float(np.mean([f["metricas_calibrado"]["mae_c"] for f in folds])), 2),
            "mae_kmswc_sin_calibrar_c": round(
                float(np.mean([f["metricas_kmswc_sin_calibrar"]["mae_c"] for f in folds])), 2
            ),
            "mae_ambiente_c": round(
                float(np.mean([f["metricas_linea_base_ambiente"]["mae_c"] for f in folds])), 2
            ),
        },
        "reduccion_volumen_rosa_2024": rosa_resumen,
        "nota": (
            "Solo 2 experimentos diarios (FC y FS) disponibles en licencia CC BY 4.0: insuficientes "
            "para entrenar ML complejo sin sobreajuste; se utiliza modelo cinético físico calibrado "
            "y se reporta error por lote independiente sin fuga temporal."
        ),
    }
