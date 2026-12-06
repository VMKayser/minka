# Normas de diseño (UX/UI) — Minka

> **Documento vivo.** Si una norma estorba, se propone el cambio en un pull request que edite este archivo. Mientras tanto, se cumple.

Meta: que alguien que nunca vio Minka entienda **qué decidir y por qué** en menos de 10 segundos por pantalla, y que se vea cuidado y confiable.

## 1. Principios

1. **Una pantalla, una decisión.** Cada vista responde una sola pregunta de un solo usuario. Ejemplos: *¿cuánto acepto hoy?* (Mezcla), *¿dónde crece un botadero?* (Territorio), *¿a qué planta va este residuo?* (Conecta).
2. **El número primero, la explicación después.** El resultado principal va grande y arriba (por ejemplo, "2.186 kg aceptados" en el escenario de `python -m minka.mezcla`). Debajo, el porqué y el detalle.
3. **Siempre un "¿por qué?".** Todo resultado explica qué lo limita o de dónde sale, con la fuente en letra chica.
4. **Honestidad visible.** Se distingue lo **medido**, lo **estimado por IA** y lo **por validar**, con etiquetas y estilos distintos. Nunca se presenta una estimación como dato.
5. **Lenguaje del usuario.** Se habla como un operador de planta o un técnico municipal, no como un científico de datos. Un término técnico lleva su explicación al lado, por ejemplo "C/N (equilibrio carbono-nitrógeno)".
6. **Valores por defecto útiles.** Las pantallas abren con un caso real precargado, para que la demo funcione con un solo clic y nadie vea una pantalla vacía.
7. **Nada punitivo.** No usamos rojo para "sitios malos", ni rankings, ni palabras como "ilegal" o "infractor" (ver el alcance en [AGENTS.md](../AGENTS.md)).

## 2. Usuarios y contexto de uso

| Usuario | Dónde lo usa | Qué implica para el diseño |
|---|---|---|
| Operador de planta (Mezcla, Lab, Doctor) | Celular o tablet, en la planta, al sol | Botones de 44 px o más, alto contraste, pocos campos, números grandes |
| Técnico de la Gobernación (Territorio) | Computadora, con mapa | Mapa grande, filtros y lista sincronizados, exportar |
| Generador: mercado o restaurante (Conecta, Visión) | Celular, con prisa | Publicar un residuo en menos de 1 minuto: foto, cantidad, listo |
| Jurado (demo) | Proyector | Letra grande y un flujo de 1 minuto sin escribir nada |

## 3. Identidad visual

**Dirección: "Tierra cruceña".** Colores cálidos de compost y terracota, verde monte y un acento rosa toborochi, con letra redondeada y amable. La barra superior es tierra de compost y abajo lleva una franja con las 6 capas de la pila.

**Colores.** Son los tokens de `frontend/styles.css`; no se usan colores sueltos fuera de ellos. Todos los pares de texto pasan AA.

| Token | Valor | Uso |
|---|---|---|
| `--verde` / `--verde-oscuro` | `#2d6a3e` / `#1d4a2a` | Acción principal, éxito, resultado de Minka; sombra del botón principal |
| `--verde-claro` | `#e5f0e1` | Fondos de resultados positivos |
| `--cafe` | `#3a2618` | Barra superior, títulos y trazos de la mascota |
| `--tierra` | `#8a5a2b` | Materiales secos y estructurantes |
| `--terracota` | `#b84a24` | Acento cálido (texto blanco encima: 5,1:1) |
| `--toborochi` / `--toborochi-claro` | `#c2356f` / `#fbe3ee` | Acento de marca, con moderación (5,1:1 sobre panel) |
| `--maiz` | `#e9b949` | Foco del teclado y subrayado de la pestaña activa. No se usa para texto |
| `--alerta` | `#b4541a` | Lo que limita o falta y los errores. No significa "malo", significa "atención" |
| `--fondo` / `--panel` / `--arena` | `#faf4ea` / `#fffcf6` / `#f3e9da` | Fondo general, tarjetas y globos de ayuda |
| `--texto` / `--suave` | `#2b1d14` / `#6b5646` | Texto principal y secundario |
| `--borde` | `#eadcc8` | Bordes y separadores |

**Colores del mapa.** El significado se mantiene igual en toda la app:

- Categorías de botadero A, B, C, R: escala de morados (`#4b1d6b` → `#d9cdee`). Indica tamaño de población, no gravedad.
- **Referencia dibujada por personas:** naranja `#ff8c00`, línea continua.
- **IA (Random Forest):** morado `#9b59ff`, línea continua con relleno suave.
- **Umbral sin IA:** gris, línea punteada.
- **Estimado por IA, por validar:** lila, línea discontinua.

**Tipografía.** **Plus Jakarta Sans** para títulos, cifras y pestañas, y **Nunito** para el texto. Las cifras usan números de ancho fijo y un leve ajuste de letras; las pestañas tienen el mismo peso abiertas o cerradas, para que no cambien de ancho. Las dos tienen licencia SIL Open Font License 1.1 y van copiadas en `frontend/fuentes/` (con su licencia), así que no dependen de internet. Escala:

| Nivel | Tamaño | Uso |
|---|---|---|
| Cifra principal | 2,2 rem, negrita | El resultado de cada pantalla |
| Título | 1,05 rem | Títulos de tarjeta y sección |
| Cuerpo | 0,88 rem | Texto general |
| Fuente / nota | 0,75 rem | Fuentes y aclaraciones |

Los números van con `font-variant-numeric: tabular-nums` y alineados a la derecha en las tablas.

**Formas.** Bordes redondeados de 16 px en las tarjetas, 10 px en los campos y 999 px en las etiquetas. Las tarjetas llevan una sombra cálida muy suave. El botón principal tiene una sombra inferior y baja al apretarlo, como un sello.

**Mascota: Tatú, el armadillo.** El tatú voltea la tierra como se voltea una pila de compost. Las 6 bandas de su caparazón son las 6 capas de la pila del Lab, el brote del lomo es "del botadero a la parcela" y la mejilla es rosa toborochi. Archivos: `frontend/tatu*.svg`, dibujos propios del proyecto que genera `scripts/dibujar_tatu.py` a partir de las mismas piezas: escudos con escamas, 6 bandas, borde festoneado, cabeza con escudo y cola anillada, con trazo de 3 px y luz desde arriba a la izquierda. Para cambiar una pose se edita el script y se vuelve a correr. Reglas:

- Tatú guía y explica (globos `.tatu-dice`, logo, favicon, estados vacíos). Aparece como mucho una vez por pantalla, además del Tatú guía de la barra.
- En los tres módulos del flujo principal Tatú tiene un oficio (`frontend/tatu.js`): **lupa** en Territorio (`tatu-lupa.svg`), **carretilla** en Conecta (`tatu-carretilla.svg`) y **pala** junto a su pila en Mezcla (`tatu-pala.svg`).
- Tatú reacciona al resultado: **celebra** (`tatu-feliz.svg`, con hojitas) cuando la mezcla cumple los rangos o todo el lote tiene planta, y **se preocupa** (`tatu-preocupado.svg`) cuando no. Al tocarlo da un consejo de uso. Sus globos son textos fijos: nunca muestran un dato de la API.
- En Mezcla, la pila se dibuja por capas proporcionales a los kg de la mezcla optimizada, con los secos abajo.
- Tatú nunca da una cifra por su cuenta ni presenta una estimación de IA como dato: los números siguen en las tarjetas, con su fuente.
- No va sobre el mapa ni tapa leyendas, atribuciones o resultados.

**Movimiento.** El movimiento tiene un motivo y termina: nunca cambia un dato y nada se repite sin parar en una pantalla quieta. Archivos: `frontend/animacion.js`, `frontend/tatu.js` y las poses de Tatú.

- Curvas: `--ease-salida` (entra rápido y frena suave) para lo que aparece y `--ease-suave` para los saltitos. Sin rebotes que se pasan de largo.
- Tatú quieto no se mueve; solo parpadea una vez al cargar. Al abrir una pestaña saluda una vez. Sus reacciones (celebrar, preocuparse, lupa, carretilla, pala) se reproducen una o dos veces y terminan.

- Bienvenida de unos 3 s (paisaje con toborochi y Tatú que cruza), una vez por sesión del navegador; se salta con un clic.
- Tatú guía camina por la franja de la barra hasta la pestaña abierta. Tatú camina en Conecta mientras busca planta.
- Las tarjetas entran escalonadas (0,42 s, 8 px), las cifras de resultado cuentan hasta su valor final y la entrega propuesta fluye por la ruta tres vueltas (unos 3 s) después de cada búsqueda y al volver a Conecta; luego queda quieta. El Lab y la línea de tiempo de Territorio no se animan de más: ya se mueven solos.
- Fondo con curvas de nivel (`frontend/curvas.svg`) y títulos subrayados a mano en `--maiz`.
- Si el sistema pide **reducir movimiento**, no hay bienvenida ni animaciones.

## 4. Componentes

- **Tarjeta de resultado:** título y etiqueta de estado, cifra principal, medidores con rango recomendado, detalle y la lista de "qué limita".
- **Botón principal:** uno solo por pantalla, verde, con un verbo: *Calcular mezcla*, *Publicar residuo*, *Dibujar en OpenStreetMap*.
- **Etiquetas de estado (chips):** *Cumple los rangos*, *Estimado por IA*, *Por revisar*, *OSM*. Siempre texto, no solo color.
- **Medidor con rango:** barra con la franja recomendada en verde claro y una marca con el valor actual.
- **Avisos:** los errores salen como aviso visible en una esquina, nunca con `alert()` ni de forma silenciosa.
- **Estado vacío:** dice qué hacer para llenarlo, por ejemplo *"Todavía no hay evaluación: dibuja contornos y corre el script"*.
- **Ventana emergente del mapa:** nombre, 2 o 3 datos clave, un gráfico pequeño si aporta y **una sola acción**.

## 5. Distribución

- **Barra superior:** marca a la izquierda y pestañas por módulo a la derecha.
- **Escritorio:** entrada a la izquierda (360–420 px) y resultados a la derecha. En las vistas con mapa: lista a la izquierda y mapa a pantalla completa.
- **Menos de 900 px:** todo en una columna, con los resultados debajo del formulario.
- La leyenda del mapa y la escala están siempre visibles. Las atribuciones (Esri, OSM, ODbL) también, porque son obligatorias.

## 6. Interacción

- El resultado se recalcula al instante y muestra qué cambió (por ejemplo, "+186 kg" frente a la receta fija en ese escenario).
- Cualquier carga de más de 1 segundo muestra un indicador.
- Hacer clic en la lista mueve el mapa, y hacer clic en el mapa marca la lista.
- Nada se borra sin confirmación. Todo lo que propone la IA se puede corregir o rechazar: la persona decide.

## 7. Accesibilidad (mínimo)

- Contraste de texto AA (4,5:1). No se usa texto gris claro sobre blanco.
- Todos los campos tienen etiqueta. El foco del teclado es visible y todo se puede usar con Tab y Enter.
- El color nunca es la única señal: se combina con texto, forma (línea continua, punteada o discontinua) o ícono.
- Las imágenes y gráficos tienen texto alternativo o un valor numérico al lado.

## 8. Textos

- Español de Bolivia y unidades locales: kg, t/día, ha y Bs. Formato numérico `es-BO`: `1.234,5`.
- Frases cortas, en segunda persona: *"Marca como entrante el residuo que quieres aceptar."*
- Cada cifra lleva su fuente cerca: *"Perfiles: Cornell, Tabla A.1"*, *"Inventario Nacional de Botaderos 2025"*.

## 9. Lista de control para la demo

- [ ] Abre con datos precargados; el flujo de 1 minuto no requiere escribir.
- [ ] Se lee bien en el proyector: cifras grandes y nada importante en letra de 0,75 rem.
- [ ] Sin errores en la consola del navegador.
- [ ] **Sin internet:** las librerías van copiadas en `frontend/vendor/` y no dependen de la CDN. El mapa satelital sí necesita red; hay que tener capturas de respaldo.
- [ ] Se probó en celular (ancho de 390 px) y en el proyector (1280 × 720).
