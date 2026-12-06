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


def _media_local(x: np.ndarray, tam: int) -> np.ndarray:
    x = np.nan_to_num(x, nan=float(np.nanmedian(x)) if np.isfinite(x).any() else 0.0)
    return ndimage.uniform_filter(x, tam)


def con_contexto(X: np.ndarray) -> np.ndarray:
    """Agrega contexto del vecindario a las 13 características: (13, H, W) → (18, H, W).

    Media de BSI y NDVI en ventanas de 7 y 15 píxeles (70 y 150 m) y variación local del BSI (90 m).
    Un botadero es una mancha grande de suelo removido; un camino o una chacra chica, no.
    """
    bsi, ndvi = X[IDX["BSI"]], X[IDX["NDVI"]]
    extra = [
        _media_local(bsi, 7),
        _media_local(bsi, 15),
        _media_local(ndvi, 7),
        _media_local(ndvi, 15),
        _desviacion_local(bsi, 9),
    ]
    x = np.concatenate([X, np.stack(extra).astype("float32")])
    x[:, ~np.isfinite(X).all(axis=0)] = np.nan
    return x


def caracteristicas_swir(bandas: np.ndarray) -> np.ndarray:
    """19 características físicas (13 base + índices SWIR y vecindario compacto 7×7).

    Agrega NBR (B08/B12), razón SWIR (B11/B12), medias locales 70 m de BSI/NDVI y texturas locales
    70 m de BSI y B12. Evita ventanas de 150 m que difuminan botaderos menores a 1 ha.
    """
    base = caracteristicas(bandas)
    b08 = bandas[3].astype("float32")
    b11 = bandas[4].astype("float32")
    b12 = bandas[5].astype("float32")
    bsi, ndvi = base[IDX["BSI"]], base[IDX["NDVI"]]
    nbr = _nd(b08, b12)
    swir_ratio = np.clip(b11 / (b12 + 1e-3), 0.0, 5.0).astype("float32")
    extra = [
        nbr,
        swir_ratio,
        _media_local(bsi, 7),
        _media_local(ndvi, 7),
        _desviacion_local(bsi, 7),
        _desviacion_local(b12, 7),
    ]
    x = np.concatenate([base, np.stack(extra).astype("float32")])
    x[:, ~np.isfinite(bandas).all(axis=0)] = np.nan
    return x
