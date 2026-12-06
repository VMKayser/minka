"""Motor científico de simulación de compostaje aeróbico en 6 capas (BIO TWIN).

Combina:
1. Balances horarios de masa, sólidos volátiles (VS), agua, oxígeno y energía en 6 capas
   verticales basados en Bari & Koenig (2012) y la arquitectura de referencia KMSWC (MIT),
   corrigiendo el término conductivo respecto a la temperatura ambiente diaria ``T - T_amb(t)``.
2. Factores cinéticos documentados para humedad, temperatura, oxígeno y relación C/N.
3. Clima diario real de NASA POWER (Santa Cruz de la Sierra) para ventanas seca y lluviosa.
4. Intervenciones exactas en el día ``k`` (volteo, riego, incorporación de secos, aireación)
   preservando el historial previo sin reiniciar desde el día cero.

Las ecuaciones no certifican madurez agronómica ni ausencia de patógenos: cualquier lote real
requiere verificación de campo y laboratorio antes de su uso agrícola.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import numpy as np

from minka.lab.kmswc.application import stage_runner
from minka.lab.kmswc.domain.parameters import AirFlowSchedule, CompostParameters, Stage1Composition
from minka.mezcla import MATERIALES, Material, Rangos, fmt_es, resumen_mezcla

RAIZ = Path(__file__).resolve().parents[3]
CLIMA_PATH = RAIZ / "data" / "processed" / "clima_santa_cruz.json"

FUENTE_KMSWC = "KMSWC MIT (Zarif Tanzim Aziz et al., 2026) · referencia Bari & Koenig (2012)"
FUENTE_LCMS = "LCMS-food waste compost FCFS-NEW (2024), DOI 10.17632/mszr2gddgj.1 (CC BY 4.0)"
FUENTE_ROSA = "Rosa et al. (2024), DOI 10.17632/bbwfrkr97n.1 (CC BY 4.0)"
FUENTE_NASA = "NASA POWER Agroclimatology · Santa Cruz de la Sierra (2025)"

NUM_CAPAS = 6
DIAS_DEFECTO = 56  # 2 meses (~8 semanas: mesófila + termófila + enfriamiento + maduración)

# Parámetros cinéticos calibrados por mínimos cuadrados sobre LCMS-2024 (ver calibracion.py)
K_CALIBRADO = 0.00049
HL_CALIBRADO = 9500.0
KC_CALIBRADO = 0.0085
AIR_BASE_CALIBRADO = 2.4


@dataclass(frozen=True)
class Intervencion:
    """Intervención operativa aplicada en un día concreto sin reiniciar el lote."""

    dia: int
    tipo: Literal["volteo", "agregar_agua", "agregar_seco", "lluvia_fuerte", "ajustar_aireacion"]
    cantidad: float = 0.0  # kg para agua/seco, mm para lluvia, factor para aireación
    material_clave: str = "cascarilla_arroz"


@dataclass(frozen=True)
class EscenarioSimulacion:
    """Configuración completa de una corrida de BIO TWIN."""

    kg: dict[str, float]
    dias: int = DIAS_DEFECTO
    aireacion: Literal["pasiva_baja", "normal", "forzada"] = "normal"
    clima: Literal["templado_25c", "santa_cruz_seco", "santa_cruz_lluvioso"] = "santa_cruz_seco"
    protegida_lluvia: bool = True
    intervenciones: tuple[Intervencion, ...] = field(default_factory=tuple)
    personalizados: tuple[Material, ...] = field(default_factory=tuple)
    departamento: str | None = None
    region: str | None = None
    consultar_clima_en_vivo: bool = False
    auto_duracion: bool = False


def _cargar_clima_scz(modo: str) -> tuple[list[float], list[float], list[float]]:
    """Devuelve (temp_c, rh_frac, lluvia_mm) diarios para los días solicitados."""
    if modo == "templado_25c" or not CLIMA_PATH.exists():
        return [25.0] * 60, [0.70] * 60, [0.0] * 60
    datos = json.loads(CLIMA_PATH.read_text(encoding="utf-8"))
    clave = "ventana_lluviosa_56d" if modo == "santa_cruz_lluvioso" else "ventana_seca_56d"
    serie = datos.get(clave) or []
    if not serie:
        return [25.0] * 60, [0.70] * 60, [0.0] * 60
    temps = [float(d["t2m_c"]) for d in serie]
    rhs = [max(0.25, min(0.95, float(d["rh2m_pct"]) / 100.0)) for d in serie]
    lluvias = [float(d["precipitacion_mm"]) for d in serie]
    return temps, rhs, lluvias


def _serie_clima_regional(
    modo: str,
    departamento: str | None,
    region: str | None,
    *,
    consultar_en_vivo: bool = False,
) -> tuple[list[float], list[float], list[float], dict | None]:
    """Devuelve serie climática diaria adaptada a una región de Bolivia (NASA POWER)."""
    hay_region = bool((departamento and departamento.strip()) or (region and region.strip()))
    if not hay_region:
        t, rh, p = _cargar_clima_scz(modo)
        return t, rh, p, None

    from minka.territorio.regiones import resolver_contexto_regional

    ctx = resolver_contexto_regional(departamento, region, consultar_en_vivo=consultar_en_vivo)
    if not ctx or not ctx.get("encontrado"):
        t, rh, p = _cargar_clima_scz(modo)
        return t, rh, p, None

    c = ctx["clima"]
    if ctx["municipio"] == "Santa Cruz de la Sierra" and modo in ("santa_cruz_seco", "santa_cruz_lluvioso"):
        t, rh, p = _cargar_clima_scz(modo)
        return t, rh, p, ctx

    t_ann = float(c["t2m_c"])
    t_frio = float(c.get("t2m_mes_frio_c") or (t_ann - 2.5))
    t_cal = float(c.get("t2m_mes_calido_c") or (t_ann + 2.0))
    t_min = float(c.get("t2m_min_c") or (t_frio - 8.0))
    t_max = float(c.get("t2m_max_c") or (t_cal + 8.0))
    rh_ann = float(c["rh2m_pct"]) / 100.0

    if modo == "templado_25c":
        p_dia = max(0.0, float(c.get("precip_mm_dia") or 0.0))
        return (
            [round(t_ann, 2)] * 60,
            [round(max(0.25, min(0.95, rh_ann)), 3)] * 60,
            [round(p_dia, 2)] * 60,
            ctx,
        )

    temps_base, rhs_base, lluvias_base = _cargar_clima_scz(modo)
    t_obj = t_frio if modo == "santa_cruz_seco" else t_cal
    mean_t = sum(temps_base) / len(temps_base)
    temps = [round(max(t_min, min(t_max, t_obj + (v - mean_t) * 0.75)), 2) for v in temps_base]
    mean_rh = sum(rhs_base) / len(rhs_base)
    rh_shift = -0.05 if modo == "santa_cruz_seco" else 0.06
    rhs = [round(max(0.25, min(0.95, rh_ann + rh_shift + (r - mean_rh) * 0.6)), 3) for r in rhs_base]
    p_mes = float(
        (c.get("precip_mes_seco_mm") if modo == "santa_cruz_seco" else c.get("precip_mes_lluvioso_mm"))
        or (float(c.get("precip_anual_mm") or 0.0) / 12.0)
    )
    sum_p = sum(lluvias_base)
    target_sum = max(0.0, p_mes * (len(lluvias_base) / 30.0))
    if sum_p > 1e-3:
        lluvias = [round(lv * (target_sum / sum_p), 2) for lv in lluvias_base]
    else:
        lluvias = [round(max(0.0, p_mes / 30.0), 2) for _ in lluvias_base]
    return temps, rhs, lluvias, ctx


def _factor_cn(cn: float | None) -> tuple[float, str | None]:
    """Factor de limitación cinética por relación C/N inicial (documentado en MMAyA p. 19)."""
    if cn is None:
        return 0.0, "sin_cn"
    if 18.0 <= cn <= 32.0:
        return 1.0, None
    if cn < 18.0:
        # Exceso de nitrógeno: la reacción arranca rápido pero genera volatilización de NH3
        factor = max(0.55, cn / 18.0)
        return factor, "exceso_nitrogeno_amoniaco"
    # C/N alto (>32): limitación por falta de nitrógeno; descomposición lenta
    factor = max(0.18, (30.0 / cn) ** 1.25)
    return factor, "deficit_nitrogeno_lento"


def _fraccion_biodegradable(
    kg: dict[str, float],
    catalogo: dict[str, Material] | None = None,
) -> tuple[float, float, float]:
    """Estima (vs_pct, nvs_pct, fs_pct) sobre sólidos totales según tipo de sustrato."""
    cat = catalogo if catalogo is not None else MATERIALES
    seco_rapido = 0.0
    seco_lento = 0.0
    seco_inerte = 0.0
    for clave, valor in kg.items():
        if valor <= 0 or clave not in cat:
            continue
        m = cat[clave]
        seco = float(valor) * m.seco_por_kg
        if m.categoria == "cobertura_mineral":
            seco_inerte += seco
        elif m.categoria == "estructurante_seco":
            seco_lento += seco
        else:
            seco_rapido += seco
    total_seco = seco_rapido + seco_lento + seco_inerte
    if total_seco <= 0:
        return 50.0, 30.0, 20.0
    organico = max(1e-6, seco_rapido + seco_lento)
    frac_rapida = seco_rapido / organico
    frac_inerte_extra = (seco_inerte / total_seco) * 100.0
    # Fracción volátil biodegradable entre 42 % (muy leñoso) y 72 % (fresco de mercado), menos inerte
    fs_pct = round(min(85.0, 18.0 + 0.82 * frac_inerte_extra), 2)
    factor_org = max(0.05, (100.0 - fs_pct) / 82.0)
    vs_pct = round((42.0 + 30.0 * frac_rapida) * factor_org, 2)
    nvs_pct = round(max(0.0, 100.0 - vs_pct - fs_pct), 2)
    return vs_pct, nvs_pct, fs_pct


def _clasificar_fase(
    temp_c: float, humedad_pct: float, o2_pct: float, dia: int, peak_alcanzado: float
) -> str:
    if o2_pct < 6.0 or humedad_pct > 70.0:
        return "hipoxica_anaerobica"
    if humedad_pct < 32.0 and temp_c < 35.0:
        return "detenida_fria"
    if temp_c >= 45.0:
        return "termofila"
    if dia > 15 and peak_alcanzado >= 45.0:
        return "enfriamiento" if temp_c >= 31.0 else "maduracion"
    return "mesofila"


def _avanzar_hora_capas(
    vs: np.ndarray,
    nvs: np.ndarray,
    fs: np.ndarray,
    agua: np.ndarray,
    temp: np.ndarray,
    o2: np.ndarray,
    *,
    ta: float,
    rh: float,
    air_rate: float,
    k_cinetica: float,
    hl: float,
    kc: float,
    f_cn: float = 1.0,
    max_frac_bvs: float = 0.08,
    temp_min_offset: float = -3.0,
    temp_max_c: float = 78.0,
    aplicar_lixiviado: bool = True,
) -> None:
    """Avanza 1 hora el balance acoplado de masa, agua, O2 y energía en las 6 capas."""
    t_in = ta
    p_sat_in = 10 ** (8.896 - 2238.0 / (273.15 + t_in))
    hum_in = 0.622 * (rh * p_sat_in) / max(100.0, 760.0 - rh * p_sat_in)
    o2_in = 0.21
    air_d = max(0.9, 1.3009 - 0.0046 * t_in)
    mai = air_rate * air_d

    for capa in range(NUM_CAPAS):
        m_l = vs[capa] + nvs[capa] + fs[capa] + agua[capa]
        wc = 100.0 * agua[capa] / max(1e-6, m_l)
        f_h = 0.0 if wc < 30.0 else (1.0 if wc > 45.0 else (wc - 30.0) / 15.0)
        f_o = max(0.0, min(1.0, o2[capa] / 10.0))
        f_t = (
            0.0
            if temp[capa] > 68.0
            else max(0.0, (1.065 ** (temp[capa] - 25.0) - 1.25 ** (temp[capa] - 58.0)))
        )
        d_bvs = min(vs[capa] * max_frac_bvs, k_cinetica * f_cn * f_h * f_o * f_t * vs[capa])
        mao = mai + 0.5 * d_bvs

        p_sat_out = 10 ** (8.896 - 2238.0 / (273.15 + min(95.0, temp[capa])))
        hum_out = 0.622 * p_sat_out / max(100.0, 760.0 - p_sat_out)
        d_w = max(-agua[capa] * 0.1, min(agua[capa] * 0.5, (hum_out * mao - hum_in * mai) * 0.55))

        vs[capa] -= d_bvs
        agua_nueva = agua[capa] + 0.5 * d_bvs - d_w
        if aplicar_lixiviado:
            wc_tmp = 100.0 * agua_nueva / max(1e-6, vs[capa] + nvs[capa] + fs[capa] + agua_nueva)
            if wc_tmp > 78.0:
                agua_nueva *= 0.992
        agua[capa] = max(0.05, agua_nueva)

        m_nueva = vs[capa] + nvs[capa] + fs[capa] + agua[capa]
        cp = (fs[capa] * 0.8 + nvs[capa] * 1.6 + vs[capa] * 2.5 + agua[capa] * 4.2) / m_nueva
        q_bio = d_bvs * hl
        q_air = mai * 1.005 * (t_in - temp[capa])
        q_evap = d_w * (2502.1 - 2.4 * temp[capa])
        q_cond = kc * m_nueva * cp * (temp[capa] - ta)

        delta_t = (q_bio + q_air - q_evap - q_cond) / (m_nueva * cp + mao * 1.005)
        temp[capa] = max(ta + temp_min_offset, min(temp_max_c, temp[capa] + delta_t))
        o2[capa] = min(21.0, 100.0 * max(0.0, mai * o2_in - 1.3 * d_bvs) / max(1e-6, mao))

        mai = mao
        t_in = temp[capa]
        hum_in = hum_out
        o2_in = o2[capa] / 100.0


def simular_pila(escenario: EscenarioSimulacion) -> dict:
    """Simula la evolución de la pila en 6 capas verticales hasta 56 días (~2 meses).

    Retorna series diarias, perfiles por capa para el visor 3D, intervenciones aplicadas,
    alertas operativas y diagnóstico del resultado final.
    """
    if not (7 <= escenario.dias <= 120):
        raise ValueError("dias debe estar entre 7 y 120.")

    max_dias_loop = 105 if escenario.auto_duracion else escenario.dias

    catalogo = {**MATERIALES, **{m.clave: m for m in escenario.personalizados}}
    res = resumen_mezcla(escenario.kg, Rangos(), catalogo=catalogo)
    if res["total_kg"] <= 0:
        raise ValueError("La mezcla suma 0 kg; agrega materiales antes de simular.")

    total_kg = float(res["total_kg"])
    hum_ini = float(res["humedad_pct"])
    cn_ini = float(res["cn"]) if res["cn"] is not None else 25.0
    densidad_ini = float(res["densidad_estimada_kg_m3"] or 520.0)

    # Normalización de área de pila (kg/m² base ~600 kg/m² -> altura inicial proporcional 0,9-1,4 m)
    carga_m2 = 600.0
    area_m2 = total_kg / carga_m2
    altura_ini_m = round(min(1.5, max(0.6, (carga_m2 / max(300.0, densidad_ini)) * 0.95)), 3)

    vs_pct, nvs_pct, fs_pct = _fraccion_biodegradable(escenario.kg, catalogo=catalogo)
    f_cn, alerta_cn = _factor_cn(cn_ini)

    # Estado inicial de las 6 capas (en kg/m² por capa)
    capa_masa = carga_m2 / NUM_CAPAS
    agua = np.full(NUM_CAPAS, capa_masa * (hum_ini / 100.0), dtype=float)
    seco = capa_masa - agua
    vs = np.full(NUM_CAPAS, seco[0] * (vs_pct / 100.0), dtype=float)
    nvs = np.full(NUM_CAPAS, seco[0] * (nvs_pct / 100.0), dtype=float)
    fs = np.full(NUM_CAPAS, seco[0] * (fs_pct / 100.0), dtype=float)

    temps_amb, rhs_amb, lluvias_amb, ctx_reg = _serie_clima_regional(
        escenario.clima,
        escenario.departamento,
        escenario.region,
        consultar_en_vivo=escenario.consultar_clima_en_vivo,
    )
    t_amb_0 = temps_amb[0]
    temp = np.full(NUM_CAPAS, t_amb_0 + 2.0, dtype=float)
    o2 = np.full(NUM_CAPAS, 20.5 if hum_ini <= 65.0 else max(7.0, 20.5 - (hum_ini - 60.0) * 0.6))

    mapa_aire = {"pasiva_baja": 0.45, "normal": 1.0, "forzada": 1.45}
    factor_aire_usuario = mapa_aire[escenario.aireacion]

    # Agrupar intervenciones por día
    por_dia: dict[int, list[Intervencion]] = {}
    for iv in sorted(escenario.intervenciones, key=lambda x: x.dia):
        if 0 <= iv.dia <= max_dias_loop:
            por_dia.setdefault(iv.dia, []).append(iv)

    frames: list[dict] = []
    eventos_aplicados: list[dict] = []
    peak_temp_global = float(temp.mean())
    dias_termofilos = 0
    dias_hipoxicos = 0
    dias_estables_seguidos = 0
    dia_listo_estimado: int | None = None
    agua_anadida_total_kg = 0.0
    seco_anadido_total_kg = 0.0
    vs_inicial_kg = float(vs.sum() * area_m2)
    vs_prev_dia_kg = vs_inicial_kg
    vs_anadido_total_kg = 0.0
    agua_inicial_kg = float(agua.sum() * area_m2)
    masa_inicial_referencia = total_kg

    def registrar_frame(
        dia_idx: int, ta_dia: float, lluvia_dia: float, aire_factor_hoy: float | None = None
    ) -> None:
        nonlocal peak_temp_global, dias_termofilos, dias_hipoxicos
        nonlocal dias_estables_seguidos, dia_listo_estimado, vs_prev_dia_kg
        masa_capas = vs + nvs + fs + agua
        masa_total_m2 = float(masa_capas.sum())
        masa_hum_kg = masa_total_m2 * area_m2
        agua_total_kg = float(agua.sum() * area_m2)
        seco_total_kg = masa_hum_kg - agua_total_kg
        vs_total_kg = float(vs.sum() * area_m2)
        hum_prom = 100.0 * agua_total_kg / max(1e-6, masa_hum_kg)
        temp_prom = float(np.average(temp, weights=masa_capas))
        o2_prom = float(o2.mean())

        if temp_prom > peak_temp_global:
            peak_temp_global = temp_prom
        if dia_idx > 0:
            if temp_prom >= 45.0:
                dias_termofilos += 1
            if o2_prom < 6.0 or hum_prom > 70.0:
                dias_hipoxicos += 1

        # Contracción física de volumen acoplada a degradación de VS + pérdida de agua (ref. Rosa/KMSWC)
        perdida_vs_frac = max(0.0, 1.0 - vs_total_kg / max(1e-6, vs_inicial_kg + vs_anadido_total_kg))
        perdida_masa_frac = max(0.0, 1.0 - masa_hum_kg / max(1e-6, masa_inicial_referencia))
        contraccion = min(0.62, 0.55 * perdida_vs_frac + 0.35 * perdida_masa_frac)
        altura_actual = round(altura_ini_m * (1.0 - contraccion), 3)
        volumen_rel_pct = round(100.0 * (1.0 - contraccion), 1)
        fase = _clasificar_fase(temp_prom, hum_prom, o2_prom, dia_idx, peak_temp_global)

        # Factores cinéticos instantáneos reflejando exactamente las ecuaciones de _avanzar_hora_capas
        f_hum = 0.0 if hum_prom < 30.0 else (1.0 if hum_prom > 45.0 else (hum_prom - 30.0) / 15.0)
        f_o2 = max(0.0, min(1.0, o2_prom / 10.0))
        f_temp = (
            0.0 if temp_prom > 68.0 else max(0.0, (1.065 ** (temp_prom - 25.0) - 1.25 ** (temp_prom - 58.0)))
        )
        f_poro = 1.0 if hum_prom <= 62.0 else max(0.08, 1.0 - (hum_prom - 62.0) / 18.0)
        tasa_dia = max(0.0, vs_prev_dia_kg - vs_total_kg) if dia_idx > 0 else 0.0
        vs_prev_dia_kg = vs_total_kg
        agua_evap_acum = max(0.0, (agua_inicial_kg + agua_anadida_total_kg) - agua_total_kg)
        vs_deg_acum = max(0.0, (vs_inicial_kg + vs_anadido_total_kg) - vs_total_kg)

        # Avance biológico hacia humus maduro (acoplado a VS degradado y enfriamiento post-termófilo)
        enfriado = abs(temp_prom - ta_dia) <= 7.0 and temp_prom <= 35.0
        oxigeno_ok = o2_prom >= 14.0 and 30.0 <= hum_prom <= 65.0
        bio_suficiente = (dias_termofilos >= 3 and peak_temp_global >= 45.0) or (perdida_vs_frac >= 0.36)
        if 18.0 <= cn_ini <= 36.0 and dia_idx >= 28 and enfriado and oxigeno_ok and bio_suficiente:
            if perdida_vs_frac >= 0.25:
                dias_estables_seguidos += 1
                if dias_estables_seguidos >= 3 and dia_listo_estimado is None:
                    dia_listo_estimado = max(28, dia_idx - 1)
        elif not enfriado:
            dias_estables_seguidos = 0

        enfriamiento_post = (
            max(0.0, min(1.0, (peak_temp_global - temp_prom) / max(8.0, peak_temp_global - ta_dia)))
            if peak_temp_global >= 42.0
            else 0.0
        )
        progreso_bio = min(1.0, (perdida_vs_frac / 0.38) * 0.72 + enfriamiento_post * 0.28)
        if dia_listo_estimado is not None and dia_idx >= dia_listo_estimado:
            progreso_bio = 1.0
        elif fase in ("hipoxica_anaerobica", "detenida_fria"):
            progreso_bio = min(0.35, perdida_vs_frac * 1.4)

        aire_rel = (aire_factor_hoy if aire_factor_hoy is not None else factor_aire_usuario) * f_poro
        frames.append(
            {
                "dia": dia_idx,
                "t_horas": dia_idx * 24,
                "temp_c": round(temp_prom, 2),
                "temp_ambiente_c": round(ta_dia, 2),
                "lluvia_mm": round(lluvia_dia, 2),
                "humedad_pct": round(hum_prom, 2),
                "oxigeno_pct": round(o2_prom, 2),
                "masa_humeda_kg": round(masa_hum_kg, 1),
                "masa_seca_kg": round(seco_total_kg, 1),
                "vs_kg": round(vs_total_kg, 1),
                "agua_kg": round(agua_total_kg, 1),
                "agua_evaporada_acum_kg": round(agua_evap_acum, 1),
                "agua_anadida_acum_kg": round(agua_anadida_total_kg, 1),
                "vs_degradado_acum_kg": round(vs_deg_acum, 1),
                "tasa_degradacion_kg_dia": round(tasa_dia, 2),
                "altura_m": altura_actual,
                "volumen_relativo_pct": volumen_rel_pct,
                "progreso_compost_pct": round(progreso_bio * 100.0, 1),
                "fase": fase,
                "alerta_cn": alerta_cn,
                "factores_cineticos": {
                    "f_humedad": round(f_hum, 3),
                    "f_oxigeno": round(f_o2, 3),
                    "f_temperatura": round(f_temp, 3),
                    "f_cn": round(f_cn, 3),
                    "factor_porosidad": round(f_poro, 3),
                    "flujo_aire_rel": round(aire_rel, 3),
                },
                "eventos_dia": [e["detalle"] for e in eventos_aplicados if e["dia"] == dia_idx],
                "capas_temp_c": [round(float(x), 2) for x in temp],
                "capas_humedad_pct": [
                    round(float(100.0 * agua[i] / max(1e-6, masa_capas[i])), 1) for i in range(NUM_CAPAS)
                ],
                "capas_o2_pct": [round(float(x), 1) for x in o2],
            }
        )

    # Día 0 antes de avanzar
    registrar_frame(0, temps_amb[0], lluvias_amb[0] if not escenario.protegida_lluvia else 0.0)

    for dia in range(1, max_dias_loop + 1):
        idx_c = min(dia, len(temps_amb) - 1)
        ta = temps_amb[idx_c]
        rh = rhs_amb[idx_c]
        lluvia_mm = lluvias_amb[idx_c] if not escenario.protegida_lluvia else 0.0

        # Aplicar intervenciones exactas al inicio del día `dia`
        for iv in por_dia.get(dia, []):
            if iv.tipo == "volteo":
                for arr in (vs, nvs, fs, agua, temp):
                    arr[:] = float(arr.mean())
                o2[:] = 20.0
                eventos_aplicados.append(
                    {"dia": dia, "tipo": "volteo", "detalle": "Volteo y homogeneización de 6 capas"}
                )
            elif iv.tipo == "agregar_agua" and iv.cantidad > 0:
                agua_m2_add = iv.cantidad / area_m2
                agua[-1] += agua_m2_add * 0.55
                agua[-2] += agua_m2_add * 0.45
                agua_anadida_total_kg += iv.cantidad
                eventos_aplicados.append(
                    {"dia": dia, "tipo": "agregar_agua", "detalle": f"+{iv.cantidad:.0f} kg de agua"}
                )
            elif iv.tipo == "agregar_seco" and iv.cantidad > 0 and iv.material_clave in catalogo:
                mat = catalogo[iv.material_clave]
                masa_m2_add = iv.cantidad / area_m2
                add_agua = masa_m2_add * mat.agua_por_kg
                add_seco = masa_m2_add * mat.seco_por_kg
                # Se distribuye homogéneamente al incorporar con volteo
                agua[:] += add_agua / NUM_CAPAS
                vs[:] += (add_seco * 0.45) / NUM_CAPAS
                nvs[:] += (add_seco * 0.35) / NUM_CAPAS
                fs[:] += (add_seco * 0.20) / NUM_CAPAS
                o2[:] = np.maximum(o2, 16.0)
                seco_anadido_total_kg += iv.cantidad
                add_vs = (add_seco * 0.45) * area_m2
                vs_anadido_total_kg += add_vs
                vs_prev_dia_kg += add_vs
                # Mejora el factor C/N si venía bajo o recupera aireación
                if cn_ini < 20.0:
                    f_cn, alerta_cn = _factor_cn(min(26.0, cn_ini + 5.0))
                eventos_aplicados.append(
                    {
                        "dia": dia,
                        "tipo": "agregar_seco",
                        "detalle": f"+{iv.cantidad:.0f} kg de {mat.nombre.lower()} + aireación",
                    }
                )
            elif iv.tipo == "lluvia_fuerte":
                lluvia_mm += max(15.0, iv.cantidad)
                eventos_aplicados.append(
                    {
                        "dia": dia,
                        "tipo": "lluvia_fuerte",
                        "detalle": f"Lluvia intensa ({lluvia_mm:.0f} mm)",
                    }
                )
            elif iv.tipo == "ajustar_aireacion" and iv.cantidad > 0:
                factor_aire_usuario = max(0.2, min(2.0, iv.cantidad))
                eventos_aplicados.append(
                    {
                        "dia": dia,
                        "tipo": "ajustar_aireacion",
                        "detalle": f"Factor de aireación ajustado a {factor_aire_usuario:.2f}x",
                    }
                )

        # Ingreso de agua de lluvia real (mm = kg/m²) en pila descubierta
        if lluvia_mm > 0.5:
            agua[-1] += lluvia_mm * 0.70
            agua[-2] += lluvia_mm * 0.30

        # 24 pasos horarios por día
        for _ in range(24):
            masa_capas = vs + nvs + fs + agua
            hum_global = 100.0 * float(agua.sum()) / max(1e-6, float(masa_capas.sum()))

            # Exceso de agua colmata poros y reduce flujo efectivo de aire (MMAyA p. 20)
            factor_porosidad = 1.0 if hum_global <= 62.0 else max(0.08, 1.0 - (hum_global - 62.0) / 18.0)
            air_rate = AIR_BASE_CALIBRADO * factor_aire_usuario * factor_porosidad
            _avanzar_hora_capas(
                vs,
                nvs,
                fs,
                agua,
                temp,
                o2,
                ta=ta,
                rh=rh,
                air_rate=air_rate,
                k_cinetica=K_CALIBRADO,
                hl=HL_CALIBRADO,
                kc=KC_CALIBRADO,
                f_cn=f_cn,
            )

        registrar_frame(dia, ta, lluvia_mm)
        if escenario.auto_duracion:
            if dia_listo_estimado is not None and dia >= max(35, dia_listo_estimado + 3):
                break
            ult = frames[-1]
            fallo_claro = (
                dias_hipoxicos >= 10
                or ult["humedad_pct"] > 70.0
                or ult["humedad_pct"] < 28.0
                or cn_ini > 45.0
                or cn_ini < 13.0
                or (dia >= 56 and peak_temp_global < 38.0)
            )
            if fallo_claro and dia >= 56:
                dia_listo_estimado = None
                break

    ultimo = frames[-1]
    dias_simulados = int(ultimo["dia"])
    alertas: list[str] = list(res["alertas"])
    if dias_hipoxicos >= 3:
        alertas.append(
            f"Condición hipóxica/anaeróbica detectada durante {dias_hipoxicos} días "
            "(O₂ bajo o exceso de agua)."
        )
    if peak_temp_global < 45.0:
        alertas.append(
            f"Temperatura máxima {fmt_es(peak_temp_global, 1)} °C: "
            "no alcanzó fase termófila sostenida (≥45–55 °C)."
        )
    if alerta_cn == "exceso_nitrogeno_amoniaco":
        alertas.append("C/N inicial < 18: riesgo de volatilización de amoníaco y mal olor.")
    elif alerta_cn == "deficit_nitrogeno_lento":
        alertas.append("C/N inicial > 32: descomposición ralentizada por falta de nitrógeno.")

    # Veredicto final honesto basado en trayectoria física
    if dias_hipoxicos >= 5 or ultimo["humedad_pct"] > 66.0 or ultimo["oxigeno_pct"] < 8.0:
        estado_final = "fallo_anaerobico_humedad"
        dia_listo_estimado = None
        resumen_final = (
            "Composta comprometida por exceso de humedad o falta de oxígeno. "
            "Requiere intervención con material seco estructurante y volteo."
        )
    elif peak_temp_global < 42.0 or ultimo["humedad_pct"] < 30.0:
        estado_final = "fallo_fria_seca"
        dia_listo_estimado = None
        resumen_final = (
            "Proceso detenido o demasiado lento (pila fría/seca o falta de nitrógeno). "
            "No alcanzó etapa termófila de higienización."
        )
    elif (dias_termofilos >= 4 and peak_temp_global >= 48.0 and 18.0 <= cn_ini <= 34.0) or (
        dia_listo_estimado is not None and 18.0 <= cn_ini <= 36.0 and dias_hipoxicos < 4
    ):
        estado_final = "compost_estabilizado_estimado"
        resumen_final = (
            "Evolución aeróbica y termófila adecuada en simulación. Verificar temperatura estable, "
            "olor a tierra húmeda y pruebas de madurez/sanidad antes de aplicar al cultivo."
        )
    else:
        estado_final = "evolucion_incompleta"
        resumen_final = (
            "Descomposición parcial o desequilibrio moderado de nutrientes. Ajustar C/N, humedad "
            "o volteos y validar estabilidad física en campo."
        )

    t_med_amb = round(float(np.mean(temps_amb[: min(len(temps_amb), max(1, dias_simulados))])), 1)
    if dia_listo_estimado is not None:
        rango_est = [max(28, dia_listo_estimado - 5), dia_listo_estimado + 7]
        motivo_dur = (
            f"Con C/N {fmt_es(cn_ini, 1)}, {res['fraccion_estructurante_pct']:.0f} % de estructurante "
            f"y temp. media ambiental de {fmt_es(t_med_amb, 1)} °C, el balance KMSWC alcanza "
            f"enfriamiento estable y degradación org. estimada en ~{dia_listo_estimado} días."
        )
    else:
        rango_est = None
        motivo_dur = (
            "La combinación o condiciones actuales no alcanzan maduración aeróbica estable en "
            f"{dias_simulados} días; ajusta humedad/C:N o agrega volteo/seco."
        )

    vs_degradado_kg = max(0.0, vs_inicial_kg - ultimo["vs_kg"])
    agua_evaporada_kg = max(0.0, (agua_inicial_kg + agua_anadida_total_kg) - ultimo["agua_kg"])

    fuentes_out = [FUENTE_KMSWC, FUENTE_LCMS, FUENTE_ROSA, FUENTE_NASA]
    info_reg_out = None
    if ctx_reg:
        info_reg_out = {
            "departamento": ctx_reg["departamento"],
            "municipio": ctx_reg["municipio"],
            "municipio_datos": ctx_reg["municipio_datos"],
            "es_referencia_cercana": ctx_reg["es_referencia_cercana"],
            "clima": ctx_reg["clima"],
            "clasificacion": ctx_reg["clasificacion"],
            "fuentes": ctx_reg["fuentes"],
        }
        fuentes_out.append(f"NASA POWER Agroclimatology · {ctx_reg['municipio']}, {ctx_reg['departamento']}")

    return {
        "modo": "simulacion_fisica_calibrada",
        "fuentes": fuentes_out,
        "contexto_regional": info_reg_out,
        "estimacion_duracion": {
            "dia_listo_estimado": dia_listo_estimado,
            "dias_simulados": dias_simulados,
            "rango_dias": rango_est,
            "motivo": motivo_dur,
        },
        "parametros_iniciales": {
            "total_kg": round(total_kg, 1),
            "materia_seca_inicial_kg": res.get("materia_seca_kg"),
            "agua_inicial_kg": round(agua_inicial_kg, 1),
            "carbono_inicial_kg": res.get("carbono_kg"),
            "nitrogeno_inicial_kg": res.get("nitrogeno_kg"),
            "vs_inicial_kg": round(vs_inicial_kg, 1),
            "vs_pct_seco": vs_pct,
            "nvs_pct_seco": nvs_pct,
            "fs_pct_seco": fs_pct,
            "cn_inicial": cn_ini,
            "humedad_inicial_pct": hum_ini,
            "fraccion_estructurante_pct": res["fraccion_estructurante_pct"],
            "aireacion": escenario.aireacion,
            "clima": escenario.clima,
            "protegida_lluvia": escenario.protegida_lluvia,
            "departamento": info_reg_out["departamento"] if info_reg_out else None,
            "region": info_reg_out["municipio"] if info_reg_out else None,
            "dias_simulados": dias_simulados,
            "dia_listo_estimado": dia_listo_estimado,
        },
        "frames": frames,
        "eventos_aplicados": eventos_aplicados,
        "resultado_final": {
            "estado_final": estado_final,
            "resumen": resumen_final,
            "masa_inicial_kg": round(total_kg, 1),
            "seco_anadido_kg": round(seco_anadido_total_kg, 1),
            "agua_anadida_kg": round(agua_anadida_total_kg, 1),
            "masa_final_kg": ultimo["masa_humeda_kg"],
            "agua_perdida_kg": round(agua_evaporada_kg, 1),
            "materia_organica_degradada_kg": round(vs_degradado_kg, 1),
            "reduccion_volumen_pct": round(100.0 - ultimo["volumen_relativo_pct"], 1),
            "temp_maxima_c": round(peak_temp_global, 1),
            "dias_termofilos": dias_termofilos,
            "dias_hipoxicos": dias_hipoxicos,
            "humedad_final_pct": ultimo["humedad_pct"],
            "oxigeno_final_pct": ultimo["oxigeno_pct"],
            "alertas": list(dict.fromkeys(alertas)),
            "certifica_madurez": False,
        },
        "variables_no_validadas": [
            "madurez_agronomica_laboratorio (requiere índice de germinación >50 % y C/N final medido)",
            "inocuidad_microbiologica (no se modelan patógenos)",
        ],
    }


def simular_referencia_kmswc(total_kg: float, humedad_pct: float) -> dict:
    """Ejecuta el motor KMSWC puro (Etapa 1, 28 días) con kc corregido para comparación."""
    if not math.isfinite(total_kg) or total_kg <= 0:
        raise ValueError("total_kg debe ser mayor que cero.")
    if not math.isfinite(humedad_pct) or not (0.0 < humedad_pct < 100.0):
        raise ValueError("humedad_pct debe estar entre 0 y 100.")
    area = total_kg / 600.0
    params = CompostParameters(tci=25.0, ta=25.0, hl=18000.0, kc=0.00005, k=0.0005, rh=0.7, wc_p=humedad_pct)
    comp = Stage1Composition(
        initial_mass=600.0,
        fs_percent=20.0,
        nvs_percent=30.0,
        vs_percent=50.0,
        density=600.0,
        height=100.0,
    )
    res = stage_runner.execute(stage_runner.prepare_stage1(params, comp, AirFlowSchedule([3.0] * 28)))
    dias = list(range(29))
    temps = [float(np.mean([lay.temperature[d * 24] for lay in res.layers])) for d in dias]
    hums = [float(np.mean([lay.water_content_percent[d * 24] for lay in res.layers])) for d in dias]
    masas = [float(sum(lay.compost_mass[d * 24] for lay in res.layers) * area) for d in dias]
    return {
        "dias": dias,
        "temperaturas": [round(t, 2) for t in temps],
        "humedades": [round(h, 2) for h in hums],
        "masa_kg": [round(m, 1) for m in masas],
        "fuente": FUENTE_KMSWC,
    }
