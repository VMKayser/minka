# Declaración de uso de IA — Minka

> Lo exige la convocatoria: declarar qué herramientas de IA generativa se usaron, qué modelos, cuántos tokens y qué diseñó el equipo. **El equipo actualiza este archivo hasta el code freeze.**

## 1. IA usada durante el desarrollo

| Herramienta | Modelo | Para qué | Tokens |
|---|---|---|---|
| Claude Code (Anthropic) | Claude Opus 5.5 (`claude-opus-5-5`) | Análisis del reto y la rúbrica; búsqueda y verificación de fuentes; extracción de coordenadas del Inventario Nacional; prueba de imágenes satelitales y APIs de suelo y clima; moderación del debate de ideas; redacción del README y de estos documentos; revisión crítica de las tres preguntas de la convocatoria y limpieza del enfoque (un usuario, núcleo y agregados, sin porcentaje de mejora); **código inicial de Mezcla (`backend/minka/mezcla.py`), de Territorio (descarga Sentinel-2, segmentación, evaluación, imágenes por año, controles de calidad y una variante con contexto del vecindario, comparada con una regla fijada antes de evaluar y descartada), de Conecta (reparto entre plantas reales con fuentes, reporte diario y rutas por carretera precalculadas con OSRM); integración del PR #18 del equipo con develop (resolución de conflictos, siete pestañas en una sola web); identidad visual "Tierra cruceña" y la mascota Tatú (SVG dibujado por Claude Code a pedido del equipo, que eligió el animal y el estilo), con animaciones (bienvenida, Tatú que camina, entradas, cifras y ruta) y poses de Tatú por módulo que reaccionan a los resultados, de Visión (CLIP, ajuste con regresión logística, aviso de plástico, línea base por color y evaluación con fotos de Commons), del modo Dibujar de Territorio (solo la herramienta; los contornos los dibuja el equipo), de la API y de la web (incluido el rediseño según `docs/diseno.md`), con sus pruebas; instalador para un servidor Linux (`deploy/`: systemd, Caddy con HTTPS y contornos de referencia en solo lectura); CI, guía de contribución, AGENTS.md, normas de diseño, modelo de negocio y scripts** | Medido a las 20:10 (ver tabla abajo) |
| Claude Code, subagentes de lectura web | Claude Haiku 5.5 (`claude-haiku-5-5`) | Lectura de páginas y PDFs de fuentes | Medido a las 20:10 (ver tabla abajo) |
| Codex CLI (OpenAI), "Astra" | GPT-6.2 Astra, razonamiento xhigh | 4 rondas de debate y crítica de ideas | **254.742**, reportados por la CLI (50.187 + 46.117 + 70.868 + 87.570) |
| Codex CLI (OpenAI), "Astra" | GPT-6.2 Astra, razonamiento xhigh | Verificó las cifras de Mezcla e Impacto, corrigió la atribución de los rangos por cultivo y región, y aplicó al umbral de Territorio el mismo radio que a las dos IA en el sitio de prueba. | **145.860**, reportados por la CLI |
| Antigravity CLI (Google), "Neon" | Gemini 4 Neon, esfuerzo xhigh | 4 rondas de debate y crítica de ideas | No reportados por la CLI. Estimado visible: ≈ 15.700 de entrada + ≈ 8.100 de salida, sin razonamiento interno |
| Antigravity CLI (Google) | Gemini 4 Neon | Revisión frente a rúbrica, explicación técnica de Territorio, redacción de `docs/documento-tecnico.md`, `docs/arquitectura.md`, `docs/validacion.md`, actualización de guías de equipo/agentes (`AGENTS.md`, `CONTRIBUTING.md`, `README.md`, plantilla de PR), mejoras visuales del modo Dibujar (tira 2018–2026 en falso color SWIR/RGB, gráfica espectral NDVI/BSI sin IA y cola priorizada; los contornos los dibuja el equipo a mano), mejora del modelo local de Territorio (`caracteristicas_swir` 19 variables + radio acotado), benchmark comparativo contra `DINOv2 ViT-S/14` (`backend/minka/territorio/vanguardia.py`) y tabla/capa de comparación en 4 vías en la web | No reportados por la CLI |
| Antigravity (Google) | Gemini | Integración de los módulos 4–8 en la arquitectura única de Minka (`mezcla`, `lab`, `doctor`, `territorio/agricultura`, `impacto`), scripts de preparación de datos reales (`Rosa 2024`, `LCMS-2024`, `MMAyA`, `NASA POWER`, `SoilGrids/WorldCover`), interfaz web integrada con visor 3D HTML5 y pruebas unitarias/API | No reportados por el entorno |
| Antigravity (Google) | Gemini | Evolución científica de BIO TWIN (`Lab 3D`): exposición de variables de 6 capas y factores cinéticos de KMSWC (`backend/minka/lab/motor.py`), perfiles bioquímicos en `/api/materiales` (`backend/minka/mezcla.py`, `api.py`), motor visual 3D WebGL PBR procedural con fragmentos orgánicos (`frontend/lab3d.js`), 2 vistas simplificadas (`Vista realista` y `Vista integral`), vista molecular SVG, microscopio conceptual, inspector de materiales, puente BIO DOCTOR (`frontend/lab_ciencia.js`, `app.js`, `index.html`, `styles.css`), diseño responsivo multi-dispositivo e indicador de barra adaptativo (`frontend/animacion.js`, `styles.css`, `app.js`) | No reportados por el entorno |
| Codex (OpenAI) | GPT-6 | Verificación del diseño responsivo en Chromium y ajuste de áreas táctiles de la navegación y de los controles de Lab 3D. | No reportados por el entorno |
| *(completar)* Herramientas de programación del equipo | *(p. ej. Claude Code, Cursor, Copilot)* | *(qué partes del código)* | *(completar)* |

### Tokens de Claude Code (medidos de los registros locales)

Corte a las 20:10 del 5 de diciembre de 2026 (9 registros: las sesiones de Claude Code abiertas en la carpeta del repo y en la de arriba). **Recalcular al cierre** con `python3 scripts/contar_tokens_claude.py` y reemplazar esta tabla. Cada persona del equipo que use Claude Code corre el script en su máquina y suma su fila.

| Modelo | Llamadas | Entrada sin caché | Escritura de caché | Lectura de caché | Salida |
|---|---|---|---|---|---|
| `claude-opus-5-5` | 605 | 1.322 | 1.981.113 | 133.756.850 | 884.587 |
| `claude-haiku-5-5` | 20 | 40 | 180.583 | 97.656 | 32.078 |

La lectura de caché es grande porque cada llamada vuelve a leer la conversación acumulada. Se factura a una fracción del precio de la entrada normal.

## 2. IA dentro del producto

| Módulo | Modelo | Tokens por uso | Supervisión humana |
|---|---|---|---|
| Territorio: segmentación de botaderos | Random Forest local (`RF SWIR`, 19 variables de Sentinel-2) frente al umbral sin IA y a `DINOv2 ViT-S/14` (Meta AI, Apache 2.0, RGB). Los tres usan el mismo radio de 1 km en el sitio de prueba. [Evaluación por sitio](../data/resultados/territorio/evaluacion.json) | 0 (local) | El técnico confirma cada contorno |
| Doctor: diagnóstico con citas | RAG TF-IDF local sobre páginas indexadas de la guía MMAyA + verificación lógica/numérica. **Sin LLM**: el código tiene un punto de extensión (`MINKA_LLM_PROVIDER`) que hoy no llama a ningún modelo | 0 | El operador aprueba cada acción; Doctor se abstiene sin evidencia ni diagnostica bacterias por síntomas |
| Visión (agregado): tipo de residuo por foto y aviso de plástico | CLIP local (open_clip ViT-B-32, `laion2b_s34b_b79k`): promedio de CLIP sin ajustar y una regresión logística entrenada sobre sus características con 198 fotos de Commons | 0 (local) | La persona toca el tipo correcto; la sugerencia nunca se usa sola |
| Conecta: reparto entre plantas | **Sin IA** (Mezcla para cada planta y reparto de la más cercana a la más lejana) | 0 | La planta reporta su material y confirma la recepción |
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
