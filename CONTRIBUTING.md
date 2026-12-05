# Cómo trabajamos

Empezá por el [reparto y los contratos](docs/arquitectura.md). Para la entrega usá los [casos de aceptación](docs/validacion.md).

## Qué exige el evento y qué acuerda el equipo

La convocatoria pide historial continuo durante las 12 horas, declaración de IA y detener el desarrollo 15 minutos antes de los pitches. El equipo fijó el cierre a las **21:15 del 5 de diciembre de 2026, hora de Bolivia**. Si la organización adelanta el pitch, adelantar también el cierre. Desde el corte solo se presenta lo ya integrado.

Las ramas, la cadencia sugerida y el tipo de merge son acuerdos internos. Priorizar cambios verificables, sin commits vacíos ni reconstrucción artificial del historial.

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

- Como referencia interna, guardar avances reales cada 30–45 minutos por persona.
- Mensaje en español con prefijo: `feat:`, `fix:`, `docs:`, `test:`, `data:`, `chore:`.
  Ej.: `feat(mezcla): explica qué material limita la aceptación`.
- **Después de las 21:15 no se hace ningún commit.**

## IA generativa

La convocatoria exige declararla. Si un commit tiene código o texto generado con IA:

- anotar herramienta, modelo y, si se tienen, los tokens en `docs/declaracion-ia.md`;
- registrar también las decisiones humanas. No agregar líneas de coautoría de IA en los commits.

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
ruff check . && ruff format --check . && pytest -q        # lo mismo que corre el CI
python -m minka.mezcla           # demo de Mezcla: receta fija frente a optimizada
uvicorn minka.api:app --reload   # web local en http://localhost:8000
```


## Antes de integrar

- Probar desde la raíz `node --check frontend/app.js` y abrir la web. El trabajo frontend del CI omite npm mientras no exista `frontend/package.json`.
- Si cambia un contrato, actualizar cliente, prueba y guía en el mismo PR. Revisar una entrada válida y otra que falle.
- Comprobar en una copia limpia qué resultados dependen de archivos locales. Adjuntar al PR el comando, resultado y limitaciones. Verificar el CI del PR, ya que la insignia del README muestra `main`.
- En el último hito, revisar las contribuciones humanas en la declaración, ensayar con el equipo de presentación y anotar el commit que se mostrará.
