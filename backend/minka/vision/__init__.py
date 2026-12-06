"""Minka Visión (BIO VISION): sugiere el tipo de residuo a partir de una foto. La persona confirma.

- IA: CLIP (open_clip, ViT-B-32 entrenado en LAION-2B) sin entrenamiento propio ("zero-shot"):
  compara la foto con descripciones de texto de cada clase.
- Línea base sin IA: histograma de color de la foto y el promedio más cercano de cada clase
  (se evalúa dejando una foto fuera cada vez).
- Ajuste (transfer learning, sin entrenar desde cero): una regresión logística sobre las
  características de CLIP, entrenada con fotos de Commons distintas de las de prueba
  (scripts/entrenar_vision.py). La web usa el promedio de CLIP sin ajustar y CLIP ajustado,
  regla fijada antes de ver los resultados.
- Aviso de plástico: si la probabilidad de "no orgánico" llega a UMBRAL_PLASTICO.
- La sugerencia nunca se usa sola: en la web la persona confirma o corrige el tipo antes de
  que pase a Conecta y Mezcla.
"""

from __future__ import annotations

import base64
import io
import json
from functools import lru_cache
from pathlib import Path

import numpy as np

# clave -> (nombre, descripciones en inglés para CLIP)
CLASES: dict[str, tuple[str, list[str]]] = {
    "verduras": (
        "Verduras de mercado",
        [
            "a pile of discarded vegetable scraps from a market",
            "vegetable waste and leftover produce",
            "food waste",
        ],
    ),
    "fruta": ("Residuos de fruta", ["fruit peels and rotten fruit waste", "banana peels and orange peels"]),
    "residuo_tomate": ("Residuo de tomate", ["a pile of tomatoes", "discarded rotten tomatoes"]),
    "pasto": ("Pasto cortado", ["fresh green grass clippings", "a pile of mown lawn grass"]),
    "cascarilla_arroz": ("Cascarilla de arroz", ["a pile of rice husks", "rice hulls"]),
    "hojas_secas": ("Hojas secas", ["dry fallen brown leaves on the ground", "a pile of dry autumn leaves"]),
    "poda_arbustos": (
        "Poda de arbustos",
        ["a pile of pruned branches and brushwood", "cut twigs and shrub branches"],
    ),
    "aserrin": ("Aserrín", ["a pile of sawdust", "fine wood shavings and sawdust"]),
    "no_organico": (
        "No orgánico (plástico)",
        ["plastic waste and plastic bags", "plastic bottles and packaging trash"],
    ),
}
MODELO = ("ViT-B-32", "laion2b_s34b_b79k")
SONDA = Path(__file__).resolve().parents[3] / "data" / "resultados" / "vision" / "sonda.json"
UMBRAL_PLASTICO = 0.10


def disponible() -> bool:
    try:
        import open_clip  # noqa: F401
        import torch  # noqa: F401
    except ImportError:
        return False
    return True


def abrir(datos: bytes | str):
    """Bytes o data URL (data:image/...;base64,...) → imagen RGB."""
    from PIL import Image

    if isinstance(datos, str):
        datos = base64.b64decode(datos.split(",", 1)[-1])
    return Image.open(io.BytesIO(datos)).convert("RGB")


def _pesos_locales(open_clip) -> str:
    """Ruta de los pesos en la caché de Hugging Face, si ya se descargaron; si no, el nombre del modelo.

    Con la ruta local no se consulta la red: sin internet, la carga no espera a que falle la conexión.
    """
    try:
        from huggingface_hub import try_to_load_from_cache

        repo = (open_clip.get_pretrained_cfg(*MODELO).get("hf_hub") or "").strip("/")
        for archivo in ("open_clip_model.safetensors", "open_clip_pytorch_model.bin"):
            ruta = try_to_load_from_cache(repo, archivo) if repo else None
            if isinstance(ruta, str):
                return ruta
    except Exception:  # sin huggingface_hub o caché ilegible: se descarga como siempre
        pass
    return MODELO[1]


@lru_cache(maxsize=1)
def _clip():
    import open_clip
    import torch

    pesos = _pesos_locales(open_clip)
    modelo, _, preparar = open_clip.create_model_and_transforms(MODELO[0], pretrained=pesos)
    modelo.eval()
    tokenizar = open_clip.get_tokenizer(MODELO[0])
    claves, textos = [], []
    for clave, (_, descripciones) in CLASES.items():
        for d in descripciones:
            claves.append(clave)
            textos.append(d)
    with torch.no_grad():
        t = modelo.encode_text(tokenizar(textos))
        t = t / t.norm(dim=-1, keepdim=True)
    # Promedio de las descripciones de cada clase.
    orden = list(CLASES)
    emb = torch.stack([t[[i for i, c in enumerate(claves) if c == k]].mean(0) for k in orden])
    emb = emb / emb.norm(dim=-1, keepdim=True)
    return modelo, preparar, emb, orden


def caracteristicas(imagen) -> np.ndarray:
    """Vector de CLIP de la foto, normalizado (512 valores)."""
    import torch

    modelo, preparar, _, _ = _clip()
    with torch.no_grad():
        v = modelo.encode_image(preparar(imagen).unsqueeze(0))
        v = v / v.norm(dim=-1, keepdim=True)
    return v[0].numpy().astype("float32")


def _softmax(z: np.ndarray) -> np.ndarray:
    z = z - z.max()
    e = np.exp(z)
    return e / e.sum()


def probs_sin_ajuste(v: np.ndarray) -> dict[str, float]:
    """CLIP sin entrenamiento propio: similitud con las descripciones de cada clase."""
    _, _, emb, orden = _clip()
    return dict(zip(orden, _softmax(100.0 * emb.numpy() @ v).tolist(), strict=True))


@lru_cache(maxsize=1)
def cargar_sonda() -> dict | None:
    if not SONDA.exists():
        return None
    d = json.loads(SONDA.read_text(encoding="utf-8"))
    return {
        "clases": d["clases"],
        "coef": np.array(d["coef"], "float32"),
        "intercepto": np.array(d["intercepto"]),
    }


def probs_ajustadas(v: np.ndarray, sonda: dict) -> dict[str, float]:
    """CLIP ajustado: regresión logística entrenada sobre las características de CLIP."""
    return dict(zip(sonda["clases"], _softmax(sonda["coef"] @ v + sonda["intercepto"]).tolist(), strict=True))


def combinar(a: dict[str, float], b: dict[str, float]) -> dict[str, float]:
    claves = list(CLASES)
    p = np.array([(a.get(c, 0) + b.get(c, 0)) / 2 for c in claves])
    return dict(zip(claves, (p / p.sum()).tolist(), strict=True))


def sugerir(imagen) -> tuple[list[tuple[str, float]], str]:
    """Probabilidad de cada clase, de mayor a menor, y qué modelo la dio."""
    v = caracteristicas(imagen)
    p = probs_sin_ajuste(v)
    sonda = cargar_sonda()
    if sonda:
        p, modelo = combinar(p, probs_ajustadas(v, sonda)), "CLIP sin ajustar + CLIP ajustado (promedio)"
    else:
        modelo = "CLIP sin ajustar"
    return sorted(p.items(), key=lambda x: -x[1]), modelo


def sugerir_clip(imagen, clases: list[str] | None = None) -> list[tuple[str, float]]:
    """Probabilidad de cada clase según CLIP sin ajustar, de mayor a menor."""
    p = probs_sin_ajuste(caracteristicas(imagen))
    claves = clases or list(p)
    total = sum(p[c] for c in claves)
    return sorted(((c, p[c] / total) for c in claves), key=lambda x: -x[1])


def alerta_plastico(probabilidades: dict[str, float]) -> bool:
    return probabilidades.get("no_organico", 0.0) >= UMBRAL_PLASTICO


# ---------- Línea base sin IA: color ----------


def histograma_color(imagen, bins=(8, 4, 4)) -> np.ndarray:
    """Histograma HSV normalizado de la foto reducida (vector de 128 valores)."""
    hsv = np.asarray(imagen.convert("HSV").resize((128, 128)), dtype="float32") / 256.0
    h, _ = np.histogramdd(hsv.reshape(-1, 3), bins=bins, range=((0, 1), (0, 1), (0, 1)))
    h = h.ravel()
    return h / h.sum()


def centroides(vectores: np.ndarray, etiquetas: list[str]) -> dict[str, np.ndarray]:
    return {
        c: vectores[[i for i, e in enumerate(etiquetas) if e == c]].mean(0) for c in sorted(set(etiquetas))
    }


def sugerir_color(vector: np.ndarray, cents: dict[str, np.ndarray]) -> str:
    # Distancia chi-cuadrado entre histogramas.
    def chi2(a, b):
        return float(0.5 * np.sum((a - b) ** 2 / (a + b + 1e-9)))

    return min(cents, key=lambda c: chi2(vector, cents[c]))


# ---------- Evaluación ----------


def metricas(reales: list[str], predichas: list[str]) -> dict:
    clases = sorted(set(reales))
    acierto = float(np.mean([r == p for r, p in zip(reales, predichas, strict=True)]))
    f1s = []
    for c in clases:
        vp = sum(r == c and p == c for r, p in zip(reales, predichas, strict=True))
        fp = sum(r != c and p == c for r, p in zip(reales, predichas, strict=True))
        fn = sum(r == c and p != c for r, p in zip(reales, predichas, strict=True))
        f1s.append(2 * vp / (2 * vp + fp + fn) if vp else 0.0)
    confusion = {
        c: {d: sum(r == c and p == d for r, p in zip(reales, predichas, strict=True)) for d in clases}
        for c in clases
    }
    return {"acierto": acierto, "f1_macro": float(np.mean(f1s)), "n": len(reales), "confusion": confusion}
