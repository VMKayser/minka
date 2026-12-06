# Arquitectura de Software y Guía de Integración — Minka

> **Documento obligatorio para desarrolladores y agentes de IA** antes de crear ramas, endpoints o pantallas nuevas.
> **Lectura relacionada:** [Documento técnico](documento-tecnico.md) · [Normas de diseño UX/UI](diseno.md) · [Validación y defensa](validacion.md) · [Cómo contribuir](../CONTRIBUTING.md) · [Reglas para agentes](../AGENTS.md)

---

## 1. Principio de arquitectura para la hackathon

Minka usa un **monorepo liviano con un solo servidor FastAPI** que sirve tanto la API JSON como la interfaz web estática (HTML + CSS + JS sin bundler + MapLibre). El procesamiento satelital pesado (descarga Sentinel-2 y entrenamiento/inferencia por sitio y año) corre **fuera de línea en `scripts/`** y escribe artefactos livianos y verificables en `data/resultados/territorio/`.

```mermaid
flowchart TB
  subgraph Usuarios
    O[Operador de planta]
    T[Técnico territorial]
    G[Generador / Mercado]
  end

  subgraph Web["frontend/ (HTML · CSS · JS · MapLibre)"]
    UI[Pestañas: Territorio · Conecta · Mezcla · nuevos módulos]
  end

  subgraph API["backend/minka/api.py (FastAPI + Pydantic)"]
    R_MEZ[Rutas /api/mezcla y /api/materiales]
    R_TER[Rutas /api/territorio/* + /imagenes]
    R_CON[Rutas /api/conecta/*]
    R_NEW[APIRouters nuevos: /api/lab, /api/doctor, /api/vision, /api/impacto]
  end

  subgraph Dominio["backend/minka/ (lógica desacoplada)"]
    MEZ[mezcla.py · LP HiGHS · sin IA]
    TER[territorio/ · sitios, indices, segmentacion RF, imagenes]
    CON[conecta/ · reparto entre plantas con Mezcla]
    MOD[Módulos pendientes: lab/ · doctor/ · vision/ · impacto/]
  end

  subgraph Batch["scripts/ (procesamiento offline)"]
    S_DL[descargar_sentinel.py]
    S_EV[evaluar_territorio.py]
    S_OSM[actualizar_referencias_osm.py]
  end

  subgraph Datos["data/"]
    RAW[(data/raw/s2/*.npz · ignorado en git)]
    INV[(data/inventario/ + data/referencia/ · en git)]
    RES[(data/resultados/territorio/ · JSON, GeoJSON, JPG)]
  end

  O --> UI
  T --> UI
  G --> UI
  UI -->|HTTP JSON| API
  R_MEZ --> MEZ
  R_TER --> TER
  R_CON --> CON
  CON --> MEZ
  R_NEW --> MOD
  TER --> INV
  R_TER -. lectura .-> RES
  S_DL --> RAW
  RAW --> S_EV
  INV --> S_EV
  S_OSM --> INV
  S_EV --> RES
```

### Decisiones de arquitectura (ADRs del evento)

1. **Sin migración a React/Vite/Docker/PostGIS durante el evento:** la especificación general (*BIOVERSE AI*) contempla React + TypeScript + PostGIS + colas como evolución post-hackathon. Hoy conservamos **HTML/JS sin compilación y FastAPI directo** porque cualquier compañero o agente puede correr todo con `uvicorn minka.api:app --reload` en 10 segundos y el CI ejecuta en menos de 1 minuto.
2. **Precomputación satelital en `scripts/`:** nunca descargar Sentinel-2 ni entrenar Random Forest dentro de un request HTTP. `evaluar_territorio.py` genera `evaluacion.json`, `crecimiento.json`, `contornos.geojson` y los `imagenes/<sitio>/<anio>.jpg` (ya versionados en `develop` para los 49 sitios de Santa Cruz).
3. **Cálculos críticos deterministas:** Mezcla (`linprog`), Lab (`solve_ivp`), áreas geoespaciales (`pyproj`/`shapely`) e Impacto son funciones puras en Python testeadas sin red.
4. **Persistencia simple para nuevos módulos con escritura (Conecta/Impacto):** usar SQLite local (o JSON con bloqueo/transacción atómica en `data/local/` ignorado o semillas en `data/<modulo>/`) con restricciones de unicidad por `evento_id`. Migrar a PostgreSQL/PostGIS solo post-evento.
5. **Nombres en español:** módulos, endpoints, campos JSON, pruebas y commits en español, consistentes con `mezcla.py` y `territorio/`.

---

## 2. Estructura real del repositorio y propiedad de archivos

> **Importante para agentes:** el PDF técnico de referencia mostraba carpetas tipo `apps/web/` y `backend/app/services/`. **NO crear esas carpetas.** La estructura oficial del repositorio es la siguiente:

```text
minka/
├── AGENTS.md                         # Reglas globales para todos los agentes
├── CLAUDE.md                         # Importa @AGENTS.md
├── CONTRIBUTING.md                   # Ramas, commits, CI y code freeze (21:15)
├── README.md                         # Portada, estado, cifras verificadas y fuentes
├── .github/
│   ├── pull_request_template.md      # Checklist obligatorio de PR
│   └── workflows/ci.yml              # CI: ruff + pytest + higiene repo + declaración IA
├── backend/
│   ├── pyproject.toml                # Config ruff (line-length=110) y pytest
│   ├── requirements.txt              # Dependencias de ejecución
│   ├── requirements-dev.txt          # Dependencias + pytest + ruff + httpx
│   ├── minka/
│   │   ├── api.py                    # Punto de entrada FastAPI (monta routers)
│   │   ├── mezcla.py                 # Módulo 4: optimizador lineal (listo)
│   │   ├── territorio/               # Módulo 1 y 7:
│   │   │   ├── sitios.py             #   Inventario 49 sitios + coordenada dudosa
│   │   │   ├── sentinel.py           #   Descarga STAC Sentinel-2 L2A + offset 04.00
│   │   │   ├── indices.py            #   6 bandas → 13 features espectrales y textura
│   │   │   ├── segmentacion.py       #   Umbral vs RF, posproceso, calidad y LOSO
│   │   │   ├── imagenes.py           #   RGB 1–99% compartido + JPEG + esquinas
│   │   │   └── agricultura.py        #   [Pendiente] SoilGrids + WorldCover (Módulo 7)
│   │   ├── conecta/                  # Módulo 3: reparto entre plantas con Mezcla (listo)
│   │   │   └── __init__.py           #   evaluar_planta, asignar, cargar_plantas
│   │   ├── lab/                      # [Pendiente] Módulo 5: cinética / replay
│   │   ├── doctor/                   # [Pendiente] Módulo 6: reglas + RAG con citas
│   │   ├── vision/                   # [Pendiente] Módulo 2: clasificación por foto
│   │   └── impacto/                  # [Pendiente] Módulo 8: balance en 3 niveles
│   └── tests/
│       ├── test_mezcla.py            # Pruebas unitarias Mezcla (sin red)
│       ├── test_territorio.py        # Pruebas unitarias Territorio (sin red)
│       ├── test_conecta.py           # Pruebas unitarias Conecta (60 escenarios, sin red)
│       ├── test_api.py               # Pruebas de integración FastAPI (sin red)
│       └── test_<modulo>.py          # Una suite nueva por cada módulo agregado
├── frontend/
│   ├── index.html                    # Pestañas y contenedores por vista (abre en Territorio)
│   ├── styles.css                    # Tokens visuales de docs/diseno.md
│   ├── app.js                        # Núcleo actual (Territorio + Conecta + Mezcla)
│   └── <modulo>.js                   # Recomendado: 1 archivo JS por módulo nuevo
├── data/
│   ├── README.md                     # Licencias y trazabilidad de archivos en data/
│   ├── inventario/botaderos_301.csv  # Inventario MMAyA/Helvetas 2025
│   ├── referencia/                   # Polígonos humanos (OSM y opcional equipo)
│   ├── conecta/                      # Mercados OSM (55) y plantas reales con fuente (4)
│   ├── resultados/territorio/        # Derivados reproducibles (JSON, GeoJSON, JPG)
│   └── raw/                          # [IGNORADO POR GIT] Sentinel-2 .npz, rasters
├── scripts/
│   ├── descargar_sentinel.py         # Descarga Sentinel-2 a data/raw/s2/
│   ├── evaluar_territorio.py         # Evalúa LOSO y genera data/resultados/territorio/
│   ├── actualizar_referencias_osm.py # Trae landuse=landfill de OSM (excluye conflictos)
│   ├── actualizar_mercados_osm.py    # Trae mercados de Santa Cruz de OSM (ODbL)
│   └── contar_tokens_claude.py       # Conteo de tokens para docs/declaracion-ia.md
├── deploy/                           # Instalador para un servidor Linux: systemd + Caddy (HTTPS)
└── docs/
    ├── documento-tecnico.md          # Especificación científica y funcional (8 módulos)
    ├── arquitectura.md               # Este documento (contratos e integración)
    ├── diseno.md                     # Normas UX/UI, tokens, accesibilidad y copy
    ├── validacion.md                 # Evidencia, baseline sin IA, aceptación y demo
    ├── modelo-negocio.md             # Segmentos, precios hipótesis, costos y semilla
    ├── territorio-dibujo.md          # Guía manual para dibujar referencias en OSM
    ├── despliegue.md                 # Cómo instalar y actualizar Minka en un servidor (EC2)
    └── declaracion-ia.md             # Registro obligatorio de herramientas/modelos/tokens
```

---

## 3. Reglas anti-conflicto para trabajar en paralelo con múltiples agentes

Cuando varias personas y agentes trabajan al mismo tiempo sobre ramas `feature/<modulo>-<tema>`, la principal causa de pérdida de tiempo son los conflictos de merge en `api.py`, `frontend/app.js`, `frontend/styles.css` y `backend/tests/test_api.py`. Sigue estas 5 reglas:

1. **Cada módulo nuevo expone su propio `APIRouter`:** crear `backend/minka/<modulo>/router.py` con `router = APIRouter(prefix="/api/<modulo>", tags=["<modulo>"])`. En `backend/minka/api.py` solo se agregan **2 líneas** (`from minka.<modulo>.router import router as ...` y `app.include_router(...)`).
2. **Cada módulo nuevo crea su propio archivo de pruebas:** `backend/tests/test_<modulo>.py`. No mezclar pruebas de módulos nuevos al final de `test_api.py` si otro compañero está tocando ese archivo.
3. **Cada pestaña nueva en frontend va en su propio JS:** crear `frontend/<modulo>.js`, importarlo en `frontend/index.html` con `<script src="/static/<modulo>.js"></script>` y reutilizar las utilidades globales (`$`, `$$`, `el`, `fmt`, `api`, `avisar`) y los tokens CSS de `frontend/styles.css` (ver [docs/diseno.md](diseno.md)).
4. **No modificar contratos existentes sin avisar:** las rutas `/api/salud`, `/api/materiales`, `/api/mezcla/*`, `/api/territorio/*` y `/imagenes/*` están vivas y testeadas. Solo se extienden de forma retrocompatible (nuevos campos opcionales con valor por defecto).
5. **No commitear archivos pesados (> 5 MB) ni secretos:** el CI falla automáticamente si detecta `.env` o archivos `> 5 MB` (`.github/workflows/ci.yml`). Todo dato pesado va en `data/raw/` con un script reproducible en `scripts/`.

---

## 4. Contratos REST actuales (verificados en `develop`)

Swagger interactivo local: `http://localhost:8000/docs`.

| Método y ruta | Estado | Entrada | Salida y comportamiento |
|---|---|---|---|
| `GET /api/salud` | Activo | — | `{"ok": true}` |
| `GET /api/materiales` | Activo | — | Lista de perfiles `Material` (`clave`, `nombre`, `n_pct`, `cn`, `humedad_pct`, `fuente`) |
| `GET /api/mezcla/demo` | Activo | — | Escenario precargado (`disponibles`, `capacidad_kg`, `receta`) reenviable tal cual a `POST /api/mezcla` |
| `POST /api/mezcla` | Activo | `disponibles[{clave, kg>=0, entrante}]`, `capacidad_kg>0`, `rangos?`, `receta?` | `optimizada`, `receta_fija` (o `null`), `rangos`, `mejora_kg`, `mejora_pct`. Error `422` si clave desconocida o número inválido. `200` con `cumple=false` si no hay mezcla factible. |
| `GET /api/territorio/sitios` | Activo | `?departamento=Santa%20Cruz` | GeoJSON `FeatureCollection` de puntos (`id`, `departamento`, `municipio`, `poblacion`, `tipo`, `coordenada_dudosa`). Coordenadas `[lon, lat]`. |
| `GET /api/territorio/referencia` | Activo | — | GeoJSON de contornos humanos en OSM (ODbL), excluyendo sitios fuera de alcance. |
| `GET /api/territorio/evaluacion` | Activo | — | `evaluacion.json`: `por_sitio[]`, `resumen` (IoU mediana, error área %, IC 95 %, Wilcoxon, nota) y `descartadas[]`. Sin archivo: `{"disponible": false}`. |
| `GET /api/territorio/contornos` | Activo | — | GeoJSON `FeatureCollection` con capas `referencia`, `umbral`, `rf` y `estimado` (con propiedad `anio`). Sin archivo: colección vacía. |
| `GET /api/territorio/crecimiento` | Activo | — | `crecimiento.json`: `error_area_mediano_pct`, `nota` y `sitios[id]` con `municipio`, `tipo`, `area_ha_por_anio`, `revisar` (`str \| null`), `esquinas` (4 pares `[lon, lat]` para `image` source de MapLibre) y `escenas`. |
| `GET /api/territorio/equipo` | Activo | — | GeoJSON de los contornos que dibujó el equipo en el modo Dibujar (`sitio_id`, `municipio`, `anio_imagen`, `fondo`, `fecha_fondo`, `area_ha`, `fuente`, `fecha`). |
| `PUT /api/territorio/equipo/{sitio_id}` | Activo | `anio_imagen` (2018…2026, años pares), `fondo` (`Esri World Imagery` o `Sentinel-2`), `coordenadas[[lon, lat]]` (3 a 500), `fecha_fondo?` | Guarda o reemplaza el contorno del sitio en `data/referencia/poligonos_equipo.geojson`. `422` si se cruza consigo mismo, mide menos de 0,1 ha o más de 200 ha, o está a más de 3 km del sitio. |
| `DELETE /api/territorio/equipo/{sitio_id}` | Activo | — | Borra el contorno del equipo de ese sitio. `404` si no hay. |
| `GET /imagenes/{sitio_id}/{anio}.jpg` | Activo | — | Imagen Sentinel-2 color natural (`320 × 320` px) con estiramiento `1–99 %` común por sitio. |
| `GET /api/conecta/plantas` | Activo | — | `nota` + plantas reales (`id`, `nombre`, `lat`, `lon`, `capacidad_libre_kg`, `stock`, `operador`, `metodo`, `capacidad_kg_dia` (null si no está publicada), `capacidad_nota`, `fuentes`, `mezcla` (false si no hace compost), `recibe_materiales`, `solo_origenes`). `PUT /api/conecta/plantas/{id}/reporte` guarda lo que la planta reporta hoy. |
| `GET /api/conecta/mercados` | Activo | — | GeoJSON `FeatureCollection` de los 55 mercados de Santa Cruz de la Sierra (OpenStreetMap, ODbL). |
| `POST /api/conecta/asignar` | Activo | `material`, `kg (0..100000]`, `lat`, `lon`, `origen?`, `origen_id?` (id OSM del mercado) | Evalúa cada planta con `mezcla.optimizar` y reparte por distancia por carretera (`data/conecta/rutas_osrm.json`; cada opción trae `distancia_fuente` `ruta` o `estimada`, `minutos` y `ruta` `[[lon, lat], …]`): `opciones[]`, `plan[]`, `aceptado_kg`, `sobrante_kg`, `km_totales`, `un_solo_viaje`, `linea_base`, `mejora_kg`. Error `422` si material desconocido. |
| `GET /api/conecta/entregas` | Activo | — | Lista de entregas registradas (se guardan con los reportes de las plantas en `data/conecta/registro_local.json`, ignorado por git) (`id`, `origen`, `material`, `kg`, `planta_id`, `planta`, `distancia_km`, `estado`, `kg_recibidos`, `creada`). |
| `POST /api/conecta/entregas` | Activo | `origen`, `material`, `kg`, `planta_id`, `planta?`, `distancia_km?` | Registra entrega con `estado="pendiente"` y `kg_recibidos=null`. |
| `POST /api/conecta/entregas/{id_entrega}/recibir` | Activo | `kg_recibidos >= 0` | Confirma recepción (`estado="recibida"`) con peso real de balanza. Error `404` si no existe. |
| `POST /api/vision/sugerir` | Activo (requiere `requirements-vision.txt`) | `imagen` (data URL o base64) | `sugerencias[3]{clave, nombre, probabilidad}`, `posible_plastico` (`bool`), `modelo`. `503` si Visión no está instalada; `422` si la imagen no se lee. |
| `GET /api/vision/evaluacion` | Activo | — | Resultado de `scripts/evaluar_vision.py` sin el detalle por foto. Además carga CLIP en segundo plano. |

### Reglas de consumo para clientes (frontend y otros módulos)

- **Unidades:** siempre `kg` para masas, `ha` para superficies, `%` explícito en nombres que acaben en `_pct` (ej. `humedad_pct`), fracción `0–1` en campos `_frac`, fechas en ISO 8601.
- **Comparación válida en Mezcla:** solo mostrar ganancia porcentual cuando `receta_fija` exista, `receta_fija.cumple === true` y `receta_fija.aceptado_kg > 0`.
- **Incertidumbre en Territorio:** cuando `sitios[id].revisar != null`, mostrar el motivo textual al usuario y **no sumar** esa serie a los KPIs agregados.
- **Degradación elegante:** si falla el mapa o no hay internet para tiles Esri/OSM, la pestaña **Mezcla** y los endpoints locales deben seguir operando normalmente.

---

### 4.1 Endpoints activos de Lab, Doctor, Agricultura, Impacto y Mezcla ampliada (PR #18)

Están implementados en `backend/minka/api.py` (no en un `router.py` propio) y probados en `backend/tests/test_api.py`, `test_lab.py`, `test_doctor.py`, `test_agricultura.py` e `test_impacto.py`. Reemplazan a los contratos planeados de la sección 5 para estos módulos.

| Endpoint | Qué hace |
|---|---|
| `GET /api/mezcla/perfiles` | Perfiles de mezcla por tipo de residuo |
| `POST /api/mezcla/balance` | C/N y humedad de una mezcla dada (`kg` por material) |
| `POST /api/mezcla/recomendar` | Mezcla recomendada por tipo de residuo, paso a paso y plan de control |
| `GET /api/lab/referencias` | Datos de referencia del Lab (clima NASA POWER, experimentos LCMS-2024 y Rosa 2024) |
| `GET /api/lab/calibracion` | Validación cruzada dejando un tratamiento fuera: modelo calibrado, KMSWC sin calibrar y temperatura ambiente |
| `POST /api/lab/simular` | Simulación de la pila en 6 capas (hasta 56 días) con intervenciones |
| `GET /api/doctor/control` | Plan de control operativo de la guía MMAyA |
| `GET /api/doctor/evaluacion` | Doctor frente a reglas simples en 10 casos |
| `POST /api/doctor/diagnosticar` | Diagnóstico con citas a la guía MMAyA; se abstiene sin evidencia |
| `GET /api/territorio/agricultura/zonas` | Zonas agrícolas de Santa Cruz (SoilGrids + WorldCover) con puntaje |
| `POST /api/territorio/agricultura/dosis` | Dosis de compost por cultivo y superficie (MMAyA) |
| `POST /api/impacto/lote` | Balance de masa de un lote en 3 niveles |
| `POST /api/impacto/escenario` | Desvío adicional frente a la línea base, sin doble conteo |

## 5. Contratos estándar para los módulos en desarrollo

Los equipos/agentes que implementen los módulos pendientes deben adoptar estos contratos para integrarse limpiamente entre sí y con el frontend:

### 5.1 Minka Conecta — Extensiones futuras (ya tiene núcleo activo en `/api/conecta/*`)

Los endpoints de reparto y registro de entregas ya están activos en la sección 4. Hoy los reportes y las entregas se guardan en un archivo local. Para evolución a piloto: pasarlos a SQLite con `evento_id` idempotente, descontar cupo al reservar y registrar motivos de rechazo/cancelación.

### 5.2 Minka Lab (`backend/minka/lab/router.py`)

| Método y ruta | Acción | Contrato de salida |
|---|---|---|
| `GET /api/lab/experimentos` | Lista experimentos públicos disponibles para reproducción | `experimento_id`, `nombre`, `fuente`, `licencia`, `duracion_dias` |
| `POST /api/lab/simular` | Ejecuta reproducción o escenario con eventos (riego/volteo/clima) | `run_id`, `mode` (`"replay" \| "prediction" \| "illustrative"`), `model_version`, `source_ids[]`, `frames[{t_horas, capa, temp_c, agua_kg, humedad_frac, oxigeno_pct, vs_kg, masa_humeda_kg, altura_m}]`, `eventos[]`, `incertidumbre`, `advertencias[]` |

> **Regla:** en `frames`, todo campo no medido ni modelado va como `null`, nunca `0`.

### 5.3 Minka Doctor (`backend/minka/doctor/router.py`)

| Método y ruta | Acción | Contrato de salida |
|---|---|---|
| `POST /api/doctor/diagnosticar` | Evalúa síntomas + mediciones del lote con reglas + RAG | `hipotesis[]`, `verificaciones_previas[]`, `acciones[]`, `citas[{fuente, seccion, extracto}]`, `contraindicaciones[]`, `abstenido` (`bool`), `requiere_aprobacion: true`, `tokens_usados?` |

### 5.4 Minka Territorio · Agricultura (`backend/minka/territorio/agricultura.py`)

| Método y ruta | Acción | Contrato de salida |
|---|---|---|
| `GET /api/territorio/agricultura?sitio_id=<id>` | Resumen orientativo de suelo agrícola en radio de 20 km | `sitio_id`, `radio_km`, `area_agricola_ha`, `soc_mediana_g_kg`, `soc_q05`, `soc_q95`, `demanda_potencial_t_anio`, `fuentes: ["SoilGrids (CC BY 4.0)", "ESA WorldCover (CC BY 4.0)"]`, `nota: "Estimación orientativa a 250 m; no reemplaza análisis de laboratorio ni confirma compra."` |

### 5.5 Minka Visión (`backend/minka/vision/router.py`) — Activo

Ya está activo como `POST /api/vision/sugerir` (sección 4). Para el piloto: sumar el peso de la báscula, marcar vidrio, metal y aceite, y evaluar con fotos locales.

### 5.6 Minka Impacto (`backend/minka/impacto/router.py`)

| Método y ruta | Acción | Contrato de salida |
|---|---|---|
| `GET /api/impacto/resumen` | Devuelve balance en 3 niveles separados | `estimado_kg`, `recibido_kg`, `aprovechado_verificado_kg`, `rechazado_kg`, `desvio_incremental_kg`, `supuestos[]`, `nota` |

---

## 6. Reparto sugerido por frente y orden de prioridad

Para llegar sólidos al **code freeze de las 21:15**, priorizar en este orden:

| Prioridad | Frente | Carpeta principal | Criterio de "listo" |
|---|---|---|---|
| **P0** | **Mezcla** | `backend/minka/mezcla.py`, `frontend/` | Hecho; mantener comparación justa cuando falta receta fija y verificar 0 errores 422/500 |
| **P0** | **Territorio (contornos humanos)** | `data/referencia/`, `scripts/evaluar_territorio.py` | Subir de 3 a **12+ contornos dibujados por personas** (4 tipo A + 8 tipo B) para activar Wilcoxon (`n >= 6`) y regenerar resultados |
| **P1** | **Conecta + Impacto** | `backend/minka/conecta/`, `backend/minka/impacto/` | Conecta listo en `develop`; conectar registro de entregas con contadores de Impacto en 3 niveles |
| **P1** | **Territorio · Agricultura** | `backend/minka/territorio/agricultura.py` | Capa orientativa SoilGrids + WorldCover en radio 20 km sobre los sitios clave (Montero, Warnes, Cotoca, La Guardia) |
| **P1** | **Lab (reproducción)** | `backend/minka/lab/` | Reproducir 1 experimento real CC BY 4.0 con gráfica temporal + alerta por lluvia NASA POWER |
| **P2** | **Doctor / Visión / Bonus i18n-offline** | `backend/minka/doctor/`, `frontend/` | Solo si P0 y P1 están en verde en `develop`; empaquetar MapLibre en `frontend/vendor/` para demo offline real |

---

## 7. Checklist rápido antes de abrir un PR

1. Correr local desde `backend/`: `ruff check . && ruff format --check . && pytest -q`.
2. Si editaste JS, correr desde la raíz: `node --check frontend/app.js` (y cualquier `frontend/<modulo>.js`).
3. Comprobar que el frontend abre limpio en `http://localhost:8000` sin errores en consola y cumple [docs/diseno.md](diseno.md).
4. Actualizar [docs/declaracion-ia.md](declaracion-ia.md) con herramienta, modelo, qué se hizo y tokens si están disponibles (sin `Co-Authored-By:` en commits).
5. Abrir PR hacia `develop`, esperar CI en verde y hacer merge con **merge commit** (nunca squash).
