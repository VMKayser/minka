# Datos

| Archivo | Qué es | Fuente y licencia |
|---|---|---|
| `inventario/botaderos_301.csv` | Departamento, municipio, población y coordenadas de los 301 botaderos | Extraído de las fichas del [Inventario Nacional de Botaderos (MMAyA/Helvetas, 2025)](https://www.helvetas.org/Publications-PDFs/Latin-America/Bolivia/basura_cero/Publicaciones%202026/0312inventario%20de%20Botaderos_web.pdf). Tres filas de otros departamentos traen la coordenada mal extraída y se omiten |
| `referencia/osm_landfill_santa_cruz.geojson` | Contornos `landuse=landfill` ya dibujados en OpenStreetMap en el departamento de Santa Cruz | © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Se excluyen Normandía y San Miguel de los Junos (fuera de alcance) |

Los datos pesados (imágenes satelitales) no se versionan: se descargan con scripts en `data/raw/`.
