"""Descarga las versiones auditadas de las fuentes de Mezcla, Lab y Doctor."""

import hashlib
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import Request, urlopen

DESTINO = Path(__file__).resolve().parents[1] / "data" / "raw" / "compost"

# DOI y créditos en data/README.md. Los archivos de Mendeley usan el SHA-256 del editor.
RECURSOS = {
    "rosa-2024.xlsx": (
        "https://data.mendeley.com/public-files/datasets/bbwfrkr97n/files/"
        "43bc4da1-247c-4a2f-a9b3-cf586eb9a66b/file_downloaded",
        "84ba0b9bdc3c3c98dae93418edda1a10cd97a11cf1ac4d0d29213e8731ff363f",
    ),
    "lcms-2024.zip": (
        "https://data.mendeley.com/public-files/datasets/mszr2gddgj/files/"
        "cc423181-5d6b-40ae-b40b-db352d7bab15/file_downloaded",
        "9197c8bef4ff1d79055010697b814a2005faa6d052d35000b6799b1f166b84e4",
    ),
    "cornell-apendice-a.pdf": (
        "https://ecommons.cornell.edu/server/api/core/bitstreams/e842ee1c-3814-4195-817f-cdd36bd28e37/content",
        "292dc900896f7745c88894b56e2f211f10013863341b6087a0d3ff152f4f37a1",
    ),
    "mmaya-guia.pdf": (
        "https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf",
        "05a99b8dd671c4f22b001b566f7e311409c19064d226202cb4627417213f2e80",
    ),
}


def descargar(nombre: str, url: str, esperado: str) -> None:
    destino = DESTINO / nombre
    if destino.exists() and hashlib.sha256(destino.read_bytes()).hexdigest() == esperado:
        print(f"Verificado: {nombre}")
        return
    peticion = Request(url, headers={"User-Agent": "Minka/1.0 (dataset audit)"})
    with urlopen(peticion, timeout=90) as respuesta:
        datos = respuesta.read()
    if hashlib.sha256(datos).hexdigest() != esperado:
        raise ValueError(f"El SHA-256 de {nombre} cambió. Revisar la versión y su procedencia.")
    with NamedTemporaryFile(dir=DESTINO, delete=False) as temporal:
        ruta_temporal = Path(temporal.name)
    try:
        ruta_temporal.write_bytes(datos)
        ruta_temporal.replace(destino)
    finally:
        ruta_temporal.unlink(missing_ok=True)
    print(f"Descargado y verificado: {nombre}")


if __name__ == "__main__":
    DESTINO.mkdir(parents=True, exist_ok=True)
    for archivo, (url, sha256) in RECURSOS.items():
        descargar(archivo, url, sha256)
