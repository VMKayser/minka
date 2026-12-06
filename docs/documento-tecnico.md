# Documento Técnico de Especificación — Minka

> **Referencia canónica del producto y la ciencia del proyecto** (equivalente adaptado al repositorio del documento técnico del equipo *BIOVERSE AI v1.0*, 5 de diciembre de 2026).
> **Lectura relacionada:** [Arquitectura y contratos](arquitectura.md) · [Normas de diseño UX/UI](diseno.md) · [Validación y defensa](validacion.md) · [Modelo de negocio](modelo-negocio.md) · [Reglas para agentes](../AGENTS.md)

---

## 1. Visión, objetivo medible y alcance

**Minka** (*del botadero a la parcela*) es una plataforma B2B/B2G de decisión y seguimiento para la gestión de residuos orgánicos en Santa Cruz, Bolivia.

- **Usuario principal:** operador de una planta de compostaje (caso piloto: planta municipal del Jardín Botánico de Santa Cruz, EMACRUZ / Swisscontact).
- **Usuario secundario (vista territorial):** técnico de residuos de la Gobernación o municipio que evalúa dónde ampliar o replicar capacidad.
- **Decisión principal:** cuánto residuo orgánico entrante de mercados/comercios puede aceptar hoy la planta y con qué mezcla de materiales secos locales (cascarilla de arroz, hojas secas, poda), sin salirse de los rangos operativos.
- **Objetivo medible:** maximizar los **kg de residuos orgánicos adicionales desviados de disposición final** bajo restricciones de capacidad, calidad (C/N y humedad), seguridad, logística y costo.
- **Principio de producto:** primero ampliar el aprovechamiento en plantas existentes; después evaluar ampliaciones o nuevos puntos. Ningún módulo promete compost inocuo ni demanda agrícola comercial sin verificación física.

### Límites estrictos de alcance (no negociables)

- **Fuera de alcance:** cumplimiento de leyes o plazos sobre botaderos, responsabilidades de autoridades, tarifas o cobros de aseo, fiscalización, sanciones, rankings de "infractores", calificar sitios como "ilegales" y tratar conflictos de rellenos o botaderos específicos (Normandía, K'ara K'ara, San Miguel de los Junos).
- **Privacidad:** no se recolectan datos personales de vecinos ni fotos identificables de personas. Los generadores y agricultores se registran con identificadores anónimos o datos mínimos con consentimiento.
- **Supervisión humana (*human-in-the-loop*):** el operador aprueba cada receta, recepción y acción diagnóstica; el técnico valida cada contorno satelital y coordenada dudosa.

---

## 2. Mapa canónico de los 8 módulos

El diseño original (*BIOVERSE AI*) se implementa íntegramente bajo los nombres en español del paquete `backend/minka/`. **Todos los módulos nuevos deben respetar esta correspondencia y las convenciones del repositorio.**

| # | Módulo Minka | Equivalente BIOVERSE AI | Carpeta en el repo | ¿Usa IA? | Estado en `develop` |
|---|---|---|---|---|---|
| 1 | **Territorio** | BIO TERRA (botaderos) | `backend/minka/territorio/` | **Sí** (Random Forest supervisado local) | Implementado (pipeline, mapa, línea de tiempo 2018–2026 y controles de calidad); faltan contornos de referencia dibujados por el equipo |
| 2 | **Visión** | BIO VISION | `backend/minka/vision/` | **Sí** (CLIP local, sin ajustar y ajustado con fotos de Commons, con confirmación humana) | Implementado como agregado en Conecta, con aviso de plástico; evaluado con 56 fotos de Commons, falta probar con fotos locales |
| 3 | **Conecta** | BIO MATCH | `backend/minka/conecta/` | Determinista (reparto por distancia + Mezcla; clasificación opcional a futuro) | Implementado (reparto entre 4 plantas reales con fuente (2 sin capacidad publicada) usando Mezcla, reporte diario de cada planta, material faltante, 55 mercados OSM, API, web y registro de entregas) |
| 4 | **Mezcla** | BIO FORMULA | `backend/minka/mezcla.py` | **No** (optimizador lineal HiGHS) | Implementado (núcleo, API, web y 6 pruebas automáticas) |
| 5 | **Lab** | BIO TWIN | `backend/minka/lab/` | **No** (modelo cinético ODE + modo reproducción) | Por hacer (P1) |
| 6 | **Doctor** | BIO DOCTOR | `backend/minka/doctor/` | **Sí** (reglas deterministas + RAG con citas y abstención) | Por hacer (P2) |
| 7 | **Territorio · Agricultura** | BIO TERRA · AGRICULTURA | `backend/minka/territorio/` | **No** (cruces espaciales SoilGrids + WorldCover) | Por hacer (P1) |
| 8 | **Impacto** | BIO IMPACT | `backend/minka/impacto/` | **No** (balance de masa en 3 niveles) | Por hacer (P1) |

### Regla de separación IA vs cálculo determinista

- **Determinista (prohibido usar LLM):** balance de masas, C/N, humedad, optimización lineal de mezcla, cinética térmica/hídrica, áreas geoespaciales, reservas de cupo y contabilidad de kg desviados.
- **IA aplicada (siempre comparada contra línea base sin IA en los mismos casos):** segmentación satelital de botaderos, clasificación visual/textual de lotes con umbral de confianza y diagnóstico RAG con citas y abstención.

---

## 3. Especificación técnica por módulo

### Módulo 1 · Territorio — Botaderos (`backend/minka/territorio/`)

**Propósito:** medir la huella superficial y evolución (2018–2026) de los 49 botaderos del departamento de Santa Cruz del Inventario Nacional 2025, priorizar zonas con brecha de tratamiento y estimar oferta orgánica desviable sin brigadas manuales.

#### Implementación actual en `develop`

1. **Inventario y control de coordenadas (`sitios.py`):**
   - Carga `data/inventario/botaderos_301.csv` (49 sitios en Santa Cruz: 4 tipo A `>100.000 hab.`, 32 tipo B `10.000–100.000`, 12 tipo C `2.000–10.000`, 1 tipo R `<2.000`).
   - Calcula distancias geodésicas (Haversine) entre sitios y marca `coordenada_dudosa = True` cuando dos sitios quedan a `< 1.000 m` (detecta el error del inventario entre Mineros y Urubichá).
2. **Compuestos satelitales Sentinel-2 L2A (`sentinel.py`, `scripts/descargar_sentinel.py`):**
   - Grilla métrica UTM local (`EPSG:327xx` / `326xx`) de `3,2 km × 3,2 km` (`320 × 320` píxeles a `10 m/píxel`, `1 px = 0,01 ha`).
   - Fuente: STAC de Microsoft Planetary Computer (`sentinel-2-l2a`), ventana de época seca (`15 de mayo – 31 de agosto`) para `2018, 2020, 2022, 2024, 2026`, máximo 3 escenas con `< 20 %` de nubes.
   - Bandas: `B02, B03, B04, B08, B11, B12` + máscara `SCL` (descarta clases `0, 1, 3, 8, 9, 10, 11`: sin dato, saturado, sombras, nubes, cirros, nieve).
   - **Corrección radiométrica obligatoria:** para `s2:processing_baseline >= 4.0` (desde enero 2022), aplica `BOA_ADD_OFFSET = -1000` antes de dividir por `10000`, garantizando comparabilidad entre 2018 y 2026.
   - Compuesto por mediana temporal (`np.nanmedian`), guardado en `data/raw/s2/<sitio>/<anio>.npz` (fuera de Git).
3. **Extracción de 13 características por píxel (`indices.py`):**
   - 6 bandas de reflectancia (`B02..B12`).
   - 4 índices espectrales:
     - `NDVI = (B08 - B04) / (B08 + B04 + 1e-6)` (vegetación)
     - `NDBI = (B11 - B08) / (B11 + B08 + 1e-6)` (construido / suelo desnudo)
     - `BSI = ((B11 + B04) - (B08 + B02)) / ((B11 + B04) + (B08 + B02) + 1e-6)` (suelo desnudo)
     - `MNDWI = (B03 - B11) / (B03 + B11 + 1e-6)` (agua)
   - Brillo RGB `(B02 + B03 + B04) / 3`.
   - 2 texturas locales (desviación estándar en ventana `5 × 5` = `50 × 50 m`) sobre `B04` y `NDVI` para separar suelo agrícola homogéneo de botaderos heterogéneos.
4. **Segmentación: línea base sin IA vs Random Forest (`segmentacion.py`):**
   - **Sin IA:** umbral `BSI > t_bsi` y `NDVI < t_ndvi` ajustado en grilla sobre sitios de entrenamiento.
   - **IA:** `RandomForestClassifier` (200 árboles, `min_samples_leaf=3`, `max_features="sqrt"`, `class_weight="balanced_subsample"`, semilla fija `0`). Muestreo con positivos dentro del polígono humano y `3×` negativos repartidos `50 %` en un anillo de `200 m` alrededor del botadero (*hard negatives*) y `50 %` en el resto del recorte.
   - **Posproceso del sitio de prueba.** El umbral, RF SWIR y DINOv2 recortan la máscara a 1 km de la coordenada. Luego aplican apertura morfológica (`1`), cierre (`2`), relleno de huecos y conservan componentes de al menos 15 px (0,15 ha) que pasan a 400 m o menos del centro.
   - **Evaluación:** *Leave-One-Site-Out* (LOSO); reporta IoU mediana, error de área %, intervalo de confianza 95 % por bootstrap (`2.000` remuestreos) y prueba de Wilcoxon cuando `n >= 6`.
5. **Controles de calidad de series temporales (`motivo_revision` en `segmentacion.py`):**
   Una serie anual queda marcada como `revisar` (y excluida de totales agregados) si:
   - `coordenada_dudosa == True`;
   - algún año supera `AREA_MAXIMA_HA = 40.0 ha` (probable zona urbana o cultivo);
   - hay más de `1` año con área `0 ha` (`ANIOS_SIN_DETECCION_MAX = 1`);
   - presenta `>= 2` saltos bruscos entre años consecutivos (`|b - a| > max(3.0, min(a, b))`).
6. **Visualización anual (`imagenes.py` y `scripts/evaluar_territorio.py`):**
   - Genera JPEGs RGB (`data/resultados/territorio/imagenes/<sitio>/<anio>.jpg`) con percentiles `1–99` **compartidos entre todos los años de un mismo sitio** y `gamma = 0.85` para comparación visual fiel en la línea de tiempo.
   - Exporta `evaluacion.json`, `crecimiento.json` (con `area_ha_por_anio`, `revisar`, `esquinas` en WGS84 y `escenas`) y `contornos.geojson`.

#### Reglas para oferta desviable (extensión territorial)

- **Nunca estimar toneladas multiplicando área satelital × densidad inventada.** Sentinel-2 mide superficie (`ha`), no masa ni profundidad.
- Usar las `t/día` del inventario oficial:
  - `Q_org = Q_total × fraccion_organica` (`0,52` nacional solo si no existe medición local, marcando origen).
  - `Q_captable = Q_org × tasa_separacion × tasa_aceptacion - aprovechado_previo` (captación en origen, nunca excavación de residuo mezclado).
- **Regla de referencia humana:** los polígonos de referencia (`osm_landfill_santa_cruz.geojson` o `poligonos_equipo.geojson`) los dibujan exclusivamente personas (ver [territorio-dibujo.md](territorio-dibujo.md)).

---

### Módulo 2 · Visión (`backend/minka/vision/`)

**Propósito:** asistir la clasificación de lotes orgánicos separados en origen a partir de una foto (y peso real de báscula) para detectar contaminantes visibles y proponer candidatos al catálogo `MATERIALES`.

- **Entradas:** imagen RGB del lote, peso húmedo de báscula (`kg`), origen anónimo, fecha ISO 8601.
- **Clases objetivo:** restos vegetales (`verduras`), fruta (`fruta`), tomate (`residuo_tomate`), estructurantes secos (`cascarilla_arroz`, `hojas_secas`, `poda_arbustos`, `aserrin`), y bandera de contaminantes visibles (plástico, vidrio, metal, aceite).
- **Salida obligatoria:** `clases` con `confianza` (`0–1`), lista de candidatos a `material_clave`, alerta de contaminantes y estado `requiere_confirmacion = True` (especialmente si `confianza < 0.80` o hay contaminante). **La persona siempre confirma o corrige clase y peso antes de pasar a Conecta/Mezcla.**
- **Línea base sin IA:** selección manual del material en lista / heurística simple de color sobre el mismo conjunto de fotos propias etiquetadas (`20–30` fotos locales reales).
- **Restricción de licencia:** NO usar `UC-Food-Waste` (sin licencia en GitHub, prohibido por `AGENTS.md`).
- **Estado hoy:** la web promedia CLIP sin ajustar (descripciones de texto) y CLIP ajustado (regresión logística entrenada con 198 fotos de Commons distintas de las de prueba). En 56 fotos de prueba: **70 %** de acierto (95 % entre las 3 sugerencias) frente a **34 %** del histograma de color. Ajustar no mejoró el acierto con tan pocas fotos. El aviso de plástico (probabilidad de no orgánico ≥ 10 %) marcó 8 de 8 plásticos con 5 falsas alarmas en 48 orgánicas. Todavía no lee el peso ni marca vidrio, metal o aceite. Ver `scripts/entrenar_vision.py` y `scripts/evaluar_vision.py`.

---

### Módulo 3 · Conecta (`backend/minka/conecta/__init__.py`) — Implementado

**Propósito:** conectar generadores (55 mercados de Santa Cruz obtenidos de OSM en `data/conecta/mercados_osm.geojson`) con plantas de compostaje reales (`data/conecta/plantas.json`: Jardín Botánico y composteras del Nuevo Abasto, con la capacidad publicada y su fuente; el material para mezclar lo reporta cada planta) usando **Mezcla** para evaluar cuánto puede recibir cada planta hoy sin salir de los rangos de C/N y humedad.

#### Implementación actual en `develop`

- `evaluar_planta`: llama a `mezcla.optimizar` con el lote entrante + stock disponible y capacidad libre de la planta; devuelve kg aceptables, mezcla sugerida y explicación textual de por qué no recibe más.
- `asignar`: ordena plantas por distancia estimada (`Haversine × 1,3` como factor de ruta) y reparte el lote secuencialmente. Compara contra la línea base sin Minka (*enviar todo a la planta más cercana*).
- Registro de entregas (`/api/conecta/entregas` y `/recibir`): registra la entrega en estado `pendiente` y solo suma como desviado al confirmar la recepción (`estado="recibida"`, `kg_recibidos`).

#### Máquina de estados completa (objetivo para piloto)

```mermaid
stateDiagram-v2
  [*] --> oferta
  oferta --> inspeccion : revision_o_vision
  inspeccion --> reserva : operador_reserva_cupo
  inspeccion --> rechazado : contaminacion_o_fuera_de_admision
  reserva --> recepcion : pesaje_en_planta
  reserva --> cancelado : libera_cupo
  recepcion --> en_proceso : receta_aprobada
  recepcion --> rechazado : rechazo_en_balanza
  en_proceso --> entregado : compost_con_destino_confirmado
  en_proceso --> disposicion_residual : lote_descartado
```

- **Reglas críticas de negocio:**
  1. Una `reserva` descuenta cupo temporal (`capacidad_ocupada`), pero **NO cuenta como residuo desviado** hasta pasar por `recepcion` con pesaje real.
  2. Un lote `rechazado` conserva su `motivo` y no se reasigna sin nueva verificación.
  3. **Idempotencia:** reenviar un mismo `evento_id` no puede duplicar kg ni consumir cupo dos veces.
  4. **Complementariedad:** si Mezcla informa déficit de nitrógeno (`cn_max`) o exceso de agua (`humedad_max`), Conecta prioriza ofertas con perfiles complementarios (p. ej. `residuo_tomate`/`pasto` o `cascarilla_arroz`/`poda_arbustos`).
  5. **Privacidad:** `origen_id` codificado/anónimo cuando corresponda; sin datos personales de vecinos.

---

### Módulo 4 · Mezcla (`backend/minka/mezcla.py`) — Implementado

**Propósito.** Calcular cuánto residuo orgánico puede aceptar la planta hoy. La receta fija se evalúa con los rangos generales de formulación (MMAyA, anexo 1, p. 52) o con los que indique el operador.

#### Ecuaciones implementadas (base seca vs base húmeda)

Para cada material $i$ con masa húmeda $x_i$ (kg), fracción de humedad $h_i = \text{humedad\_pct}_i / 100$, fracción de nitrógeno en materia seca $n_i = \text{n\_pct}_i / 100$ y relación $\text{C/N}_i$:

- Materia seca: $D_i = x_i (1 - h_i)$
- Nitrógeno por kg húmedo: $n^{\text{kg}}_i = (1 - h_i) n_i$
- Carbono por kg húmedo: $c^{\text{kg}}_i = n^{\text{kg}}_i \cdot (\text{C/N})_i$
- Agua por kg húmedo: $a^{\text{kg}}_i = h_i$
- Relación C/N total: $\text{C/N} = \frac{\sum c^{\text{kg}}_i x_i}{\sum n^{\text{kg}}_i x_i}$
- Humedad total (%): $H = 100 \cdot \frac{\sum a^{\text{kg}}_i x_i}{\sum x_i}$

#### Programa lineal (`scipy.optimize.linprog`, solver `highs`)

El optimizador maximiza los kg aceptados de materiales marcados `entrante=True`. Penaliza el uso de secos con un coeficiente $c$ que por defecto vale `1e-3` sin margen y `1e-4` con margen (`optimizar` y `optimizar_segura`).

$$\min_{x} \sum_{i \in \text{entrantes}} (-1) x_i + \sum_{j \notin \text{entrantes}} c x_j$$

Sujeto a:
1. $0 \le x_i \le \text{stock}_i$
2. $\sum x_i \le \text{capacidad\_kg}$
3. $\text{cn\_min} \cdot N(x) \le C(x) \le \text{cn\_max} \cdot N(x)$ (por defecto `20–30`, configurable)
4. $\text{humedad\_min} \cdot M(x) \le 100 \cdot W(x) \le \text{humedad\_max} \cdot M(x)$ (por defecto `40–60 %`, configurable)

#### Explicabilidad determinista

En la web, `optimizar_segura` prueba un margen preventivo cuando los rangos tienen amplitud suficiente. Usa la receta con margen si es viable, supera a la receta fija válida y conserva al menos el 80 % de los kg que aceptaría sin margen. En el escenario de `python -m minka.mezcla`, la receta fija acepta 2.000 kg y la web 2.186 kg.

Para la fórmula por cultivo, el equipo define los rangos de arranque y los ajusta con datos de clima y suelo. MMAyA explica el equilibrio de C/N (p. 19), el intervalo de humedad de 35–60 % para el proceso (p. 20) y cómo corregir el exceso de agua (p. 38). Las dosis de compost terminado por uso y cultivo provienen de las pp. 38 y 53.

Los multiplicadores duales (`sol.ineqlin.marginals` y `sol.upper.marginals`) identifican **exactamente qué restricción o stock agotado impide aceptar más kg** (falta carbono, falta nitrógeno, exceso de agua, mezcla seca, capacidad diaria o stock específico).

#### Perfiles de referencia actuales (Cornell Apéndice A, Tabla A.1)

| Clave | Material | %N seco | C/N | Humedad % |
|---|---|---|---|---|
| `verduras` | Verduras de mercado | 2,7 | 19 | 87 |
| `fruta` | Residuos de fruta | 1,4 | 40 | 80 |
| `residuo_tomate` | Residuo de tomate | 4,5 | 11 | 62 |
| `pasto` | Pasto cortado | 3,4 | 17 | 82 |
| `cascarilla_arroz` | Cascarilla de arroz | 0,3 | 121 | 14 |
| `hojas_secas` | Hojas secas | 0,9 | 54 | 38 |
| `poda_arbustos` | Poda de arbustos | 1,0 | 53 | 15 |
| `aserrin` | Aserrín | 0,24 | 442 | 39 |

> **Nota de rigor:** son valores tabulados de Cornell, no mediciones bolivianas (la cascarilla presenta alta variabilidad). Deben marcarse como referencia en UI y reemplazarse por análisis locales en el piloto. Gallinaza y restos cárnicos quedan excluidos del MVP salvo protocolo sanitario verificado.

---

### Módulo 5 · Lab (`backend/minka/lab/`)

**Propósito:** laboratorio virtual de compostaje que reproduce experimentos reales publicados y permite ensayar intervenciones (riego, volteo/aireación, cambio de clima con NASA POWER) antes de operar la pila real.

#### Modelo cinético de referencia (determinista, `scipy.integrate.solve_ivp`)

- Tasa de degradación aeróbica:
  $$r = k \cdot S \cdot f_T(T) \cdot f_H(H) \cdot f_O(O_2) \quad [\text{kg VS/h}]$$
- Balances esquemáticos:
  - $\frac{dS}{dt} = -r$ (sustrato biodegradable `VS`)
  - $\frac{dW}{dt} = W_{\text{añadida}} + W_{\text{metabólica}} - W_{\text{evaporación}} - W_{\text{lixiviado}}$
  - $\frac{dO_2}{dt} = O_{2,\text{aporte}} - O_{2,\text{consumo}} - O_{2,\text{salida}}$
  - $C_{\text{eff}} \frac{dT}{dt} = Q_{\text{biológico}} - Q_{\text{ventilación}} - Q_{\text{conducción/convección}} - Q_{\text{evaporación}}$

#### Reglas estrictas de honestidad científica

1. **Modos explícitos (`mode`):** todo resultado declara si es `"replay"` (reproducción de datos experimentales reales), `"prediction"` (modelo calibrado y validado en lotes independientes) o `"illustrative"` (escenario didáctico sin calibración local). Si faltan parámetros locales, usar `"replay"` o `"illustrative"`, nunca fingir `"prediction"`.
2. **`null` significa desconocido, nunca `0`.**
3. **Calibración y validación:** usar datasets CC BY 4.0 (Rosa et al. 2024; FCFS-NEW 2024) reservando **lotes completos** (*leave-one-batch-out*, nunca particionar filas aleatoriamente de la misma pila). KMSWC (MIT) es referencia para pilas con aireación forzada de 6 capas; no extrapolar sin aviso a pilas abiertas.
4. **Visualización 3D / gráfica:** si no hay datos espaciales por capa, mostrar color global homogéneo (no inventar gradientes ni conteos microbianos ficticios).
5. **Madurez:** nunca certificar madurez ni inocuidad por número fijo de días; exige controles físicos del operador.

---

### Módulo 6 · Doctor (`backend/minka/doctor/`)

**Propósito:** diagnosticar anomalías de la pila a partir de historial, síntomas y mediciones, devolviendo hipótesis con citas exactas a las guías oficiales y preguntas de verificación para el operador.

- **Arquitectura híbrida:**
  1. **Capa determinista previa:** reglas verificables sobre C/N, humedad, temperatura y edad del lote.
  2. **Capa RAG + LLM:** recupera pasajes literales de las guías autorizadas (MMAyA, NC State, EPA, Ontario) y genera salida estructurada con: `hipotesis`, `verificaciones_previas`, `acciones_propuestas`, `citas` (documento + sección), `contraindicaciones`, `confianza` y `requiere_aprobacion: true`.
- **Abstención obligatoria:** si no hay pasaje con evidencia suficiente, el módulo responde explícitamente que no tiene evidencia y pide revisión técnica. **Nunca ejecuta cambios automáticos ni autoriza aplicación agrícola ante sospecha de patógenos.**

| Síntoma | Verificar primero | Intervención a evaluar |
|---|---|---|
| Mal olor a putrefacción | Humedad, O₂, compactación | Aireación/volteo y estructurante compatible |
| Olor a amoníaco | C/N, pH, temperatura | Ajustar balance C/N (agregar carbono); no inferir concentración |
| Baja actividad térmica | Edad, tamaño de pila, humedad, clima | Corregir factor limitante (humedad, aire o tamaño) |
| Sospecha de patógenos | Protocolo sanitario y análisis de laboratorio | Aislar lote; no autorizar uso agrícola |

---

### Módulo 7 · Territorio · Agricultura (`backend/minka/territorio/`)

**Propósito:** identificar zonas agrícolas cercanas a los botaderos o plantas con menor carbono orgánico en suelo (SOC) para estimar demanda potencial de compost y dimensionar capacidad candidata.

- **Fuentes autorizadas:**
  - **SoilGrids (ISRIC, CC BY 4.0):** SOC (`0–5`, `5–15`, `15–30 cm`), pH y textura a `250 m` con cuantiles de incertidumbre (`Q0.05`, `Q0.50`, `Q0.95`). **Regla:** un píxel de `250 m` es orientativo; nunca llamarlo "parcela individual" ni sustituir análisis de laboratorio.
  - **ESA WorldCover (CC BY 4.0):** clase `cropland` a `10 m` como máscara agrícola preliminar.
- **Radio exploratorio:** `20 km` alrededor del sitio/planta (con distancia vial cuando esté disponible).
- **Fórmulas de dimensionamiento:**
  - `Q_demanda = sum(area_ha × dosis_t_ha_anio × tasa_adopcion_supuesta)`
  - `Q_procesable <= min(Q_captable, capacidad_libre, disponibilidad_mezcla, Q_demanda / rendimiento / dias_operativos)`
- **Honestidad de mapa:** las capas muestran **demanda potencial y candidatos preliminares**, nunca compradores confirmados ni permisos de construcción.

---

### Módulo 8 · Impacto (`backend/minka/impacto/`)

**Propósito:** balance de masa transparente y trazable que evita sobreestimaciones y doble conteo.

- **Tres niveles estrictamente separados (nunca sumar entre sí):**
  1. `estimado_kg`: proyección a partir de ofertas o recetas propuestas.
  2. `recibido_kg`: peso real registrado en balanza al ingresar a planta, menos rechazos.
  3. `aprovechado_verificado_kg`: residuos con tratamiento completado y destino final confirmado del compost.
- **Regla de desvío incremental:**
  `desvio_incremental = residuos_con_destino_util_verificado_que_irian_a_botadero - desvio_base_previo`
- **Qué NO se cuenta como desvío:** agua añadida o evaporada, CO₂ liberado, material que ya se aprovechaba antes, rechazos ni compost almacenado sin uso final confirmado.

---

## 4. Catálogo de fuentes y política de licencias

### Fuentes autorizadas (uso activo o planificado)

| Fuente | Módulos | Licencia / acceso | Notas de uso |
|---|---|---|---|
| Inventario Nacional de Botaderos (MMAyA / Helvetas, 2025) | Territorio | Publicación pública | 49 botaderos Santa Cruz, `668,8 t/día`, `147,9 ha` declaradas; cotejar coordenadas |
| Sentinel-2 L2A vía Microsoft Planetary Computer | Territorio | Copernicus abierto | `10 m`, 2018–2026; corregir baseline `>= 04.00` (`-1000`) |
| OpenStreetMap (`landuse=landfill`, mercados) | Territorio, Conecta | ODbL 1.0 | Atribución obligatoria `© OpenStreetMap contributors`; nunca subir contornos de IA a OSM |
| Esri World Imagery (fondo de mapa y digitalización en iD) | Territorio | Permitido para trazado en OSM | Atribución obligatoria `© Esri, Maxar, Earthstar Geographics` |
| Guía de Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA) | Mezcla, Doctor | Publicación pública | Planilla de formulación con C/N 20–30 y humedad 40–60 % (anexo 1, p. 52). Humedad del proceso de 35–60 % (p. 20). |
| Cornell On-Farm Composting Handbook, Apéndice A (Tabla A.1) | Mezcla, Lab | Publicación académica | Perfiles N, C/N y humedad (referencia, no dato local) |
| Swisscontact / EMACRUZ (notas 2026) | Contexto, Negocio | Publicación pública | `>20 t/día` Nuevo Abasto; planta Jardín Botánico `7 t/día`, empezó con `4 t/día` (El Mundo, 19/04/2026) |
| SoilGrids (ISRIC) | Territorio · Agricultura | CC BY 4.0 | SOC/pH/textura `250 m` con incertidumbre |
| ESA WorldCover | Territorio · Agricultura | CC BY 4.0 | Máscara agrícola `10 m` preliminar |
| NASA POWER | Lab | Acceso abierto | Temperatura, lluvia y humedad diarias |
| Mendeley: Rosa et al. (`bbwfrkr97n/1`) y FCFS-NEW (`mszr2gddgj/1`) | Lab | CC BY 4.0 | Calibración y validación por lote completo |
| KMSWC (`Mahim-Sama/kmswc`) | Lab | MIT | Referencia cinética de 6 capas (aireación forzada) |
| Guías técnicas NC State, EPA, Ontario | Doctor | Publicación pública | Corpus RAG con citas |
| INE Bolivia (`ine.gob.bo`) y UMSA (cascarilla de arroz) | Contexto | Publicación pública / académica | Estadísticas de residuos y producción de arroz |

### Fuentes explícitamente PROHIBIDAS (aunque figuren en borradores previos)

| Fuente | Motivo de exclusión (ver `AGENTS.md`) |
|---|---|
| Google Maps / Google Earth (trazado o extracción de polígonos) | Sus términos de servicio prohíben derivar geometrías |
| `CollaborativeRoboticsLab/UC-Food-Waste` (GitHub) | Sin licencia declarada |
| `hafsa-kibria/Compost-Dataset` (GitHub) | Sin licencia declarada |
| `Patiño-Forero` (`dgxxj2pk8s/2`) para uso comercial sin permiso | Pide autorización comercial y corresponde a residuos avícolas, no gastronómicos |
| Imágenes o datos personales de vecinos sin anonimizar | Restricción ética de la convocatoria |
