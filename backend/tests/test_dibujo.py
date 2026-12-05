import math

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
