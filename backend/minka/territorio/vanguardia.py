"""Referencia de IA de vanguardia: DINOv2 ViT-S/14 (Meta AI, Apache 2.0) en Leave-One-Site-Out.

Se usa únicamente desde scripts/evaluar_territorio.py para comparar nuestro modelo ligero
multiespectral (6 bandas Sentinel-2 con SWIR, $0 tokens) frente a un modelo fundacional de visión
preentrenado (22 M parámetros, 3 canales RGB) sobre los mismos sitios y con el mismo posproceso.

Las pruebas unitarias y la API web no importan este módulo (evita cargar PyTorch/timm en CI).
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from minka.territorio.imagenes import RGB, estiramiento, rgb_uint8
from minka.territorio.segmentacion import Chip, area_ha, iou, muestras, posproceso

MODELO_ID = "vit_small_patch14_dinov2.lvd142m"
ETIQUETA = "DINOv2 ViT-S/14 (Meta AI, RGB)"


def _extraer_mapa_denso(
    modelo, mean, std, bandas: np.ndarray, radio_px: int = 100, img_size: int = 518
) -> np.ndarray:
    """Extrae tokens espaciales densos (384, H, W) del recorte central 2×2 km en RGB."""
    import torch
    from PIL import Image

    _, alto, ancho = bandas.shape
    f0, c0 = alto // 2, ancho // 2
    sub = bandas[:, f0 - radio_px : f0 + radio_px, c0 - radio_px : c0 + radio_px]
    lim = estiramiento([sub], canales=RGB)
    rgb = rgb_uint8(sub, lim, canales=RGB)
    pil = Image.fromarray(rgb).resize((img_size, img_size), Image.BICUBIC)
    x = torch.from_numpy(np.asarray(pil, dtype="float32") / 255.0).permute(2, 0, 1).unsqueeze(0)
    x = (x - mean) / std
    with torch.no_grad():
        feats = modelo.forward_features(x)
        n_pref = getattr(modelo, "num_prefix_tokens", 1)
        parches = feats[:, n_pref:, :]
        lado = int(round(parches.shape[1] ** 0.5))
        fmap = parches.transpose(1, 2).reshape(1, -1, lado, lado)
        up = torch.nn.functional.interpolate(
            fmap, size=(2 * radio_px, 2 * radio_px), mode="bilinear", align_corners=False
        )[0].numpy()
    completo = np.full((up.shape[0], alto, ancho), np.nan, dtype="float32")
    completo[:, f0 - radio_px : f0 + radio_px, c0 - radio_px : c0 + radio_px] = up
    return completo


def evaluar_dinov2(
    chips: list[Chip],
    bandas_por_sitio: list[np.ndarray],
    semilla: int = 0,
    radio_max_px: int = 100,
) -> dict:
    """Evalúa DINOv2 + sonda lineal L2 dejando un sitio fuera cada vez (LOSO)."""
    import timm
    import torch
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    modelo = timm.create_model(MODELO_ID, pretrained=True, dynamic_img_size=True).eval()
    cfg = timm.data.resolve_model_data_config(modelo)
    mean = torch.tensor(cfg["mean"]).view(1, 3, 1, 1)
    std = torch.tensor(cfg["std"]).view(1, 3, 1, 1)

    chips_dn = [
        Chip(
            sitio_id=c.sitio_id,
            nombre=c.nombre,
            X=_extraer_mapa_denso(modelo, mean, std, b),
            centro=c.centro,
            epsg=c.epsg,
            transform=c.transform,
            referencia=c.referencia,
            anio=c.anio,
        )
        for c, b in zip(chips, bandas_por_sitio, strict=True)
    ]

    filas = []
    for i, prueba in enumerate(chips_dn):
        entrenamiento = [c for j, c in enumerate(chips_dn) if j != i]
        rng = np.random.default_rng(semilla)
        partes = [muestras(c, rng, max_pos=1500, factor_neg=3) for c in entrenamiento]
        x_tr = np.vstack([p[0] for p in partes])
        y_tr = np.concatenate([p[1] for p in partes])
        clf = make_pipeline(
            StandardScaler(),
            LogisticRegression(C=0.05, class_weight="balanced", max_iter=300, random_state=semilla),
        ).fit(x_tr, y_tr)

        plano = prueba.X.reshape(prueba.X.shape[0], -1).T
        validos = np.isfinite(plano).all(axis=1)
        prob = np.zeros(plano.shape[0], dtype="float32")
        if validos.any():
            prob[validos] = clf.predict_proba(plano[validos])[:, 1]
        prob = ndimage.gaussian_filter(prob.reshape(prueba.X.shape[1:]), sigma=1.0)
        mascara = posproceso(prob > 0.5, prueba.centro, radio_max_px=radio_max_px)
        a_ref = area_ha(prueba.referencia)
        a_pred = area_ha(mascara)
        filas.append(
            {
                "sitio_id": prueba.sitio_id,
                "area_vanguardia_ha": a_pred,
                "iou_vanguardia": iou(mascara, prueba.referencia),
                "error_area_pct_vanguardia": abs(a_pred - a_ref) / a_ref * 100,
                "_mascara": mascara,
            }
        )

    ious = [f["iou_vanguardia"] for f in filas]
    errs = [f["error_area_pct_vanguardia"] for f in filas]
    return {
        "modelo": ETIQUETA,
        "modelo_id": MODELO_ID,
        "licencia": "Apache 2.0",
        "por_sitio": filas,
        "iou_mediana": float(np.median(ious)),
        "iou_media": float(np.mean(ious)),
        "error_area_mediano_pct": float(np.median(errs)),
    }
