"""Imágenes color natural y falso color SWIR de los compuestos Sentinel-2, para comparar años."""

from __future__ import annotations

import io

import numpy as np

RGB = (2, 1, 0)  # B04, B03, B02 (color natural)
SWIR = (5, 3, 2)  # B12, B08, B04 (falso color: vegetación verde, suelo removido/residuos magenta-blanco)


def recorte_central(bandas: np.ndarray, radio_px: int = 60) -> np.ndarray:
    """Recorta una ventana cuadrada centrada (por defecto 120×120 px = 1,2 km × 1,2 km)."""
    _, alto, ancho = bandas.shape
    f0, c0 = alto // 2, ancho // 2
    r = min(radio_px, f0, c0)
    return bandas[:, f0 - r : f0 + r, c0 - r : c0 + r]


def estiramiento(
    bandas_por_anio: list[np.ndarray],
    bajo: float = 1,
    alto: float = 99,
    canales: tuple[int, int, int] = RGB,
) -> np.ndarray:
    """Límites (3, 2) comunes a todos los años de un sitio, para que los años se comparen a simple vista."""
    pila = np.stack([b[list(canales)] for b in bandas_por_anio])  # (años, 3, H, W)
    lim = np.empty((3, 2), dtype="float32")
    for i in range(3):
        v = pila[:, i][np.isfinite(pila[:, i])]
        lim[i] = np.percentile(v, (bajo, alto)) if v.size else (0.0, 0.3)
    return lim


def rgb_uint8(
    bandas: np.ndarray,
    limites: np.ndarray,
    gamma: float = 0.85,
    canales: tuple[int, int, int] = RGB,
) -> np.ndarray:
    """(6, H, W) reflectancia → (H, W, 3) uint8. Lo que no se observó queda gris."""
    rgb = np.empty((*bandas.shape[1:], 3), dtype="float32")
    for i, b in enumerate(canales):
        lo, hi = limites[i]
        rgb[..., i] = np.clip((bandas[b] - lo) / max(hi - lo, 1e-6), 0, 1)
    rgb = np.where(np.isfinite(rgb), rgb**gamma, 0.5)
    return (rgb * 255).round().astype("uint8")


def marcar_centro(rgb: np.ndarray, radio: int = 7) -> np.ndarray:
    """Dibuja una cruz sutil alrededor del píxel central (coordenada del inventario) sin tapar el centro."""
    img = rgb.copy()
    f, c = img.shape[0] // 2, img.shape[1] // 2
    hueco = 2
    for d in range(hueco, radio + 1):
        for df, dc in ((-d, 0), (d, 0), (0, -d), (0, d)):
            nf, nc = f + df, c + dc
            if 0 <= nf < img.shape[0] and 0 <= nc < img.shape[1]:
                img[nf, nc] = (255, 255, 255)
            # Borde oscuro adyacente para contraste sobre fondos claros
            sf, sc = nf + (1 if dc else 0), nc + (1 if df else 0)
            if 0 <= sf < img.shape[0] and 0 <= sc < img.shape[1]:
                img[sf, sc] = (25, 25, 25)
    return img


def serie_espectral(bandas_por_anio: dict[int, np.ndarray], radio_px: int = 15) -> list[dict]:
    """Mediana de NDVI (vegetación) y BSI (suelo expuesto) en los 300×300 m centrales, por año.

    Cálculo físico directo de reflectancia Sentinel-2 (sin IA): ayuda a ver si el terreno perdió
    vegetación o ganó suelo removido entre 2018 y 2026.
    """
    salida = []
    for anio in sorted(bandas_por_anio):
        b = recorte_central(bandas_por_anio[anio], radio_px=radio_px).astype("float32")
        b02, _, b04, b08, b11, _ = b
        with np.errstate(all="ignore"):
            ndvi = (b08 - b04) / (b08 + b04 + 1e-6)
            bsi = ((b11 + b04) - (b08 + b02)) / ((b11 + b04) + (b08 + b02) + 1e-6)
        v_ndvi = ndvi[np.isfinite(ndvi)]
        v_bsi = bsi[np.isfinite(bsi)]
        salida.append(
            {
                "anio": anio,
                "ndvi": round(float(np.median(v_ndvi)), 3) if v_ndvi.size else None,
                "bsi": round(float(np.median(v_bsi)), 3) if v_bsi.size else None,
            }
        )
    return salida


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
