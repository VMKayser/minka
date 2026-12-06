# Validación, Evidencia y Defensa Técnica — Minka

> **Principio rector:** en la Hackathon Nacional 2026, el **1.er criterio de desempate** es *Evidencia de funcionamiento* (Criterio B) y el **2.do** es *Demo funcional de flujo completo* (Criterio A). Toda cifra que aparezca en el README, la web o el pitch debe salir de un script del repositorio o de una fuente citada, usando **exactamente los mismos casos de prueba** para el método sin IA y la solución.
> **Lectura relacionada:** [Documento técnico](documento-tecnico.md) · [Arquitectura](arquitectura.md) · [Normas de diseño](diseno.md) · [Modelo de negocio](modelo-negocio.md)

---

## 1. Estado actual de la evidencia (corte en `develop`)

| Pregunta de la rúbrica | Evidencia verificada hoy en el repo | Límites y qué falta |
|---|---|---|
| **¿Existe oferta y receptor local?** | Swisscontact (2026) documenta `>20 t/día` de orgánicos en Mercado Nuevo Abasto. La primera planta municipal, en el Jardín Botánico, tiene capacidad de `7 t/día` y empezó con `4 t/día` ([El Mundo, 19/04/2026](https://elmundo.com.bo/planta-municipal-de-compostaje-procesara-7-toneladas-de-residuos/)). Inventario Nacional 2025 registra `49` botaderos en Santa Cruz (`668,8 t/día`, `147,9 ha`). | Restar `7` a `20` no mide desperdicio recuperable. En piloto falta confirmar capacidad libre real, logística y personal con el operador. |
| **¿Mezcla mejora frente a receta fija?** | En el escenario de `python -m minka.mezcla` hay 5 t de verduras, 2 t de cascarilla, 1 t de hojas secas, 0,8 t de tomate y capacidad de 7 t/día. La receta fija 100:62:40 acepta **2.000 kg** (C/N 28,1 y humedad 59,6 %). La web acepta **2.186 kg** (C/N 29,5 y humedad 59,0 %). La mejora es de **186 kg (+9 %)**. En 200 escenarios aleatorios, `test_mezcla.py` compara el optimizador sin margen con una receta fija válida. | El margen preventivo exige rangos más estrechos a Minka que a la receta fija. Los perfiles son de Cornell (Tabla A.1). La receta fija y las existencias son ilustrativas hasta contrastarlas en planta. |
| **¿Conecta recupera más que enviar todo a la planta más cercana?** | Con las 4 plantas reales con fuente (Jardín Botánico: 7 t/día, opera 4 t/día, [El Mundo 19/04/2026](https://elmundo.com.bo/planta-municipal-de-compostaje-procesara-7-toneladas-de-residuos/); composteras del Nuevo Abasto: ~150 kg/día, estimado con [Swisscontact 28/04/2026](https://www.swisscontact.org/es/noticias/nace-una-alternativa-sostenible-para-la-gestion-y-aprovechamiento-de-los-residuos-organicos); compostera de la UAGRM y Lombricultura El Vallunito, sin capacidad publicada) y **sin reporte de material para mezclar**, un lote de `1.000 kg` de verduras del Antiguo Abasto no puede recibirse. Minka calcula qué falta: el Jardín Botánico lo recibiría entero con `611 kg` de poda y `249 kg` de residuo de tomate. `test_minka_nunca_acepta_menos_que_la_planta_mas_cercana` verifica en **60 escenarios aleatorios** que el reparto nunca recibe menos que mandar todo a la más cercana. | El material para mezclar lo reporta cada planta en la web; Minka no lo inventa. La capacidad viene de prensa y falta confirmarla con el operador. La distancia es por carretera (166 rutas OSRM sobre OpenStreetMap, sin tráfico). Dos de las cuatro plantas no publican su capacidad: el reparto aporta poco hasta que la reporten. |
| **¿Territorio con IA supera a un método sin IA?** | En `data/resultados/territorio/evaluacion.json` (validación *leave-one-site-out* sobre `n = 9` sitios: 3 dibujados por personas en OpenStreetMap y 6 dibujados a mano por el equipo con el modo Dibujar; El Torno, también dibujado, queda fuera por medir `0,13 ha`, menos del mínimo de `0,5 ha` fijado antes de evaluar): el umbral BSI/NDVI, DINOv2 y Minka usan el mismo radio de 1 km. Su **IoU mediana** es de **0,03**, **0,16** y **0,40**, respectivamente. El **error de área mediano** es del **366,4 %** para el umbral, del **100,0 %** para DINOv2 y del **31,7 %** para Minka. Minka gana en IoU en **`9/9`** frente al umbral (Wilcoxon p = 0,0039 e IC del 95 % de la diferencia mediana de IoU de 0,23 a 0,36), en **`7/9`** frente al RF base (`IoU 0,36`, error `58,6 %`, cumpliendo la regla previa) y en **`8/9`** frente a `DINOv2`. | **Casos adversos reportados:** en **Montero**, `DINOv2` supera a Minka (`IoU 0,45` frente a `0,34`); en **La Guardia** el solapamiento de Minka es bajo (`0,11`, aunque umbral y DINOv2 dan `0,00`); en **Pailón** (`0,71 ha`) el error de área sigue alto (`201,4 %`). En inferencia de los 49 sitios (2018–2026), **27 de 49** quedan marcados *por revisar* (antes `22/49` con RF base). **Prioridad P0:** sumar más contornos dibujados por personas ([territorio-dibujo.md](territorio-dibujo.md)). |
| **¿Visión con IA supera a un método sin IA?** | En las mismas 56 fotos de prueba de Wikimedia Commons (`scripts/evaluar_vision.py`), no usadas para entrenar: CLIP promediado acierta **70 %** frente a **34 %** del histograma de color, y el tipo correcto está entre sus 3 sugerencias el 95 %. El aviso de plástico marcó **8 de 8** plásticos con 5 falsas alarmas en 48 orgánicas. | **Caso adverso:** ajustar CLIP con 198 fotos no mejoró el acierto (70 % sin ajustar, 70 % ajustado). Fotos de Commons, no del Abasto; cascarilla sin fotos de prueba. |

---

## 2. Matriz de comparación justa (Sin IA vs Solución) por módulo

Todo módulo que incorpore un equipo o agente debe implementar su script/prueba comparativa bajo esta tabla:

| Módulo | Línea base sin IA (mismos casos) | Métricas obligatorias | Regla anti-fuga / honestidad |
|---|---|---|---|
| **Mezcla** | Receta fija proporcional (`receta_fija`) | kg adicionales factibles, % restricciones cumplidas (`100 %` duras), limitantes explicados | No reportar `%` de mejora si no hay receta fija válida con `aceptado_kg > 0`. |
| **Territorio (Botaderos)** | Umbral BSI/NDVI ajustado en grilla + área declarada del inventario | IoU mediana, error de área (ha y %), sitios ganados/perdidos, IC 95 % bootstrap, Wilcoxon (`n >= 6`) | **Leave-One-Site-Out (LOSO)** estricto; nunca evaluar sobre sitios vistos al entrenar; reportar casos donde IA pierde y sitios marcados `revisar`. |
| **Visión** | Heurística de color (histograma, promedio más cercano) | Acierto, macro-F1, tipo correcto entre las 3 sugerencias, plásticos detectados y falsas alarmas | Fotos de entrenamiento distintas de las de prueba y de otros autores; reglas fijadas antes de evaluar. Hoy: IA 70 % frente a color 34 % y aviso de plástico 8/8 con 5/48 falsas alarmas, en 56 fotos de Commons. Falta repetirlo con `20–30` fotos locales. La persona siempre confirma. |
| **Conecta** | Enviar todo a la planta más cercana | kg aceptados vs sobrantes al botadero, distancia km, % entregas con recepción confirmada | Nunca acepta menos que la planta más cercana (verificado en 60 escenarios); una entrega `pendiente` no cuenta como aprovechamiento real hasta confirmar recepción. |
| **Lab** | Curva promedio o cinética sin calibrar | MAE y RMSE de temperatura y humedad, error de pico termófilo | Validación **leave-one-batch-out** (nunca mezclar filas de una misma pila entre train y test); declarar modo `replay` vs `prediction` vs `illustrative`. |
| **Doctor** | Reglas fijas del manual técnico | Exactitud de hipótesis en casos etiquetados, % citas verificables, tasa de abstención correcta | Cero recomendaciones críticas no verificadas; abstención obligatoria sin pasaje de respaldo. |
| **Impacto** | Situación base sin intervención | `estimado_kg`, `recibido_kg`, `aprovechado_verificado_kg` separados | Sin doble conteo; descontar agua evaporada, rechazos y aprovechamiento previo. |

---

## 3. Casos de aceptación reproducibles (antes de cada PR y antes de la demo)

Levantar el servidor local desde `backend/`:

```bash
uvicorn minka.api:app --reload
```

En otra terminal, verificar el flujo de API:

```bash
curl -fsS http://localhost:8000/api/salud
curl -fsS http://localhost:8000/api/mezcla/demo | \
  curl -fsS -H 'Content-Type: application/json' --data-binary @- http://localhost:8000/api/mezcla
curl -fsS http://localhost:8000/api/territorio/evaluacion
```

| Prueba | Qué comprobar | Criterio de aceptación |
|---|---|---|
| **Pruebas unitarias e integración** | `cd backend && ruff check . && ruff format --check . && pytest -q` | 100 % verde, sin acceso a internet. |
| **Sintaxis frontend** | `node --check frontend/app.js` (y cada `frontend/<modulo>.js`) | Salida limpia, código 0. |
| **Mezcla — cambio de escenario** | Variar `capacidad_kg` o stock de `residuo_tomate` en la web | Se recalculan receta fija y optimizada sobre los mismos datos; `total_kg <= capacidad_kg`; ningún material excede stock; cambia la explicación de limitantes. |
| **Mezcla — entrada inválida** | Enviar material inexistente (`plastico`) o masa negativa | HTTP `422`, aviso visible en esquina (sin `alert()`), el usuario puede corregir sin perder el formulario. |
| **Mezcla — escenario inviable** | Dejar solo `verduras` (sin secos) | HTTP `200`, `cumple: false`, `aceptado_kg: 0`, explica exactamente qué falta (no fuerza una receta inválida). |
| **Territorio — línea de tiempo y controles** | Abrir pestaña Territorio, hacer clic en un sitio con evaluación (p. ej. San José de Chiquitos) y en uno `revisar` (p. ej. Mineros o Colpa Bélgica) | Muestra imagen Sentinel-2 por año (2018–2026), curva de área, capas diferenciadas (referencia / RF / umbral) y etiqueta explícita cuando la serie requiere revisión humana. |
| **Estado sin internet (offline)** | Desconectar red externa manteniendo `uvicorn` local | Mezcla y los datos/imágenes locales (`/imagenes/*`, `/api/*`) siguen respondiendo. **Atención:** MapLibre hoy viene por CDN (`unpkg.com`) y los tiles base de Esri/OSM requieren red; no reclamar bonus offline total hasta copiar MapLibre a `frontend/vendor/` y probar recarga sin caché. |

---

## 4. Auditoría reproducible de Territorio (IA vs Sin IA)

Para regenerar toda la evidencia satelital después de incorporar nuevos contornos humanos:

```bash
# 1. Traer contornos nuevos dibujados en OpenStreetMap (si usaron Opción A)
python3 scripts/actualizar_referencias_osm.py

# 2. Descargar compuestos Sentinel-2 que falten (guarda en data/raw/s2/)
backend/.venv/bin/python scripts/descargar_sentinel.py

# 3. Reevaluar LOSO (umbral sin IA vs RF) y regenerar resultados + JPEGs anuales
backend/.venv/bin/python scripts/evaluar_territorio.py
```

Al revisar `data/resultados/territorio/evaluacion.json`, verificar siempre:
- cantidad de sitios utilizables (`n_sitios`) y lista de `descartadas` con motivo;
- que las métricas reportadas en `README.md` coincidan exactamente con `evaluacion.json`;
- cuántos sitios de `crecimiento.json` quedan marcados `revisar` (hoy `27/49`).

---

## 5. Mapa directo a la Rúbrica Oficial (100 pts + 5 Bonus)

| Criterio (pts) | Qué abrir o mostrar frente al jurado |
|---|---|
| **A. Prototipo e Ingeniería (25)** | Demo en vivo en `http://localhost:8000` (15 pts); estructura modular `backend/minka/`, CI en verde, `pytest`, historial de commits continuo sin squash y `docs/arquitectura.md` (10 pts). |
| **B. IA: Pertinencia, Impl. y Evidencia (25 · 1.er desempate)** | Explicar por qué Mezcla NO usa IA (balance de masas exacto) y Territorio SÍ usa IA (8 pts); pipeline Sentinel-2 + 19 variables SWIR + RF local sin tokens (12 pts); `evaluacion.json` con LOSO, comparación 4 vías (Humano vs Sin IA vs DINOv2 RGB vs Minka IA), IC 95 %, Wilcoxon (`p = 0,0039`, `9/9`) y casos adversos honestos (Montero donde DINOv2 gana, La Guardia `0,11`, Pailón `201 %`) (5 pts). |
| **C. Problema, Impacto y Validación (20)** | Caso Santa Cruz: 49 botaderos (`668,8 t/día`), Nuevo Abasto (`>20 t/día`), Jardín Botánico (`7 t/día`) y cascarilla de arroz (10 pts). Impacto muestra **+186 kg/día** en el escenario de Mezcla. Proyecta **67,7 t/año** con 185,6 kg/día durante 365 días (`python -m minka.mezcla`). El desvío real requiere pesaje y destino confirmado. El escenario departamental tiene sus propios supuestos ([README, Impacto](../README.md#8-impacto-supuestos-explícitos)) (10 pts). |
| **D. Demo y Defensa (10)** | **3 min pitch + 1 min demo + 2 min Q&A.** Todos los integrantes deben poder explicar: dónde usa IA, un caso donde la IA falla, y qué falta validar en campo. |
| **E. Uso Responsable (10)** | Fuentes con licencia en `README.md` y `data/README.md`, sin Google Maps/Earth ni datos personales, controles `revisar` (`27/49`), `coordenada_dudosa` (Mineros/Urubichá) y supervisión humana en receta y contornos. |
| **F. Viabilidad y Sostenibilidad (10)** | [docs/modelo-negocio.md](modelo-negocio.md): tabla de costos ($0 datos abiertos, $0 tokens en Mezcla y Territorio, servidor $20–40/mes, Doctor $0,35–14/mes), primeros clientes (cooperación → planta piloto → generadores → Gobernación) y uso de capital semilla. |
| **Bonus (+5 máx.)** | Modelo satelital local/offline ($0 tokens); para sumar puntos adicionales evaluar empaquetado offline de `frontend/vendor/` (probado sin red) y/o soporte real ES/EN en la UI. |

---

## 6. Guion de ensayo para el minuto de demo (60 segundos)

- **0–15 s · Mezcla.** Mostrar el escenario ilustrativo del Abasto con 5 t de verduras y capacidad de 7 t/día. La receta fija acepta 2.000 kg. Con el margen preventivo, Minka acepta **2.186 kg**, un **9 % más**. Ambas cifras salen de `python -m minka.mezcla`.
- **15–30 s · Explicabilidad y supervisión humana:** Modificar en vivo el stock de residuo de tomate o capacidad, recalcular al instante y mostrar la lista de limitantes (*"falta nitrógeno"*) que guía la búsqueda de materiales complementarios; recalcar que el operador aprueba la receta.
- **30–50 s · Territorio (IA satelital + línea de tiempo):** Cambiar a pestaña Territorio, abrir un sitio con evaluación (p. ej. San José de Chiquitos o un tipo A), activar la línea de tiempo Sentinel-2 `2018 → 2026`, mostrar referencia humana (naranja) vs Minka IA (morado) vs DINOv2 (turquesa) vs umbral sin IA (gris punteado) y la tabla de evaluación LOSO.
- **50–60 s · Honestidad e incertidumbre:** Señalar un sitio marcado *por revisar* (`27/49` con `n = 9` referencias; coordenada dudosa Mineros/Urubichá) y cerrar distinguiendo **estimación** de **pesaje verificado en planta**.
