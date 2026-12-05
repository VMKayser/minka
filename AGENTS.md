# AGENTS.md — reglas para agentes de IA

Este archivo es para cualquier agente que trabaje en el repo: Claude Code, Codex, Gemini, Cursor, Copilot. Leer también [README.md](README.md) (el producto) y [CONTRIBUTING.md](CONTRIBUTING.md) (el flujo de trabajo).

## Contexto

Minka compite en la Hackathon Nacional 2026, sede Santa Cruz, reto *De la basura al recurso*. El usuario principal es **el operador de una planta de compostaje**; la vista territorial es para **el técnico de residuos de la Gobernación**. La rúbrica premia un prototipo que funcione con datos reales, una IA comparada contra un método sin IA en los mismos casos y un uso responsable de los datos.

## Reglas que no se rompen

1. **Alcance.** No escribir sobre cumplimiento de leyes, plazos, responsabilidades de autoridades, sanciones, fiscalización ni tarifas. No hacer rankings de "infractores" ni llamar "ilegal" a un sitio. No tratar conflictos de rellenos o botaderos específicos (Normandía, K'ara K'ara, San Miguel de los Junos).
2. **Datos con licencia.** Solo fuentes listadas, con su licencia, en `README.md` o `data/README.md`. Prohibido trazar o extraer datos de Google Maps o Google Earth, y usar datasets sin licencia (por ejemplo UC-Food-Waste o hafsa-kibria/Compost-Dataset). Nada de datos personales.
3. **La referencia la dibujan personas.** Los polígonos de referencia de botaderos los dibuja el equipo a mano. Un agente puede preparar herramientas y validar el formato, pero no genera ni corrige esos polígonos: si lo hiciera, la evaluación de la IA dejaría de valer.
4. **Evaluación honesta.**
   - No inventar métricas ni resultados. Toda cifra del README o del pitch sale de un script del repo o de una fuente citada.
   - Separar los sitios de entrenamiento y los de prueba (dejar un sitio fuera cada vez) y nunca evaluar con datos de entrenamiento.
   - Reportar también los casos donde la IA pierde.
5. **Los cálculos críticos no pasan por un LLM.** La mezcla, las áreas y los balances de masa se calculan con código determinista y probado.
6. **Code freeze a las 21:15 del 5 de diciembre de 2026.** Después de esa hora no se hace ningún commit.

## Flujo de trabajo

- Rama `feature/<modulo>-<tema>` desde `develop` → pull request a `develop` → CI en verde → merge commit, nunca squash. Nada de push directo a `main`.
- Antes de cada commit: `cd backend && ruff check . && ruff format --check . && pytest -q`.
- Commits pequeños, en español, con prefijo: `feat`, `fix`, `docs`, `test`, `data`, `chore`.
- **No agregar trailers de coautoría de IA** (`Co-Authored-By`). El uso de IA se registra en `docs/declaracion-ia.md`: herramienta, modelo, qué hizo y tokens si se conocen.
- Preguntar a una persona del equipo antes de cambiar el alcance, agregar una fuente de datos nueva o modificar una métrica publicada.

## Código

- **Backend:** Python 3.12 en `backend/`, paquete `minka`. Nombres en español, como el código existente. Cada módulo va en `backend/minka/<modulo>/`, con pruebas en `backend/tests/` y endpoints en `backend/minka/api.py`.
- **Frontend:** `frontend/`, sin compilación (HTML + JS + MapLibre por CDN), salvo que el equipo decida migrar.
- **Diseño:** toda pantalla sigue [docs/diseno.md](docs/diseno.md): una pantalla, una decisión; el número primero; colores solo de los tokens; lo estimado por IA siempre marcado como tal.
- **Pruebas:** no dependen de la red. Lo que descarga datos va en `scripts/` o en funciones separadas.
- **Datos pesados:** en `data/raw/` (ignorado por git), descargados por scripts reproducibles.
- **Secretos:** en `.env` (ignorado), con las variables documentadas en `.env.example`.
- **Correr local:** `cd backend && uvicorn minka.api:app --reload` → http://localhost:8000

## Módulos

| # | Minka | Documento técnico | Carpeta | Estado |
|---|---|---|---|---|
| 1 | Territorio | BIO TERRA | `backend/minka/territorio/` | Pipeline, mapa y evaluación listos; faltan contornos de referencia del equipo |
| 2 | Visión | BIO VISION | `backend/minka/vision/` | Por hacer |
| 3 | Conecta | BIO MATCH | `backend/minka/conecta/` | Reparto entre plantas con Mezcla, API, web y registro de entregas listos; plantas con capacidad y stock de ejemplo |
| 4 | Mezcla | BIO FORMULA | `backend/minka/mezcla.py` | Núcleo, API y web listos |
| 5 | Lab | BIO TWIN | `backend/minka/lab/` | Por hacer |
| 6 | Doctor | BIO DOCTOR | `backend/minka/doctor/` | Por hacer |
| 7 | Territorio · Agricultura | BIO TERRA · AGRICULTURA | `backend/minka/territorio/` | Por hacer (SoilGrids probado) |
| 8 | Impacto | BIO IMPACT | `backend/minka/impacto/` | Por hacer |
