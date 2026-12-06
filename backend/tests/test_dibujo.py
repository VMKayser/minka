import json
import math

import numpy as np
from fastapi.testclient import TestClient

from minka import api
from minka.api import app
from minka.territorio import dibujo
from minka.territorio.sitios import cargar_sitios

cliente = TestClient(app)
SITIO = next(s for s in cargar_sitios() if s.municipio == "Warnes")


def cuadrado(lado_m=100, dx_m=0.0):
    """Cuadrado de lado_m metros centrado en el sitio (desplazado dx_m al este)."""
    m_lat = 111_320
    m_lon = 111_320 * math.cos(math.radians(SITIO.lat))
    lon0, h_lat, h_lon = SITIO.lon + dx_m / m_lon, lado_m / 2 / m_lat, lado_m / 2 / m_lon
    return [
        [lon0 - h_lon, SITIO.lat - h_lat],
        [lon0 + h_lon, SITIO.lat - h_lat],
        [lon0 + h_lon, SITIO.lat + h_lat],
        [lon0 - h_lon, SITIO.lat + h_lat],
    ]


def guardar(coords, anio=2024, fondo="Esri World Imagery", sitio=SITIO.id):
    return cliente.put(
        f"/api/territorio/equipo/{sitio}", json={"anio_imagen": anio, "fondo": fondo, "coordenadas": coords}
    )


def test_guarda_reemplaza_y_borra_el_contorno_del_equipo():
    r = guardar(cuadrado(100))
    assert r.status_code == 200, r.text
    p = r.json()["properties"]
    assert abs(p["area_ha"] - 1.0) < 0.05
    assert p["sitio_id"] == SITIO.id and p["anio_imagen"] == 2024
    assert "a mano" in p["fuente"]
    assert guardar(cuadrado(200), anio=2026, fondo="Sentinel-2").status_code == 200
    del_sitio = [
        f
        for f in cliente.get("/api/territorio/equipo").json()["features"]
        if f["properties"]["sitio_id"] == SITIO.id
    ]
    assert len(del_sitio) == 1 and abs(del_sitio[0]["properties"]["area_ha"] - 4.0) < 0.2
    assert dibujo.ARCHIVO.exists()
    assert cliente.delete(f"/api/territorio/equipo/{SITIO.id}").status_code == 200
    assert cliente.delete(f"/api/territorio/equipo/{SITIO.id}").status_code == 404


def test_rechaza_contornos_invalidos():
    a, b, c, d = cuadrado(100)
    assert guardar([a, c, b, d]).status_code == 422  # se cruza consigo mismo
    assert guardar(cuadrado(100, dx_m=8000)).status_code == 422  # lejos del sitio
    assert guardar(cuadrado(10)).status_code == 422  # 0,01 ha
    assert guardar(cuadrado(100), anio=2019).status_code == 422
    assert guardar(cuadrado(100), fondo="Google").status_code == 422
    assert guardar(cuadrado(100), sitio="no-existe").status_code == 404


def test_reportes_de_planta_se_guardan_en_archivo():
    planta = cliente.get("/api/conecta/plantas").json()["plantas"][0]["id"]
    cliente.put(
        f"/api/conecta/plantas/{planta}/reporte", json={"capacidad_libre_kg": 1234, "stock": {"aserrin": 50}}
    )
    entregas, reportes = api._cargar_registro()
    assert reportes[planta]["capacidad_libre_kg"] == 1234
    assert reportes[planta]["stock"] == {"aserrin": 50}
    cliente.put(f"/api/conecta/plantas/{planta}/reporte", json={"capacidad_libre_kg": None, "stock": {}})


def test_prioridades_excluye_dudosas_y_ordena_tipo_a_primero():
    r = cliente.get("/api/territorio/equipo/prioridades")
    assert r.status_code == 200
    d = r.json()
    assert d["meta_wilcoxon"] == 6 and d["meta_objetivo"] == 12
    ids = [s["sitio_id"] for s in d["sitios"]]
    assert "santa-cruz-mineros" not in ids and "santa-cruz-urubicha" not in ids
    assert [s["tipo"] for s in d["sitios"][:4]] == ["A", "A", "A", "A"]


def test_contorno_menor_de_medio_ha_no_cuenta_como_referencia_evaluable():
    def fila(d):
        return next(s for s in d["sitios"] if s["sitio_id"] == SITIO.id)

    assert guardar(cuadrado(50)).status_code == 200  # 0,25 ha: menos que el mínimo de la evaluación
    chico = cliente.get("/api/territorio/equipo/prioridades").json()
    assert fila(chico)["listo"] and fila(chico)["evaluable"] == fila(chico)["tiene_osm"]
    assert guardar(cuadrado(100)).status_code == 200  # 1 ha
    grande = cliente.get("/api/territorio/equipo/prioridades").json()
    assert fila(grande)["evaluable"]
    assert grande["total_listos"] == chico["total_listos"] + (0 if fila(chico)["tiene_osm"] else 1)
    assert cliente.delete(f"/api/territorio/equipo/{SITIO.id}").status_code == 200


def test_solo_lectura_bloquea_guardar_y_borrar(monkeypatch):
    monkeypatch.setattr(dibujo, "SOLO_LECTURA", True)
    r = guardar(cuadrado(100))
    assert r.status_code == 403 and "solo lectura" in r.json()["detail"]
    assert cliente.delete(f"/api/territorio/equipo/{SITIO.id}").status_code == 403
    assert cliente.get("/api/territorio/equipo/prioridades").json()["solo_lectura"] is True


def test_vista_swir_y_serie_espectral_con_compuesto_sintetico(tmp_path, monkeypatch):
    monkeypatch.setattr(dibujo, "S2", tmp_path)
    carpeta = tmp_path / SITIO.id
    carpeta.mkdir()
    for anio, veg in ((2018, 0.35), (2024, 0.15)):
        bandas = np.full((6, 160, 160), 0.12, dtype="float32")
        bandas[3] = veg  # B08 NIR baja entre 2018 y 2024
        bandas[4] = 0.28  # B11 SWIR
        bandas[5] = 0.25  # B12 SWIR
        np.savez_compressed(
            carpeta / f"{anio}.npz",
            bandas=bandas,
            n_obs=np.ones((160, 160), dtype="uint8"),
            epsg=32720,
            transform=np.array([10.0, 0.0, 0.0, 0.0, -10.0, 0.0]),
            escenas=json.dumps([{"id": f"s{anio}", "fecha": f"{anio}-07-15", "nubes": 2.0}]),
        )
    esp = cliente.get(f"/api/territorio/equipo/{SITIO.id}/espectral")
    assert esp.status_code == 200
    datos = esp.json()
    assert datos["disponible"] is True
    assert len(datos["anios"]) == 2
    assert datos["anios"][0]["ndvi"] > datos["anios"][1]["ndvi"]
    assert datos["anios"][0]["bsi"] < datos["anios"][1]["bsi"]

    for modo in ("swir", "rgb"):
        img = cliente.get(f"/api/territorio/equipo/{SITIO.id}/vista/2024.jpg?modo={modo}")
        assert img.status_code == 200
        assert img.headers["content-type"] == "image/jpeg"
        assert img.content[:2] == b"\xff\xd8"
    img_full = cliente.get(f"/api/territorio/equipo/{SITIO.id}/vista/2024.jpg?modo=swir&completo=1")
    assert img_full.status_code == 200 and img_full.content[:2] == b"\xff\xd8"

    assert cliente.get(f"/api/territorio/equipo/{SITIO.id}/vista/2024.jpg?modo=invalido").status_code == 422
    assert cliente.get(f"/api/territorio/equipo/{SITIO.id}/vista/2020.jpg?modo=swir").status_code == 404
    assert cliente.get("/api/territorio/equipo/no-existe/espectral").status_code == 404
