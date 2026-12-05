# Minka | Arquitectura y guía de integración

**Decisión principal.** El operador de una planta de Santa Cruz compara una oferta del mercado con su disponibilidad del día y decide qué cantidad podría recibir. La salida es una recomendación que el operador puede rechazar. El técnico territorial usa otra vista para revisar sitios candidatos.

[Cómo contribuir](../CONTRIBUTING.md) · [Validación y demo](validacion.md) · [Declaración de IA](declaracion-ia.md) · [Producto](../README.md)

## Antes de tomar una tarea

1. Elegí una fila del reparto y anotá en el PR quién la asume, qué archivos toca y qué entrega. Si dos personas necesitan el mismo archivo, acuerden quién integra antes de editarlo.
2. Arrancá desde `develop`. Consultá [OpenAPI local](http://localhost:8000/docs) para ver el contrato de tu rama. La rama de Territorio puede tener rutas adicionales.
3. Conectá primero un caso completo y un fallo recuperable. Dejá al siguiente compañero una entrada reproducible y el resultado esperado. Para ensayar usá la [lista de validación](validacion.md).

## Arquitectura durante el evento

Un proceso FastAPI sirve la web y la API. El navegador envía datos, muestra resultados y pide confirmación. Python concentra validaciones y cálculos. El trabajo satelital pesado se ejecuta por separado para evitar descargas o entrenamiento en cada visita.

```mermaid
flowchart TB
  O[Operador] --> W[Web HTML y JavaScript]
  T[Técnico territorial] --> W
  W -->|HTTP y JSON| A[FastAPI y Pydantic]
  A --> M[Mezcla]
  M --> F[Receta fija y optimizador]
  A --> S[Territorio]
  S --> I[(Inventario y referencias)]
  S -. lectura .-> R[(Resultados JSON y GeoJSON)]
  I --> E[Evaluación por sitio]
  D[Sentinel-2 local] --> E
  E --> R
  W -. propuesta .-> C[Conecta y confirmación]
  C -. eventos de lote .-> P[Impacto]
```

**Corte revisado el 5 de diciembre.** En `develop` (4cc073e) están Mezcla, inventario y referencias. En `feature/territorio-segmentacion` (b82e030) se añaden evaluación, contornos y crecimiento. Los resultados locales de esa revisión estaban fuera de Git. Al cambiar de equipo hay que generarlos o transferir los derivados autorizados y comprobar su procedencia.

El diseño completo de BIOVERSE AI es la hoja de ruta. Conservamos la web sin compilación, el monorepo y las rutas actuales. Posponemos la migración a React, PostGIS y colas hasta que exista una necesidad medida de edición concurrente, consultas espaciales o ejecución en segundo plano. Hoy la API de Mezcla calcula por solicitud y no guarda recepciones.

## Reparto propuesto por entregable

| Prioridad y frente | Archivos a coordinar | Resultado que recibe el equipo |
|---|---|---|
| P0 · Integración | `backend/minka/api.py`, CI y contratos | Una persona integra rutas. Conserva rutas públicas, prueba la web y revisa errores junto a cada autor. |
| P0 · Mezcla | `backend/minka/mezcla.py`, `backend/tests/test_mezcla.py` | Compara la misma oferta, capacidad y existencias. Devuelve restricciones y explica un caso inviable. |
| P0 · Territorio e IA | `backend/minka/territorio/`, `scripts/`, `data/` | Paquete de resultados rastreable, prueba por sitio, referencia humana y caso desfavorable. |
| P0 · Interfaz y demo | `frontend/index.html`, `app.js`, `styles.css` | Un responsable integra la pantalla. Muestra unidades, origen, estado vacío y corrección de errores. |
| P0 · Validación de campo | `docs/`, evidencia autorizada | Contrasta supuestos con operador, registra fuente y límites, ensaya el minuto de demo. |
| P1 · Conecta e Impacto | Propuestos en `backend/minka/conecta/` e `impacto/` | Una oferta confirmada, recepción o rechazo y registro sin duplicados. |
| Después del flujo central | Visión, Lab, Doctor y Agricultura | Visión sugiere una categoría revisable. Lab diferencia observaciones y simulaciones. Doctor cita o se abstiene. Agricultura muestra interés potencial, sujeto a confirmación. |

Si son pocos, agrupen integración con Mezcla y validación con interfaz. Cada autor mantiene sus pruebas. Eviten repartir una sola pantalla entre todas las ramas.

## Contrato que ya puede consumir la web

| Método y ruta | Uso y comportamiento esperado |
|---|---|
| GET `/api/salud` | Devuelve `{"ok":true}`. Comprueba el proceso, no la disponibilidad de imágenes. |
| GET `/api/materiales` y GET `/api/mezcla/demo` | Catálogo y ejemplo completo que se puede reenviar al POST. |
| POST `/api/mezcla` | Recibe `disponibles[{clave,kg,entrante}]`, `capacidad_kg`, `rangos` opcionales y `receta` opcional. Devuelve `optimizada`, `receta_fija`, `rangos`, `mejora_kg` y `mejora_pct`. |
| GET `/api/territorio/sitios?departamento=Santa%20Cruz` y GET `/api/territorio/referencia` | GeoJSON. Conservar el indicador de coordenada dudosa. Coordenadas en orden longitud, latitud. |
| GET `/api/territorio/{evaluacion,contornos,crecimiento}` | Tres rutas de la rama de segmentación. Sin archivos devuelven respectivamente `{"disponible":false}`, colección vacía y `{"sitios":{}}`. Un 404 indica otra versión de la API. |

**Reglas de integración.** Usar kg para masas y ha para superficies. El campo `entrante` distingue lo que se desea aceptar de los insumos existentes. La capacidad aplica a la masa total. Mostrar `aceptado_kg` por separado. Redondear solo en pantalla. Ante 422, conservar los datos y señalar el campo a corregir. Una respuesta 200 con `cumple=false` representa un escenario inviable. Si falla el mapa, el operador debe poder seguir usando Mezcla.

**Comparación válida.** Exigir una receta fija presente, factible y con kg aceptados positivos antes de mostrar una ganancia porcentual. Si falta la referencia, rotular «Sin comparación». Esta rama devuelve `null` en ambas mejoras cuando no hay una base válida y positiva. Los clientes de versiones anteriores deben comprobar también `receta_fija`. Ver [prueba de regresión](validacion.md#casos-de-aceptación).

## Siguiente contrato propuesto para trazabilidad

Esta sección describe trabajo pendiente. Acordar el esquema con integración antes de crear rutas.

- **Oferta** lleva `lote_id`, `origen_id` anónimo, `material_clave`, `ofertado_kg`, fecha con zona horaria y `source_id`. Visión puede sugerir la clave. La persona confirma clase y pesaje.
- **Decisión** guarda `decision_id`, `lote_id`, versión y copia de los insumos, método, resultado estimado y motivo de aprobación o rechazo. Modificar una oferta invalida la recomendación previa.
- **Recepción** guarda `evento_id`, lote, kg pesados, fecha y responsable por rol. Reintentar el mismo evento no suma kilos. Una reserva consume cupo temporal y se libera al cancelar.
- **Impacto** distingue estimación, recepción y destino comprobado. Conciliar por lote, descontar rechazos y material previamente aprovechado. Sin destino documentado mantener «pendiente». Nunca sumar pesos de etapas sucesivas.

Secuencia propuesta: oferta → revisión → reserva → recepción → destino confirmado. Rechazo o cancelación conservan el motivo. Para un piloto local con escritura, SQLite y restricciones únicas sobre los eventos bastan. Recalcular y reservar en una transacción para impedir que dos solicitudes gasten el mismo cupo.

## Decisiones que debe poder defender cualquier integrante

- **¿Dónde aporta IA?** En la comparación territorial sobre imágenes. El optimizador y el balance de masa son deterministas. Una mejora en el mapa no demuestra más kg en planta.
- **¿Qué se rompe sin red?** La API local puede operar con dependencias instaladas. MapLibre llega por CDN y el fondo del mapa depende de servicios de red. Declarar solo el alcance que pase una recarga sin caché.
- **¿Qué se mantiene?** Operación revisa inventarios y pesajes. El frente territorial versiona referencias, imágenes, semilla y resultados. Integración conserva los contratos y controla la publicación. Los costos de cómputo, revisión y soporte siguen existiendo aunque la inferencia local no consuma tokens.
