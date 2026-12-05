# Declaración de uso de IA — Minka

> Lo exige la convocatoria: declarar qué herramientas de IA generativa se usaron, qué modelos, cuántos tokens y qué diseñó el equipo. **El equipo actualiza este archivo hasta el code freeze.**

## 1. IA usada durante el desarrollo

| Herramienta | Modelo | Para qué | Tokens |
|---|---|---|---|
| Claude Code (Anthropic) | Claude Opus 5.5 (`claude-opus-5-5`) | Análisis del reto y la rúbrica; búsqueda y verificación de fuentes; extracción de coordenadas del Inventario Nacional; prueba de imágenes satelitales y APIs de suelo y clima; moderación del debate de ideas; redacción del README y de estos documentos | *Pendiente: registrar al cierre desde el panel de uso de Claude Code* |
| Codex CLI (OpenAI), "Astra" | GPT-6.2 Astra, razonamiento xhigh | 4 rondas de debate y crítica de ideas | **254.742**, reportados por la CLI (50.187 + 46.117 + 70.868 + 87.570) |
| Antigravity CLI (Google), "Neon" | Gemini 4 Neon, esfuerzo xhigh | 4 rondas de debate y crítica de ideas | No reportados por la CLI. Estimado visible: ≈ 15.700 de entrada + ≈ 8.100 de salida, sin razonamiento interno |
| *(completar)* Herramientas de programación del equipo | *(p. ej. Claude Code, Cursor, Copilot)* | *(qué partes del código)* | *(completar)* |

## 2. IA dentro del producto

| Módulo | Modelo | Tokens por uso | Supervisión humana |
|---|---|---|---|
| Territorio: segmentación de botaderos | Modelo supervisado local (Random Forest / U-Net) sobre Sentinel-2 | 0 (local) | El técnico confirma cada contorno |
| Doctor: diagnóstico con citas | `claude-opus-5-5` (alternativa: `claude-haiku-5-5`) | ~4.000 entrada + ~1.500 salida | El operador aprueba cada acción; Doctor se abstiene sin evidencia |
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
