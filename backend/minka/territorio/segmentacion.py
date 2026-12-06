"""Segmentación de botaderos: umbral sin IA frente a Random Forest, con la misma evaluación.

- Línea base sin IA: suelo desnudo (BSI alto) y poca vegetación (NDVI bajo), con umbrales
  ajustados en los sitios de entrenamiento.
- IA: Random Forest por píxel sobre 13 características (bandas, índices y textura).
- Ambos pasan por el mismo posproceso: limpieza morfológica y solo las manchas cercanas a la
  coordenada del sitio.
- Evaluación: se deja un sitio fuera cada vez (leave-one-site-out). Nunca se evalúa un sitio
  con un modelo que lo vio al entrenar.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from scipy import ndimage, stats

from minka.territorio.indices import IDX

PIXEL_HA = 0.01  # 10 m × 10 m


@dataclass
class Chip:
    sitio_id: str
    nombre: str
    X: np.ndarray  # (F, H, W)
    centro: tuple[int, int]  # fila, columna de la coordenada del sitio
    epsg: int
    transform: tuple[float, ...]
    referencia: np.ndarray | None = None  # bool (H, W)
    anio: int | None = None
    extra: dict = field(default_factory=dict)


# ---------- Geometría ----------


def _reproyectar(geom, origen: int, destino: int):
    import shapely
    from pyproj import Transformer

    t = Transformer.from_crs(origen, destino, always_xy=True)
    return shapely.transform(geom, lambda xy: np.column_stack(t.transform(xy[:, 0], xy[:, 1])))


def rasterizar(
    geometria: dict, epsg: int, transform: tuple[float, ...], forma: tuple[int, int]
) -> np.ndarray:
    """Polígono GeoJSON (EPSG:4326) → máscara booleana en la grilla del chip."""
    from affine import Affine
    from rasterio.features import rasterize
    from shapely.geometry import shape

    g = _reproyectar(shape(geometria), 4326, epsg)
    return rasterize([(g, 1)], out_shape=forma, transform=Affine(*transform), fill=0, dtype="uint8").astype(
        bool
    )


def centro_px(lat: float, lon: float, epsg: int, transform: tuple[float, ...]) -> tuple[int, int]:
    from affine import Affine
    from pyproj import Transformer

    x, y = Transformer.from_crs(4326, epsg, always_xy=True).transform(lon, lat)
    col, fila = ~Affine(*transform) @ (x, y)
    return int(fila), int(col)


def poligonos(mascara: np.ndarray, epsg: int, transform: tuple[float, ...]) -> dict:
    """Máscara → MultiPolygon GeoJSON en EPSG:4326."""
    from affine import Affine
    from rasterio.features import shapes
    from shapely.geometry import mapping, shape
    from shapely.ops import unary_union

    partes = [
        shape(g) for g, v in shapes(mascara.astype("uint8"), mask=mascara, transform=Affine(*transform)) if v
    ]
    if not partes:
        return {"type": "MultiPolygon", "coordinates": []}
    union = _reproyectar(unary_union(partes).simplify(5), epsg, 4326)
    return mapping(union)


# ---------- Métricas ----------


def iou(a: np.ndarray, b: np.ndarray) -> float:
    union = np.logical_or(a, b).sum()
    return float(np.logical_and(a, b).sum() / union) if union else 0.0


def area_ha(m: np.ndarray) -> float:
    return float(m.sum() * PIXEL_HA)


# ---------- Posproceso común ----------


def posproceso(
    mascara: np.ndarray,
    centro: tuple[int, int],
    radio_px: int = 40,
    min_px: int = 15,
    radio_max_px: int | None = None,
) -> np.ndarray:
    if radio_max_px is not None:
        filas, cols = np.indices(mascara.shape)
        mascara = mascara & (np.hypot(filas - centro[0], cols - centro[1]) <= radio_max_px)
    m = ndimage.binary_opening(mascara, iterations=1)
    m = ndimage.binary_closing(m, iterations=2)
    m = ndimage.binary_fill_holes(m)
    etiquetas, n = ndimage.label(m)
    if n == 0:
        return m
    filas, cols = np.indices(m.shape)
    dist = np.hypot(filas - centro[0], cols - centro[1])
    indices = np.arange(1, n + 1)
    tamanos = ndimage.sum(m, etiquetas, indices)
    cercania = ndimage.minimum(dist, etiquetas, indices)
    quedan = indices[(tamanos >= min_px) & (cercania <= radio_px)]
    return np.isin(etiquetas, quedan)


# ---------- Línea base sin IA ----------

GRILLA_BSI = np.linspace(-0.25, 0.35, 13)
GRILLA_NDVI = np.linspace(0.05, 0.55, 11)


def mascara_umbral(X: np.ndarray, t_bsi: float, t_ndvi: float) -> np.ndarray:
    with np.errstate(invalid="ignore"):
        return (X[IDX["BSI"]] > t_bsi) & (X[IDX["NDVI"]] < t_ndvi)


def ajustar_umbral(chips: list[Chip]) -> tuple[float, float]:
    mejor, mejor_iou = (0.0, 0.3), -1.0
    for tb in GRILLA_BSI:
        for tn in GRILLA_NDVI:
            m = np.mean([iou(posproceso(mascara_umbral(c.X, tb, tn), c.centro), c.referencia) for c in chips])
            if m > mejor_iou:
                mejor, mejor_iou = (float(tb), float(tn)), m
    return mejor


# ---------- IA: Random Forest ----------


def _pixeles(X: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    plano = X.reshape(X.shape[0], -1).T
    validos = np.isfinite(plano).all(axis=1)
    return plano, validos


def muestras(chip: Chip, rng: np.random.Generator, max_pos: int = 3000, factor_neg: int = 3):
    plano, validos = _pixeles(chip.X)
    ref = chip.referencia.ravel()
    anillo = (ndimage.binary_dilation(chip.referencia, iterations=20) & ~chip.referencia).ravel()
    pos = np.flatnonzero(ref & validos)
    pos = rng.choice(pos, min(len(pos), max_pos), replace=False)
    n_neg = factor_neg * len(pos)
    cerca = np.flatnonzero(anillo & validos)
    lejos = np.flatnonzero(~ref & ~anillo & validos)
    neg = np.concatenate(
        [
            rng.choice(cerca, min(len(cerca), n_neg // 2), replace=False),
            rng.choice(lejos, min(len(lejos), n_neg // 2), replace=False),
        ]
    )
    idx = np.concatenate([pos, neg])
    return plano[idx], np.r_[np.ones(len(pos)), np.zeros(len(neg))]


def entrenar_rf(chips: list[Chip], semilla: int = 0):
    from sklearn.ensemble import RandomForestClassifier

    rng = np.random.default_rng(semilla)
    partes = [muestras(c, rng) for c in chips]
    X = np.vstack([p[0] for p in partes])
    y = np.concatenate([p[1] for p in partes])
    modelo = RandomForestClassifier(
        n_estimators=200,
        min_samples_leaf=3,
        max_features="sqrt",
        class_weight="balanced_subsample",
        n_jobs=-1,
        random_state=semilla,
    )
    return modelo.fit(X, y)


def probabilidad_rf(modelo, X: np.ndarray) -> np.ndarray:
    plano, validos = _pixeles(X)
    p = np.zeros(plano.shape[0], dtype="float32")
    if validos.any():
        p[validos] = modelo.predict_proba(plano[validos])[:, 1]
    return p.reshape(X.shape[1:])


def mascara_rf(modelo, chip: Chip, umbral_p: float = 0.5, radio_max_px: int | None = None) -> np.ndarray:
    return posproceso(probabilidad_rf(modelo, chip.X) > umbral_p, chip.centro, radio_max_px=radio_max_px)


# ---------- Calidad de la serie estimada ----------

# El botadero más grande con referencia mide ~12 ha; más de 40 ha suele ser ciudad o cultivos.
AREA_MAXIMA_HA = 40.0
ANIOS_SIN_DETECCION_MAX = 1
SALTO_MINIMO_HA = 3.0  # un salto es un cambio entre años mayor a 3 ha y mayor que el valor menor de los dos


def saltos(serie: dict[int, float]) -> int:
    v = [serie[a] for a in sorted(serie)]
    return sum(1 for a, b in zip(v, v[1:], strict=False) if abs(b - a) > max(SALTO_MINIMO_HA, min(a, b)))


def motivo_revision(serie: dict[int, float], coordenada_dudosa: bool = False) -> str | None:
    """Por qué una serie de áreas estimadas no es confiable, o None si pasa los controles."""
    if coordenada_dudosa:
        return "Coordenada por revisar: es casi igual a la de otro sitio del inventario."
    if not serie:
        return "Sin imágenes."
    if max(serie.values()) > AREA_MAXIMA_HA:
        return (
            f"La IA marcó más de {AREA_MAXIMA_HA:.0f} ha en algún año: probablemente zona urbana o cultivos, "
            "no el botadero."
        )
    if sum(1 for v in serie.values() if v == 0) > ANIOS_SIN_DETECCION_MAX:
        return "La IA no encontró el botadero en varios años: detección inestable."
    if saltos(serie) >= 2:
        return "El área sube y baja bruscamente entre años: la serie no es confiable."
    return None


# ---------- Evaluación dejando un sitio fuera ----------


def _resumen(filas: list[dict], semilla: int = 0) -> dict:
    iou_u = np.array([f["iou_umbral"] for f in filas])
    iou_r = np.array([f["iou_rf"] for f in filas])
    dif = iou_r - iou_u
    rng = np.random.default_rng(semilla)
    boot = [np.median(rng.choice(dif, len(dif))) for _ in range(2000)]
    res = {
        "n_sitios": len(filas),
        "iou_mediana_umbral": float(np.median(iou_u)),
        "iou_mediana_rf": float(np.median(iou_r)),
        "error_area_mediano_pct_umbral": float(np.median([f["error_area_pct_umbral"] for f in filas])),
        "error_area_mediano_pct_rf": float(np.median([f["error_area_pct_rf"] for f in filas])),
        "sitios_donde_gana_rf": int((dif > 0).sum()),
        "sitios_donde_gana_umbral": int((dif < 0).sum()),
        "diferencia_iou_mediana": float(np.median(dif)),
        "ic95_diferencia_iou": [float(np.percentile(boot, 2.5)), float(np.percentile(boot, 97.5))],
        "wilcoxon_p": None,
        "nota": "",
    }
    if len(filas) >= 6 and np.any(dif != 0):
        res["wilcoxon_p"] = float(stats.wilcoxon(iou_r, iou_u).pvalue)
    else:
        res["nota"] = (
            "Con menos de 6 sitios no se puede afirmar una diferencia estadística: es prueba del pipeline."
        )
    return res


def evaluar(chips: list[Chip], semilla: int = 0, radio_max_px: int | None = None) -> dict:
    filas = []
    for i, prueba in enumerate(chips):
        entrenamiento = [c for j, c in enumerate(chips) if j != i]
        t = ajustar_umbral(entrenamiento)
        m_u = posproceso(mascara_umbral(prueba.X, *t), prueba.centro, radio_max_px=radio_max_px)
        m_r = mascara_rf(entrenar_rf(entrenamiento, semilla), prueba, radio_max_px=radio_max_px)
        a_ref = area_ha(prueba.referencia)
        filas.append(
            {
                "sitio_id": prueba.sitio_id,
                "nombre": prueba.nombre,
                "anio": prueba.anio,
                "area_ref_ha": a_ref,
                "area_umbral_ha": area_ha(m_u),
                "area_rf_ha": area_ha(m_r),
                "iou_umbral": iou(m_u, prueba.referencia),
                "iou_rf": iou(m_r, prueba.referencia),
                "error_area_pct_umbral": abs(area_ha(m_u) - a_ref) / a_ref * 100,
                "error_area_pct_rf": abs(area_ha(m_r) - a_ref) / a_ref * 100,
                "umbral": {"bsi": t[0], "ndvi": t[1]},
                "_mascaras": (m_u, m_r),
            }
        )
    return {"por_sitio": filas, "resumen": _resumen(filas, semilla)}
