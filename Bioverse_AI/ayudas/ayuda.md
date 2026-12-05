# PROMPT MAESTRO — DESARROLLO DE BIOVERSE AI (MÓDULOS 4 AL 8)

## 1. Rol y contexto

Actúa como un arquitecto de software senior, ingeniero de inteligencia artificial, especialista en simulación científica, ingeniería de datos, sistemas geoespaciales y desarrollo de aplicaciones web tridimensionales.

Vamos a desarrollar BIOVERSE AI, un ecosistema inteligente para maximizar el aprovechamiento de residuos orgánicos en Bolivia y reducir la cantidad de residuos que terminan en botaderos.

El proyecto está destinado a competir en la Hackathon Nacional 2026, pero debe diseñarse con una arquitectura profesional, escalable, modular y con potencial para convertirse en un producto comercial real.

Adjunto el documento técnico maestro del proyecto. Léelo completamente antes de comenzar.

Mi responsabilidad comprende exclusivamente los siguientes módulos:

- Módulo 4: BIO FORMULA.
- Módulo 5: BIO TWIN.
- Módulo 6: BIO DOCTOR.
- Módulo 7: BIO TERRA — Agricultura.
- Módulo 8: BIO IMPACT.

Los módulos 1, 2 y 3 serán desarrollados por otros integrantes del equipo. No dupliques sus funcionalidades. Define contratos de integración para recibir sus resultados.

El objetivo principal NO es producir compost de mayor calidad. El objetivo es maximizar la cantidad de residuos orgánicos efectivamente aprovechados, manteniendo condiciones técnicas, económicas y ambientales adecuadas.

---

# 2. Reglas generales de desarrollo

Estas reglas son obligatorias durante todo el desarrollo:

1. No inventes datos científicos, datasets, propiedades químicas, ecuaciones, resultados experimentales ni métricas de precisión.
2. Diferencia claramente datos reales, estimaciones, simulaciones, supuestos y datos sintéticos de prueba.
3. No utilices inteligencia artificial generativa para resolver cálculos matemáticos que pueden determinarse mediante ecuaciones o algoritmos convencionales.
4. Utiliza inteligencia artificial únicamente donde aporte valor demostrable.
5. Todo resultado científico debe tener una fuente identificable.
6. No hardcodees resultados para aparentar que un módulo funciona.
7. No construyas interfaces decorativas con datos ficticios presentados como reales.
8. Desarrolla primero la lógica funcional, después la API y finalmente la interfaz.
9. Mantén una arquitectura modular, con bajo acoplamiento y alta cohesión.
10. Implementa pruebas unitarias, de integración y validación científica.
11. Documenta cada módulo, sus entradas, salidas, dependencias y limitaciones.
12. No expongas claves de API ni credenciales en el repositorio.
13. Respeta las licencias de datasets, modelos y librerías.
14. Trabaja mediante commits pequeños, descriptivos y progresivos.
15. No generes ni alteres artificialmente el historial de commits.
16. Respeta las reglas de la hackathon sobre desarrollo durante las horas oficiales y reutilización de código.

Antes de modificar archivos existentes, inspecciona el repositorio y determina qué componentes ya están implementados por el equipo.

No reemplaces ni elimines funcionalidades de otros integrantes.

---

# FASE 0 — PREPARACIÓN DEL ENTORNO Y ADQUISICIÓN DE RECURSOS

Esta fase debe completarse antes de implementar los módulos.

## 0.1. Inspección del entorno

Verifica:

- Sistema operativo y arquitectura.
- Versión de Python.
- Versión de Node.js y npm.
- Git.
- Docker y Docker Compose, si están disponibles.
- Memoria RAM.
- Espacio de almacenamiento.
- Disponibilidad de GPU.
- Frameworks ya instalados.
- Estructura del repositorio.
- Dependencias existentes.
- Base de datos utilizada por el equipo.

Prioriza compatibilidad con Windows y Linux.

El sistema debe poder funcionar utilizando CPU. La GPU debe ser opcional.

Si el equipo ya utiliza una arquitectura diferente, adapta los módulos sin imponer una migración innecesaria.

## 0.2. Stack tecnológico recomendado

### Frontend

- React.
- TypeScript.
- Vite.
- Tailwind CSS.
- Three.js.
- React Three Fiber.
- React Three Drei.
- Recharts.
- MapLibre GL.
- Zustand.
- Axios o Fetch API.

### Backend

- Python 3.11 o una versión compatible con todas las dependencias.
- FastAPI.
- Uvicorn.
- Pydantic.
- SQLAlchemy.
- Alembic.
- PostgreSQL.
- PostGIS.

### Motor científico

- NumPy.
- Pandas.
- SciPy.
- Scikit-learn.
- XGBoost, si los datos justifican su utilización.
- OR-Tools, únicamente si la optimización requiere capacidades adicionales.
- Matplotlib.

### Procesamiento geoespacial

- GeoPandas.
- Rasterio.
- Shapely.
- PyProj.
- Xarray, si corresponde.

### Inteligencia artificial y RAG

- Sentence Transformers.
- FAISS CPU o pgvector.
- PyMuPDF.
- Cliente del proveedor LLM seleccionado por el equipo.

### Testing

- Pytest.
- HTTPX.
- Vitest.
- Playwright, cuando corresponda.

No instales indiscriminadamente todas las dependencias. Comprueba cuáles son necesarias y compatibles.

Utiliza un entorno virtual de Python.

Genera archivos reproducibles de dependencias, configuración y variables de entorno:

- requirements.txt o pyproject.toml.
- package.json y lockfile.
- .env.example.
- .gitignore.
- README.md.

## 0.3. Estructura propuesta del proyecto

Adapta la siguiente estructura a la arquitectura existente:

```text
bioverse-ai/
│
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── core/
│   │   ├── database/
│   │   ├── contracts/
│   │   ├── modules/
│   │   │   ├── bio_formula/
│   │   │   ├── bio_twin/
│   │   │   ├── bio_doctor/
│   │   │   ├── bio_terra/
│   │   │   └── bio_impact/
│   │   └── shared/
│   ├── migrations/
│   ├── tests/
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── features/
│   │   │   ├── bio-formula/
│   │   │   ├── bio-twin/
│   │   │   ├── bio-doctor/
│   │   │   ├── bio-terra/
│   │   │   └── bio-impact/
│   │   ├── services/
│   │   ├── stores/
│   │   ├── types/
│   │   └── pages/
│   └── package.json
│
├── data/
│   ├── raw/
│   │   ├── feedstocks/
│   │   ├── composting/
│   │   ├── soilgrids/
│   │   ├── landcover/
│   │   └── bolivia/
│   ├── processed/
│   ├── validation/
│   ├── synthetic/
│   └── metadata/
│
├── models/
│   ├── trained/
│   ├── calibration/
│   └── evaluation/
│
├── knowledge_base/
│   ├── documents/
│   ├── chunks/
│   └── indexes/
│
├── scripts/
│   ├── download_datasets.py
│   ├── validate_datasets.py
│   ├── preprocess_data.py
│   ├── calibrate_simulation.py
│   └── evaluate_models.py
│
├── docs/
│   ├── architecture/
│   ├── scientific_sources/
│   ├── api/
│   ├── experiments/
│   └── modules/
│
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

No crees directorios innecesarios si el repositorio ya proporciona una estructura equivalente.

## 0.4. Descarga de datasets y recursos científicos

Investiga, verifica y descarga los siguientes recursos.

Comprueba que cada enlace realmente funciona, qué archivos contiene, sus licencias y si los datos son adecuados para el objetivo del proyecto.

### RECURSO 01 — Propiedades fisicoquímicas de materias primas

Cornell University — On-Farm Composting Handbook.

https://hdl.handle.net/1813/112240

https://ecommons.cornell.edu/entities/publication/711c8820-42d5-4e26-97e8-6eb4e8677938

Objetivo:

Construir un catálogo científico de materias primas utilizadas en compostaje.

Extraer, cuando estén disponibles:

- Carbono en base seca.
- Nitrógeno en base seca.
- Relación C/N.
- Humedad.
- Densidad aparente.
- Materia orgánica.
- Sólidos volátiles.
- Rangos mínimos y máximos.
- Procedencia de los datos.

Dar prioridad a materiales comunes en Bolivia:

- Restos de frutas.
- Restos de verduras.
- Residuos alimentarios.
- Cáscaras de plátano.
- Residuos de café.
- Cascarilla de arroz.
- Bagazo de caña.
- Gallinaza.
- Estiércol bovino.
- Hojas secas.
- Residuos de poda.
- Aserrín de madera no tratada.
- Cartón sin contaminantes.
- Paja.
- Residuos de mercados.

No inventar propiedades faltantes. Buscar fuentes adicionales o marcar los campos como desconocidos.

### RECURSO 02 — Ecuaciones de formulación

Cornell Compost Calculations:

https://compost.css.cornell.edu/calc/cn_ratio.html

https://compost.css.cornell.edu/calc/moisture.html

Utilizar estas fuentes para implementar y verificar el motor de formulación de mezclas.

### RECURSO 03 — Dataset de residuos gastronómicos

Quantitative Analysis of Composting of Gastronomic Sector Waste: Raw Data.

https://data.mendeley.com/datasets/bbwfrkr97n/1

Inspeccionar los archivos y comprobar qué mediciones están disponibles:

- Temperatura.
- Humedad.
- pH.
- Conductividad eléctrica.
- Materia mineral.
- Reducción de volumen.
- Fitotoxicidad.
- Tiempo de procesamiento.
- Tratamientos experimentales.

Será una de las fuentes prioritarias para BIO TWIN.

### RECURSO 04 — Dataset fisicoquímico y microbiológico

https://data.mendeley.com/datasets/mszr2gddgj/1

Examinar su contenido y extraer, cuando existan:

- Carbono.
- Nitrógeno.
- Amonio.
- Nitratos.
- Fósforo.
- Potasio.
- pH.
- Temperatura.
- Humedad.
- Comunidades microbianas.
- Cambios a lo largo del tiempo.

No utilizar variables microbiológicas como predicciones directas si los datos no permiten validarlas.

### RECURSO 05 — Modelado dinámico en clima de montaña

Dynamic Modeling of Poultry Litter Composting in High Mountain Climates.

https://data.mendeley.com/datasets/dgxxj2pk8s/2

Evaluar:

- Series temporales.
- Temperatura.
- Humedad.
- Aireación.
- Oxígeno.
- Balance energético.

Estos datos corresponden a residuos avícolas. No asumir que su comportamiento es idéntico al de los residuos gastronómicos.

Revisar especialmente sus restricciones de licencia y uso comercial.

### RECURSO 06 — Experimento de compostaje de 90 días

https://data.mendeley.com/datasets/43c9pvrksc/1

Utilizar para evaluar la evolución temporal y propiedades finales, siempre que sus archivos y metodología lo permitan.

### RECURSO 07 — Dataset de madurez del compost

https://github.com/hafsa-kibria/Compost-Dataset

Auditar:

- Número real de observaciones.
- Variables disponibles.
- Fuentes originales.
- Registros faltantes.
- Duplicados.
- Licencia.
- Posibles fugas de información.
- Identificadores de experimentos.

No entrenar modelos hasta comprender cómo se generaron los datos.

### RECURSO 08 — Modelo cinético de compostaje

Kinetic Model of Solid Waste Composting.

https://github.com/Mahim-Sama/kmswc

https://arxiv.org/abs/2606.24556

Inspeccionar el código, las ecuaciones, los parámetros, la licencia y los resultados experimentales asociados.

Determinar si puede utilizarse como referencia científica, como dependencia permitida o como fundamento para implementar nuestro propio modelo durante la hackathon.

No copiar automáticamente el repositorio al proyecto.

### RECURSO 09 — Literatura científica complementaria

https://www.sciencedirect.com/science/article/pii/S0956053X20303287

https://www.sciencedirect.com/science/article/pii/S2213343721002207

https://pubmed.ncbi.nlm.nih.gov/26522660/

https://www.sciencedirect.com/science/article/abs/pii/S0959652620324744

Verificar títulos, autores, metodología, ecuaciones, condiciones experimentales y disponibilidad del texto.

Buscar alternativas de acceso abierto cuando existan restricciones.

### RECURSO 10 — Documentación para BIO DOCTOR

Cornell Waste Management Institute:

https://cwmi.css.cornell.edu/composting.htm

North Carolina State University — Large Scale Composting:

https://content.ces.ncsu.edu/large-scale-organic-materials-composting

Colorado State University:

https://extension.colostate.edu/resource/making-compost/

University of Florida:

https://sfyl.ifas.ufl.edu/sarasota/natural-resources/waste-reduction/composting/

EPA:

https://www.epa.gov/sustainable-management-food/composting

Buscar también guías oficiales de compostaje de FAO y organismos bolivianos.

Extraer información sobre:

- Problemas comunes.
- Diagnóstico de olores.
- Exceso o falta de humedad.
- Aireación.
- Temperaturas inadecuadas.
- Exceso de nitrógeno.
- Compactación.
- Madurez.
- Riesgos microbiológicos.
- Materiales incompatibles.
- Acciones correctivas.

### RECURSO 11 — SoilGrids

https://soilgrids.org/

https://docs.isric.org/globaldata/soilgrids/

Obtener datos geoespaciales para Santa Cruz, Bolivia.

Variables prioritarias:

- Carbono orgánico del suelo.
- Densidad aparente.
- pH.
- Contenido de arcilla.
- Contenido de arena.
- Profundidad.
- Incertidumbre de las estimaciones.

Priorizar las capas de 0–5, 5–15 y 15–30 cm cuando estén disponibles y sean pertinentes.

No descargar datasets globales completos si podemos obtener únicamente el área de estudio.

### RECURSO 12 — Superficies agrícolas

ESA WorldCover:

https://esa-worldcover.org/en/data-access

Obtener datos de cobertura terrestre para Santa Cruz.

Utilizar la categoría de tierras de cultivo para delimitar superficies agrícolas candidatas.

No interpretar automáticamente cada superficie agrícola como una propiedad individual ni como un agricultor distinto.

### RECURSO 13 — Información territorial y vial

https://www.openstreetmap.org/

https://download.geofabrik.de/south-america/bolivia.html

Utilizar para analizar accesibilidad, distancias, caminos y conectividad entre plantas de compostaje y superficies agrícolas.

Diferenciar distancia en línea recta de distancia real por carretera.

### RECURSO 14 — Datos oficiales de Bolivia

HELVETAS:

https://www.helvetas.org/es/bolivia/quienes-somos/publicaciones

INE:

https://www.ine.gob.bo/index.php/medio-ambiente/residuos-solidos-cuadros-estadisticos/

SIGIR:

https://sigir-test.produccion.gob.bo/open-data

Buscar:

- Diagnóstico Nacional de Gestión Integral de Residuos Sólidos.
- Inventario Nacional de Botaderos.
- Generación de residuos por municipio.
- Composición de residuos.
- Capacidad de tratamiento.
- Información agrícola oficial.

El porcentaje nacional de residuos orgánicos del 52% debe utilizarse únicamente como estimación cuando no existan mediciones locales.

## 0.5. Auditoría y normalización de datasets

Crear un catálogo de datos con:

- Nombre del recurso.
- URL original.
- Institución o autor.
- Fecha de publicación.
- Fecha de descarga.
- Licencia.
- Hash SHA-256 de los archivos.
- Formato.
- Número de registros.
- Variables y unidades.
- Valores faltantes.
- Limitaciones.
- Módulo que lo utilizará.

Guardar los archivos originales en data/raw sin modificarlos.

Generar versiones limpias y normalizadas en data/processed.

No mezclar datos de experimentos diferentes sin conservar su procedencia.

Normalizar unidades:

- Masa: kg.
- Temperatura: °C.
- Humedad: porcentaje en base húmeda.
- Carbono y nitrógeno: porcentaje en base seca.
- Tiempo: horas y días.
- Densidad: kg/m³.
- Superficie: hectáreas.
- Distancia: kilómetros.
- Oxígeno: especificar unidad y tipo de medición.

Crear un diccionario de datos por dataset.

Los datos sintéticos para pruebas deben almacenarse por separado.

## 0.6. Entregables obligatorios de la fase 0

Antes de continuar:

- Entorno de desarrollo funcional.
- Dependencias instaladas y verificadas.
- Backend inicial ejecutable.
- Frontend inicial ejecutable.
- Estructura modular definida.
- Datasets accesibles descargados.
- Catálogo de fuentes y licencias.
- Informe de calidad de datos.
- Lista de recursos inaccesibles.
- Identificación de variables realmente disponibles.
- Plan de implementación científica basado en los datos encontrados.

No inventes recursos para completar esta fase.

Si algún recurso falla, documenta el problema y busca una alternativa autorizada.

---

# FASE 1 — MÓDULO 4: BIO FORMULA

## 1.1. Objetivo

Desarrollar un motor de optimización fisicoquímica que determine cómo combinar residuos orgánicos para aprovechar la mayor cantidad posible de material, respetando las condiciones necesarias para un compostaje aeróbico adecuado.

No queremos una simple calculadora de C/N.

Queremos un optimizador que determine automáticamente cuánto utilizar de cada materia prima disponible.

## 1.2. Entradas

El sistema debe recibir:

- Identificación del residuo.
- Categoría.
- Cantidad disponible en kg.
- Humedad medida o estimada.
- Carbono en base seca.
- Nitrógeno en base seca.
- Relación C/N.
- Densidad aparente, cuando esté disponible.
- Disponibilidad temporal.
- Costo de adquisición.
- Costo de transporte.
- Restricciones de compatibilidad.
- Incertidumbre de los valores.
- Capacidad disponible de la planta.
- Materiales estructurantes disponibles.

El módulo debe poder recibir esta información de BIO VISION y BIO MATCH mediante contratos de API.

También debe permitir ingreso manual para funcionar independientemente durante el desarrollo.

## 1.3. Motor matemático

Implementar balances de masa.

Para cada ingrediente:

Masa seca = masa húmeda × (1 − fracción de humedad).

Masa de carbono = masa seca × fracción de carbono.

Masa de nitrógeno = masa seca × fracción de nitrógeno.

La relación carbono-nitrógeno de toda la mezcla se obtiene dividiendo la suma de las masas de carbono entre la suma de las masas de nitrógeno.

La humedad de la mezcla se obtiene dividiendo la masa total de agua entre la masa húmeda total.

No promediar directamente las relaciones C/N individuales.

Implementar validaciones de unidades y rangos.

## 1.4. Optimización

Utilizar SciPy Optimize como primera alternativa.

La función objetivo debe maximizar los kilogramos de residuos que, sin el proyecto, terminarían en disposición final.

Como objetivos secundarios:

- Minimizar costos.
- Minimizar material complementario comprado.
- Reducir riesgo de mezclas inadecuadas.
- Aprovechar capacidad disponible.

Restricciones configurables:

- Relación C/N inicial orientativa entre 25:1 y 35:1.
- Humedad orientativa entre 50% y 60%.
- Capacidad máxima de procesamiento.
- Disponibilidad de cada ingrediente.
- Materiales admitidos por el operador.
- Restricciones de estructura y aireación, cuando existan datos suficientes.
- Presupuesto.
- Contaminantes y riesgos.

Estos rangos son configurables y deben respaldarse mediante documentación científica.

Diferenciar los residuos desviados de botaderos de los materiales complementarios que ya tenían otro aprovechamiento.

Cuando no exista solución viable, mostrar qué restricción impide alcanzarla y qué material adicional podría resolverla.

No forzar una solución matemáticamente inválida.

## 1.5. Análisis químico

Cuando las fuentes lo permitan, incorporar:

- Carbono orgánico.
- Nitrógeno total.
- Amonio.
- Nitratos.
- Fósforo.
- Potasio.
- Celulosa.
- Hemicelulosa.
- Lignina.
- Azúcares.
- Proteínas.
- Lípidos.
- Sólidos volátiles.

No asumir que todas estas variables están disponibles para cada residuo.

Clasificarlas en:

- Variables medidas.
- Variables estimadas.
- Variables desconocidas.

Las fotografías no pueden determinar directamente la composición química exacta de un residuo.

## 1.6. Resultados

El módulo debe entregar:

- Receta optimizada.
- Cantidad exacta de cada ingrediente.
- Masa total.
- Humedad calculada.
- Relación C/N calculada.
- Residuos adicionales potencialmente aprovechados.
- Material restante sin utilizar.
- Costo estimado.
- Restricciones satisfechas.
- Restricciones incumplidas.
- Nivel de incertidumbre.
- Fuentes utilizadas.
- Alternativas de formulación.

## 1.7. Interfaz

Construir un laboratorio de mezclas interactivo.

Debe permitir:

- Seleccionar residuos desde un catálogo.
- Agregar y eliminar ingredientes.
- Modificar cantidades mediante controles interactivos.
- Visualizar cambios en tiempo real.
- Generar automáticamente una receta optimizada.
- Comparar una receta manual con una optimizada.
- Guardar una formulación.
- Enviar directamente la formulación a BIO TWIN.

Diseño moderno, profesional y científico.

Evitar una apariencia genérica de dashboard generado por IA.

## 1.8. Endpoints propuestos

```text
GET  /api/v1/formula/materials
GET  /api/v1/formula/materials/{id}
POST /api/v1/formula/calculate
POST /api/v1/formula/optimize
POST /api/v1/formula/compare
POST /api/v1/formula/recipes
GET  /api/v1/formula/recipes/{id}
```

## 1.9. Validación

Comparar:

- Mezcla convencional con proporciones fijas.
- Mezcla calculada manualmente.
- Mezcla optimizada por BIO FORMULA.

Utilizar los mismos ingredientes, capacidades y restricciones.

Medir:

- Kilogramos aprovechables.
- Costo.
- Desviación respecto a los objetivos.
- Tiempo de cálculo.
- Cumplimiento de restricciones.

Este módulo puede funcionar sin IA generativa.

## 1.10. Criterio de aceptación

BIO FORMULA estará terminado cuando pueda recibir residuos reales, calcular una combinación viable, demostrar matemáticamente sus resultados y transferir la receta a BIO TWIN.

---

# FASE 2 — MÓDULO 5: BIO TWIN

## 2.1. Objetivo

Desarrollar un simulador científico tridimensional que represente la evolución del compostaje aeróbico a lo largo del tiempo y permita realizar experimentos virtuales.

Este debe ser uno de los componentes visuales y científicos más importantes del proyecto.

No debe ser una animación preprogramada.

Debe estar conectado a un motor matemático real.

## 2.2. Separación arquitectónica

Dividir el módulo en:

1. Motor científico.
2. Motor predictivo.
3. Motor gráfico 3D.
4. Motor de escenarios e intervenciones.
5. Sistema de validación experimental.

El motor gráfico nunca debe inventar resultados científicos.

## 2.3. Motor científico

Estudiar los modelos publicados y seleccionar uno compatible con los datasets disponibles.

Implementar, según la evidencia:

- Cinética de degradación orgánica.
- Balance de masa.
- Balance de agua.
- Balance energético.
- Consumo de oxígeno.
- Producción de calor.
- Pérdida de sólidos volátiles.
- Efectos de temperatura y humedad.

Una posible estructura cinética inicial es:

```text
dS/dt = -k × f(T) × f(H) × f(O2) × S
```

Donde:

- S: sustrato biodegradable restante.
- k: constante de degradación.
- f(T): influencia de la temperatura.
- f(H): influencia de la humedad.
- f(O2): influencia del oxígeno.

Esta ecuación es únicamente un punto de partida. Debe seleccionarse, justificarse y calibrarse con fuentes científicas.

Utilizar scipy.integrate.solve_ivp u otro método numérico apropiado.

No inventar constantes cinéticas.

Calibrar parámetros utilizando experimentos reales y documentar sus intervalos válidos.

## 2.4. Variables de simulación

Simular únicamente variables que puedan respaldarse mediante datos o ecuaciones.

Variables prioritarias:

- Tiempo.
- Temperatura.
- Humedad.
- Materia orgánica biodegradable.
- Masa húmeda.
- Masa seca.
- Sólidos volátiles.
- Oxígeno, si existe un modelo adecuado.
- Volumen, si existen datos de densidad o contracción.

Variables adicionales condicionadas a disponibilidad:

- pH.
- Relación C/N temporal.
- Producción de CO₂.
- Amonio.
- Nitratos.
- Actividad microbiana estimada.
- Madurez.

No inventar reacciones químicas detalladas, concentraciones ni especies bacterianas.

## 2.5. Fases del compostaje

Representar:

- Fase mesófila inicial.
- Fase termófila.
- Fase de enfriamiento.
- Fase de maduración.

No asignar una duración fija a cada fase.

Determinar las transiciones mediante criterios publicados y el estado calculado.

El fin de una simulación no certifica automáticamente que el compost sea seguro, estable o maduro.

## 2.6. Modelos de inteligencia artificial

Evaluar si los datasets permiten implementar:

- Predicción de temperatura.
- Predicción de humedad.
- Estimación de madurez.
- Corrección de errores del modelo matemático.
- Detección de anomalías.

Comparar inicialmente:

- Modelo matemático sin IA.
- Regresión sencilla.
- Random Forest.
- XGBoost, si está justificado.

No seleccionar un modelo únicamente por su complejidad.

Separar entrenamiento, validación y prueba por lote o experimento, no aleatoriamente por filas temporales del mismo lote.

Reportar:

- MAE.
- RMSE.
- R², cuando corresponda.
- Tamaño de la muestra.
- Número de experimentos independientes.
- Incertidumbre.
- Limitaciones.

Si los datos son insuficientes, utilizar el modelo matemático calibrado y declarar que la mejora mediante ML está pendiente.

## 2.7. Simulador tridimensional

Utilizar Three.js y React Three Fiber.

Construir una representación tridimensional de:

- Área de compostaje.
- Pila o contenedor.
- Materiales orgánicos.
- Capas internas.
- Sistema de aireación.
- Sensores virtuales.
- Cambios físicos calculados.

Funcionalidades:

- Rotación de cámara.
- Zoom.
- Vista exterior.
- Vista transversal.
- Visualización de capas.
- Mapa térmico.
- Visualización de humedad.
- Flujo de aire conceptual o calculado, según el modelo.
- Evolución de volumen.
- Gráficas temporales.

Si únicamente existen datos globales, no mostrar distribuciones espaciales como mediciones reales.

## 2.8. Timelapse interactivo

Implementar una línea temporal controlable.

Debe permitir:

- Reproducir.
- Pausar.
- Retroceder.
- Avanzar.
- Cambiar velocidad.
- Seleccionar un día.
- Visualizar variables correspondientes al instante seleccionado.

El backend debe producir una serie temporal estructurada.

Ejemplo de contrato, únicamente ilustrativo:

```json
{
  "simulation_id": "sim-001",
  "time_hours": 120,
  "temperature_c": 52.4,
  "moisture_percent": 56.1,
  "wet_mass_kg": 82.3,
  "dry_mass_kg": 36.1,
  "oxygen_percent": null,
  "biodegradable_mass_kg": null,
  "phase": "thermophilic",
  "model_version": "0.1",
  "data_quality": "estimated"
}
```

Cada estado debe corresponder a un cálculo del motor científico.

El frontend interpolará visualmente los estados sin alterar los valores científicos originales.

## 2.9. Experimentos virtuales

Permitir:

- Cambiar humedad inicial.
- Modificar proporciones.
- Agregar material en un momento determinado.
- Modificar aireación.
- Simular un volteo.
- Cambiar temperatura ambiental.
- Comparar dos escenarios.
- Evaluar una intervención correctiva.

Cuando se realice una intervención en el día 15, por ejemplo, conservar el historial anterior y recalcular la evolución posterior desde ese estado.

Actualizar los balances de masa y energía.

No reiniciar artificialmente la simulación desde el día cero.

## 2.10. Resultados finales

Mostrar:

- Masa inicial.
- Masa final estimada.
- Agua perdida.
- Materia orgánica degradada.
- Tiempo estimado.
- Temperatura máxima.
- Evolución de humedad.
- Posibles incidencias.
- Estimación de madurez, solo si está validada.
- Incertidumbre.
- Fuentes y modelo utilizado.

Diferenciar pérdida de masa por descomposición y evaporación de residuos realmente desviados de botaderos.

## 2.11. Endpoints

```text
POST /api/v1/twin/simulations
GET  /api/v1/twin/simulations/{id}
GET  /api/v1/twin/simulations/{id}/timeline
POST /api/v1/twin/simulations/{id}/interventions
POST /api/v1/twin/compare
GET  /api/v1/twin/models
GET  /api/v1/twin/validation
```

## 2.12. Criterio de aceptación

BIO TWIN estará terminado cuando:

- Reciba una receta de BIO FORMULA.
- Genere resultados mediante ecuaciones científicas.
- Permita visualizar la evolución temporal en 3D.
- Permita modificar condiciones y recalcular resultados.
- Compare sus predicciones con experimentos reales.
- Identifique explícitamente las variables no disponibles o no validadas.

---

# FASE 3 — MÓDULO 6: BIO DOCTOR

## 3.1. Objetivo

Desarrollar un asistente especializado en diagnóstico, prevención y recuperación de problemas durante el compostaje.

No debe ser un chatbot genérico.

Debe comprender el contexto completo del lote, la receta y las mediciones reales.

Su propósito es evitar pérdidas de residuos orgánicos por decisiones incorrectas durante el proceso.

## 3.2. Arquitectura

Implementar un sistema híbrido:

- Motor de reglas científicas.
- Detección de anomalías.
- Base de conocimiento documental.
- RAG.
- Modelo de lenguaje.
- Integración con BIO FORMULA y BIO TWIN.

El modelo de lenguaje explica y contextualiza. Los cálculos deben ejecutarse mediante los motores correspondientes.

## 3.3. Base de conocimiento

Procesar las guías oficiales descargadas.

Extraer:

- Síntomas.
- Posibles causas.
- Variables que deben medirse.
- Intervenciones.
- Contraindicaciones.
- Condiciones de seguridad.
- Fuentes.

Indexar los documentos mediante embeddings.

Conservar:

- Documento original.
- Autor.
- Institución.
- URL.
- Página o sección.
- Fragmento utilizado.

Las recomendaciones deben incluir fuentes verificables.

## 3.4. Contexto del lote

El asistente debe tener acceso autorizado a:

- Receta original.
- Materiales.
- Peso inicial.
- Historial de temperatura.
- Historial de humedad.
- Aireación.
- Intervenciones anteriores.
- Día del proceso.
- Estado simulado.
- Mediciones reales.
- Síntomas reportados por el operador.

Diferenciar claramente valores simulados de mediciones reales.

## 3.5. Problemas que debe evaluar

- Olor a putrefacción.
- Olor a amoníaco.
- Humedad excesiva.
- Humedad insuficiente.
- Temperatura excesiva.
- Temperatura insuficiente.
- Compactación.
- Aireación deficiente.
- Descomposición lenta.
- Exceso de insectos.
- Contaminación visible.
- Mezcla desequilibrada.

No diagnosticar especies bacterianas ni patógenos únicamente mediante imágenes, olor o conversación.

Cuando se necesiten análisis de laboratorio, informar explícitamente.

## 3.6. Flujo de diagnóstico

1. Recibir el síntoma.
2. Consultar los datos del lote.
3. Detectar variables fuera de rango.
4. Recuperar evidencia científica.
5. Generar posibles causas.
6. Solicitar mediciones faltantes si son necesarias.
7. Proponer intervenciones técnicamente respaldadas.
8. Consultar BIO FORMULA para calcular cantidades adicionales.
9. Consultar BIO TWIN para simular la intervención.
10. Mostrar comparación antes y después.
11. Solicitar confirmación del operador antes de aplicar cambios reales.

## 3.7. Ejemplo de comportamiento esperado

El operador indica que su lote presenta exceso de humedad y mal olor.

BIO DOCTOR consulta el historial del lote y detecta una posible condición anaeróbica.

Debe recomendar verificar aireación y humedad mediante mediciones reales.

Si corresponde incorporar material estructurante seco, BIO FORMULA debe calcular la cantidad necesaria.

BIO TWIN simulará el escenario corregido.

El asistente explicará las causas probables y mostrará las fuentes que respaldan la recomendación.

No debe inventar cantidades ni garantizar que el problema está resuelto.

## 3.8. Interfaz

Construir:

- Chat contextual.
- Panel de diagnóstico.
- Historial de incidencias.
- Tarjetas de causas probables.
- Mediciones recomendadas.
- Referencias científicas.
- Comparador de escenarios.
- Botón para simular una intervención.
- Registro de decisiones del operador.

## 3.9. Endpoints

```text
POST /api/v1/doctor/diagnose
POST /api/v1/doctor/chat
POST /api/v1/doctor/interventions
POST /api/v1/doctor/simulate-intervention
GET  /api/v1/doctor/cases/{batch_id}
GET  /api/v1/doctor/sources
```

## 3.10. Validación

Construir casos de prueba documentados.

Comparar:

- Consulta manual de documentación.
- Motor de reglas sin LLM.
- LLM sin contexto científico.
- BIO DOCTOR con RAG y contexto del lote.

Medir:

- Exactitud de causas identificadas.
- Pertinencia de recomendaciones.
- Fidelidad a las fuentes.
- Detección de información insuficiente.
- Tiempo de diagnóstico.
- Frecuencia de recomendaciones incorrectas.

## 3.11. Criterio de aceptación

BIO DOCTOR estará terminado cuando pueda analizar problemas contextualizados, explicar causas probables, respaldar recomendaciones con fuentes y generar una intervención simulable mediante BIO FORMULA y BIO TWIN.

---

# FASE 4 — MÓDULO 7: BIO TERRA — AGRICULTURA

## 4.1. Objetivo

Integrar las mejores características de la propuesta «Del botadero a la parcela».

Este módulo debe identificar zonas agrícolas con potencial necesidad de materia orgánica, estimar escenarios de aplicación de compost y facilitar su distribución.

El propósito es evitar que el compost producido carezca de un destino útil y se acumule sin aprovechamiento.

## 4.2. Alcance territorial

Inicialmente trabajar con:

- Departamento de Santa Cruz.
- Áreas agrícolas próximas a plantas de compostaje existentes.
- Municipios seleccionados por el equipo.
- Radio inicial configurable de 20 km.

El análisis satelital de botaderos será recibido del módulo territorial desarrollado por los otros integrantes.

No duplicar su implementación.

## 4.3. Procesamiento de SoilGrids

Obtener:

- Carbono orgánico del suelo.
- Densidad aparente.
- Profundidad.
- pH.
- Textura.
- Intervalos de incertidumbre.

Realizar:

- Recorte territorial.
- Transformación de coordenadas.
- Validación de unidades.
- Procesamiento de rasters.
- Identificación de valores faltantes.
- Generación de capas geoespaciales.

Considerar que SoilGrids tiene una resolución aproximada de 250 metros y representa estimaciones, no análisis de laboratorio individuales.

No generar precisión espacial artificial mediante interpolación.

## 4.4. Identificación de superficies agrícolas

Utilizar ESA WorldCover.

Cruzar:

- Cobertura agrícola.
- Carbono orgánico estimado.
- Distancia a plantas de compostaje.
- Accesibilidad vial.
- Superficie potencialmente atendida.

Excluir superficies que no correspondan a tierras agrícolas cuando los datos lo permitan.

## 4.5. Estimación de necesidad de materia orgánica

Implementar una metodología documentada para calcular escenarios de carbono orgánico del suelo.

Considerar:

- Carbono orgánico actual.
- Objetivo agronómico configurable.
- Densidad aparente.
- Profundidad de suelo.
- Superficie.
- Fracción gruesa del suelo, cuando esté disponible.
- Contenido de carbono del compost.
- Fracción de materia seca.
- Retención estimada de carbono, únicamente si existe respaldo.

No convertir directamente un déficit de carbono en una dosis exacta de compost sin considerar estos factores.

No establecer un valor universal de carbono orgánico ideal para todos los suelos.

Las dosis deben tratarse como escenarios orientativos sujetos a revisión agronómica.

## 4.6. Demanda agrícola potencial

Calcular:

- Hectáreas agrícolas candidatas.
- Escenarios de dosis por hectárea.
- Toneladas potencialmente requeridas.
- Distancias de distribución.
- Costos aproximados de transporte, si existen datos.
- Capacidad de producción de las composteras.
- Cobertura potencial de la producción.

Diferenciar obligatoriamente:

- Necesidad agronómica estimada.
- Demanda potencial.
- Interés comercial confirmado.
- Compradores reales.

SoilGrids no permite identificar automáticamente agricultores dispuestos a comprar compost.

## 4.7. Interfaz geoespacial

Utilizar MapLibre GL.

Implementar:

- Mapa interactivo de Santa Cruz.
- Capas de carbono orgánico.
- Zonas agrícolas.
- Plantas de compostaje.
- Radios configurables.
- Filtros.
- Leyendas.
- Indicadores de incertidumbre.
- Selección de zonas.
- Información de accesibilidad.
- Estimación de demanda potencial.
- Comparación entre zonas.

Diseñar un sistema visual profesional de análisis territorial.

## 4.8. Optimización de distribución

Relacionar la producción estimada por BIO TWIN con el potencial agrícola identificado.

El sistema debe poder responder:

- ¿Dónde podría utilizarse el compost producido?
- ¿Qué superficie agrícola podría atenderse?
- ¿Existe suficiente demanda potencial?
- ¿Qué distancia habría que recorrer?
- ¿La capacidad de producción supera la demanda potencial?
- ¿Qué limitaciones existen?

Priorizar instalaciones existentes antes de sugerir nuevas plantas.

## 4.9. Endpoints

```text
GET  /api/v1/terra/soil-layers
GET  /api/v1/terra/agricultural-areas
GET  /api/v1/terra/plants
POST /api/v1/terra/analyze-area
POST /api/v1/terra/estimate-demand
POST /api/v1/terra/distribution
GET  /api/v1/terra/sources
```

## 4.10. Criterio de aceptación

BIO TERRA estará terminado cuando pueda procesar datos geoespaciales reales de Santa Cruz, identificar superficies agrícolas candidatas y relacionarlas cuantitativamente con escenarios de producción y aplicación de compost.

---

# FASE 5 — MÓDULO 8: BIO IMPACT

## 5.1. Objetivo

Demostrar cuantitativamente que BIOVERSE AI contribuye a resolver el reto nacional de la hackathon.

Este módulo debe medir cuántos residuos dejan de terminar en botaderos gracias al sistema.

No medir únicamente la calidad del compost.

## 5.2. Indicadores

Implementar:

- Residuos orgánicos generados.
- Residuos disponibles.
- Residuos aceptados.
- Residuos procesados.
- Residuos rechazados.
- Residuos recuperados mediante intervenciones.
- Residuos enviados a disposición final.
- Compost producido.
- Compost efectivamente utilizado.
- Capacidad de tratamiento utilizada.
- Costos operativos.
- Costo por kilogramo recuperado.
- Superficie agrícola atendida.
- Demanda agrícola potencial.
- Reducción de disposición final.

## 5.3. Balance de masa

Registrar el recorrido de cada lote.

Diferenciar:

- Residuos que ingresan al proceso.
- Materiales complementarios.
- Productos obtenidos.
- Rechazos.
- Agua evaporada.
- Pérdidas asociadas a la descomposición.
- Material en almacenamiento.

No considerar toda pérdida de peso como residuo aprovechado.

No contabilizar dos veces los residuos recuperados.

## 5.4. Comparación con línea base

Crear dos escenarios comparables:

### Escenario tradicional

Proceso utilizado actualmente por una empresa o generador.

Debe basarse en información real o supuestos explícitamente identificados.

### Escenario BIOVERSE

Proceso optimizado por el sistema.

Utilizar los mismos residuos disponibles, capacidad, período temporal y condiciones operativas.

Calcular:

```text
Desvío adicional =
disposición final de la línea base
− disposición final con BIOVERSE
```

```text
Reducción porcentual =
desvío adicional
/ disposición final de la línea base
× 100
```

Si no existe una línea base válida, no mostrar resultados de mejora como hechos comprobados.

## 5.5. Estados de evidencia

Cada indicador debe clasificarse como:

- Medido.
- Calculado.
- Simulado.
- Proyectado.
- Pendiente de validación.

Los indicadores proyectados no pueden presentarse como impacto real conseguido.

## 5.6. Dashboard

Crear un panel de impacto que incluya:

- Toneladas de residuos desviados.
- Comparación antes y después.
- Diagramas de flujo de residuos.
- Aprovechamiento por ingrediente.
- Capacidad de tratamiento.
- Evolución temporal.
- Compost producido.
- Destino agrícola.
- Costos.
- Fuentes.
- Supuestos.
- Incertidumbre.

Implementar diagramas Sankey cuando resulten apropiados para representar el balance de masa.

La interfaz debe permitir inspeccionar cómo se calculó cada indicador.

## 5.7. Endpoints

```text
POST /api/v1/impact/scenarios
POST /api/v1/impact/compare
GET  /api/v1/impact/dashboard
GET  /api/v1/impact/batches/{id}
GET  /api/v1/impact/mass-balance/{id}
GET  /api/v1/impact/evidence
```

## 5.8. Criterio de aceptación

BIO IMPACT estará terminado cuando permita comparar escenarios reproducibles, identificar cuánto residuo adicional podría aprovecharse o se aprovechó realmente y justificar cada resultado mediante datos y balances de masa.

---

# FASE 6 — INTEGRACIÓN DE LOS CINCO MÓDULOS

## 6.1. Flujo obligatorio

Implementar el siguiente flujo completo:

```text
BIO VISION / BIO MATCH
         ↓
     BIO FORMULA
         ↓
       BIO TWIN
         ↕
      BIO DOCTOR
         ↓
  BIO TERRA AGRICULTURA
         ↓
      BIO IMPACT
```

Los datos deben transferirse automáticamente entre módulos.

No solicitar al usuario información que ya se encuentra registrada.

## 6.2. Entidades principales

Definir modelos y relaciones para:

- Material.
- Generador de residuos.
- Planta de compostaje.
- Lote de residuos.
- Receta.
- Ingrediente de receta.
- Simulación.
- Estado temporal de simulación.
- Medición real.
- Incidencia.
- Diagnóstico.
- Intervención.
- Zona agrícola.
- Escenario de demanda.
- Escenario de impacto.
- Fuente científica.

Cada entidad debe tener identificadores consistentes.

Utilizar contratos tipados entre módulos.

## 6.3. Experiencia completa del usuario

El operador recibe residuos previamente clasificados.

BIO FORMULA calcula la mezcla que maximiza su aprovechamiento.

BIO TWIN simula el comportamiento temporal.

El operador modifica condiciones y compara escenarios.

BIO DOCTOR identifica posibles fallos y recomienda intervenciones contextualizadas.

El sistema vuelve a calcular las condiciones del proceso cuando corresponde.

BIO TERRA identifica zonas agrícolas potencialmente beneficiadas.

BIO IMPACT muestra cuánto residuo adicional puede desviarse de disposición final y cuál es el destino del material.

---

# FASE 7 — VALIDACIÓN PARA LA HACKATHON

La convocatoria otorga especial importancia a la implementación de IA, su evidencia de funcionamiento y la comparación con alternativas sin IA.

Por tanto, desarrollar un sistema de evaluación reproducible.

## 7.1. Comparaciones obligatorias

BIO FORMULA:

- Proporciones convencionales frente a optimización matemática.

BIO TWIN:

- Modelo matemático sin IA frente a modelo híbrido, cuando haya datos suficientes.

BIO DOCTOR:

- Reglas tradicionales frente a asistente con RAG contextualizado.

BIO TERRA:

- Selección únicamente por distancia frente a análisis multicriterio territorial.

BIO IMPACT:

- Línea base frente al escenario optimizado.

BIO FORMULA y BIO TERRA pueden utilizar algoritmos convencionales. No presentar estos algoritmos automáticamente como inteligencia artificial.

## 7.2. Evidencia

Generar:

- Pruebas unitarias.
- Pruebas de integración.
- Casos de prueba reales.
- Métricas de evaluación.
- Gráficos comparativos.
- Informe de resultados.
- Fuentes.
- Supuestos.
- Limitaciones.

No inventar porcentajes de precisión.

No seleccionar únicamente los experimentos donde el sistema obtiene buenos resultados.

## 7.3. Demostración

Preparar un escenario completo basado en residuos disponibles y fuentes verificadas.

La demostración debe incluir:

1. Recepción de residuos.
2. Optimización de cantidades.
3. Generación de una receta.
4. Simulación tridimensional.
5. Aparición o introducción de una incidencia.
6. Diagnóstico contextualizado.
7. Simulación de una corrección.
8. Identificación de zonas agrícolas.
9. Comparación cuantitativa del impacto.

Preparar una versión reproducible de la demostración que pueda ejecutarse sin depender totalmente de una conexión a Internet.

Los datos precargados deberán estar identificados y autorizados.

---

# 8. DISEÑO VISUAL GENERAL

La interfaz debe ser moderna, profesional, minimalista y científicamente atractiva.

Evitar:

- Exceso de gradientes.
- Emojis.
- Apariencia genérica de plantilla.
- Efectos visuales innecesarios.
- Texto excesivo.
- Datos falsos utilizados como decoración.
- Animaciones desconectadas del comportamiento del sistema.

Priorizar:

- Visualizaciones científicas.
- Modelos tridimensionales.
- Gráficas interactivas.
- Mapas geoespaciales.
- Indicadores claros.
- Jerarquía visual.
- Navegación intuitiva.
- Diseño responsive.
- Accesibilidad.
- Rendimiento.

BIO TWIN debe destacar visualmente, pero sin sacrificar rigor científico.

---

# 9. METODOLOGÍA DE TRABAJO DEL AGENTE

Trabaja estrictamente en este orden:

FASE 0: Entorno, instalación y datasets.

FASE 1: BIO FORMULA.

FASE 2: BIO TWIN.

FASE 3: BIO DOCTOR.

FASE 4: BIO TERRA.

FASE 5: BIO IMPACT.

FASE 6: Integración.

FASE 7: Validación y preparación de la demostración.

No comiences todos los módulos simultáneamente.

Para cada fase:

1. Analiza los requisitos.
2. Presenta el plan técnico.
3. Inspecciona los archivos existentes.
4. Implementa la lógica.
5. Implementa los endpoints.
6. Implementa la interfaz.
7. Ejecuta las pruebas.
8. Corrige los errores.
9. Documenta los resultados.
10. Registra un commit descriptivo.
11. Verifica los criterios de aceptación.
12. Continúa con la siguiente fase cuando los componentes esenciales funcionen.

Mantén un archivo PROGRESS.md actualizado con:

- Fase actual.
- Tareas completadas.
- Tareas pendientes.
- Decisiones arquitectónicas.
- Errores encontrados.
- Fuentes utilizadas.
- Resultados de pruebas.
- Limitaciones.
- Próximos pasos.

Si una dependencia, dataset o recurso resulta inaccesible, no detengas innecesariamente todo el proyecto. Documenta el bloqueo, investiga alternativas legítimas y continúa con componentes independientes.

No declares una fase terminada si existen fallos críticos.

---

# 10. INSTRUCCIÓN DE INICIO

Comienza exclusivamente con la FASE 0.

Lee primero el documento técnico adjunto y analiza el repositorio actual.

Después:

1. Inspecciona el entorno.
2. Determina las dependencias necesarias.
3. Instala y configura las herramientas permitidas.
4. Verifica las fuentes científicas.
5. Descarga los datasets accesibles y autorizados.
6. Audita sus estructuras, unidades y licencias.
7. Genera el catálogo de datos.
8. Prepara los scripts de procesamiento.
9. Verifica el funcionamiento inicial del entorno.
10. Presenta un informe técnico de la fase 0.

Una vez completada y validada la fase 0, continúa con BIO FORMULA y posteriormente con los demás módulos en el orden establecido.

No simplifiques el objetivo del proyecto a una calculadora, un chatbot o una animación 3D.

Estamos construyendo un sistema integral de ingeniería científica, inteligencia artificial y aprovechamiento de residuos orgánicos, con resultados defendibles ante un jurado técnico.

El indicador principal de éxito será la cantidad adicional de residuos orgánicos aprovechados respecto al método tradicional.

Comienza ahora.