# Normas de diseño (UX/UI) — Minka

> **Documento vivo.** Si una norma estorba, se propone el cambio en un pull request que edite este archivo. Mientras tanto, se cumple.

Meta: que alguien que nunca vio Minka entienda **qué decidir y por qué** en menos de 10 segundos por pantalla, y que se vea cuidado y confiable.

## 1. Principios

1. **Una pantalla, una decisión.** Cada vista responde una sola pregunta de un solo usuario. Ejemplos: *¿cuánto acepto hoy?* (Mezcla), *¿dónde crece un botadero?* (Territorio), *¿a qué planta va este residuo?* (Conecta).
2. **El número primero, la explicación después.** El resultado principal va grande y arriba (por ejemplo, "2.538 kg aceptados"). Debajo, el porqué y el detalle.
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

**Colores.** Son los tokens de `frontend/styles.css`; no se usan colores sueltos fuera de ellos.

| Token | Valor | Uso |
|---|---|---|
| `--verde` | `#2f6b45` | Acción principal, éxito, resultado de Minka |
| `--verde-claro` | `#e6f0e8` | Fondos de resultados positivos |
| `--tierra` | `#8a5a2b` | Materiales secos y estructurantes |
| `--alerta` | `#b4541a` | Lo que limita o falta y los errores. No significa "malo", significa "atención" |
| `--fondo` / `--panel` | `#f6f4ee` / `#ffffff` | Fondo general y tarjetas |
| `--texto` / `--suave` | `#1f2a24` / `#5f6b64` | Texto principal y secundario |
| `--borde` | `#e2ded3` | Bordes y separadores |

**Colores del mapa.** El significado se mantiene igual en toda la app:

- Categorías de botadero A, B, C, R: escala de morados (`#4b1d6b` → `#d9cdee`). Indica tamaño de población, no gravedad.
- **Referencia dibujada por personas:** naranja `#ff8c00`, línea continua.
- **IA (Random Forest):** morado `#9b59ff`, línea continua con relleno suave.
- **Umbral sin IA:** gris, línea punteada.
- **Estimado por IA, por validar:** lila, línea discontinua.

**Tipografía.** Fuente del sistema (`system-ui`). Escala:

| Nivel | Tamaño | Uso |
|---|---|---|
| Cifra principal | 2,2 rem, negrita | El resultado de cada pantalla |
| Título | 1,05 rem | Títulos de tarjeta y sección |
| Cuerpo | 0,88 rem | Texto general |
| Fuente / nota | 0,75 rem | Fuentes y aclaraciones |

Los números van con `font-variant-numeric: tabular-nums` y alineados a la derecha en las tablas.

**Formas.** Bordes redondeados de 12 px en las tarjetas, 8 px en los campos y 999 px en las etiquetas. Las sombras son suaves y solo para elementos flotantes sobre el mapa.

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

- El resultado se recalcula al instante y muestra qué cambió (por ejemplo, "+538 kg").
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
