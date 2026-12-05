# AGENTS.md — reglas para agentes de IA

Este archivo es para cualquier agente que trabaje en el repo: Claude Code, Codex, Gemini, Cursor, Copilot. Antes de escribir código, leer:

- [README.md](README.md) — visión del producto, estado y fuentes autorizadas
- [docs/documento-tecnico.md](docs/documento-tecnico.md) — especificación científica y funcional de los 8 módulos
- [docs/arquitectura.md](docs/arquitectura.md) — estructura real del repo, contratos REST y reglas anti-conflicto
- [docs/diseno.md](docs/diseno.md) — normas UX/UI, tokens de color y accesibilidad
- [docs/validacion.md](docs/validacion.md) — línea base sin IA, casos de aceptación y mapa a la rúbrica
- [CONTRIBUTING.md](CONTRIBUTING.md) — ramas, commits, CI y cierre (21:15)

Consultar [arquitectura y contratos](docs/arquitectura.md) y [validación](docs/validacion.md) antes de modificar interfaces o presentar resultados.

## Contexto

Minka compite en la Hackathon Nacional 2026, sede Santa Cruz, reto *De la basura al recurso*. El usuario principal es **el operador de una planta de compostaje**; la vista territorial es para **el técnico de residuos de la Gobernación**. La rúbrica premia un prototipo que funcione con datos reales, una IA comparada contra un método sin IA en los mismos casos y un uso responsable de los datos.

## Reglas que no se rompen

1. **Alcance.** No escribir sobre cumplimiento de leyes, plazos, responsabilidades de autoridades, sanciones, fiscalización ni tarifas. No hacer rankings de "infractores" ni llamar "ilegal" a un sitio. No tratar conflictos de rellenos o botaderos específicos (Normandía, K'ara K'ara, San Miguel de los Junos).
2. **Datos reales, con fuente y licencia.** No inventar datos ni lugares (nada de plantas hipotéticas o valores "de ejemplo" presentados como datos). Lo que no tiene fuente lo ingresa el usuario, y la web lo muestra como dato ingresado.
3. **Datos con licencia.** Solo fuentes listadas, con su licencia, en `README.md` o `data/README.md`. Prohibido trazar o extraer datos de Google Maps o Google Earth, y usar datasets sin licencia (por ejemplo UC-Food-Waste o hafsa-kibria/Compost-Dataset). Nada de datos personales.
4. **La referencia la dibujan personas.** Los polígonos de referencia de botaderos los dibuja el equipo a mano. Un agente puede preparar herramientas y validar el formato, pero no genera ni corrige esos polígonos: si lo hiciera, la evaluación de la IA dejaría de valer.
5. **Evaluación honesta.**
   - No inventar métricas ni resultados. Toda cifra del README o del pitch sale de un script del repo o de una fuente citada.
   - Separar los sitios de entrenamiento y los de prueba (dejar un sitio fuera cada vez) y nunca evaluar con datos de entrenamiento.
   - Reportar también los casos donde la IA pierde.
6. **Los cálculos críticos no pasan por un LLM.** La mezcla, las áreas y los balances de masa se calculan con código determinista y probado.
7. **Code freeze a las 21:15 del 5 de diciembre de 2026.** Después de esa hora no se hace ningún commit.

## Flujo de trabajo

- Rama `feature/<modulo>-<tema>` desde `develop` → pull request a `develop` → CI en verde → merge commit, nunca squash. Nada de push directo a `main`.
- Antes de cada commit: `cd backend && ruff check . && ruff format --check . && pytest -q`.
- Commits pequeños, en español, con prefijo: `feat`, `fix`, `docs`, `test`, `data`, `chore`.
- **No agregar trailers de coautoría de IA** (`Co-Authored-By`). El uso de IA se registra en `docs/declaracion-ia.md`: herramienta, modelo, qué hizo y tokens si se conocen.
- Preguntar a una persona del equipo antes de cambiar el alcance, agregar una fuente de datos nueva o modificar una métrica publicada.

## Código

- **Backend:** Python 3.12 en `backend/`, paquete `minka`. Nombres en español, como el código existente. Cada módulo nuevo va en `backend/minka/<modulo>/` con su propio `router.py` (`APIRouter` con prefijo `/api/<modulo>`) y sus pruebas en `backend/tests/test_<modulo>.py`, para evitar conflictos en `backend/minka/api.py` y `backend/tests/test_api.py`. Ver [docs/arquitectura.md](docs/arquitectura.md).
- **Frontend:** `frontend/`, sin compilación (HTML + JS + MapLibre), salvo que el equipo decida migrar. Cada pestaña o módulo nuevo va en su propio archivo `frontend/<modulo>.js` usando los tokens CSS de `frontend/styles.css`.
- **Diseño:** toda pantalla sigue [docs/diseno.md](docs/diseno.md): una pantalla, una decisión; el número primero; colores solo de los tokens; lo estimado por IA siempre marcado como tal.
- **Pruebas:** no dependen de la red. Lo que descarga datos va en `scripts/` o en funciones separadas.
- **Datos pesados:** en `data/raw/` (ignorado por git), descargados por scripts reproducibles. El CI bloquea archivos > 5 MB y archivos `.env`.
- **Secretos:** en `.env` (ignorado), con las variables documentadas en `.env.example`.
- **Correr local:** `cd backend && uvicorn minka.api:app --reload` → http://localhost:8000 (Swagger en `/docs`)

## Módulos

| # | Minka | Documento técnico | Carpeta | Estado |
|---|---|---|---|---|
| 1 | Territorio | BIO TERRA | `backend/minka/territorio/` | Pipeline, imágenes anuales 2018–2026, controles de calidad, mapa rediseñado, modo Dibujar y evaluación con 9 sitios de referencia (6 dibujados por el equipo) listos |
| 2 | Visión | BIO VISION | `backend/minka/vision/` | CLIP sin ajustar y ajustado (regresión logística con fotos de Commons), aviso de plástico, confirmación humana en Conecta y evaluación frente a color listos; falta probar con fotos locales |
| 3 | Conecta | BIO MATCH | `backend/minka/conecta/` | Reparto entre plantas reales con Mezcla, rutas por carretera (OSRM), reporte diario de cada planta, faltantes, API, web y registro de entregas listos |
| 4 | Mezcla | BIO FORMULA | `backend/minka/mezcla.py` | Núcleo, recomendaciones por residuo, plan de control, API y web listos |
| 5 | Lab | BIO TWIN | `backend/minka/lab/` | Motor térmico en 6 capas, clima NASA POWER, calibración dejando un tratamiento fuera y visor 3D listos |
| 6 | Doctor | BIO DOCTOR | `backend/minka/doctor/` | Diagnóstico con citas a la guía MMAyA (búsqueda local), abstención y evaluación frente a reglas listos |
| 7 | Territorio · Agricultura | BIO TERRA · AGRICULTURA | `backend/minka/territorio/agricultura.py` | Zonas con SoilGrids y WorldCover, y dosis MMAyA listas |
| 8 | Impacto | BIO IMPACT | `backend/minka/impacto/` | Balance de masa en 3 niveles en API y web |
