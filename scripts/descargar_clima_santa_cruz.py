#!/usr/bin/env python3
"""Descarga datos climáticos diarios de NASA POWER para Santa Cruz de la Sierra.

Fuente: NASA Langley Research Center (LaRC) POWER Project (acceso abierto).
Variables:
  - T2M: temperatura media diaria a 2 m (°C)
  - T2M_MAX / T2M_MIN: máxima y mínima diaria (°C)
  - RH2M: humedad relativa diaria a 2 m (%)
  - PRECTOTCORR: precipitación diaria corregida (mm/día)
"""

import json
from pathlib import Path
from urllib.request import Request, urlopen

RAIZ = Path(__file__).resolve().parents[1]
SALIDA = RAIZ / "data" / "processed" / "clima_santa_cruz.json"

LAT = -17.7833
LON = -63.1821
INICIO = "20250101"
FIN = "20251231"
URL = (
    "https://power.larc.nasa.gov/api/temporal/daily/point"
    f"?parameters=T2M,T2M_MAX,T2M_MIN,RH2M,PRECTOTCORR&community=AG"
    f"&longitude={LON}&latitude={LAT}&start={INICIO}&end={FIN}&format=JSON"
)


def main() -> None:
    peticion = Request(URL, headers={"User-Agent": "Minka/1.0 (NASA POWER climate)"})
    with urlopen(peticion, timeout=35) as resp:
        crudo = json.loads(resp.read().decode("utf-8"))

    p = crudo["properties"]["parameter"]
    fechas = sorted(p["T2M"].keys())
    serie = []
    for f in fechas:
        t2m = p["T2M"][f]
        rh = p["RH2M"][f]
        prec = p["PRECTOTCORR"][f]
        if any(v is None or v <= -900 for v in (t2m, rh, prec)):
            continue
        serie.append(
            {
                "fecha": f"{f[:4]}-{f[4:6]}-{f[6:8]}",
                "t2m_c": round(float(t2m), 2),
                "t2m_max_c": round(float(p["T2M_MAX"][f]), 2),
                "t2m_min_c": round(float(p["T2M_MIN"][f]), 2),
                "rh2m_pct": round(float(rh), 2),
                "precipitacion_mm": round(float(prec), 2),
            }
        )

    # Identifica la ventana seca representativa (60 días) y la ventana lluviosa (60 días)
    t_media = sum(d["t2m_c"] for d in serie) / len(serie)
    rh_media = sum(d["rh2m_pct"] for d in serie) / len(serie)
    dias_lluvia = [d for d in serie if d["precipitacion_mm"] >= 10.0]

    # Ventana de 56 días con mayor lluvia acumulada (escenario lluvia real) y ventana típica seca
    mejor_lluvia = max(
        range(len(serie) - 56),
        key=lambda i: sum(d["precipitacion_mm"] for d in serie[i : i + 56]),
    )
    mejor_seca = min(
        range(len(serie) - 56),
        key=lambda i: sum(d["precipitacion_mm"] for d in serie[i : i + 56]),
    )

    salida = {
        "fuente": "NASA POWER (Agroclimatology, acceso abierto)",
        "url": URL,
        "licencia": "Acceso abierto (NASA)",
        "ubicacion": "Santa Cruz de la Sierra, Bolivia",
        "lat": LAT,
        "lon": LON,
        "periodo": f"{INICIO}-{FIN}",
        "n_dias": len(serie),
        "resumen_anual": {
            "t2m_media_c": round(t_media, 2),
            "rh2m_media_pct": round(rh_media, 2),
            "dias_lluvia_10mm": len(dias_lluvia),
            "precipitacion_total_mm": round(sum(d["precipitacion_mm"] for d in serie), 1),
        },
        "ventana_seca_56d": serie[mejor_seca : mejor_seca + 56],
        "ventana_lluviosa_56d": serie[mejor_lluvia : mejor_lluvia + 56],
    }
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(salida, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Clima guardado en {SALIDA} ({len(serie)} días, T media={t_media:.1f} °C)")


if __name__ == "__main__":
    main()
