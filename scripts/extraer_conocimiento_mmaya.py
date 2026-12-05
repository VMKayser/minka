#!/usr/bin/env python3
"""Extrae pasajes verificados con número de página de la Guía oficial del MMAyA (2010).

Genera data/processed/conocimiento_mmaya.json para recuperación RAG en BIO DOCTOR.
"""

import json
import re
from pathlib import Path

from pypdf import PdfReader

RAIZ = Path(__file__).resolve().parents[1]
PDF = RAIZ / "data" / "raw" / "compost" / "mmaya-guia.pdf"
SALIDA = RAIZ / "data" / "processed" / "conocimiento_mmaya.json"

PAGINAS_CLAVE = {
    17: "Compostaje: etapas iniciales y separación en origen",
    18: "Métodos usuales de compostaje (sistemas abiertos y cerrados)",
    19: "Comparación de sistemas abiertos vs cerrados y parámetros de control",
    20: "Parámetros de control: relación C/N, tamaño, humedad, pH, temperatura y recepción",
    21: "Operaciones: cribado, empacado (humedad máx 35%) y evaluación de madurez",
    22: "Métodos para determinar grado de madurez del compost",
    23: "Criterios de estabilidad y madurez (C/N, pH, temperatura)",
    38: "Cuadro 6: Usos para el compost y Sección 5.9: Solución a problemas frecuentes",
    52: "Anexo 1: Técnica para la formulación de la mezcla para el compostaje",
    53: "Anexo 2: Usos recomendados para la composta por cultivo",
}


def limpiar_texto(texto: str) -> str:
    lineas = [re.sub(r"\s+", " ", ln).strip() for ln in texto.splitlines()]
    return "\n".join(ln for ln in lineas if ln)


def main() -> None:
    reader = PdfReader(str(PDF))
    fragmentos = []
    for pno, titulo in PAGINAS_CLAVE.items():
        if pno > len(reader.pages):
            continue
        crudo = reader.pages[pno - 1].extract_text() or ""
        limpio = limpiar_texto(crudo)
        fragmentos.append(
            {
                "id": f"mmaya-p{pno}",
                "pagina": pno,
                "titulo": titulo,
                "fuente": "Guía para el Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA, 2010)",
                "url": "https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf",
                "texto": limpio,
            }
        )

    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(
        json.dumps(
            {
                "documento": (
                    "Guía para el Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA, 1era Versión, 2010)"
                ),
                "url": "https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf",
                "licencia": "Publicación pública oficial (MMAyA Bolivia)",
                "fragmentos": fragmentos,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"Extraídos {len(fragmentos)} fragmentos de MMAyA a {SALIDA}")


if __name__ == "__main__":
    main()
