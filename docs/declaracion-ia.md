# Declaración de uso de IA — Minka

> Lo exige la convocatoria: declarar qué herramientas de IA generativa se usaron, qué modelos, cuántos tokens y qué diseñó el equipo. **El equipo actualiza este archivo hasta el code freeze.**

## 1. IA usada durante el desarrollo

| Herramienta | Modelo | Para qué | Tokens |
|---|---|---|---|
| Claude Code (Anthropic) | Claude Opus 5.5 (`claude-opus-5-5`) | Análisis del reto y la rúbrica; búsqueda y verificación de fuentes; extracción de coordenadas del Inventario Nacional; prueba de imágenes satelitales y APIs de suelo y clima; moderación del debate de ideas; redacción del README y de estos documentos; **código inicial de Mezcla (`backend/minka/mezcla.py`), de Territorio (descarga Sentinel-2, segmentación y evaluación), de la API y de la web, con sus pruebas; CI, guía de contribución, AGENTS.md y scripts** | Medido a las 15:31 (ver tabla abajo) |
| Claude Code, subagentes de lectura web | Claude Haiku 5.5 (`claude-haiku-5-5`) | Lectura de páginas y PDFs de fuentes | Medido a las 15:31 (ver tabla abajo) |
| Codex CLI (OpenAI), "Astra" | GPT-6.2 Astra, razonamiento xhigh | 4 rondas de debate y crítica de ideas | **254.742**, reportados por la CLI (50.187 + 46.117 + 70.868 + 87.570) |
| Antigravity CLI (Google), "Neon" | Gemini 4 Neon, esfuerzo xhigh | 4 rondas de debate y crítica de ideas | No reportados por la CLI. Estimado visible: ≈ 15.700 de entrada + ≈ 8.100 de salida, sin razonamiento interno |
| Antigravity (Google) | Gemini | Integración de los módulos 4–8 en la arquitectura única de Minka (`mezcla`, `lab`, `doctor`, `territorio/agricultura`, `impacto`), scripts de preparación de datos reales (`Rosa 2024`, `LCMS-2024`, `MMAyA`, `NASA POWER`, `SoilGrids/WorldCover`), interfaz web integrada con visor 3D HTML5 y pruebas unitarias/API | No reportados por el entorno |

### Tokens de Claude Code (medidos de los registros locales)

Corte a las 15:31 del 5 de diciembre de 2026. **Recalcular al cierre** con `python3 scripts/contar_tokens_claude.py` y reemplazar esta tabla. Cada persona del equipo que use Claude Code corre el script en su máquina y suma su fila.

| Modelo | Llamadas | Entrada sin caché | Escritura de caché | Lectura de caché | Salida |
|---|---|---|---|---|---|
| `claude-opus-5-5` | 153 | 366 | 677.888 | 25.506.274 | 265.683 |
| `claude-haiku-5-5` | 18 | 36 | 143.706 | 93.090 | 26.718 |

La lectura de caché es grande porque cada llamada vuelve a leer la conversación acumulada. Se factura a una fracción del precio de la entrada normal.

## 2. IA dentro del producto

| Módulo | Modelo | Tokens por uso | Supervisión humana |
|---|---|---|---|
| Territorio: segmentación de botaderos | Modelo supervisado local (Random Forest / U-Net) sobre Sentinel-2 | 0 (local) | El técnico confirma cada contorno |
| Doctor: diagnóstico con citas | RAG TF-IDF local sobre páginas indexadas de la guía MMAyA + verificación lógica/numérica (opción LLM disponible en producción) | 0 en ejecución local | El operador aprueba cada acción; Doctor se abstiene sin evidencia ni diagnostica bacterias por síntomas |
| Conecta: clasificación de ofertas | LLM o visión, por definir | ~2.000 por oferta | El generador y la planta confirman |
| Mezcla, Lab, Impacto | **Sin IA** (optimizador y modelo físico) | 0 | El operador aprueba la receta |

## 3. Qué diseñó el equipo

*(Completar con lo que hizo el equipo.)* Por ejemplo:

- la selección del problema y del usuario;
- la arquitectura;
- las reglas de negocio de la mezcla;
- el protocolo de evaluación;
- el diseño de la interfaz;
- los polígonos de referencia dibujados a mano;
- el pitch.

## 4. Datos

- No se usaron datos personales de vecinos.
- Fuentes públicas y con licencia: ver la sección *Datos y fuentes* del [README](../README.md).
