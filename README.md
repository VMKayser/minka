# Minka — del botadero a la parcela

[![CI](https://github.com/VMKayser/minka/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VMKayser/minka/actions/workflows/ci.yml)

> **Hackathon Nacional 2026** · Sede Santa Cruz de la Sierra · Reto: *De la basura al recurso*
> *Minka*: trabajo comunitario andino para el bien común. Mercados, plantas de compost, municipios y agricultores cerrando juntos el ciclo de los residuos orgánicos.

**Ayudamos al operador de la planta de compostaje de Santa Cruz a decidir cuánto residuo orgánico de mercado puede recibir cada día y con qué mezcla de residuos secos locales (cascarilla de arroz, poda) que hoy se queman o se botan.** Lo comprobamos así:

- con la misma oferta y los mismos materiales, comparamos lo que la planta recibe con una receta fija y con Minka, sin salir de los rangos de la guía del MMAyA;
- con plantas reales, comparamos repartir un lote entre ellas frente a mandarlo todo a la más cercana;
- medimos los botaderos con IA en imágenes satelitales y la contrastamos con contornos dibujados por personas y con un método sin IA.

---

## 1. El problema

| Dato | Fuente |
|---|---|
| **300 de 343 municipios** de Bolivia depositan en botaderos; cerca del **52 %** de los residuos es orgánico | Convocatoria (Diagnóstico Nacional GIRS 2025, MMAyA) |
| El departamento de **Santa Cruz es el más afectado**: 49 botaderos, **147,9 ha** (27,4 % del área nacional en botaderos) y **668,8 t/día** (24 %) | Inventario Nacional de Botaderos 2025, tablas 5–7 |
| Con 52 % orgánico, **≈ 348 t/día de orgánico teórico** se entierran en botaderos del departamento | Cálculo propio (668,76 × 0,52) |
| El Mercado Nuevo Abasto genera **más de 20 t/día** de orgánicos | Swisscontact, 2026 |
| La primera planta municipal de compostaje (Jardín Botánico, abril de 2026) tiene capacidad de **7 t/día** y empezó trabajando con **4 t/día** | [El Mundo, 19/04/2026](https://elmundo.com.bo/planta-municipal-de-compostaje-procesara-7-toneladas-de-residuos/) |
| Santa Cruz de la Sierra genera **≈ 1.826 t/día** y recicla **≈ 1 %** | Red Ambiental de Información, 2025 |

El inventario de botaderos se hizo con entrevistas y formularios, **sin satélite**. Las superficies son declaradas y es una foto fija de 2024–2025: **nadie mide cuánto crece cada botadero.**

## 2. Por qué hoy no se aprovecha más

1. **El orgánico de mercado no se composta bien solo.** Las verduras frescas tienen ~87 % de humedad y una relación C/N ≈ 19 (Cornell, Tabla A.1). La planilla de mezcla del MMAyA usa C/N 20–30 y humedad 40–60 % (anexo 1, p. 52).
2. **Una receta fija no resuelve el problema:**
   - para bajar la humedad a 60 % solo con cascarilla de arroz hacen falta ≈ 0,6 kg de cascarilla por kg de verdura;
   - con esa mezcla el C/N sube a ≈ 50;
   - hay que combinar tres o más materiales según lo que haya ese día, es decir, **optimizar**.
3. **El material seco existe, pero se desperdicia.** Santa Cruz produce el 85 % del arroz del país y la cascarilla casi no tiene uso industrial: normalmente se quema. La poda también termina en microbasurales.
4. **El orgánico no es negocio para el modelo de reciclaje clásico.** Pesa mucho y vale poco por kilo. Por eso las plataformas de reciclables secos, como Green Way, no lo recogen. Hace falta otro modelo: cobrar por **la decisión, la trazabilidad y el desvío verificado**, no por el kilo.

## 3. La solución

```mermaid
flowchart LR
  G["Generadores<br/>mercados · restaurantes · juguerías"] -->|Conecta| P["Planta de compost"]
  E["Secos locales<br/>cascarilla · poda"] -->|Mezcla| P
  P -->|Lab + Doctor| C["Compost"]
  C -->|Territorio: suelos| A["Agricultores"]
  B["Botaderos medidos<br/>por satélite"] -->|Territorio| T["Técnico: dónde replicar"]
  P -->|Impacto| I["kg desviados verificados"]
```

**Núcleo de hoy:** Conecta, Mezcla y Territorio (botaderos). **Agregados:** Visión ya funciona dentro de Conecta como sugerencia por foto, evaluada frente a un método sin IA. Lab, Doctor, suelos agrícolas e Impacto se apoyan en el núcleo y los presentamos como hoja de ruta, no como algo que ya funcione.

### Las tres preguntas de la convocatoria

| | |
|---|---|
| **¿Para quién?** | **El operador de la planta de compostaje** del Jardín Botánico (EMACRUZ), que recibe residuo de los mercados Antiguo y Nuevo Abasto. |
| **¿Qué decisión mejora?** | **Cuánto residuo húmedo recibir hoy y con qué mezcla de secos**, con lo que la planta tiene ese día. Si no alcanza, Minka dice qué material falta y a qué otra planta puede ir el resto. El operador aprueba cada receta. |
| **¿Cómo se sabe que funciona?** | **Mezcla:** misma oferta y mismos materiales, receta fija frente a Minka, en un escenario reproducible con perfiles de Cornell. Es ilustrativo: falta repetirlo con lotes pesados en la planta. **IA (Territorio):** IoU y error de área de los botaderos frente a un umbral sin IA y frente a una IA de visión de vanguardia (`DINOv2 ViT-S/14` sobre RGB), dejando cada sitio de prueba fuera del entrenamiento. Con 9 sitios de referencia (6 dibujados a mano por el equipo), Minka IA gana en **9 de 9** frente al umbral (`Wilcoxon p = 0,0039`) y en **8 de 9** frente a `DINOv2` (a $0 en tokens y en CPU local), aunque la muestra sigue siendo chica. |

## 4. Módulos

El ciclo completo tiene 8 módulos, en el orden del documento técnico del equipo (Bioverse AI), del territorio al impacto. El núcleo de la demo es Mezcla, Conecta y Territorio; los demás son agregados que se apoyan en ese núcleo. Los cinco agregados ya tienen código; Visión, Lab y Doctor tienen su propia evaluación.

| # | Minka | Documento técnico | Responsable | Estado |
|---|---|---|---|---|
| 1 | Territorio | BIO TERRA · análisis satelital y planificación territorial | *(completar)* | Pipeline, imágenes anuales 2018–2026, controles de calidad, mapa rediseñado, modo Dibujar y evaluación con 9 sitios de referencia (6 dibujados por el equipo) listos |
| 2 | Visión | BIO VISION · reconocimiento y clasificación de residuos | *(completar)* | Sugerencia por foto con CLIP (sin ajustar y ajustado con 198 fotos), aviso de plástico, confirmación humana en Conecta y evaluación frente a un método por color; falta probar con fotos de mercados locales |
| 3 | Conecta | BIO MATCH · conexión con composteras | *(completar)* | Reparto entre plantas reales con Mezcla, rutas por carretera (OSRM), reporte diario de cada planta, faltantes, API, web y registro de entregas listos |
| 4 | Mezcla | BIO FORMULA · optimización fisicoquímica de mezclas | *(completar)* | Núcleo, múltiples recetas en lotes sucesivos, fórmula por cultivo destino, materiales personalizados, plan de control, API y web listos |
| 5 | Lab | BIO TWIN · simulación interactiva en 3D | *(completar)* | Motor térmico/C-N en 6 capas, clima NASA POWER, calibración LOOCV y visor 3D integrados |
| 6 | Doctor | BIO DOCTOR · diagnóstico y recuperación de procesos | *(completar)* | Diagnóstico RAG sobre MMAyA con citas, corrección de mezcla, abstención y evaluación listos |
| 7 | Territorio · Agricultura | BIO TERRA · AGRICULTURA · demanda agrícola potencial | *(completar)* | SoilGrids v2.0 + WorldCover 10 m en 5 zonas de Santa Cruz, dosis MMAyA y UI integrados |
| 8 | Impacto | BIO IMPACT · residuos adicionales aprovechados | *(completar)* | Balance de masa en 3 niveles (estimado, recibido, verificado) integrado en API y web |

Detalle de cada módulo:

| Módulo | Qué hace | ¿IA? | Rol |
|---|---|---|---|
| **Minka Mezcla** | Optimiza los kg aceptables con lo disponible (C/N, humedad, stock y capacidad) y explica qué material limita la aceptación | No: optimizador lineal auditable | **Núcleo** · listo ([`mezcla.py`](backend/minka/mezcla.py)) |
| **Minka Conecta** | Un mercado publica su residuo y Minka lo reparte entre plantas reales según lo que cada una puede mezclar ese día; dice qué material le falta a cada planta | No: reparto con Mezcla | **Núcleo** · listo |
| **Minka Territorio** | Segmenta botaderos en Sentinel-2 (2018 → hoy) y mide su área y crecimiento, para planificar dónde replicar. El orgánico desviable se calcula con las t/día del inventario, no con el área | **Sí**: segmentación supervisada (Random Forest) | **Núcleo** · pipeline y evaluación listos; faltan contornos de referencia |
| **Minka Visión** | Sugiere el tipo de residuo a partir de una foto y avisa si puede haber plástico; la persona confirma antes de buscar planta | **Sí**: CLIP local, ajustado con fotos de Commons | Agregado · funciona en Conecta; falta probar con fotos de mercados locales |
| **Minka Lab** | Laboratorio virtual: reproduce un experimento real de compostaje y simula la pila (temperatura, humedad, degradación) con el clima local de NASA POWER, con visualización interactiva en 3D | No: modelo cinético calibrado | Agregado |
| **Minka Doctor** | Diagnóstico de la pila (mal olor, amoníaco, poca temperatura) con citas a la guía oficial; se abstiene si no hay evidencia | **Sí**: búsqueda en la guía + modelo de lenguaje | Agregado |
| **Minka Agricultura** | Suelos agrícolas cercanos con bajo carbono orgánico (SoilGrids), como compradores del compost | No | Agregado |
| **Minka Impacto** | Balance de masa en tres niveles (estimado, recibido y aprovechamiento verificado), sin contar agua evaporada ni compost sin uso | No | Agregado · hoy Conecta registra las entregas confirmadas |

**Por qué el cálculo central no usa IA:** la mezcla es un balance de masas con fórmula oficial. Un optimizador es exacto, auditable y no alucina. La IA está donde una regla fija falla: distinguir un botadero de un campo agrícola sin cobertura en la imagen satelital (Territorio), reconocer por foto qué trae un lote (Visión) e interpretar síntomas y textos libres (Doctor). En el flujo del operador, la IA entra antes del cálculo, para saber qué material llegó; la receta la decide un cálculo exacto y la aprueba una persona.

## 5. Demo (1 minuto)

1. **El Abasto publica 5 t de verduras en Conecta.**
2. **Minka Mezcla** calcula cuánto puede recibir la planta y lo compara con la receta fija usando los mismos materiales. En el escenario precargado, muestra el margen preventivo de humedad y C/N.
3. **Conecta** manda el resto a otra planta real y dice qué material le faltaría a cada una para recibir más. El operador aprueba la receta.
4. **Minka Territorio** muestra Montero y Warnes entre 2018 y 2026: el contorno de la IA, el dibujado por personas y el del umbral sin IA.
5. **La tabla de evidencia:** con IA frente a sin IA, con el tamaño de muestra y un caso donde la IA no mejora.

## 6. Estado y cómo correrlo

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
pytest -q                 # pruebas: planilla del MMAyA, rangos, receta fija frente a optimizada
python -m minka.mezcla    # demo en consola
uvicorn minka.api:app --reload   # web local: http://localhost:8000
```

La web integra siete pestañas. El núcleo: **Territorio** (mapa de los 49 botaderos de Santa Cruz, imágenes 2018–2026, SWIR y modo Dibujar), **Conecta** (dónde llevar un lote de residuo, sugerencia por foto de Visión y ruta por carretera) y **Mezcla** (optimización, comparación con receta fija, planes en lotes sucesivos aprovechando sobrantes, fórmula por cultivo destino y plan de control). Los agregados: **Lab 3D**, **Doctor**, **Agricultura** e **Impacto**.

Visión necesita PyTorch y open_clip, que pesan ~1 GB, y por eso van aparte: `pip install -r requirements-vision.txt`. Sin ellos la web funciona igual y el botón de la foto avisa que Visión no está instalada.

**En un servidor** (AWS EC2 u otro Linux): `sudo bash deploy/instalar.sh` deja Minka con HTTPS, Visión incluida y los contornos de referencia en solo lectura. Pasos, requisitos y cómo actualizar en [docs/despliegue.md](docs/despliegue.md).

```bash
# Scripts reproducibles de descarga y preparación para Lab, Doctor y Agricultura
python scripts/descargar_recursos_compost.py
python scripts/preparar_temperaturas_lab.py
python scripts/preparar_rosa_lab.py
python scripts/extraer_conocimiento_mmaya.py
python scripts/descargar_clima_santa_cruz.py
python scripts/preparar_zonas_agricolas.py
```

Primeros resultados observados en evaluación honesta (sin ajuste sobre datos de prueba):

- **Lab 3D (LOOCV `LCMS-2024`, 2 tratamientos × 35 días):** MAE promedio **4,19 °C** frente a **4,62 °C** del modelo KMSWC sin calibrar y **14,5 °C** de línea base ambiente (en el fold `FC → FS` KMSWC sin calibrar obtiene 4,31 °C MAE y 2,48 °C error pico frente a 4,32 °C y 10,74 °C del calibrado; en `FS → FC` el modelo calibrado mejora de 4,93 °C a 4,05 °C).
- **Doctor (10 casos de prueba):** **100,0 %** de aciertos (10/10) y **3/3 abstenciones correctas** frente a **60,0 %** (6/10) de un baseline de reglas simples.

| Escenario ilustrativo: 5 t de verduras, 2 t de cascarilla, 1 t de hojas secas, 0,8 t de residuo de tomate, planta de 7 t/día | Verduras aceptadas | C/N | Humedad |
|---|---|---|---|
| Receta fija 100 : 62 : 40 | 2.000 kg | 28,1 | 59,6 % |
| **Minka con margen (web)** | **2.186 kg** | 29,5 | 59,0 % |
| Minka sin margen (referencia) | 2.538 kg | 30,0 | 60,0 % |

La web acepta **186 kg más que la receta fija (+9 %)**. La comparación es conservadora porque el margen preventivo exige rangos más estrechos a Minka y la receta fija conserva los rangos generales. Sin margen, la mejora sería de 538 kg (+27 %). Los tres resultados se reproducen con `cd backend && python -m minka.mezcla`.

Los perfiles de materiales vienen de Cornell (Tabla A.1). Falta contrastarlos con pesajes y mediciones de humedad de la planta. En 200 escenarios aleatorios, `backend/tests/test_mezcla.py` comprueba que el optimizador sin margen acepta al menos tanto como una receta fija válida.

Para las recetas por cultivo y región, el equipo fija los rangos de arranque a partir de las pautas de C/N y humedad de MMAyA (pp. 19–20). La p. 20 describe una humedad de 35–60 % para el proceso. Las dosis de compost terminado por uso o cultivo sí figuran en la guía (pp. 38 y 53).

### Territorio

```bash
backend/.venv/bin/python scripts/descargar_sentinel.py   # compuestos Sentinel-2 de época seca, 49 sitios × 2018–2026
backend/.venv/bin/python scripts/evaluar_territorio.py   # umbral sin IA, DINOv2 (RGB) y Minka IA (RF SWIR), más crecimiento
```

Se evaluaron 9 contornos de referencia humana, 3 de OpenStreetMap y 6 dibujados a mano por el equipo. Para cada prueba se entrenó con los otros 8 sitios. Las dos tablas salen de [evaluacion.json](data/resultados/territorio/evaluacion.json).

| | Umbral BSI/NDVI (sin IA) | IA vanguardia (`DINOv2 ViT-S/14`, RGB) | **Minka IA (`RF SWIR`, 19 var.)** | Humano (referencia) |
|---|---|---|---|---|
| IoU mediana | 0,03 | 0,16 | **0,40** | 1,00 |
| Error de área mediano | 366 % | 100 % | **32 %** | 0 % |
| Sitios donde gana a los otros dos | 0 | 1 (Montero) | **8 de 9** | — |
| Costo en tokens / requisitos | 0 · reglas fijas | 0 · ViT 22M parám. (88 MB, RGB) | **0 · CPU local, multiespectral SWIR** | Trabajo manual |

| Sitio | Área humana | Sin IA: IoU · error | DINOv2 (RGB): IoU · error | **Minka IA: IoU · error** |
|---|---|---|---|---|
| San Ignacio de Velasco | 3,24 ha | 0,49 · 27 % | 0,16 · 525 % | **0,79 · 6 %** |
| San José de Chiquitos | 2,64 ha | 0,03 · 1.620 % | 0,27 · 73 % | **0,40 · 38 %** |
| Ascensión de Guarayos | 5,32 ha | 0,10 · 493 % | 0,12 · 61 % | **0,59 · 2 %** |
| Warnes (equipo) | 9,82 ha | 0,63 · 31 % | 0,66 · 7 % | **0,86 · 13 %** |
| La Guardia (equipo) | 1,67 ha | 0,00 · 100 % | 0,00 · 100 % | **0,11 · 32 %** |
| Montero (equipo) | 2,72 ha | 0,01 · 1.719 % | **0,45 · 50 %** | 0,34 · 51 % |
| Cotoca (equipo) | 2,21 ha | 0,18 · 81 % | 0,19 · 344 % | **0,43 · 24 %** |
| Pailón (equipo) | 0,71 ha | 0,01 · 6.489 % | 0,05 · 1.869 % | **0,33 · 201 %** |
| San Julián (equipo) | 3,45 ha | 0,03 · 366 % | 0,00 · 100 % | **0,27 · 60 %** |

**Mejora del modelo (`RF SWIR`) y regla previa.** Sobre el Random Forest base (13 variables: IoU mediana `0,36`, error de área `59 %`), agregamos física infrarroja (`NBR`, razón `B11/B12`), contexto compacto `7×7` (70 m: medias de BSI/NDVI y desviaciones locales de BSI/B12) y límite de radio de `1 km` desde la coordenada del inventario. Fijamos la regla antes de evaluar: reemplaza al RF base solo si mejora la IoU mediana y gana en más de la mitad de los sitios. Resultado: IoU mediana **`0,40`** frente a `0,36` (media `0,46` frente a `0,41`), error de área **`32 %`** frente a `59 %`, y **ganó en 7 de 9 sitios** (incluyendo Cotoca, donde el RF base perdía frente al umbral). Por eso se adopta `RF SWIR`.

**Alcance de la comparación.** `RF SWIR` es el segundo intento de mejorar el modelo con los mismos 9 sitios. Una variante anterior, con contexto de 70 y 150 m, no cumplió la regla y se descartó. La mejora sobre el RF base (`0,36` → `0,40`) puede estar sobreestimada y hace falta un sitio nuevo dibujado por el equipo para confirmarla. El equipo también dibujó El Torno, pero mide `0,13 ha` y queda fuera por la regla fijada antes de evaluar: los contornos de menos de `0,5 ha` no se usan, porque a 10 m por píxel no se miden bien. El sitio nuevo tiene que medir al menos `0,5 ha`. En cada sitio de prueba, el umbral sin IA, `DINOv2` y Minka IA usan el mismo límite de 1 km alrededor de la coordenada del inventario.

**Por qué Minka IA supera a `DINOv2` (y dónde pierde).** Para contrastar con una IA de visión fundacional de vanguardia, evaluamos `DINOv2 ViT-S/14` (Meta AI, Apache 2.0) bajo la misma validación dejando un sitio fuera y con el mismo posproceso. `DINOv2` solo ve RGB (3 canales) y produce 384 dimensiones por parche que sobreajustan con 8 sitios de entrenamiento; el modelo ligero de Minka aprovecha las bandas SWIR/NIR de Sentinel-2 (que separan suelo removido y residuos de vegetación) y gana en **8 de 9 sitios** a costo $0 y en CPU local. **Casos adversos:** `DINOv2` supera a Minka en **Montero** (IoU `0,45` frente a `0,34`); en **La Guardia** el solapamiento de Minka sigue siendo bajo (`0,11`, aunque umbral y DINOv2 dan `0,00`), y en **Pailón** (`0,71 ha`) el error de área sigue alto (`201 %`).

En la web, cada sitio muestra la imagen Sentinel-2 de cada año (2018–2026) con el contorno que estima Minka IA, la comparación con el umbral sin IA y `DINOv2` en los sitios evaluados, su curva de área y una línea de tiempo animada.

**Controles de calidad de la estimación.** Una serie queda *por revisar*, y no se suma a las cifras generales, si cumple alguna de estas condiciones:
- su coordenada es casi igual a la de otro sitio;
- en algún año supera las 40 ha (probablemente ciudad o cultivos);
- la IA no encuentra el botadero en más de un año;
- el área sube y baja bruscamente (dos o más saltos de más de 3 ha).

Hoy quedan por revisar **27 de 49 sitios** (frente a 22 de 49 con el RF base, porque el vecindario `7×7` y el radio acotado mejoran la precisión en botaderos ≥ 0,7 ha pero son más estrictos en sitios pequeños o coordenadas dudosas). Lo decimos así porque es el estado real del modelo, entrenado con solo 9 referencias.

Minka supera al umbral sin IA en coincidencia (IoU) en **9 de 9 sitios**. La mediana de las diferencias por sitio es **0,30**, con un intervalo de confianza del 95 % de **0,23 a 0,36** y **p = 0,0039** en la prueba de Wilcoxon. La muestra sigue siendo pequeña. El equipo dibujó seis referencias a mano con el modo Dibujar, que oculta la estimación de la IA y propone el año de Sentinel-2 más cercano a la fecha de la foto Esri. [Guía de dibujo](docs/territorio-dibujo.md)

### Visión

La persona saca una foto del residuo y Minka sugiere los 3 tipos más probables. La persona toca el correcto y ese tipo pasa a Conecta. **La IA sugiere; la persona decide.** Todo corre en la máquina: la foto no sale de ahí y no gasta tokens.

**Cómo funciona.** No entrenamos un modelo desde cero. Usamos CLIP (open_clip ViT-B-32, pesos públicos entrenados en LAION-2B) de dos formas y la web promedia ambas:
- **sin ajustar:** compara la foto con descripciones de texto de los 9 tipos de residuo;
- **ajustado:** una regresión logística sobre las características de CLIP, entrenada con 198 fotos de Wikimedia Commons (`scripts/entrenar_vision.py`).

Las fotos de entrenamiento son distintas de las de prueba y de otros autores, para que no entren fotos casi iguales en los dos conjuntos. Decidimos usar el promedio **antes** de ver los resultados de la prueba. Lo mismo vale para el aviso de plástico: se activa si la probabilidad de "no orgánico" llega al 10 %.

**Evaluación** (`scripts/evaluar_vision.py`): 56 fotos de prueba de Commons con licencia libre, 8 por cada una de 7 tipos, que no se usaron para entrenar. La etiqueta es la categoría de Commons que puso una persona.

| Método (mismas 56 fotos) | Acierto | F1 macro | Tipo correcto entre las 3 sugerencias |
|---|---|---|---|
| Sin IA: histograma de color (dejando una foto fuera) | 34 % | 0,34 | — |
| CLIP sin ajustar | 70 % | 0,74 | 93 % |
| CLIP ajustado | 70 % | 0,72 | 95 % |
| **Promedio de los dos (el de la web)** | **70 %** | **0,74** | **95 %** |

**Aviso de plástico:** marcó **8 de 8** fotos de plástico y dio 5 falsas alarmas en 48 fotos orgánicas. Sin el aviso, 3 de 8 fotos de plástico salían como orgánico.

**Lo que no logramos:**
- Con tan pocas fotos, ajustar CLIP **no mejoró el acierto** (70 % en los tres casos). Solo subió un poco el tipo correcto entre las 3 sugerencias, de 93 % a 95 %.
- La cascarilla de arroz tiene solo 6 fotos de entrenamiento y ninguna de prueba.
- Son fotos de Commons, no de mercados de Santa Cruz. Falta repetir la prueba con fotos del Abasto antes de afirmar algo sobre el uso real.

### Conecta

Un mercado publica su residuo (dónde, qué y cuántos kg). Para cada planta, **Mezcla** calcula cuánto puede aceptar hoy sin salir de los rangos de C/N y humedad, con la capacidad libre y el material para mezclar **que la planta reporta**. Minka reparte el lote de la planta más cercana a la más lejana y explica por qué cada planta no recibe más. Si una planta no puede, Minka calcula qué material le faltaría (por ejemplo, "con 611 kg de poda y 249 kg de residuo de tomate aceptaría 1.000 kg"). Ese dato sirve para conectar a la planta con quien tenga ese material.

**Solo datos reales, con fuente:**

| Dato | Valor | Fuente |
|---|---|---|
| Planta municipal del Jardín Botánico: capacidad | Hasta 7 t/día; empezó con 4 t/día → **3 t/día libres** | [El Mundo, 19/04/2026](https://elmundo.com.bo/planta-municipal-de-compostaje-procesara-7-toneladas-de-residuos/) |
| Jardín Botánico: método y origen del residuo | Aireación forzada; mercados Antiguo y Nuevo Abasto, transporte de EMACRUZ; desde abril de 2026 | [Swisscontact, 14/05/2026](https://www.swisscontact.org/es/noticias/un-nuevo-rumbo-para-los-residuos-organicos-santa-cruz-inaugura-su-planta-de-compostaje) |
| Composteras del Nuevo Abasto (Colectivo Semilla Urbana) | 7 composteras; ~750 kg de carga dieron ~250 kg de compost; proyección de 1.500 kg de compost al mes → **~150 kg/día de residuo** (estimado con el rendimiento de la propia fuente) | [Swisscontact, 28/04/2026](https://www.swisscontact.org/es/noticias/nace-una-alternativa-sostenible-para-la-gestion-y-aprovechamiento-de-los-residuos-organicos) |
| Mercado Nuevo Abasto: residuo orgánico | Más de 20 t/día | Misma fuente |
| Compostera de la UAGRM (Ingeniería Ambiental) | En predios universitarios; primera cosecha en mayo de 2026, cosechas mensuales previstas; **capacidad no publicada** | [El Deber, 23/05/2026](https://eldeber.com.bo/santa-cruz/uagrm-impulsa-compostaje-reciclaje-junto-swisscontact-amigarse_1779561596) |
| Lombricultura El Vallunito | Aprovecha los restos de frutas y verduras del contenedor de EMACRUZ en el Antiguo Abasto (abono, humus y biol); **capacidad no publicada** | [El Mundo, 07/10/2026](https://elmundo.com.bo/el-mercado-abasto-colectara-restos-organicos-para-hacer-abono/) |
| Mercados (55) y ubicaciones | Nombre y punto | OpenStreetMap (ODbL); Jardín Botánico way/351253055, Antiguo Abasto relation/5966029, Nuevo Abasto way/540861435, UAGRM relation/3366971 |
| Perfiles de materiales | N, C/N y humedad | Cornell On-Farm Composting Handbook, Tabla A.1 |

**Lo que Minka no inventa:** el material para mezclar que tiene cada planta. Lo reporta la planta en la pestaña Conecta. Sin reporte, la planta no puede recibir residuo húmedo y Minka lo dice. La compostera de la UAGRM y Lombricultura El Vallunito están en el mapa, pero no publican su capacidad: no reciben nada hasta que la reportan. El Vallunito hace lombricultura, y la guía MMAyA no trae rangos para lombrices, así que Minka no calcula su mezcla: recibe solo restos de frutas y verduras del Antiguo Abasto, como dice su fuente. Ecofractal no está en el mapa porque no publica ubicación ni capacidad.

**Distancia por carretera, no en línea recta.** Las 166 rutas (de los 55 mercados a cada planta; a El Vallunito, solo desde el Antiguo Abasto) se calcularon con el ruteador [OSRM](https://project-osrm.org/) sobre los caminos de OpenStreetMap (`scripts/calcular_rutas_conecta.py`) y se guardaron en el repo, así que la demo no depende de internet. La web dibuja la ruta y muestra km y minutos, sin tráfico. Ejemplo: del Antiguo Abasto al Jardín Botánico son 18,0 km y 26 min. En mediana, la carretera mide 1,38 veces la línea recta; ese factor solo se usa si falta una ruta, y entonces la distancia se marca como estimada.

Las entregas confirmadas quedan registradas y solo cuentan como desviadas cuando la planta confirma la recepción. La prueba `test_minka_nunca_acepta_menos_que_la_planta_mas_cercana` verifica en 60 escenarios aleatorios que el reparto nunca acepta menos que mandar todo a la planta más cercana.

**Estructura del repo:** `backend/` (Python: API, Mezcla, Territorio/Agricultura, Conecta, Visión, Lab, Doctor e Impacto) · `frontend/` (web sin compilación: HTML, JS, visor 3D Canvas y MapLibre) · `data/` (inventario, referencias, mercados/plantas, procesados y resultados) · `docs/` · `scripts/` · `.github/` (CI).

**Documentación del equipo (lectura clave para personas y agentes):**
- [Documento técnico](docs/documento-tecnico.md) — especificación científica y funcional de los 8 módulos y licencias
- [Arquitectura y contratos](docs/arquitectura.md) — estructura real, contratos REST y reglas anti-conflicto
- [Normas de diseño UX/UI](docs/diseno.md) — principios, tokens de color, componentes y accesibilidad
- [Validación y defensa](docs/validacion.md) — evidencia, baseline sin IA, casos de aceptación y guion de demo
- [Cómo contribuir](CONTRIBUTING.md) y [Reglas para agentes](AGENTS.md)
- [Modelo de negocio](docs/modelo-negocio.md) · [Guía de contornos](docs/territorio-dibujo.md) · [Declaración de IA](docs/declaracion-ia.md)

## 7. Evaluación

Usamos los mismos casos para el método tradicional y para Minka. No publicamos métricas antes de correr las pruebas.

| Módulo | Línea base sin IA | Métrica |
|---|---|---|
| Mezcla | Receta fija / proporción tradicional | kg adicionales factibles, % de restricciones cumplidas |
| Territorio | Área declarada en el inventario; umbral NDVI/BSI | IoU, error de área (ha y %), falsos positivos; validación dejando sitios fuera, con intervalo de confianza; resultados por tamaño |
| Lab (agregado) | Curva promedio / cinética sin calibrar | Error (MAE/RMSE) de temperatura y humedad, por lote independiente |
| Doctor (agregado) | Reglas fijas del manual | Aciertos en casos etiquetados, citas correctas, abstención |
| Visión (agregado) | Histograma de color, promedio más cercano | Acierto, F1 macro, tipo correcto entre las 3 sugerencias y aviso de plástico, en las mismas 56 fotos: **IA 70 % frente a color 34 %; plástico 8/8** (ver [Visión](#visión)) |

**Datos de prueba:**
- 12–20 botaderos con polígono dibujado por el equipo;
- experimentos públicos de compostaje con licencia CC BY (ver fuentes), reservando lotes completos para la prueba;
- escenarios de mezcla con perfiles de materiales trazables.

## 8. Impacto (supuestos explícitos)

- **Planta.** Para el escenario ilustrativo de Mezcla, Impacto muestra **+186 kg/día**. El cálculo usa 185,6 kg/día antes del redondeo en pantalla y proyecta **67,7 t/año** si la planta repite ese día durante 365 días. El desvío real requiere pesaje y destino confirmado. Se reproduce con `cd backend && python -m minka.mezcla`.
- **Escenario departamental.** El Inventario Nacional de Botaderos 2025 (tabla 8, p. 31) registra 363,62 t/día en los cuatro sitios tipo A de Santa Cruz. Si se aplica el 52 % orgánico nacional de la convocatoria y se supone que se desvía el 10 % de esa fracción durante 365 días, el potencial es de unas **6.900 t/año** (363,62 × 0,52 × 0,10 × 365). Es una hipótesis para el departamento.
- **Lo que no contamos:** agua evaporada, residuo ya aprovechado ni compost sin destino confirmado (ver [modelo de negocio](docs/modelo-negocio.md)).

## 9. Modelo de negocio (resumen)

Lo paga quien tiene presupuesto y obtiene valor, no el vecino:

1. **Plantas de compost** (municipales y privadas): suscripción a Mezcla, Lab y Doctor.
2. **Grandes generadores** (supermercados, hoteles, cadenas, agroindustria): trazabilidad y certificado de kg orgánicos desviados, *como Green Way, pero para orgánicos*.
3. **Gobernaciones, MMAyA y cooperación:** licencia de Territorio para actualizar el inventario sin brigadas y priorizar inversión.
4. **Agricultores:** registro gratis de demanda; comisión sobre el compost comercializado.

**A quién vendemos primero:** a la cooperación que ya financia compostaje en Santa Cruz, para un piloto en la planta del Jardín Botánico. Después, a grandes generadores privados, que pagan por la trazabilidad y deciden rápido. Por último, a las gobernaciones, con el informe de Santa Cruz como muestra.

**Capital semilla (hipótesis: US$ 10.000, 12 meses):** 30 % mediciones de laboratorio en la planta piloto, 40 % equipo, 10 % validación de botaderos en campo, 10 % primeros generadores, 10 % servidor, legal y contingencia. Hitos: planta usando Mezcla a diario (mes 3), primer certificado de Conecta (mes 6), informe validado para la Gobernación (mes 9), 3 plantas y 10 generadores pagando (mes 12).

Costos operativos bajos: imágenes y datos de suelo y clima gratuitos, y el cálculo principal no consume tokens. Detalle en [docs/modelo-negocio.md](docs/modelo-negocio.md).

## 10. Costos de IA y tokens

| Uso | Modelo | Tokens por uso (estimado) | Costo por uso | Volumen mensual por planta | Costo/mes |
|---|---|---|---|---|---|
| Doctor (diagnóstico con citas) | `claude-opus-5-5` ($4 / $20 por MTok) | ~4.000 entrada + ~1.500 salida | ≈ $0,046 | 300 | ≈ $14 |
| Doctor (alternativa económica) | `claude-haiku-5-5` ($0,10 / $0,50 por MTok) | igual | ≈ $0,0012 | 300 | ≈ $0,35 |
| Segmentación satelital | Modelo local | 0 | $0 | — | Solo cómputo |
| Mezcla, Lab e Impacto | Sin LLM | 0 | $0 | — | $0 |

Los tokens usados para desarrollar el proyecto (investigación, debate y documentación) están en la [declaración de IA](docs/declaracion-ia.md).

## 11. Datos y fuentes

| Fuente | Uso | Licencia / acceso |
|---|---|---|
| [Inventario Nacional de Botaderos (MMAyA/Helvetas, 2025)](https://www.helvetas.org/Publications-PDFs/Latin-America/Bolivia/basura_cero/Publicaciones%202026/0312inventario%20de%20Botaderos_web.pdf) y fichas técnicas | Ubicación, t/día, superficie declarada | Publicación pública |
| Sentinel-2 L2A vía [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/) | Imágenes 10 m, 2018–2026 | Datos abiertos Copernicus |
| [SoilGrids (ISRIC)](https://www.isric.org/explore/soilgrids) | Carbono orgánico, pH y textura (250 m) | CC BY 4.0 |
| [ESA WorldCover](https://esa-worldcover.org/en/data-access) | Máscara agrícola preliminar (10 m) | CC BY 4.0 |
| [NASA POWER](https://power.larc.nasa.gov/) | Temperatura, lluvia y humedad diarias | Acceso abierto |
| [Guía de Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA)](https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf) | Rangos C/N y humedad, recepción, planilla de mezcla | Publicación pública |
| [Cornell On-Farm Composting Handbook, Ap. A](https://hdl.handle.net/1813/112240) | Perfiles N, C/N y humedad por material | Publicación académica |
| [Mendeley: residuos gastronómicos (Rosa et al.)](https://data.mendeley.com/datasets/bbwfrkr97n/1) · [compost de residuos de comida](https://data.mendeley.com/datasets/mszr2gddgj/1) | Calibración y validación de Lab | CC BY 4.0 |
| [KMSWC](https://github.com/Mahim-Sama/kmswc) | Referencia de modelo de compostaje | MIT |
| [Wikimedia Commons](https://commons.wikimedia.org/) (56 fotos de prueba y 198 de entrenamiento; autor, licencia y enlace de cada una en `data/vision/manifiesto.json` y `data/vision/entrenamiento.json`) | Prueba y ajuste de Visión | CC0, dominio público, CC BY y CC BY-SA |
| [OpenCLIP](https://github.com/mlfoundations/open_clip), pesos `laion2b_s34b_b79k` | Modelo de Visión | MIT |
| [DINOv2 (`vit_small_patch14_dinov2.lvd142m`)](https://github.com/facebookresearch/dinov2) vía `timm` | Referencia de IA de visión de vanguardia en evaluación de Territorio (RGB) | Apache 2.0 |
| Swisscontact y El Mundo (2026), ver [Conecta](#conecta) | Plantas de compostaje reales y su capacidad | Publicaciones públicas |
| [UMSA: cascarilla de arroz](https://www.umsa.bo/documents/3265709/5394859/Carla+Lizett+Kaune+Sarabia+031.pdf/82dd9eee-028c-043b-885a-b0f5ba1d65a8) | Producción y quema de cascarilla | Publicación académica |

**Identidad visual:** tipografías Plus Jakarta Sans y Nunito (SIL Open Font License 1.1, copiadas con su licencia en `frontend/fuentes/`). La mascota Tatú (`frontend/tatu*.svg`) es un dibujo propio del proyecto, generado con `scripts/dibujar_tatu.py`.

**No usamos:** polígonos dibujados sobre Google Maps o Earth (sus términos lo prohíben) ni datasets sin licencia (UC-Food-Waste y Compost-Dataset en GitHub).

## 12. Uso responsable

- **Privacidad:** a 10 m no se identifica a nadie. De generadores y agricultores guardamos lo mínimo y con consentimiento, sin fotos de personas.
- **Humano en el bucle:** el operador aprueba cada receta y el técnico valida cada contorno y coordenada. Hay coordenadas erróneas en el inventario; por ejemplo, Urubichá repite las de Mineros.
- **Incertidumbre visible:**
  - los botaderos menores a ~1 ha no se miden con precisión;
  - los datos de suelo (250 m) son orientativos y no reemplazan un análisis de laboratorio;
  - la simulación indica si es *reproducción* de un experimento o *escenario ilustrativo*;
  - no certificamos madurez ni inocuidad del compost.
- **Sesgos y alucinaciones:** Doctor responde solo con citas de la guía y se abstiene si no hay evidencia. Los cálculos críticos no pasan por un LLM.

## 13. Alcance

Minka mide y ayuda a planificar el aprovechamiento. **No** evalúa cumplimiento de normas, plazos ni responsabilidades de municipios. **No** hace rankings de "infractores", **no** publica sitios como "ilegales" y **no** trata conflictos de rellenos o botaderos específicos, sanciones ni tarifas.

## 14. Hoja de ruta

1. **Hackathon (hoy):** Mezcla, Conecta y Territorio funcionando con datos reales.
2. **Piloto (1–3 meses):** con la planta del Jardín Botánico, mediciones locales de humedad y C/N, registro real de kg, Visión con fotos de lotes reales y Lab calibrado con sensores de temperatura.
3. **Escala:** plantas de La Paz, Cochabamba y Tarija; Territorio para los 301 botaderos de los 9 departamentos; trazabilidad para grandes generadores.
4. **Visión:** rutas de aprovechamiento en cascada para flujos separados. Por ejemplo, de la cáscara de naranja: aceite esencial → pectina → biogás → compost.

## 15. Equipo y declaración de IA

- **Equipo:** *(completar)*
- **Declaración de uso de IA** (herramientas, modelos, tokens y qué diseñó el equipo): [docs/declaracion-ia.md](docs/declaracion-ia.md)

---

### English summary

**Minka — from dump to farmland.** Market organic waste in Santa Cruz, Bolivia is too wet and nitrogen-rich to compost alone, while dry residues such as rice husk are burned. Minka helps the compost-plant operator decide how much organic waste to accept each day and with which mix of local dry residues, using an auditable optimizer based on the official C/N and moisture method. Conecta splits a market's batch across real plants and reports which material each plant lacks. Territorio uses AI segmentation of Sentinel-2 imagery to measure the growth of the 49 dumps in the department's inventory, evaluated against hand-drawn outlines and a non-AI threshold on held-out sites. A Vision add-on suggests the waste type from a photo with a local CLIP model and the person confirms it (70 % accuracy vs 34 % for a colour baseline on 56 Wikimedia Commons photos). A virtual lab, a diagnosis assistant and a farmland module are add-ons on the roadmap.
