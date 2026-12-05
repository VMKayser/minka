# Catálogo y Auditoría de Datos — Fase 0 (Módulos 4 al 8)

> Auditoría reproducible generada el 5 de diciembre de 2026 conforme a `AGENTS.md` y la especificación técnica de Minka / BIOVERSE AI.

## 1. Inventario de recursos descargados y verificados

| Recurso | Archivo local | Institución / Autor | Licencia | SHA-256 verificado | Formato y tamaño | Módulo usuario |
|---|---|---|---|---|---|---|
| **Cornell Appendix A (Table A.1)** | `data/raw/compost/cornell-apendice-a.pdf` | Cornell Waste Management Institute (1992) | Publicación académica | `292dc900896f7745c88894b56e2f211f10013863341b6087a0d3ff152f4f37a1` | PDF (3 págs., 450 KB) | Mezcla (BIO FORMULA) |
| **Guía MMAyA de Compostaje** | `data/raw/compost/mmaya-guia.pdf` | MMAyA / VAPSB Bolivia (2010) | Publicación pública oficial | `05a99b8dd671c4f22b001b566f7e311409c19064d226202cb4627417213f2e80` | PDF (58 págs., 2,95 MB) | Mezcla, Doctor, Agricultura |
| **Gastronomic Sector Waste** | `data/raw/compost/rosa-2024.xlsx` | Rosa et al. (2024), DOI `10.17632/bbwfrkr97n.1` | CC BY 4.0 | `84ba0b9bdc3c3c98dae93418edda1a10cd97a11cf1ac4d0d29213e8731ff363f` | XLSX (6 hojas, 40 KB) | Lab (BIO TWIN) |
| **LCMS Food Waste Compost** | `data/raw/compost/lcms-2024.zip` | Liu et al. (2024), DOI `10.17632/mszr2gddgj.1` | CC BY 4.0 | `9197c8bef4ff1d79055010697b814a2005faa6d052d35000b6799b1f166b84e4` | ZIP (9 archivos, 3,27 MB) | Lab (BIO TWIN) |
| **KMSWC (motor cinético base)** | `backend/minka/lab/kmswc/` | Zarif Tanzim Aziz, Md. Mahfuzur Rahman (2026) | MIT | Código fuente Python con `LICENSE` | Paquete Python | Lab (BIO TWIN) |
| **NASA POWER (Santa Cruz)** | `data/processed/clima_santa_cruz.json` | NASA LaRC POWER Project (2025) | Acceso abierto | Generado por `scripts/descargar_clima_santa_cruz.py` | JSON (365 días diarios) | Lab (BIO TWIN) |
| **SoilGrids v2.0 (Santa Cruz)** | `data/raw/agricultura/soilgrids.json` + `data/processed/zonas_agricolas_scz.json` | ISRIC (250 m) | CC BY 4.0 | `d7f532e712033322664fc32fa42c2f90a614bf186b7fa2a74e7a25eaa809c4b42` | JSON (SOC, pH, textura, BDOD + Q0.05/Q0.95) | Territorio · Agricultura |
| **ESA WorldCover 2021** | `data/raw/agricultura/worldcover.tif` + `data/processed/zonas_agricolas_scz.json` | ESA WorldCover v200 (10 m) | CC BY 4.0 | `2bee35935e6d5990772978181f6df1d0f130c8683925260912426851d98705e5` | GeoTIFF / JSON | Territorio · Agricultura |
| **Inventario Nacional de Botaderos** | `data/inventario/botaderos_301.csv` | MMAyA / Helvetas (2025) | Publicación pública | Versionado en repo | CSV (`;` · 301 filas) | Territorio, Impacto |

## 2. Unidades normalizadas y calidad de datos

- **Masa**: `kg` húmedos (`total_kg`), `kg` secos (`materia_seca_kg`), porcentaje de humedad en base húmeda (`%`), `%N` y `%C` en base seca.
- **Temperatura**: `°C`; **Tiempo**: `días` y `horas`; **Densidad**: `kg/m³` (convertida desde `lb/yd³` de Cornell con factor `0.593276`); **Superficie**: `m²` y `ha`.
- **Valores faltantes / limitaciones**:
  - Cornell Tabla A.1 no reporta densidad aparente ni humedad para todos los materiales (ej. café molido sin humedad/N; residuos de fruta y tomate sin densidad); esos campos permanecen `null` sin imputación.
  - `rosa-2024.xlsx` tiene 5 muestreos discretos (no serie diaria continua de temperatura) y la réplica 3 de cada tratamiento solo mide pH, CE e índice de germinación (`Moisture`, `C`, `N` son `null` en r3). Se promedian únicamente los valores disponibles sin imputación.
  - `lcms-2024.zip` tiene 35 días continuos (días 0–34) para 2 tratamientos (`FC`, `FS` × 3 réplicas + aire ambiente) y 4 etapas químicas (`CS1..4`, `LS1..4`). No se extrapolan comunidades bacterianas 16S a otros lotes.
  - `SoilGrids` (250 m) incluye incertidumbre explícita (`Q0.05`, `Q0.95`) y representa estimación espacial regional, no análisis de laboratorio de parcela.
  - `ESA WorldCover` (2021, clase 40 cropland) es cobertura preliminar y no representa catastro de propiedades ni intención de compra.

## 3. Recursos excluidos explícitamente

- **UC-Food-Waste** y **hafsa-kibria/Compost-Dataset**: excluidos por regla explícita del proyecto (`AGENTS.md` regla 2 y `README.md` sección 11) al carecer de licencia abierta clara.
- **Patiño-Forero Poultry Litter (`dgxxj2pk8s/2`)**: excluido por tratarse de cama avícola con restricción comercial en ficha, no comparable directamente con residuos orgánicos de mercados/restaurantes.
- **Google Maps / Google Earth**: prohibido su uso o trazado por términos de servicio (`AGENTS.md` regla 2).

## 4. Entorno de ejecución verificado

- **SO**: Windows 11 (`x86_64`), Python `3.12.16` en `backend/.venv`, Node `v22.20.0`, Git `2.44.0`, Docker `29.7.2`.
- **Dependencias backend**: `numpy`, `scipy`, `fastapi`, `uvicorn`, `scikit-learn`, `rasterio`, `pyproj`, `shapely`, `pystac-client`, `planetary-computer`, `pytest`, `ruff`, `httpx2`.
- **Pruebas base existentes**: 18/18 pruebas en `backend/tests/` (`test_mezcla.py`, `test_territorio.py`, `test_api.py`) y `ruff check . && ruff format --check .` aprobados antes de iniciar cambios de módulos.
