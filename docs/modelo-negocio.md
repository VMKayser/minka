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

## 3. Fuentes de ingreso (hipótesis)

| Línea | Forma | Precio hipótesis | Referencia |
|---|---|---|---|
| **Minka Planta** | Suscripción mensual por planta | Bs 400–1.000/mes | Costo marginal casi nulo (sin tokens en el cálculo principal) |
| **Minka Conecta (trazabilidad)** | Suscripción mensual por sede generadora | Bs 300–1.500/mes | Green Way cobra Bs 700–2.500/mes por trazabilidad de reciclables secos |
| **Minka Territorio** | Licencia anual por departamento o por proyecto | A definir con el piloto | Reemplaza brigadas de campo para actualizar el inventario |
| **Comisión por compost** | % sobre el compost vendido vía Minka | 5–10 % | Venta de abono por bolsa en Bolivia |
| **Futuro: verificación (MRV)** | Medición antes/después para proyectos con financiamiento climático (metano evitado) | No prometido | El satélite y el balance de masa dan evidencia verificable |

## 4. Estructura de costos

| Costo | Estimación |
|---|---|
| Imágenes Sentinel-2, SoilGrids, NASA POWER, WorldCover | **$0** (datos abiertos) |
| Servidor pequeño (API + mapa + base de datos) | ≈ US$20–40/mes |
| Tokens de LLM (Doctor, por planta, 300 diagnósticos/mes) | ≈ US$14/mes con Claude Opus 5.5 · ≈ US$0,35/mes con Claude Haiku 5.5 |
| Segmentación satelital | Cómputo local; actualización anual o semestral |
| Soporte y calibración por planta | El costo principal: tiempo del equipo en el piloto |

## 5. Frente a Green Way

| | Green Way | Minka |
|---|---|---|
| Material | Reciclables secos | **Orgánicos** (52 % de los residuos) |
| Cliente que paga | Empresas (trazabilidad), venta de material | Plantas, generadores, sector público y cooperación |
| Producto central | Recojo, app de recolectores, puntos, tienda | Decisión de mezcla, laboratorio virtual, satélite, trazabilidad orgánica |
| Relación | — | **Complementaria**: no competimos por el mismo residuo, y una integración futura es posible |

## 6. Métricas clave

- **kg orgánicos desviados verificados** (la métrica norte), separados en estimado, recibido y aprovechado.
- kg adicionales aceptados por planta por día.
- Plantas activas, generadores conectados, % de entregas confirmadas.
- Costo por tonelada desviada.

## 7. Adopción y mantenimiento después del evento

- **Primer usuario:** la planta del Jardín Botánico (EMACRUZ y Swisscontact, programa Ciudades Circulares, 2023–2028).
- **Mantenimiento:**
  - los perfiles de materiales se actualizan con mediciones locales;
  - Territorio se recalcula automáticamente con imágenes nuevas;
  - el código es modular y los datos tienen fuentes versionadas.
- **Escala:** otras plantas (La Paz, Cochabamba, Tarija) y los 301 botaderos del inventario nacional.

## 8. Riesgos

| Riesgo | Mitigación |
|---|---|
| Pocos datos locales de humedad y C/N | Piloto con mediciones; rangos e incertidumbre visibles |
| La planta no tiene capacidad física, no solo un problema de mezcla | Minka lo detecta y lo reporta como déficit de capacidad, que sirve para decidir una ampliación |
| Pocos compradores de compost | Registrar intención; no vender estimaciones como contratos |
| Ciclos de compra pública lentos | Empezar con cooperación y generadores privados |
