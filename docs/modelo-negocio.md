# Modelo de negocio — Minka

> Todos los precios son **hipótesis a validar en el piloto**. Las referencias de mercado se citan donde existen.

## 1. El problema económico

El orgánico pesa mucho y vale poco por kilo. Recogerlo casa por casa no cierra como negocio de reventa, a diferencia del plástico, el cartón o el aluminio. Por eso las plataformas de reciclables secos no lo trabajan.

**Minka no cobra por el kilo de residuo, sino por tres cosas:**

1. **La decisión:** aceptar más orgánico sin arruinar la pila.
2. **La trazabilidad:** demostrar cuántos kg se desviaron de verdad.
3. **La planificación:** dónde replicar y dónde hay demanda de compost.

## 2. Segmentos y propuesta de valor

| Segmento | Dolor | Qué le da Minka | Quién paga |
|---|---|---|---|
| **Plantas de compost** (municipales y privadas) | Aceptan poco porque el orgánico de mercado es muy húmedo y descompensado, y no tienen registro | Mezcla óptima diaria, laboratorio virtual, diagnóstico y registro de kg | La planta o el municipio |
| **Grandes generadores** (supermercados, hoteles, cadenas de restaurantes, juguerías, agroindustria) | Pagan por botar orgánicos y no pueden demostrar su gestión | Minka Conecta los asigna a una planta y entrega un certificado de kg desviados | El generador |
| **Gobernaciones, MMAyA y cooperación** (Helvetas, Swisscontact, CAF) | Inventario estático y sin medición del crecimiento; no saben dónde invertir | Territorio: botaderos medidos por satélite, orgánico desviable, demanda agrícola cercana | El presupuesto público o el proyecto de cooperación |
| **Agricultores** | Suelos con poca materia orgánica; abono caro | Acceso a compost cercano con dosis orientativa | Compran el compost, con comisión para Minka |

## 3. A quién vendemos primero y cómo llegamos

No vendemos a todos a la vez. El orden sigue quién **compra rápido** y quién **valida el producto**:

| Orden | Cliente | Por qué primero | Cómo llegamos |
|---|---|---|---|
| 1 | **Cooperación que ya financia compostaje** (Swisscontact, programa Ciudades Circulares 2023–2028, con EMACRUZ) | Ya tiene presupuesto para plantas de compost en Santa Cruz; puede pagar el piloto sin licitación | Presentar el demo con datos reales de Santa Cruz y proponer un piloto de 6 meses en la planta del Jardín Botánico |
| 2 | **Planta piloto** (Jardín Botánico) | Es quien usa Mezcla todos los días y nos da las mediciones locales | El piloto lo financia la cooperación; la planta pone el uso y los datos |
| 3 | **Grandes generadores privados** de Santa Cruz (supermercados, hoteles, juguerías, mercados mayoristas) | Deciden rápido, pagan por la trazabilidad y necesitan reportar su gestión de residuos | Conecta les da un certificado de kg orgánicos entregados a una planta. Empezamos con 5 a 10, cerca de la planta piloto |
| 4 | **Gobernación de Santa Cruz y otros departamentos** | Ciclo de compra más lento, pero el valor de Territorio crece con cada departamento | Entregar gratis el informe de los 49 botaderos de Santa Cruz y, con eso, ofrecer la licencia a otros departamentos |
| 5 | **Agricultores** | Necesitan que primero haya compost disponible | Registro gratis de demanda; comisión cuando se vende compost |

**El usuario y el que paga no siempre son el mismo.** La planta usa Minka, pero al inicio paga la cooperación; los generadores pagan por la trazabilidad y con eso llega más residuo a la planta.

## 4. Fuentes de ingreso (hipótesis)

| Línea | Forma | Precio hipótesis | Referencia |
|---|---|---|---|
| **Minka Planta** | Suscripción mensual por planta | Bs 400–1.000/mes | Costo marginal casi nulo (sin tokens en el cálculo principal) |
| **Minka Conecta (trazabilidad)** | Suscripción mensual por sede generadora | Bs 300–1.500/mes | Green Way cobra Bs 700–2.500/mes por trazabilidad de reciclables secos |
| **Minka Territorio** | Licencia anual por departamento o por proyecto | A definir con el piloto | Reemplaza brigadas de campo para actualizar el inventario |
| **Comisión por compost** | % sobre el compost vendido vía Minka | 5–10 % | Venta de abono por bolsa en Bolivia |
| **Futuro: verificación (MRV)** | Medición antes/después para proyectos con financiamiento climático (metano evitado) | No prometido | El satélite y el balance de masa dan evidencia verificable |

## 5. Estructura de costos

| Costo | Estimación |
|---|---|
| Imágenes Sentinel-2, SoilGrids, NASA POWER, WorldCover | **$0** (datos abiertos) |
| Servidor pequeño (API + mapa + base de datos) | ≈ US$20–40/mes |
| Tokens de LLM (Doctor, por planta, 300 diagnósticos/mes) | ≈ US$14/mes con Claude Opus 5.5 · ≈ US$0,35/mes con Claude Haiku 5.5 |
| Segmentación satelital | Cómputo local; actualización anual o semestral |
| Soporte y calibración por planta | El costo principal: tiempo del equipo en el piloto |

## 6. Frente a Green Way

| | Green Way | Minka |
|---|---|---|
| Material | Reciclables secos | **Orgánicos** (52 % de los residuos) |
| Cliente que paga | Empresas (trazabilidad), venta de material | Plantas, generadores, sector público y cooperación |
| Producto central | Recojo, app de recolectores, puntos, tienda | Decisión de mezcla, laboratorio virtual, satélite, trazabilidad orgánica |
| Relación | — | **Complementaria**: no competimos por el mismo residuo, y una integración futura es posible |

## 7. Métricas clave

- **kg orgánicos desviados verificados** (la métrica norte), separados en estimado, recibido y aprovechado.
- kg adicionales aceptados por planta por día.
- Plantas activas, generadores conectados, % de entregas confirmadas.
- Costo por tonelada desviada.

## 8. Adopción y mantenimiento después del evento

- **Primer usuario:** la planta del Jardín Botánico (EMACRUZ y Swisscontact, programa Ciudades Circulares, 2023–2028).
- **Mantenimiento:**
  - los perfiles de materiales se actualizan con mediciones locales;
  - Territorio se recalcula automáticamente con imágenes nuevas;
  - el código es modular y los datos tienen fuentes versionadas.
- **Escala:** otras plantas (La Paz, Cochabamba, Tarija) y los 301 botaderos del inventario nacional.

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| Pocos datos locales de humedad y C/N | Piloto con mediciones; rangos e incertidumbre visibles |
| La planta no tiene capacidad física, no solo un problema de mezcla | Minka lo detecta y lo reporta como déficit de capacidad, que sirve para decidir una ampliación |
| Pocos compradores de compost | Registrar intención; no vender estimaciones como contratos |
| Ciclos de compra pública lentos | Empezar con cooperación y generadores privados |

## 10. Capital semilla: cuánto y en qué

**Monto pedido (hipótesis): US$ 10.000 para 12 meses.** Alcanza para probar con datos propios que Minka aumenta los kg que acepta una planta, y para tener los primeros clientes que pagan.

| Uso | % | Monto | Para qué |
|---|---|---|---|
| Piloto en la planta del Jardín Botánico | 30 % | US$ 3.000 | Análisis de laboratorio de C/N y humedad de los 10 residuos más comunes, termómetros y medidor de humedad para la pila, balanza. Reemplaza los perfiles de Cornell por **mediciones de Santa Cruz** |
| Equipo (2 personas, medio tiempo, 6 meses) | 40 % | US$ 4.000 | Terminar Conecta, Visión y Doctor; acompañar a la planta y a los generadores |
| Validación de Territorio en campo | 10 % | US$ 1.000 | Visitar 12 botaderos con el técnico de la Gobernación y dibujar sus contornos con fecha conocida |
| Servidor, dominio y servicios por 12 meses | 5 % | US$ 500 | API, mapa y base de datos; tokens del Doctor |
| Comercial: primeros generadores | 10 % | US$ 1.000 | Visitas, material, certificados piloto para 5 a 10 generadores |
| Constitución legal y contingencia | 5 % | US$ 500 | |

**Hitos medibles** (cada uno con su fuente de datos):

| Mes | Hito | Cómo se mide |
|---|---|---|
| 3 | La planta piloto usa Mezcla a diario | kg aceptados por día frente a los 3 meses anteriores (registro de la planta) |
| 6 | 5 generadores conectados y el primer certificado emitido | Entregas confirmadas en Conecta |
| 9 | Informe de los 49 botaderos de Santa Cruz validado en campo y entregado a la Gobernación | IoU de la IA con 12 o más contornos de campo |
| 12 | 3 plantas y 10 generadores pagando | Ingresos recurrentes |

**Punto de equilibrio (hipótesis):** con 10 plantas a Bs 700 al mes y 20 generadores a Bs 800 al mes, Minka factura Bs 23.000 al mes. Eso cubre el servidor y un equipo pequeño, porque el costo de cada cliente nuevo es casi nulo: datos abiertos y cálculo sin tokens.

**Si no hay capital semilla:** el piloto se puede hacer igual con la cooperación pagando solo las mediciones de laboratorio, y el equipo trabajando a tiempo parcial. Tarda más, pero el producto no depende de inversión grande.
