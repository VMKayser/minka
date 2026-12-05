# /// script
# requires-python = ">=3.12"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""Extrae las temperaturas observadas de Mendeley, DOI 10.17632/mszr2gddgj.1."""

import json
import math
from io import BytesIO
from zipfile import ZipFile

from descargar_recursos_compost import DESTINO, RECURSOS, descargar
from openpyxl import load_workbook

SALIDA = DESTINO.parents[1] / "processed" / "lab_temperaturas.json"
ARCHIVO = "lcms-2024.zip"
LIBRO = "temperature-raw material.xlsx"


def extraer_temperaturas() -> dict:
    with ZipFile(DESTINO / ARCHIVO) as comprimido:
        libro = load_workbook(BytesIO(comprimido.read(LIBRO)), read_only=True, data_only=True)
    try:
        cabecera, *filas = libro["Sheet1"].values
    finally:
        libro.close()
    dias = list(range(35))
    if cabecera[1:] != tuple(f"{dia}day" for dia in dias):
        raise ValueError("La grilla temporal del archivo fuente cambió.")
    etiquetas = [fila[0] for fila in filas]
    if etiquetas != ["FC", None, None, "FS", None, None, "Ambient air"]:
        raise ValueError("Revisar tratamientos y réplicas en el archivo fuente.")
    series = [list(fila[1:]) for fila in filas]
    if any(not isinstance(v, (int, float)) or not math.isfinite(v) for serie in series for v in serie):
        raise ValueError("Hay temperaturas ausentes o no numéricas en el original.")
    return {
        "doi": "10.17632/mszr2gddgj.1",
        "autor": "刘帆 六",
        "titulo": "LCMS-food waste compost FCFS-NEW, versión 1 (2024)",
        "fuente": "https://data.mendeley.com/datasets/mszr2gddgj/1",
        "licencia": "https://creativecommons.org/licenses/by/4.0/",
        "origen": f"{LIBRO}, Sheet1, B2:AJ8",
        "transformacion": (
            "Transcripción de las seis filas de tratamientos y una fila de aire, sin imputación."
        ),
        "unidad": "°C",
        "dias": dias,
        "temperaturas": {"FC": series[:3], "FS": series[3:6], "ambiente": series[6]},
    }


if __name__ == "__main__":
    DESTINO.mkdir(parents=True, exist_ok=True)
    descargar(ARCHIVO, *RECURSOS[ARCHIVO])
    contenido = extraer_temperaturas()
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(contenido, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(SALIDA)
