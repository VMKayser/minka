# Datos

| Archivo | Qué es | Fuente y licencia |
|---|---|---|
| `inventario/botaderos_301.csv` | Departamento, municipio, población y coordenadas de los 301 botaderos | Extraído de las fichas del [Inventario Nacional de Botaderos (MMAyA/Helvetas, 2025)](https://www.helvetas.org/Publications-PDFs/Latin-America/Bolivia/basura_cero/Publicaciones%202026/0312inventario%20de%20Botaderos_web.pdf). Tres filas de otros departamentos traen la coordenada mal extraída y se omiten |
| `referencia/osm_landfill_santa_cruz.geojson` | Contornos `landuse=landfill` ya dibujados en OpenStreetMap en el departamento de Santa Cruz | © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Se excluyen Normandía y San Miguel de los Junos (fuera de alcance) |
| `processed/lab_temperaturas.json` | Temperaturas diarias (35 días, 2 tratamientos × 3 réplicas + aire) extraídas de `lcms-2024.zip` | [LCMS-food waste compost FCFS-NEW (2024)](https://data.mendeley.com/datasets/mszr2gddgj/1), DOI `10.17632/mszr2gddgj.1`, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `processed/lcms_quimica.json` | Química en 4 etapas (pH, EC, humedad, C, N, NH4+, NO3-, P, K, C/N, GI) de `lcms-2024.zip` | [LCMS-food waste compost FCFS-NEW (2024)](https://data.mendeley.com/datasets/mszr2gddgj/1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `processed/rosa_compostaje.json` | 6 tratamientos (5 muestreos + reducción de volumen) con residuos gastronómicos | [Rosa et al. (2024)](https://data.mendeley.com/datasets/bbwfrkr97n/1), DOI `10.17632/bbwfrkr97n.1`, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `processed/clima_santa_cruz.json` | Clima diario 2025 en Santa Cruz (T2M, T2M_MAX, T2M_MIN, RH2M, PRECTOTCORR) y ventanas seca/lluviosa de 56 días | [NASA POWER](https://power.larc.nasa.gov/), acceso abierto |
| `processed/conocimiento_mmaya.json` | Pasajes indexados con número de página (17–23, 38, 52–53) para BIO DOCTOR y control | [Guía para el Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA, 2010)](https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf), publicación pública oficial |
| `processed/zona_agricola.json` y `processed/zonas_agricolas_scz.json` | Propiedades de suelo (SOC, pH, densidad aparente, textura + Q0.05/Q0.95) y cobertura agrícola 10 m en Santa Cruz | [ISRIC SoilGrids v2.0](https://docs.isric.org/globaldata/soilgrids/) y [ESA WorldCover 2021](https://esa-worldcover.org/en/data-access), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

| `resultados/territorio/` | Evaluación (umbral frente a Random Forest), contornos y área por año de los 49 sitios | Generado por `scripts/evaluar_territorio.py` a partir de Sentinel-2 (Copernicus) y las referencias. Las áreas por año son estimaciones de la IA, por validar. `imagenes/` tiene el color natural Sentinel-2 de cada sitio y año (© Copernicus, ESA; modificado) |

| `conecta/mercados_osm.geojson` | 55 mercados de alimentos de Santa Cruz de la Sierra (nombre y ubicación), incluidos Antiguo y Nuevo Abasto | OpenStreetMap, ODbL 1.0 (`scripts/actualizar_mercados_osm.py`) |
| `conecta/plantas.json` | Plantas de compostaje reales: Jardín Botánico (7 t/día, opera 4 t/día) y composteras del Nuevo Abasto (~150 kg/día, estimado de la fuente) | Swisscontact (14/05/2026 y 28/04/2026), El Mundo (19/04/2026); ubicaciones de OSM. Enlaces en el archivo |
| `conecta/rutas_osrm.json` | Distancia, minutos y trazado por carretera de cada mercado a cada planta | Ruteador OSRM (servidor público) sobre OpenStreetMap, ODbL 1.0 (`scripts/calcular_rutas_conecta.py`) |
| `vision/manifiesto.json` | 56 fotos de prueba de Visión (8 por clase): archivo, clase, categoría de Commons, autor, licencia y enlace. Las fotos se descargan en `data/raw/vision/` | Wikimedia Commons; solo CC0, dominio público, CC BY y CC BY-SA (`scripts/descargar_fotos_vision.py`) |
| `vision/entrenamiento.json` | 198 fotos de entrenamiento de Visión (9 clases), distintas de las de prueba y de otros autores; autor, licencia y enlace. Las fotos se descargan en `data/raw/vision_entrenamiento/` | Wikimedia Commons; solo CC0, dominio público, CC BY y CC BY-SA (`scripts/descargar_entrenamiento_vision.py`) |
| `resultados/vision/sonda.json` | Pesos de la regresión logística sobre CLIP (CLIP ajustado) | Generado por `scripts/entrenar_vision.py` |
| `referencia/poligonos_equipo.geojson` | Contornos de botaderos dibujados a mano por el equipo en el modo Dibujar de la web | Dibujo propio sobre Esri World Imagery o Sentinel-2; se crea al guardar el primer contorno |
| `conecta/registro_local.json` | Reportes de las plantas y entregas de la demo | Generado por la web; **no se sube** (ignorado por git) |
| `resultados/vision/evaluacion.json` | Acierto de CLIP frente al método por color, foto por foto | Generado por `scripts/evaluar_vision.py` |

Los datos pesados (imágenes satelitales, PDFs originales, Excel/ZIP crudos y GeoTIFF en `data/raw/`) no se versionan: se descargan y verifican por SHA-256 con los scripts reproducibles en `scripts/`. Ver auditoría completa en [docs/catalogo-datos.md](../docs/catalogo-datos.md).
