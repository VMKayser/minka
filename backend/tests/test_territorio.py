import numpy as np
import pytest

from minka.territorio.indices import IDX, caracteristicas
from minka.territorio.segmentacion import (
    Chip,
    area_ha,
    centro_px,
    evaluar,
    iou,
    mascara_umbral,
    motivo_revision,
    posproceso,
    rasterizar,
)
from minka.territorio.sentinel import grilla_sitio


def bandas_sinteticas(rng, n=120, lado=24, desplazamiento=(0, 0)):
    """Vegetación de fondo, un botadero texturado en el centro y un campo desnudo liso lejos."""
    b = np.empty((6, n, n), dtype="float32")
    b[:] = np.array([0.03, 0.06, 0.04, 0.35, 0.18, 0.09])[:, None, None]
    b += rng.normal(0, 0.005, b.shape).astype("float32")
    ref = np.zeros((n, n), bool)
    f0, c0 = n // 2 - lado // 2 + desplazamiento[0], n // 2 - lado // 2 + desplazamiento[1]
    ref[f0 : f0 + lado, c0 : c0 + lado] = True
    botadero = np.array([0.12, 0.14, 0.16, 0.22, 0.30, 0.25])[:, None]
    b[:, ref] = botadero + rng.normal(0, 0.03, (6, ref.sum()))
    b[:, 5:20, 5:20] = np.array([0.10, 0.12, 0.15, 0.20, 0.28, 0.24])[:, None, None]  # campo desnudo lejano
    return b, ref


def test_indices_tienen_forma_y_rango():
    rng = np.random.default_rng(0)
    b, ref = bandas_sinteticas(rng)
    x = caracteristicas(b)
    assert x.shape == (13, 120, 120)
    assert np.nanmax(np.abs(x[IDX["NDVI"]])) <= 1
    assert np.nanmean(x[IDX["NDVI"]][ref]) < np.nanmean(x[IDX["NDVI"]][~ref])
    assert np.nanmean(x[IDX["BSI"]][ref]) > np.nanmean(x[IDX["BSI"]][~ref])


def test_nan_se_propaga_donde_no_hay_observacion():
    b, _ = bandas_sinteticas(np.random.default_rng(0))
    b[:, 0, 0] = np.nan
    assert np.isnan(caracteristicas(b)[:, 0, 0]).all()


def test_rasterizar_cuadrado_de_4_ha():
    lat, lon = -17.33, -63.25
    g = grilla_sitio(lat, lon)
    d = 0.0009  # ~100 m en grados
    cuadrado = {
        "type": "Polygon",
        "coordinates": [
            [
                [lon - d, lat - d],
                [lon + d, lat - d],
                [lon + d, lat + d],
                [lon - d, lat + d],
                [lon - d, lat - d],
            ]
        ],
    }
    m = rasterizar(cuadrado, g.epsg, g.transform, (g.alto, g.ancho))
    assert area_ha(m) == pytest.approx(3.8, rel=0.1)  # 200 m × ~190 m
    fila, col = centro_px(lat, lon, g.epsg, g.transform)
    assert m[fila, col]
    assert abs(fila - g.alto / 2) <= 1 and abs(col - g.ancho / 2) <= 1


def test_posproceso_quita_manchas_lejanas_y_ruido():
    m = np.zeros((100, 100), bool)
    m[45:55, 45:55] = True  # cerca del centro
    m[2:12, 2:12] = True  # lejos
    m[80, 80] = True  # ruido
    r = posproceso(m, (50, 50), radio_px=20)
    assert r[50, 50] and not r[5, 5] and not r[80, 80]


def test_iou_casos_basicos():
    a = np.zeros((10, 10), bool)
    a[:5] = True
    assert iou(a, a) == 1
    assert iou(a, ~a) == 0
    assert iou(np.zeros_like(a), np.zeros_like(a)) == 0


def test_evaluacion_dejando_un_sitio_fuera():
    rng = np.random.default_rng(1)
    chips = []
    for i in range(4):
        b, ref = bandas_sinteticas(rng, lado=20 + 4 * i, desplazamiento=(i, -i))
        chips.append(
            Chip(f"s{i}", f"Sitio {i}", caracteristicas(b), (60, 60), 32720, (10, 0, 0, 0, -10, 0), ref, 2024)
        )
    radio = 19  # Atraviesa la mancha de los sitios más grandes.
    ev = evaluar(chips, radio_max_px=radio)
    assert ev["resumen"]["n_sitios"] == 4
    assert ev["resumen"]["wilcoxon_p"] is None  # con menos de 6 sitios no se afirma significancia
    for chip, fila in zip(chips, ev["por_sitio"], strict=True):
        assert fila["iou_rf"] > 0.6
        assert fila["iou_umbral"] > 0.3
        filas, columnas = np.indices(chip.referencia.shape)
        fuera = np.hypot(filas - chip.centro[0], columnas - chip.centro[1]) > radio
        for mascara in fila["_mascaras"]:
            assert not mascara[fuera].any()
    # El umbral sin IA también separa el botadero sintético.
    assert mascara_umbral(chips[0].X, 0.0, 0.3)[60, 60]


def test_motivo_revision_marca_series_no_confiables():
    assert motivo_revision({2018: 6.2, 2026: 12.1}) is None
    assert "Coordenada" in motivo_revision({2018: 6.2}, coordenada_dudosa=True)
    assert "40 ha" in motivo_revision({2018: 5.0, 2026: 780.0})
    assert "inestable" in motivo_revision({2018: 0.0, 2020: 3.0, 2022: 0.0})
    assert motivo_revision({2018: 0.0, 2020: 3.0, 2022: 4.0}) is None
    # San Pedro: sube y baja más de 3 ha varias veces
    assert "bruscamente" in motivo_revision({2018: 5.3, 2020: 16.8, 2022: 2.1, 2024: 1.9, 2026: 16.5})
    # Montero: un solo salto (2018→2020) se acepta
    assert motivo_revision({2018: 3.3, 2020: 8.4, 2022: 8.7, 2024: 8.0, 2026: 7.5}) is None


def test_contexto_agrega_cinco_capas_y_respeta_los_huecos():
    import numpy as np

    from minka.territorio.indices import caracteristicas, con_contexto

    rng = np.random.default_rng(0)
    bandas = rng.uniform(0.01, 0.4, (6, 40, 40)).astype("float32")
    bandas[:, 0, 0] = np.nan
    X = caracteristicas(bandas)
    Xc = con_contexto(X)
    assert Xc.shape == (18, 40, 40)
    assert np.isnan(Xc[:, 0, 0]).all()
    assert np.isfinite(Xc[:, 5:35, 5:35]).all()


def test_caracteristicas_swir_y_posproceso_acotado():
    from minka.territorio.indices import caracteristicas_swir

    rng = np.random.default_rng(2)
    bandas, _ = bandas_sinteticas(rng, n=80)
    bandas[:, 0, 0] = np.nan
    xs = caracteristicas_swir(bandas)
    assert xs.shape == (19, 80, 80)
    assert np.isnan(xs[:, 0, 0]).all()
    assert np.isfinite(xs[:, 10:70, 10:70]).all()

    # Una mancha conectada gigante que roza el centro se recorta al radio_max_px
    m = np.ones((120, 120), bool)
    r = posproceso(m, (60, 60), radio_px=40, radio_max_px=20)
    assert r[60, 60] and not r[10, 10] and not r[110, 110]
