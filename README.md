# Minka — del botadero a la parcela

> Hackathon Nacional 2026 · Sede Santa Cruz de la Sierra · Reto: *De la basura al recurso*

**Ayudamos al técnico de residuos de la Gobernación de Santa Cruz a decidir dónde instalar las primeras plantas de compost.** Buscamos los lugares donde llega mucho orgánico a un botadero que crece rápido (medido desde el satélite) y donde hay parcelas agrícolas cerca que necesitan materia orgánica. **Lo comprobamos** midiendo el área de los botaderos contra polígonos de referencia, en sitios que el modelo no vio, y comparando con el área declarada en el Inventario Nacional y con un método sin IA.

---

## El problema

- Según la convocatoria, **300 de los 343 municipios de Bolivia** depositan sus residuos en botaderos.
- Cerca del **52 % de los residuos es orgánico** (Diagnóstico Nacional GIRS 2025, MMAyA, citado en la convocatoria).
- **El departamento de Santa Cruz es el más afectado:** 49 botaderos, **147,9 ha** (27,4 % del área nacional en botaderos) y **668,8 t/día** (24 %) (Inventario Nacional de Botaderos, 2025).
- Con 52 % orgánico, **unas 348 t/día de orgánico se entierran** en botaderos del departamento.
- El inventario se hizo con entrevistas, observación y formularios, **sin satélite**. Las superficies son declaradas y es una foto fija de 2024–2025: **nadie mide cuánto crece cada botadero.**

## Las tres preguntas

| | |
|---|---|
| **¿Para quién?** | El técnico de residuos de la Gobernación de Santa Cruz (y programas de cooperación que financian aprovechamiento). |
| **¿Qué decisión mejora?** | Dónde instalar o priorizar las primeras plantas de compost: con mucho orgánico desviable, botadero en crecimiento y compradores agrícolas cerca, para que la planta se sostenga. |
| **¿Cómo se sabe que funciona?** | Error de área (%) e IoU de la medición satelital contra polígonos de referencia, en sitios no vistos, frente a dos alternativas: el área declarada en el inventario y un umbral espectral sin IA. Reportamos intervalos de confianza y resultados por tamaño de botadero. |

## Cómo funciona

1. **Medir (IA).** El técnico elige uno de los 49 botaderos del inventario. Minka segmenta la huella del botadero en imágenes Sentinel-2 (2018 → hoy) y calcula el área y el crecimiento por año. **El técnico confirma o corrige el contorno.**
2. **Cuantificar (sin IA).** t/día del inventario × fracción orgánica = toneladas de orgánico desviables.
3. **Laboratorio de mezcla (sin IA).** Con residuos locales (orgánico de mercado, cascarilla de arroz, gallinaza, poda), calcula la receta de relación C/N (20–30) y humedad (40–60 %), según el Anexo 1 de la guía oficial de orgánicos del MMAyA.
4. **Demanda agrícola.** Parcelas en un radio configurable con bajo carbono orgánico del suelo (SoilGrids), dosis orientativa de compost y clima local (NASA POWER).

## Qué usa IA y qué no

| Módulo | ¿IA? | Por qué |
|---|---|---|
| Segmentación de la huella del botadero | **Sí** | Un umbral fijo confunde botaderos con campos agrícolas sin cobertura, caminos y canteras. Un clasificador con más bandas y textura distingue mejor. |
| Orgánico desviable y receta C/N | **No** | Es una fórmula oficial: auditable, reproducible y sin alucinaciones. |
| Suelo y clima | **No** (datos externos) | Se consultan directamente. Son estimaciones aproximadas (250 m) y se presentan con su incertidumbre. |

## Datos y fuentes

| Fuente | Uso | Licencia / acceso |
|---|---|---|
| [Inventario Nacional de Botaderos (MMAyA / Helvetas, 2025)](https://www.helvetas.org/Publications-PDFs/Latin-America/Bolivia/basura_cero/Publicaciones%202026/0312inventario%20de%20Botaderos_web.pdf) y sus fichas técnicas | Ubicación, t/día, superficie declarada | Publicación pública |
| Sentinel-2 L2A vía [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/) | Imágenes 10 m, 2018–2026 | Datos abiertos Copernicus |
| [SoilGrids (ISRIC)](https://www.isric.org/explore/soilgrids) | Carbono orgánico, pH, textura del suelo | CC BY 4.0 |
| [NASA POWER](https://power.larc.nasa.gov/) | Temperatura, lluvia y humedad diarias | Acceso abierto |
| [Guía para el Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA)](https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf) | Receta C/N y humedad, recepción | Publicación pública |

Los **polígonos de referencia** los dibuja el equipo durante el evento. No se usan Google Maps ni Google Earth, porque sus términos prohíben extraer vectores y entrenar modelos.

## Uso responsable

- **Sin datos personales:** a 10 m por píxel no se identifica a nadie.
- **Humano en el bucle:** el técnico valida cada contorno y cada coordenada. Encontramos coordenadas erróneas en el inventario; por ejemplo, Urubichá repite las de Mineros.
- **Incertidumbre explícita:** los botaderos menores a ~1 ha no se miden con precisión a 10 m, y los datos de suelo son orientativos y no reemplazan un análisis de laboratorio.

## Alcance

Minka **mide y ayuda a planificar el aprovechamiento**. No evalúa cumplimiento de normas, plazos ni responsabilidades de municipios. No hace rankings de "infractores", no detecta ni publica sitios como "ilegales" y no trata conflictos de rellenos o botaderos específicos, sanciones ni tarifas.

## Declaración de uso de IA

*(En construcción; el equipo la completa al cierre.)*

- **Claude Code (Anthropic):** investigación del reto y de fuentes, debate de ideas y redacción inicial de este README.
- **Gemini (vía Antigravity CLI) y GPT (vía Codex CLI):** debate y crítica de ideas.
- **Diseñado por el equipo:** *(completar)*

## Estado

🚧 En desarrollo durante la hackathon (5 de diciembre de 2026).

---

### English summary

**Minka — from dump to farmland.** Minka helps the Santa Cruz (Bolivia) regional waste officer decide where to build the first composting plants. It measures open-dump footprints and growth from Sentinel-2 imagery (AI segmentation, human-validated) and estimates divertible organic waste from the national dump inventory. It also proposes compost recipes from local residues (official C/N method) and maps nearby farmland with low soil organic carbon (SoilGrids) as compost buyers. We evaluate the AI against the inventory's declared areas and a non-AI spectral threshold on held-out sites.
