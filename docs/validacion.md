# Minka | Validación y defensa

**Dictamen.** Viable como herramienta para comparar escenarios. La necesidad local está documentada. Falta comprobar con la planta qué limita hoy la recepción, qué método usa y si cambiaría su decisión. No hay evidencia de desvío adicional medido en campo.

[Arquitectura](arquitectura.md) · [Reglas](../CONTRIBUTING.md) · [Costos y adopción](modelo-negocio.md)

## Evidencia y límites

| Pregunta | Evidencia disponible | Qué falta |
|---|---|---|
| ¿Hay oferta y un receptor local? | [Swisscontact](https://www.swisscontact.org/es/noticias/nace-una-alternativa-sostenible-para-la-gestion-y-aprovechamiento-de-los-residuos-organicos) informa más de 20 t/día en Nuevo Abasto y aprovechamiento previo. [EMACRUZ](https://www.emacruz.com.bo/santa-cruz-inaugura-su-primera-planta-de-compostaje-con-residuos-organicos-del-mercado-mayorista/) anunció unas 2 t/día en primera fase y capacidad de hasta 7 t/día. | Confirmar disponibilidad del día, transporte, personal y si la capacidad se refiere a la entrada o al conjunto de materiales. Restar 7 a 20 no mide desperdicio recuperable. |
| ¿Funciona el cálculo? | La demo reproducible pasa de 2.000 a 2.538 kg aceptables, unos 538 kg adicionales (+26,9 %). Los datos del escenario son ilustrativos. | Repetir con un registro autorizado. La receta fija del ejemplo no ha sido confirmada como práctica de la planta. |
| ¿Hay evidencia de IA? | En b82e030, tres sitios con referencia OSM de 2024 según el año usado en la evaluación. Mediana de intersección sobre unión (IoU) de 0,104 con umbral y 0,390 con Random Forest. Mayor es mejor. | Ampliar sitios y documentar fecha real de imagen y referencia. En San Ignacio de Velasco el error de área empeoró de 25,9 % a 30,9 % aunque mejoró IoU. Tres sitios solo permiten una conclusión exploratoria. |

## Validación de campo en una visita

Preguntar al operador por la última oferta que no pudo recibir, el motivo, el peso real y cómo decidió. Pedir un caso anonimizado y autorización de uso. Registrar únicamente fecha, origen codificado, oferta, disponibilidad, capacidad libre, método habitual, decisión y pesaje. Si el límite fue transporte o personal, registrar esa restricción y no atribuir a Mezcla un beneficio imposible de ejecutar.

Antes de mostrar el resultado, dejar escrita la decisión habitual. Procesar el mismo caso sin cambiar recursos ni límites. Registrar qué cambiaría el operador y por qué. Sin una segunda medición independiente hablar de **potencial**. Para medir desvío adicional comparar periodos equivalentes, separar recuperaciones previas, rechazos y salidas sin destino comprobado, y conservar resultados negativos.

| Caso / fuente | Base y propuesta (kg) | Recibido (kg) | Destino y evidencia | Motivo / incertidumbre |
|---|---|---|---|---|
| Demo sintética de la API | 2.000 / 2.538 | Sin pesaje | Sin verificar | Supuestos de catálogo |
| Piloto autorizado | Pendiente | Pendiente | Pendiente | Pendiente |

## Casos de aceptación

Desde la raíz y con el entorno del backend activado, iniciar el servidor según [CONTRIBUTING](../CONTRIBUTING.md). En otra terminal ejecutar:

```bash
curl -fsS http://localhost:8000/api/mezcla/demo |
  curl -fsS -H 'Content-Type: application/json' --data-binary @- http://localhost:8000/api/mezcla
```

| Prueba | Criterio de salida |
|---|---|
| Oferta de ejemplo y luego cambio de capacidad | Se recalculan ambas alternativas con los mismos datos. Masa total dentro del cupo y ningún material supera su stock. |
| Omitir la receta o usar una que no cumple | Ambas mejoras son `null`. La web muestra «Sin comparación» y conserva la recomendación disponible. Cubierto en `backend/tests/test_api.py` para la API. |
| Clave desconocida, masa negativa o capacidad cero | 422, mensaje visible y posibilidad de corregir. Distinguir de un cálculo válido sin solución. |
| Territorio sin resultados | Aviso de falta de evidencia. No representar ausencias como área cero. Verificar que Mezcla siga disponible. |
| Territorio con resultados | Cotejar sitio, año, referencia y tabla del mismo experimento. Verificar ambos métodos y un resultado adverso. |
| Recarga sin red ni caché | Probar la parte local con el servidor encendido y la conexión externa desactivada. Anotar funciones que fallan antes de reclamar el bonus. |

### Cómo auditar la IA

En la rama que incluya segmentación, desde la raíz, ejecutar `backend/.venv/bin/python scripts/evaluar_territorio.py` con imágenes y referencias locales disponibles. Regenera los derivados, por lo que conviene guardar el resultado anterior. Verificar `data/resultados/territorio/evaluacion.json` y la ruta de evaluación antes de la demo. Registrar commit, versión de dependencias, fuente, año, semilla, sitios excluidos y motivo.

En cada ronda reservar un sitio completo. Ajustar tanto el umbral como el bosque con los demás. Medir ambos sobre el mismo sitio reservado. Revisar sesgos por tamaño, coberturas parecidas y desfase de fechas. Las series de crecimiento se generan con todas las referencias y quedan fuera de la prueba independiente. La persona responsable revisa el contorno. Una superficie no determina toneladas.

## Qué mostrar al jurado

| Rúbrica | Evidencia a abrir |
|---|---|
| A · 25 | Flujo en vivo (15), módulos, pruebas, historial y CI de la rama presentada (10). |
| B · 25 | Mismos sitios y alternativa sin IA (8), ejecución y límites del modelo (12), resultados por sitio (5). Primer desempate por evidencia, luego flujo completo. |
| C · 20 | Problema y usuario local (10), cálculo y supuestos verificables (10). |
| D · 10 | Pitch de 3 minutos, demo de 1 minuto y 2 minutos de preguntas. Cualquier integrante debe explicar un fallo. |
| E · 10 | Fuentes autorizadas, datos anónimos, sesgos, aviso de incertidumbre y revisión humana. |
| F · 10 | Responsable de actualización y costo mensual de infraestructura, soporte, revisión y API, dividido entre toneladas verificadas solo si existen. |
| Bonus · hasta 5 | Mostrar con la red externa apagada el alcance probado. Un resumen en inglés por sí solo no demuestra soporte integrado. |

**Ensayo de 60 segundos.** 0–10 s, operador y procedencia de la oferta. 10–30 s, variar capacidad y comparar cantidades. 30–40 s, explicar el límite y la decisión humana. 40–55 s, mostrar una referencia real y los dos métodos territoriales si están integrados. 55–60 s, distinguir estimación de pesaje. Si falta la evaluación, mostrar el inventario real y declarar qué evidencia queda pendiente. Evitar presentar archivos precalculados como inferencia en vivo.
