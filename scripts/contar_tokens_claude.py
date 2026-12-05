#!/usr/bin/env python3
"""Cuenta los tokens que usó Claude Code en este proyecto, para docs/declaracion-ia.md.

Lee los registros locales de Claude Code (~/.claude*/projects/...), incluidos los subagentes,
y suma el campo `usage` de cada respuesta, una sola vez por respuesta.

Uso:
    python3 scripts/contar_tokens_claude.py            # carpeta actual y la de arriba
    python3 scripts/contar_tokens_claude.py RUTA ...   # archivos .jsonl o carpetas concretas
"""

import collections
import json
import re
import sys
from pathlib import Path

CAMPOS = ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens")


def carpetas_del_proyecto() -> list[Path]:
    # Solo esta carpeta y la de arriba (por si Claude Code se abrió un nivel más arriba del repo).
    # No se suben más niveles: ahí aparecerían sesiones de otros proyectos.
    fuera = {Path.home(), *Path.home().parents}
    candidatas = [p for p in (Path.cwd(), Path.cwd().parent) if p not in fuera]
    slugs = {re.sub(r"[^A-Za-z0-9]", "-", str(p)) for p in candidatas}
    return [d for base in Path.home().glob(".claude*/projects") for d in base.iterdir() if d.name in slugs]


def registros(rutas: list[Path]) -> list[Path]:
    archivos = []
    for r in rutas:
        archivos += sorted(r.rglob("*.jsonl")) if r.is_dir() else [r]
    return archivos


def contar(archivos: list[Path]) -> dict[str, collections.Counter]:
    vistos = {}
    for archivo in archivos:
        for linea in archivo.open(encoding="utf-8", errors="replace"):
            try:
                e = json.loads(linea)
            except json.JSONDecodeError:
                continue
            m = e.get("message")
            if e.get("type") != "assistant" or not isinstance(m, dict) or not m.get("usage"):
                continue
            vistos[(m.get("id"), e.get("requestId"))] = (m.get("model") or "?", m["usage"])
    por_modelo: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    for modelo, uso in vistos.values():
        por_modelo[modelo]["llamadas"] += 1
        for campo in CAMPOS:
            por_modelo[modelo][campo] += uso.get(campo) or 0
    return por_modelo


def main() -> None:
    rutas = [Path(a) for a in sys.argv[1:]] or carpetas_del_proyecto()
    archivos = registros(rutas)
    if not archivos:
        sys.exit("No encontré registros de Claude Code. Pasa la ruta de la carpeta del proyecto.")
    print(f"{len(archivos)} registros leídos\n")
    print("| Modelo | Llamadas | Entrada sin caché | Escritura de caché | Lectura de caché | Salida |")
    print("|---|---|---|---|---|---|")
    for modelo, t in sorted(contar(archivos).items()):
        valores = " | ".join(f"{t[c]:,}".replace(",", ".") for c in ("llamadas", *CAMPOS))
        print(f"| `{modelo}` | {valores} |")


if __name__ == "__main__":
    main()
