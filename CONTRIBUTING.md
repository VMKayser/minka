# Cómo trabajamos

## Ramas

| Rama | Para qué |
|---|---|
| `main` | Lo estable. Es lo que ve el jurado. Solo recibe merges desde `develop`. |
| `develop` | Integración del equipo. Siempre debe pasar el CI. |
| `feature/<modulo>-<tema>` | Trabajo individual. Ej.: `feature/territorio-poligonos`, `feature/frontend-mapa`. |
| `fix/<tema>` | Correcciones. |

**Flujo:**

1. `git switch develop && git pull`
2. `git switch -c feature/<modulo>-<tema>`
3. Commits pequeños y frecuentes; `git push -u origin HEAD`
4. Pull request hacia `develop`. Esperar CI en verde y hacer merge con **merge commit** (no squash: el jurado valora los commits continuos y el squash los borra).
5. En cada hito, `develop` → `main`: **18:00, 20:00, 21:00 y antes del code freeze de las 21:15**.

## Commits

- Al menos uno cada 30–45 minutos por persona. La convocatoria pide commits continuos.
- Mensaje en español con prefijo: `feat:`, `fix:`, `docs:`, `test:`, `data:`, `chore:`.
  Ej.: `feat(mezcla): explica qué material limita la aceptación`.
- **Después de las 21:15 no se hace ningún commit.**

## IA generativa

La convocatoria exige declararla. Si un commit tiene código o texto generado con IA:

- anotar herramienta, modelo y, si se tienen, los tokens en `docs/declaracion-ia.md`;
- opcional: agregar al commit una línea `Co-Authored-By:` con la herramienta.

Para contar los tokens de Claude Code al cierre: `python3 scripts/contar_tokens_claude.py`.

## Datos

- No se versionan datos crudos pesados (`data/raw/`, `*.tif`, `*.zip`): se descargan con scripts.
- Nada de secretos: usar `.env` (ignorado) y documentar variables en `.env.example`.
- Sin datos personales. Lo que venga de personas se anonimiza.
- Cada fuente nueva va a la tabla de fuentes del README con su licencia.
- No trazar polígonos sobre Google Maps ni Google Earth: sus términos lo prohíben.

## Correr el proyecto

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
ruff check . && pytest -q        # lo mismo que corre el CI
python -m minka.mezcla           # demo de Mezcla: receta fija frente a optimizada
uvicorn minka.api:app --reload   # web local en http://localhost:8000
```
