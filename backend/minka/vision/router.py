"""Rutas de Minka Visión: /api/vision."""

import json
import threading
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from minka import vision

RAIZ = Path(__file__).resolve().parents[3]
EVAL_VISION = RAIZ / "data" / "resultados" / "vision" / "evaluacion.json"
router = APIRouter(prefix="/api/vision", tags=["visión"])


class FotoIn(BaseModel):
    imagen: str = Field(min_length=20, max_length=8_000_000)  # data URL o base64


@router.post("/sugerir")
def sugerir(foto: FotoIn) -> dict:
    """Tipos de residuo más probables según CLIP. La persona confirma en la web."""
    if not vision.disponible():
        raise HTTPException(503, "Visión no está instalada: pip install -r requirements-vision.txt")
    try:
        imagen = vision.abrir(foto.imagen)
    except Exception as e:
        raise HTTPException(422, f"No se pudo leer la imagen: {e}") from e
    sugerencias, modelo = vision.sugerir(imagen)
    return {
        "sugerencias": [
            {"clave": c, "nombre": vision.CLASES[c][0], "probabilidad": round(p, 3)}
            for c, p in sugerencias[:3]
        ],
        "posible_plastico": vision.alerta_plastico(dict(sugerencias)),
        "modelo": f"{modelo} · {vision.MODELO[0]} ({vision.MODELO[1]})",
    }


@router.get("/evaluacion")
def evaluacion() -> dict:
    # La web la pide al abrir Conecta: se aprovecha para cargar CLIP en segundo plano.
    if vision.disponible():
        threading.Thread(target=vision._clip, daemon=True).start()
    if not EVAL_VISION.exists():
        return {"disponible": False}
    d = json.loads(EVAL_VISION.read_text(encoding="utf-8"))
    d.pop("por_foto", None)
    return d
