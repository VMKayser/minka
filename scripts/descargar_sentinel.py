#!/usr/bin/env python3
"""Descarga compuestos Sentinel-2 de época seca para los botaderos de Santa Cruz.

Uso (desde la raíz del repo, con el entorno del backend):
    backend/.venv/bin/python scripts/descargar_sentinel.py                     # 49 sitios, años por defecto
    backend/.venv/bin/python scripts/descargar_sentinel.py --sitios santa-cruz-warnes --anios 2024 2026

Guarda en data/raw/s2/<sitio>/<año>.npz (ignorado por git). Si el archivo ya existe, lo salta.
"""

import argparse
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))

from minka.territorio.sentinel import compuesto, guardar  # noqa: E402
from minka.territorio.sitios import cargar_sitios  # noqa: E402

DESTINO = RAIZ / "data" / "raw" / "s2"


def tarea(sitio, anio):
    ruta = DESTINO / sitio.id / f"{anio}.npz"
    if ruta.exists():
        return sitio.id, anio, "ya estaba"
    for intento in range(3):
        try:
            datos = compuesto(sitio.lat, sitio.lon, anio)
            if datos is None:
                return sitio.id, anio, "sin escenas útiles"
            guardar(ruta, datos)
            return sitio.id, anio, f"{len(datos['escenas'])} escenas"
        except Exception as e:  # red inestable: reintentar
            if intento == 2:
                return sitio.id, anio, f"error: {e}"
            time.sleep(3 * (intento + 1))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--sitios", nargs="*", help="ids de sitio (por defecto, los 49 de Santa Cruz)")
    p.add_argument("--anios", nargs="*", type=int, default=[2018, 2020, 2022, 2024, 2026])
    p.add_argument("--hilos", type=int, default=12)
    a = p.parse_args()

    sitios = [s for s in cargar_sitios() if not a.sitios or s.id in a.sitios]
    trabajos = [(s, anio) for s in sitios for anio in a.anios]
    print(f"{len(sitios)} sitios × {len(a.anios)} años = {len(trabajos)} compuestos", flush=True)
    inicio = time.time()
    with ThreadPoolExecutor(a.hilos) as ex:
        futuros = [ex.submit(tarea, s, anio) for s, anio in trabajos]
        for i, f in enumerate(as_completed(futuros), 1):
            sid, anio, estado = f.result()
            print(f"[{i}/{len(trabajos)}] {sid} {anio}: {estado} ({time.time() - inicio:.0f} s)", flush=True)


if __name__ == "__main__":
    main()
