# Datos

| Archivo | Qué es | Fuente y licencia |
|---|---|---|
| `inventario/botaderos_301.csv` | Departamento, municipio, población y coordenadas de los 301 botaderos | Extraído de las fichas del [Inventario Nacional de Botaderos (MMAyA/Helvetas, 2025)](https://www.helvetas.org/Publications-PDFs/Latin-America/Bolivia/basura_cero/Publicaciones%202026/0312inventario%20de%20Botaderos_web.pdf). Tres filas de otros departamentos traen la coordenada mal extraída y se omiten |
| `referencia/osm_landfill_santa_cruz.geojson` | Contornos `landuse=landfill` ya dibujados en OpenStreetMap en el departamento de Santa Cruz | © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Se excluyen Normandía y San Miguel de los Junos (fuera de alcance) |

| `resultados/territorio/` | Evaluación (umbral frente a Random Forest), contornos y área por año de los 49 sitios | Generado por `scripts/evaluar_territorio.py` a partir de Sentinel-2 (Copernicus) y las referencias. Las áreas por año son estimaciones de la IA, por validar. `imagenes/` tiene el color natural Sentinel-2 de cada sitio y año (© Copernicus, ESA; modificado) |

| `conecta/mercados_osm.geojson` | 54 mercados de alimentos de Santa Cruz de la Sierra (nombre y ubicación) | OpenStreetMap, ODbL 1.0 (`scripts/actualizar_mercados_osm.py`) |
| `conecta/plantas_demo.json` | Plantas para la demo de Conecta | Ubicación del Jardín Botánico: OSM way/351253055. Las otras tres son hipotéticas, junto a botaderos del inventario. **Capacidad y stock: valores de ejemplo** |

Los datos pesados (imágenes satelitales) no se versionan: se descargan con scripts en `data/raw/`.
