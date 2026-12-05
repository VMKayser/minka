"""Características por píxel a partir de las 6 bandas de Sentinel-2 (B02, B03, B04, B08, B11, B12)."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

NOMBRES = (
    "B02",
    "B03",
    "B04",
    "B08",
    "B11",
    "B12",
    "NDVI",
    "NDBI",
    "BSI",
    "MNDWI",
    "brillo",
    "textura_B04",
    "textura_NDVI",
)
IDX = {n: i for i, n in enumerate(NOMBRES)}


def _nd(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    with np.errstate(all="ignore"):
        return (a - b) / (a + b + 1e-6)


def _desviacion_local(x: np.ndarray, tam: int = 5) -> np.ndarray:
    x = np.nan_to_num(x, nan=float(np.nanmedian(x)) if np.isfinite(x).any() else 0.0)
    media = ndimage.uniform_filter(x, tam)
    media2 = ndimage.uniform_filter(x * x, tam)
    return np.sqrt(np.clip(media2 - media * media, 0, None))


def caracteristicas(bandas: np.ndarray) -> np.ndarray:
    """(6, H, W) reflectancia → (13, H, W) float32. NaN donde no hubo observación."""
    b02, b03, b04, b08, b11, b12 = bandas.astype("float32")
    ndvi = _nd(b08, b04)
    capas = [
        b02,
        b03,
        b04,
        b08,
        b11,
        b12,
        ndvi,
        _nd(b11, b08),  # NDBI: suelo construido o desnudo
        _nd(b11 + b04, b08 + b02),  # BSI: suelo desnudo
        _nd(b03, b11),  # MNDWI: agua
        (b02 + b03 + b04) / 3,
        _desviacion_local(b04),
        _desviacion_local(ndvi),
    ]
    x = np.stack(capas).astype("float32")
    x[:, ~np.isfinite(bandas).all(axis=0)] = np.nan
    return x
