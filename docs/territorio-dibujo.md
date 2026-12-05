# Cómo dibujar los contornos de referencia

Los contornos dibujados a mano son la **referencia** contra la cual se mide la IA. Por eso los dibujan personas, nunca la IA (ver [AGENTS.md](../AGENTS.md)). Cada contorno toma unos 15–20 minutos.

## Qué sitios dibujar (meta: 12 o más)

1. Los **4 tipo A**: Warnes, La Guardia, Montero y Cotoca.
2. **8 o más tipo B** de distintas zonas, por ejemplo: El Torno, Pailón, San Julián, Charagua, Camiri, Cabezas, Concepción, Cuatro Cañadas, Portachuelo, Roboré.
3. No hace falta dibujar los sitios menores de ~0,5 ha: a 10 m por píxel no se miden bien.

San Ignacio de Velasco, San José de Chiquitos y Ascensión de Guarayos ya tienen contorno en OpenStreetMap.

## Opción A (recomendada): modo Dibujar en Minka

1. En la web local (pestaña **Territorio**), abre el sitio → **✏️ Dibujar el contorno aquí**.
2. Mientras dibujas se ocultan el contorno y el área que estimó la IA, para que tu referencia sea independiente.
3. Haz clic en el borde del botadero, punto por punto. Retroceso deshace un punto y Esc sale.
4. **Año de la imagen:** la web lee la fecha de la foto Esri en ese punto y propone el año Sentinel-2 más cercano. Puedes cambiar el fondo a **Sentinel-2 del año** para comprobar que lo que dibujaste también se ve ahí.
5. Marca **"Estoy seguro de que esto es el botadero"** y guarda. Si dudas, no lo guardes.
6. El contorno queda en `data/referencia/poligonos_equipo.geojson`. Si te equivocas, **Volver a dibujar** lo reemplaza y **Borrar** lo quita.
7. Cuando termines, avisa para correr `scripts/evaluar_territorio.py` y subir el archivo al repo.

## Opción B: OpenStreetMap

Dibujar sobre la imagen Esri en el editor de OSM está permitido, y el contorno queda público con licencia ODbL.

1. En la web local (pestaña **Territorio**), haz clic en el sitio → **Dibujar en OpenStreetMap**. Se abre el editor iD con la imagen Esri, justo en la coordenada.
2. Confirma que es el botadero: residuos, suelo removido, caminos de camiones. Si la coordenada cae en otra cosa, busca alrededor. Si no estás seguro, **no lo dibujes** y anótalo.
3. Dibuja un **Área** siguiendo el borde visible de los residuos y el suelo removido, sin incluir los caminos de acceso.
4. Etiquetas:
   - `landuse=landfill`
   - `name=Botadero municipal de <municipio>`
   - nunca palabras como "ilegal"
5. Anota la **fecha de la imagen**: en iD, `Ctrl+Shift+B` abre el panel de fondo, que muestra la fecha ("Vintage") de la imagen Esri. Agrégala como etiqueta `minka:anio_imagen=<año>`.
6. Guarda con un comentario como: *"Botadero municipal de X, mapeado con imagen Esri World Imagery"*.
7. Cuando el grupo termine: `python3 scripts/actualizar_referencias_osm.py` trae los contornos al repo.

**Nunca subas a OSM los contornos que genera la IA.** OSM no acepta datos generados automáticamente sin revisión, y además dejarían de servir como referencia independiente.

## Opción C: geojson.io (sin publicar)

1. Abre https://geojson.io, busca el sitio y dibuja el polígono sobre la imagen satelital de fondo.
2. En cada polígono agrega las propiedades:
   - `sitio_id`: el id del sitio, por ejemplo `santa-cruz-warnes` (lo devuelve `/api/territorio/sitios`);
   - `anio_imagen`;
   - `fuente`: el nombre de quien lo dibujó.
3. Guarda todo como `data/referencia/poligonos_equipo.geojson`. Si un sitio tiene contorno en los dos archivos, se usa el del equipo.

No uses Google Maps ni Google Earth: sus términos prohíben trazar sobre sus imágenes.

## Después de dibujar

```bash
backend/.venv/bin/python scripts/descargar_sentinel.py      # si falta algún año
backend/.venv/bin/python scripts/evaluar_territorio.py      # métricas y crecimiento
```

Resultados en `data/resultados/territorio/`. La web los muestra en la pestaña Territorio.
