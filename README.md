# Minka — del botadero a la parcela

[![CI](https://github.com/VMKayser/minka/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VMKayser/minka/actions/workflows/ci.yml)

> **Hackathon Nacional 2026** · Sede Santa Cruz de la Sierra · Reto: *De la basura al recurso*
> *Minka*: trabajo comunitario andino para el bien común. Mercados, plantas de compost, municipios y agricultores cerrando juntos el ciclo de los residuos orgánicos.

**Ayudamos al operador de la planta de compostaje de Santa Cruz a decidir cuánto residuo orgánico de mercado puede aceptar cada día y con qué mezcla de residuos secos locales (cascarilla de arroz, poda) que hoy se queman o se botan.** Lo comprobamos de tres formas:

- los kg adicionales aceptables frente a una receta fija;
- una simulación de la pila contrastada con experimentos publicados;
- la medición satelital de los botaderos del departamento donde replicarlo, contrastada contra polígonos de referencia y frente a un método sin IA.

---

## 1. El problema

| Dato | Fuente |
|---|---|
| **300 de 343 municipios** de Bolivia depositan en botaderos; cerca del **52 %** de los residuos es orgánico | Convocatoria (Diagnóstico Nacional GIRS 2025, MMAyA) |
| El departamento de **Santa Cruz es el más afectado**: 49 botaderos, **147,9 ha** (27,4 % del área nacional en botaderos) y **668,8 t/día** (24 %) | Inventario Nacional de Botaderos 2025, tablas 5–7 |
| Con 52 % orgánico, **≈ 348 t/día de orgánico teórico** se entierran en botaderos del departamento | Cálculo propio (668,76 × 0,52) |
| El Mercado Nuevo Abasto genera **más de 20 t/día** de orgánicos | Swisscontact, 2026 |
| La primera planta municipal de compostaje (Jardín Botánico, abril de 2026) tiene capacidad de **7 t/día** y procesa **≈ 2 t/día** en su primera fase | EMACRUZ, 2026 |
| Santa Cruz de la Sierra genera **≈ 1.826 t/día** y recicla **≈ 1 %** | Red Ambiental de Información, 2025 |

El inventario de botaderos se hizo con entrevistas y formularios, **sin satélite**. Las superficies son declaradas y es una foto fija de 2024–2025: **nadie mide cuánto crece cada botadero.**

## 2. Por qué hoy no se aprovecha más

1. **El orgánico de mercado no se composta bien solo.** Las verduras frescas tienen ~87 % de humedad y una relación C/N ≈ 19 (Cornell). La guía oficial del MMAyA pide C/N entre 20 y 30 y humedad entre 40 y 60 %.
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

### Las tres preguntas de la convocatoria

| | |
|---|---|
| **¿Para quién?** | **El operador de la planta de compostaje** (EMACRUZ, Jardín Botánico). Como vista complementaria, el técnico de residuos de la Gobernación decide dónde replicar. |
| **¿Qué decisión mejora?** | **Cuánto orgánico aceptar hoy y con qué mezcla**, usando los secos locales disponibles. Así se acepta más sin arruinar la pila. |
| **¿Cómo se sabe que funciona?** | Kg adicionales aceptables con la receta optimizada frente a una receta fija, en los mismos escenarios. Error de la simulación frente a experimentos reales reservados. IoU y error de área de los botaderos frente a un umbral sin IA. |

## 4. Módulos

El ciclo completo tiene 8 módulos. Siguen el orden del documento técnico del equipo (Bioverse AI), del territorio al impacto:

| # | Minka | Documento técnico | Responsable | Estado |
|---|---|---|---|---|
| 1 | Territorio | BIO TERRA · análisis satelital y planificación territorial | *(completar)* | Pipeline, imágenes anuales 2018–2026, controles de calidad, mapa rediseñado y evaluación listos; faltan contornos de referencia del equipo |
| 2 | Visión | BIO VISION · reconocimiento y clasificación de residuos | *(completar)* | Sugerencia por foto con CLIP (sin entrenamiento propio), confirmación humana en Conecta y evaluación frente a un método por color; falta probar con fotos de mercados locales |
| 3 | Conecta | BIO MATCH · conexión con composteras | *(completar)* | Reparto entre plantas reales con Mezcla, reporte diario de cada planta, faltantes, API, web y registro de entregas listos |
| 4 | Mezcla | BIO FORMULA · optimización fisicoquímica de mezclas | *(completar)* | Núcleo, API y web listos |
| 5 | Lab | BIO TWIN · simulación interactiva en 3D | *(completar)* | Por hacer |
| 6 | Doctor | BIO DOCTOR · diagnóstico y recuperación de procesos | *(completar)* | Por hacer |
| 7 | Territorio · Agricultura | BIO TERRA · AGRICULTURA · demanda agrícola potencial | *(completar)* | Por hacer |
| 8 | Impacto | BIO IMPACT · residuos adicionales aprovechados | *(completar)* | Por hacer |

Detalle de cada módulo:

| Módulo | Qué hace | ¿IA? | Prioridad en la hackathon |
|---|---|---|---|
| **Minka Mezcla** | Optimiza los kg aceptables con lo disponible (C/N, humedad, stock y capacidad) y explica qué material limita la aceptación | No: optimizador lineal auditable | **P0** · núcleo listo ([`mezcla.py`](backend/minka/mezcla.py)) |
| **Minka Territorio** | Segmenta botaderos en Sentinel-2 (2018 → hoy), mide área y crecimiento, estima orgánico desviable y muestra suelos agrícolas con bajo carbono orgánico cerca | **Sí**: segmentación supervisada | **P0** |
| **Minka Lab** | Laboratorio virtual: reproduce un experimento real de compostaje y simula la pila (temperatura, humedad, degradación) con el clima local de NASA POWER, con visualización interactiva en 3D | No: modelo cinético calibrado | **P1** |
| **Minka Conecta** | "Green Way para orgánicos": los generadores publican su residuo y Minka lo asigna a plantas con capacidad libre y necesidad complementaria (rico en N o rico en C) | Clasificación de texto/foto con confirmación humana | **P1** (flujo mínimo) |
| **Minka Doctor** | Diagnóstico de la pila (mal olor, amoníaco, poca temperatura) con citas a la guía oficial; se abstiene si no hay evidencia | **Sí**: búsqueda en la guía + modelo de lenguaje | **P2** |
| **Minka Impacto** | Balance de masa en tres niveles (estimado, recibido y aprovechamiento verificado), sin contar agua evaporada ni compost sin uso | No | P1 (contadores) |
| **Minka Visión** | Sugiere el tipo de residuo a partir de una foto; la persona lo confirma antes de buscar planta | **Sí**: CLIP local, sin entrenamiento propio | P1 · listo en Conecta |

**Por qué el cálculo central no usa IA:** la mezcla es un balance de masas con fórmula oficial. Un optimizador es exacto, auditable y no alucina. La IA está donde una regla fija falla: distinguir un botadero de un campo agrícola sin cobertura en la imagen satelital, e interpretar síntomas y textos libres.

## 5. Demo (1 minuto)

1. **Llegan 5 t del Abasto.** Con la receta fija, la planta acepta ≈ 2 t.
2. **Minka Mezcla** usa los secos disponibles y muestra **cuántas toneladas más acepta hoy**: en el escenario de prueba, de 2,0 t a 2,5 t (+27 %). También avisa que el límite es el **nitrógeno** (se acabó el residuo de tomate), así que **Conecta** busca generadores de residuo rico en N, como pasto de parques o residuo de tomate.
3. **Minka Lab** simula la pila: sube a fase termófila. Si llueve (clima real de NASA POWER), sube la humedad y aparece una alerta.
4. **Minka Territorio** muestra Montero y Warnes creciendo entre 2018 y 2026, con suelos cercanos que necesitan materia orgánica: *aquí se replica*.
5. **La tabla de evidencia:** con IA frente a sin IA, en casos de prueba.

## 6. Estado y cómo correrlo

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
pytest -q                 # pruebas: planilla del MMAyA, rangos, receta fija frente a optimizada
python -m minka.mezcla    # demo en consola
uvicorn minka.api:app --reload   # web local: http://localhost:8000
```

La web tiene tres pestañas: **Territorio** (mapa de los 49 botaderos del inventario de Santa Cruz, con imágenes por año), **Conecta** (dónde llevar un lote de residuo, con la sugerencia por foto de Visión) y **Mezcla** (formulario y comparación con la receta fija).

Visión necesita PyTorch y open_clip, que pesan ~1 GB, y por eso van aparte: `pip install -r requirements-vision.txt`. Sin ellos la web funciona igual y el botón de la foto avisa que Visión no está instalada.

| Escenario ilustrativo: 5 t de verduras, 2 t de cascarilla, 1 t de hojas secas, 0,8 t de residuo de tomate, planta de 7 t/día | Verduras aceptadas | C/N | Humedad |
|---|---|---|---|
| Receta fija 100 : 62 : 40 | 2.000 kg | 28,1 | 59,6 % |
| Minka Mezcla | **2.538 kg** | 30,0 | 60,0 % |

Los perfiles de materiales vienen de la Tabla A.1 de Cornell y deben reemplazarse por mediciones locales en el piloto. Una prueba automática verifica, en 200 escenarios aleatorios, que el optimizador nunca acepta menos que una receta fija válida.

### Territorio

```bash
backend/.venv/bin/python scripts/descargar_sentinel.py   # compuestos Sentinel-2 de época seca, 49 sitios × 2018–2026
backend/.venv/bin/python scripts/evaluar_territorio.py   # umbral sin IA frente a Random Forest, y crecimiento
```

Primer resultado, con los 3 contornos de referencia que ya existían en OpenStreetMap (dibujados por personas) y dejando un sitio fuera cada vez:

| | Umbral BSI/NDVI (sin IA) | Random Forest (IA) |
|---|---|---|
| IoU mediana | 0,10 | 0,39 |
| Error de área mediano | 493 % | 31 % |

En la web, cada sitio muestra la imagen Sentinel-2 de cada año (2018–2026) con el contorno que estima la IA, su curva de área y una línea de tiempo animada.

**Controles de calidad de la estimación.** Una serie queda *por revisar*, y no se suma a las cifras generales, si cumple alguna de estas condiciones:
- su coordenada es casi igual a la de otro sitio;
- en algún año supera las 40 ha (probablemente ciudad o cultivos);
- la IA no encuentra el botadero en más de un año;
- el área sube y baja bruscamente (dos o más saltos de más de 3 ha).

Hoy quedan por revisar 21 de 49 sitios. Lo decimos así porque es el estado real del modelo, entrenado con solo 3 referencias.

**Con 3 sitios esto prueba que el pipeline funciona, no es evidencia estadística.** El equipo está dibujando 12 o más contornos ([guía](docs/territorio-dibujo.md)); con 6 o más sitios el script reporta también la prueba de Wilcoxon. Los resultados se regeneran con el script y quedan en `data/resultados/territorio/`.

### Visión

La persona saca una foto del residuo. CLIP (open_clip ViT-B-32, pesos públicos entrenados en LAION-2B) la compara con descripciones de texto de 9 tipos de residuo, sin entrenamiento propio, y muestra los 3 tipos más probables. La persona toca el correcto y ese tipo pasa a Conecta. **La IA sugiere; la persona decide.** Corre en la máquina, sin enviar la foto a nadie y sin costo de tokens.

**Evaluación** (`scripts/evaluar_vision.py`): 56 fotos de Wikimedia Commons con licencia libre, 8 por cada una de 7 clases. La etiqueta es la categoría de Commons que puso una persona, no la decide un modelo. La línea base sin IA es un histograma de color con el promedio más cercano de cada clase, evaluado dejando una foto fuera.

| Método (mismas 56 fotos) | Acierto | F1 macro | Tipo correcto entre las 3 sugerencias |
|---|---|---|---|
| Sin IA: color | 34 % | 0,34 | — |
| **CLIP (IA)** | **70 %** | **0,74** | **93 %** |

**Dónde falla la IA:**
- **3 de 8 fotos de plástico las tomó por orgánico** (2 como verduras, 1 como fruta). Por eso Visión nunca decide sola.
- 6 errores cayeron en cascarilla de arroz, una clase sin fotos de prueba en Commons.
- Confunde hojas secas y aserrín con poda.

Son fotos de Commons, no de mercados de Santa Cruz. Falta repetir la prueba con fotos del Abasto antes de afirmar algo sobre el uso real.

### Conecta

Un mercado publica su residuo (dónde, qué y cuántos kg). Para cada planta, **Mezcla** calcula cuánto puede aceptar hoy sin salir de los rangos de C/N y humedad, con la capacidad libre y el material para mezclar **que la planta reporta**. Minka reparte el lote de la planta más cercana a la más lejana y explica por qué cada planta no recibe más. Si una planta no puede, Minka calcula qué material le faltaría (por ejemplo, "con 611 kg de poda y 249 kg de residuo de tomate aceptaría 1.000 kg"). Ese dato sirve para conectar a la planta con quien tenga ese material.

**Solo datos reales, con fuente:**

| Dato | Valor | Fuente |
|---|---|---|
| Planta municipal del Jardín Botánico: capacidad | Hasta 7 t/día; empezó con 4 t/día → **3 t/día libres** | [El Mundo, 19/04/2026](https://elmundo.com.bo/planta-municipal-de-compostaje-procesara-7-toneladas-de-residuos/) |
| Jardín Botánico: método y origen del residuo | Aireación forzada; mercados Antiguo y Nuevo Abasto, transporte de EMACRUZ; desde abril de 2026 | [Swisscontact, 14/05/2026](https://www.swisscontact.org/es/noticias/un-nuevo-rumbo-para-los-residuos-organicos-santa-cruz-inaugura-su-planta-de-compostaje) |
| Composteras del Nuevo Abasto (Colectivo Semilla Urbana) | 7 composteras; ~750 kg de carga dieron ~250 kg de compost; proyección de 1.500 kg de compost al mes → **~150 kg/día de residuo** (estimado con el rendimiento de la propia fuente) | [Swisscontact, 28/04/2026](https://www.swisscontact.org/es/noticias/nace-una-alternativa-sostenible-para-la-gestion-y-aprovechamiento-de-los-residuos-organicos) |
| Mercado Nuevo Abasto: residuo orgánico | Más de 20 t/día | Misma fuente |
| Mercados (55) y ubicaciones | Nombre y punto | OpenStreetMap (ODbL); Jardín Botánico way/351253055, Antiguo Abasto relation/5966029, Nuevo Abasto way/540861435 |
| Perfiles de materiales | N, C/N y humedad | Cornell On-Farm Composting Handbook, Tabla A.1 |

**Lo que Minka no inventa:** el material para mezclar que tiene cada planta. Lo reporta la planta en la pestaña Conecta. Sin reporte, la planta no puede recibir residuo húmedo y Minka lo dice. Las demás plantas y empresas mencionadas en notas de prensa (Ecofractal, Lombricultura El Vallunito) no están en el mapa porque no publican ubicación ni capacidad.

Las entregas confirmadas quedan registradas y solo cuentan como desviadas cuando la planta confirma la recepción. La prueba `test_minka_nunca_acepta_menos_que_la_planta_mas_cercana` verifica en 60 escenarios aleatorios que el reparto nunca acepta menos que mandar todo a la planta más cercana.

**Estructura del repo:** `backend/` (Python: API, Mezcla, Territorio, Conecta) · `frontend/` (web sin compilación: HTML, JS y MapLibre) · `data/` (inventario, referencias, mercados/plantas y resultados) · `docs/` · `scripts/` · `.github/` (CI).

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
| Lab | Curva promedio / cinética sin calibrar | Error (MAE/RMSE) de temperatura y humedad, por lote independiente |
| Doctor | Reglas fijas del manual | Aciertos en casos etiquetados, citas correctas, abstención |
| Visión | Histograma de color, promedio más cercano | Acierto, F1 macro, tipo correcto entre las 3 sugerencias, en las mismas 56 fotos: **CLIP 70 % frente a color 34 %** (ver [Visión](#visión)) |

**Datos de prueba:**
- 12–20 botaderos con polígono dibujado por el equipo;
- experimentos públicos de compostaje con licencia CC BY (ver fuentes), reservando lotes completos para la prueba;
- escenarios de mezcla con perfiles de materiales trazables.

## 8. Impacto (supuestos explícitos)

- **Planta:** cada t/día adicional aceptada son **365 t/año** que no van a disposición final.
- **Departamento:** los 4 botaderos tipo A del área metropolitana (Warnes, Montero, La Guardia, Cotoca) reciben 363,6 t/día. Con 52 % orgánico son ≈ 189 t/día. **Desviar el 10 % son ≈ 19 t/día, ≈ 6.900 t/año.**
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
| [Wikimedia Commons](https://commons.wikimedia.org/) (56 fotos; autor, licencia y enlace de cada una en `data/vision/manifiesto.json`) | Prueba de Visión | CC0, dominio público, CC BY y CC BY-SA |
| [OpenCLIP](https://github.com/mlfoundations/open_clip), pesos `laion2b_s34b_b79k` | Modelo de Visión | MIT |
| Swisscontact y El Mundo (2026), ver [Conecta](#conecta) | Plantas de compostaje reales y su capacidad | Publicaciones públicas |
| [UMSA: cascarilla de arroz](https://www.umsa.bo/documents/3265709/5394859/Carla+Lizett+Kaune+Sarabia+031.pdf/82dd9eee-028c-043b-885a-b0f5ba1d65a8) | Producción y quema de cascarilla | Publicación académica |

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

1. **Hackathon (hoy):** Mezcla y Territorio funcionando con datos reales; Lab en modo reproducción; Conecta con flujo mínimo.
2. **Piloto (1–3 meses):** con la planta del Jardín Botánico, mediciones locales de humedad y C/N, calibración de Lab con sensores de temperatura y registro real de kg.
3. **Escala:** plantas de La Paz, Cochabamba y Tarija; Territorio para los 301 botaderos de los 9 departamentos; trazabilidad para grandes generadores.
4. **Visión:** rutas de aprovechamiento en cascada para flujos separados. Por ejemplo, de la cáscara de naranja: aceite esencial → pectina → biogás → compost.

## 15. Equipo y declaración de IA

- **Equipo:** *(completar)*
- **Declaración de uso de IA** (herramientas, modelos, tokens y qué diseñó el equipo): [docs/declaracion-ia.md](docs/declaracion-ia.md)

---

### English summary

**Minka — from dump to farmland.** Market organic waste in Santa Cruz, Bolivia is too wet and nitrogen-rich to compost alone, while dry residues such as rice husk are burned. Minka helps compost-plant operators decide how much organic waste they can accept each day, and with which mix of local dry residues. It uses an auditable optimizer based on the official C/N and moisture method, plus a virtual composting lab calibrated on public experiments. Its territorial module uses Sentinel-2 AI segmentation of the national dump inventory to show where to replicate, and SoilGrids to find nearby farmland that needs organic matter. We evaluate each component against non-AI baselines on held-out cases.
