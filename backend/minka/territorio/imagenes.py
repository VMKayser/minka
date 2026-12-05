"""Imágenes de color natural de los compuestos Sentinel-2, para mostrarlas en el mapa año por año."""

from __future__ import annotations

import io

import numpy as np

RGB = (2, 1, 0)  # B04, B03, B02


def estiramiento(bandas_por_anio: list[np.ndarray], bajo: float = 1, alto: float = 99) -> np.ndarray:
    """Límites (3, 2) comunes a todos los años de un sitio, para que los años se comparen a simple vista."""
    pila = np.stack([b[list(RGB)] for b in bandas_por_anio])  # (años, 3, H, W)
    lim = np.empty((3, 2), dtype="float32")
    for i in range(3):
        v = pila[:, i][np.isfinite(pila[:, i])]
        lim[i] = np.percentile(v, (bajo, alto)) if v.size else (0.0, 0.3)
    return lim


def rgb_uint8(bandas: np.ndarray, limites: np.ndarray, gamma: float = 0.85) -> np.ndarray:
    """(6, H, W) reflectancia → (H, W, 3) uint8. Lo que no se observó queda gris."""
    rgb = np.empty((*bandas.shape[1:], 3), dtype="float32")
    for i, b in enumerate(RGB):
        lo, hi = limites[i]
        rgb[..., i] = np.clip((bandas[b] - lo) / max(hi - lo, 1e-6), 0, 1)
    rgb = np.where(np.isfinite(rgb), rgb**gamma, 0.5)
    return (rgb * 255).round().astype("uint8")


def jpeg(rgb: np.ndarray, calidad: int = 80) -> bytes:
    from PIL import Image

    salida = io.BytesIO()
    Image.fromarray(rgb).save(salida, format="JPEG", quality=calidad, optimize=True)
    return salida.getvalue()


def esquinas_lonlat(epsg: int, transform: tuple[float, ...], ancho: int, alto: int) -> list[list[float]]:
    """Esquinas [arriba-izq, arriba-der, abajo-der, abajo-izq] en lon/lat, como pide MapLibre."""
    from pyproj import Transformer

    a, _, c, _, e, f = transform[:6]
    xs = [c, c + ancho * a, c + ancho * a, c]
    ys = [f, f, f + alto * e, f + alto * e]
    lon, lat = Transformer.from_crs(epsg, 4326, always_xy=True).transform(xs, ys)
    return [[round(x, 6), round(y, 6)] for x, y in zip(lon, lat, strict=True)]
