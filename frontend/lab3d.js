"use strict";

/* Motor visual 3D de Minka Lab (BIO TWIN):
 * Renderiza una compostera/caja de vidrio 3D llena de pared a pared por estratos reales
 * proporcionales a cada ingrediente elegido (ordenados de abajo a arriba según Mezcla),
 * animación de ingreso "por capas" (una a una) o "todos directo", caída física de trozos,
 * y transformación continua en cámara rápida hasta humus oscuro maduro.
 */

window.MinkaLabVisual = (() => {
  const ORDEN_CAPAS = [
    "estructurante_seco",
    "estiercol",
    "residuo_humedo",
    "rico_nitrogeno",
    "cobertura_mineral",
  ];

  const fmtNum = (n, d = 1) =>
    n == null || !Number.isFinite(Number(n))
      ? "—"
      : Number(n).toLocaleString("es-BO", { maximumFractionDigits: d, minimumFractionDigits: d });

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
  const mixRgb = (c1, c2, t) => [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];

  const ESTILOS_MATERIAL = {
    residuo_tomate: { forma: "tomate", rgb: [198, 52, 40], rgbSec: [86, 146, 56], capaBg: [164, 44, 34], r: 1.0, nombreCorto: "Tomate" },
    verduras: { forma: "verdura", rgb: [74, 152, 62], rgbSec: [132, 188, 84], capaBg: [64, 124, 52], r: 1.0, nombreCorto: "Verduras" },
    fruta: { forma: "cascara_naranja", rgb: [232, 130, 34], rgbSec: [248, 206, 126], capaBg: [196, 110, 32], r: 0.96, nombreCorto: "Frutas/cáscaras" },
    hojas_secas: { forma: "hoja_seca", rgb: [178, 114, 46], rgbSec: [132, 78, 28], capaBg: [148, 96, 40], r: 0.72, nombreCorto: "Hojas secas" },
    cascarilla_arroz: { forma: "cascarilla", rgb: [218, 190, 112], rgbSec: [184, 154, 82], capaBg: [194, 166, 94], r: 0.45, nombreCorto: "Cascarilla" },
    paja: { forma: "paja", rgb: [216, 192, 122], rgbSec: [178, 154, 90], capaBg: [188, 166, 102], r: 0.48, nombreCorto: "Paja seca" },
    poda_arbustos: { forma: "rama", rgb: [122, 82, 50], rgbSec: [88, 58, 34], capaBg: [104, 72, 44], r: 0.35, nombreCorto: "Poda leñosa" },
    poda_verde: { forma: "verdura", rgb: [82, 142, 66], rgbSec: [112, 162, 74], capaBg: [72, 122, 58], r: 0.9, nombreCorto: "Poda verde" },
    pasto: { forma: "pasto", rgb: [88, 162, 60], rgbSec: [128, 186, 76], capaBg: [74, 134, 52], r: 0.95, nombreCorto: "Pasto" },
    aserrin: { forma: "viruta", rgb: [206, 176, 126], rgbSec: [176, 146, 98], capaBg: [184, 156, 110], r: 0.4, nombreCorto: "Aserrín" },
    estiercol_bovino: { forma: "grumo", rgb: [108, 72, 42], rgbSec: [76, 50, 28], capaBg: [92, 62, 36], r: 0.9, nombreCorto: "Estiércol bov." },
    estiercol_equino: { forma: "grumo", rgb: [118, 80, 48], rgbSec: [84, 56, 32], capaBg: [100, 68, 40], r: 0.85, nombreCorto: "Estiércol eq." },
    gallinaza: { forma: "grumo", rgb: [134, 102, 64], rgbSec: [96, 72, 44], capaBg: [116, 86, 54], r: 0.92, nombreCorto: "Gallinaza" },
    tierra: { forma: "tierra", rgb: [68, 52, 38], rgbSec: [48, 36, 26], capaBg: [58, 44, 32], r: 0.15, nombreCorto: "Tierra" },
  };

  function resolverEstiloMaterial(clave, persMap, matPorClave) {
    if (ESTILOS_MATERIAL[clave]) return ESTILOS_MATERIAL[clave];
    const cust = persMap?.[clave];
    const nom = String(cust?.nombre || matPorClave?.[clave]?.nombre || clave || "").toLowerCase();
    if (/naranja|citric|limon|mandarina|pomelo|fruta|mango|banano|platano|manzana/.test(nom)) {
      const esBanano = /platano|banano/.test(nom);
      return esBanano
        ? { forma: "cascara_naranja", rgb: [224, 188, 54], rgbSec: [128, 94, 36], capaBg: [184, 152, 46], r: 0.96, nombreCorto: cust?.nombre || "Cáscara plátano" }
        : { ...ESTILOS_MATERIAL.fruta, nombreCorto: cust?.nombre || "Cáscaras" };
    }
    if (/cafe|borra|cacao/.test(nom)) {
      return { forma: "grumo", rgb: [72, 48, 34], rgbSec: [46, 30, 22], capaBg: [62, 42, 30], r: 0.78, nombreCorto: cust?.nombre || "Café/cacao" };
    }
    if (/tomate|pimenton|hort/.test(nom)) {
      return { ...ESTILOS_MATERIAL.residuo_tomate, nombreCorto: cust?.nombre || "Tomate" };
    }
    if (/hoja/.test(nom)) {
      return { ...ESTILOS_MATERIAL.hojas_secas, nombreCorto: cust?.nombre || "Hojas" };
    }
    if (/aserrin|viruta|madera/.test(nom)) {
      return { ...ESTILOS_MATERIAL.aserrin, nombreCorto: cust?.nombre || "Madera" };
    }
    if (/pasto|cesped|verdura|flor/.test(nom)) {
      return { ...ESTILOS_MATERIAL.verduras, nombreCorto: cust?.nombre || "Vegetal" };
    }
    const hum = Number(cust?.humedad_pct ?? 55);
    return hum < 45
      ? { forma: "hoja_seca", rgb: [176, 138, 82], rgbSec: [132, 98, 54], capaBg: [152, 118, 70], r: 0.6, nombreCorto: cust?.nombre || "Seco local" }
      : { forma: "verdura", rgb: [108, 146, 68], rgbSec: [148, 168, 78], capaBg: [92, 126, 58], r: 0.88, nombreCorto: cust?.nombre || "Orgánico local" };
  }

  function construirCapasOrdenadas(mixKg, persMap, matPorClave) {
    const entries = Object.entries(mixKg || {}).filter(([, kg]) => Number(kg) > 0);
    if (!entries.length) return [];
    const total = entries.reduce((s, [, kg]) => s + Number(kg), 0);

    const ordenIdx = (clave) => {
      let cat = matPorClave?.[clave]?.categoria;
      if (!cat) {
        const hum = Number(persMap?.[clave]?.humedad_pct ?? 55);
        cat = hum < 45 ? "estructurante_seco" : "residuo_humedo";
      }
      const idx = ORDEN_CAPAS.indexOf(cat);
      return idx === -1 ? 2 : idx;
    };

    const lista = entries
      .map(([clave, kg]) => {
        const est = resolverEstiloMaterial(clave, persMap, matPorClave);
        return {
          clave,
          kg: Number(kg),
          frac: Number(kg) / total,
          ord: ordenIdx(clave),
          nombre: matPorClave?.[clave]?.nombre || persMap?.[clave]?.nombre || est.nombreCorto,
          est,
        };
      })
      .sort((a, b) => a.ord - b.ord || b.kg - a.kg);

    let acum = 0;
    return lista.map((c, idx) => {
      const f0 = acum;
      acum += c.frac;
      return { ...c, idx, f0, f1: Math.min(1, acum) };
    });
  }

  function resizeDpr(canvas, fallbackH) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || canvas.parentElement?.clientWidth || 680));
    const h = Math.max(300, Math.round(rect.height || fallbackH));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function tempToRgb(tempC) {
    const t = tempC == null ? 25 : Number(tempC);
    const stops = [
      { t: 20, r: 92, g: 76, b: 60 },
      { t: 35, r: 172, g: 132, b: 56 },
      { t: 48, r: 218, g: 118, b: 36 },
      { t: 60, r: 212, g: 70, b: 28 },
      { t: 72, r: 178, g: 42, b: 24 },
    ];
    if (t <= stops[0].t) return [stops[0].r, stops[0].g, stops[0].b];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (t <= b.t) {
        return mixRgb([a.r, a.g, a.b], [b.r, b.g, b.b], (t - a.t) / (b.t - a.t));
      }
    }
    const last = stops[stops.length - 1];
    return [last.r, last.g, last.b];
  }

  function shade(rgb, factor, alpha) {
    const r = clamp(Math.round(rgb[0] * factor), 0, 255);
    const g = clamp(Math.round(rgb[1] * factor), 0, 255);
    const b = clamp(Math.round(rgb[2] * factor), 0, 255);
    return alpha !== undefined ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  function projector(w, h, yaw, pitch, zoom, centerY) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const dist = 5.35 / zoom;
    const fov = Math.min(w * 0.72, h * 1.16);
    return (pt) => {
      const dx = pt[0], dy = pt[1] - centerY, dz = pt[2];
      const x1 = dx * cy - dz * sy;
      const z1 = dx * sy + dz * cy;
      const y2 = dy * cp - z1 * sp;
      const z2 = dy * sp + z1 * cp;
      const depth = z2 + dist;
      if (depth <= 0.25) return null;
      return { sx: w * 0.5 + (x1 / depth) * fov, sy: h * 0.56 - (y2 / depth) * fov, depth, scale: fov / depth };
    };
  }

  function drawArrow(ctx, p0, p1, color) {
    if (!p0 || !p1) return;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.stroke();
    const ang = Math.atan2(p1.sy - p0.sy, p1.sx - p0.sx);
    ctx.beginPath();
    ctx.moveTo(p1.sx, p1.sy);
    ctx.lineTo(p1.sx - 7 * Math.cos(ang - 0.5), p1.sy - 7 * Math.sin(ang - 0.5));
    ctx.lineTo(p1.sx - 7 * Math.cos(ang + 0.5), p1.sy - 7 * Math.sin(ang + 0.5));
    ctx.closePath();
    ctx.fill();
  }

  function rand01(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function dibujarComponenteReal(ctx, sx, sy, pxSize, rot, est, decompLocal, esFallaHumeda) {
    const HUMUS = esFallaHumeda ? [52, 50, 44] : [54, 38, 25];
    const TOSTADO = [116, 76, 40];
    const tCol = decompLocal < 0.42 ? decompLocal / 0.42 : 1;
    const tHum = clamp((decompLocal - 0.24) / 0.72, 0, 1);
    const c1 = mixRgb(mixRgb(est.rgb, TOSTADO, tCol * 0.58), HUMUS, tHum * 0.94);
    const c2 = mixRgb(mixRgb(est.rgbSec, TOSTADO, tCol * 0.48), HUMUS, tHum * 0.96);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);

    // En etapa madura se fragmentan en humus suelto oscuro (migas porosas de tierra)
    if (decompLocal > 0.76 && est.r >= 0.42) {
      const sz = Math.max(2.6, pxSize * 0.48);
      ctx.fillStyle = shade(HUMUS, 0.88);
      ctx.beginPath();
      ctx.arc(0, 0, sz, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shade(HUMUS, 1.22);
      ctx.beginPath();
      ctx.arc(-sz * 0.42, -sz * 0.3, sz * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const s = Math.max(3.2, pxSize * (1 - 0.46 * decompLocal));

    if (est.forma === "tomate") {
      ctx.fillStyle = shade(c1, 0.98);
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.64, s * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = shade(c1, 0.66);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      if (decompLocal > 0.25 && decompLocal < 0.76) {
        // Manchas de descomposición en fase activa
        ctx.fillStyle = "rgba(68, 42, 22, 0.55)";
        ctx.beginPath();
        ctx.arc(s * 0.16, s * 0.1, s * 0.22 * decompLocal, 0, Math.PI * 2);
        ctx.fill();
      }
      if (decompLocal < 0.55) {
        ctx.fillStyle = "rgba(255,255,255,0.42)";
        ctx.beginPath();
        ctx.ellipse(-s * 0.2, -s * 0.16, s * 0.16, s * 0.09, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = shade(c2, 1.0);
        ctx.beginPath();
        ctx.arc(0, -s * 0.36, s * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (est.forma === "cascara_naranja") {
      ctx.fillStyle = shade(c1, 1.02);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.7, 0.1, Math.PI - 0.1);
      ctx.quadraticCurveTo(0, s * 0.22, Math.cos(0.1) * s * 0.7, Math.sin(0.1) * s * 0.7);
      ctx.fill();
      ctx.strokeStyle = shade(c2, 0.95);
      ctx.lineWidth = Math.max(1.1, s * 0.16);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.5, 0.25, Math.PI - 0.25);
      ctx.stroke();
    } else if (est.forma === "hoja_seca" || est.forma === "verdura") {
      const al = est.forma === "hoja_seca" ? 0.9 : 0.76;
      ctx.fillStyle = shade(c1, 1.0);
      ctx.beginPath();
      ctx.moveTo(-s * al, 0);
      ctx.quadraticCurveTo(0, -s * 0.58, s * al, 0);
      ctx.quadraticCurveTo(0, s * 0.58, -s * al, 0);
      ctx.fill();
      ctx.strokeStyle = shade(c2, 0.8);
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * al * 0.72, 0);
      ctx.lineTo(s * al * 0.72, 0);
      ctx.stroke();
    } else if (est.forma === "cascarilla" || est.forma === "paja") {
      ctx.strokeStyle = shade(c1, 1.04);
      ctx.lineWidth = Math.max(1.5, s * 0.24);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-s * 0.78, -s * 0.18);
      ctx.lineTo(s * 0.78, s * 0.12);
      ctx.moveTo(-s * 0.45, s * 0.28);
      ctx.lineTo(s * 0.55, -s * 0.25);
      ctx.stroke();
    } else if (est.forma === "rama") {
      ctx.strokeStyle = shade(c1, 0.94);
      ctx.lineWidth = Math.max(1.9, s * 0.28);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-s * 0.92, 0);
      ctx.lineTo(s * 0.9, s * 0.1);
      ctx.moveTo(0, 0);
      ctx.lineTo(s * 0.55, -s * 0.5);
      ctx.stroke();
    } else if (est.forma === "pasto") {
      ctx.strokeStyle = shade(c1, 1.02);
      ctx.lineWidth = 1.5;
      for (let b = -1; b <= 1; b++) {
        ctx.beginPath();
        ctx.moveTo(b * s * 0.25, s * 0.35);
        ctx.quadraticCurveTo(b * s * 0.4, -s * 0.1, b * s * 0.65, -s * 0.55);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = shade(c1, 0.95);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.5, 0, Math.PI * 2);
      ctx.arc(s * 0.32, s * 0.12, s * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shade(c2, 1.05);
      ctx.beginPath();
      ctx.arc(-s * 0.22, -s * 0.15, s * 0.26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function render3D(canvas, frame, cam, totalDays, totalMassKg, opts = {}) {
    const box = resizeDpr(canvas, 495);
    if (!box) return;
    const { ctx, w, h } = box;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#e6f0e9");
    bg.addColorStop(0.66, "#f7f4ec");
    bg.addColorStop(1, "#e5e0d4");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (!frame) {
      ctx.fillStyle = "#5f6b64";
      ctx.font = "600 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Agrega materiales para proyectar la caja de compostaje 3D", w * 0.5, h * 0.5);
      return;
    }

    const mixKg = opts.mixKg || {};
    const persMap = opts.personalizados || {};
    const matPorClave = opts.matPorClave || {};
    const fillFrac = clamp(opts.fillFrac != null ? opts.fillFrac : 1.0, 0, 1);
    const fillMode = opts.fillMode === "capas" ? "capas" : "todos";
    const hayVolteo = (opts.intervenciones || []).some((iv) => iv.tipo === "volteo" && iv.dia <= (frame.dia ?? 0));
    const diaListoEst = opts.diaListoEst;
    const estadoFinal = opts.estadoFinal;

    const volFrac = clamp((frame.volumen_relativo_pct ?? 100) / 100, 0.36, 1.0);
    const massScale = clamp(0.9 + 0.12 * Math.pow(Math.max(200, totalMassKg || 1500) / 2500, 0.22), 0.86, 1.06);
    const boxL = 2.75 * massScale;
    const boxW = 1.66 * massScale;
    const boxH = 1.56 * massScale;
    // En Día 0 llena el ~90% real de la caja y va encogiendo conforme se degrada
    const hCapacidadTotal = boxH * 0.9 * volFrac;

    const proj = projector(w, h, cam.yaw, cam.pitch, cam.zoom, boxH * 0.5);
    const hx = boxL * 0.5;
    const hz = boxW * 0.5;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const rotZ = (nx, nz) => nx * sy + nz * cy;

    // Plataforma bajo la caja de vidrio
    const padX = boxL * 0.68, padZ = boxW * 0.74;
    const floorPts = [[-padX, -0.02, -padZ], [padX, -0.02, -padZ], [padX, -0.02, padZ], [-padX, -0.02, padZ]].map(proj);
    if (floorPts.every(Boolean)) {
      ctx.beginPath();
      ctx.moveTo(floorPts[0].sx, floorPts[0].sy);
      floorPts.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
      ctx.closePath();
      ctx.fillStyle = "#dcd4c4";
      ctx.fill();
      ctx.strokeStyle = "#b5aa94";
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    const tempC = frame.temp_c ?? 25;
    const humPct = frame.humedad_pct ?? 55;
    const o2Pct = frame.oxigeno_pct ?? 18;
    const dayFrac = totalDays > 0 ? clamp((frame.dia ?? 0) / totalDays, 0, 1) : 0;
    const bioFrac = frame.progreso_compost_pct != null ? clamp(frame.progreso_compost_pct / 100, 0, 1) : dayFrac * 0.9;
    const esFallaHum = humPct > 68 || frame.fase === "hipoxica_anaerobica";
    const esCompostListo = bioFrac >= 0.94 && estadoFinal === "compost_estabilizado_estimado";

    // Lixiviado oscuro en bandeja si exceso de humedad
    if (esFallaHum) {
      const pLix = [[-hx * 0.98, 0.01, -hz * 0.98], [hx * 0.98, 0.01, -hz * 0.98], [hx * 0.98, 0.01, hz * 0.98], [-hx * 0.98, 0.01, hz * 0.98]].map(proj);
      if (pLix.every(Boolean)) {
        ctx.beginPath();
        ctx.moveTo(pLix[0].sx, pLix[0].sy);
        pLix.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
        ctx.closePath();
        ctx.fillStyle = "rgba(104, 62, 24, 0.56)";
        ctx.fill();
      }
    }

    // Caras de vidrio clasificadas dinámicamente respecto a la cámara
    const paredes = [
      { id: "N", nx: 0, nz: -1, nzCam: rotZ(0, -1), pts: [[-hx, 0, -hz], [hx, 0, -hz], [hx, boxH, -hz], [-hx, boxH, -hz]] },
      { id: "S", nx: 0, nz: 1, nzCam: rotZ(0, 1), pts: [[hx, 0, hz], [-hx, 0, hz], [-hx, boxH, hz], [hx, boxH, hz]] },
      { id: "E", nx: 1, nz: 0, nzCam: rotZ(1, 0), pts: [[hx, 0, -hz], [hx, 0, hz], [hx, boxH, hz], [hx, boxH, -hz]] },
      { id: "O", nx: -1, nz: 0, nzCam: rotZ(-1, 0), pts: [[-hx, 0, hz], [-hx, 0, -hz], [-hx, boxH, -hz], [-hx, boxH, hz]] },
    ];
    const traseras = paredes.filter((w0) => w0.nzCam >= 0);
    const delanteras = paredes.filter((w0) => w0.nzCam < 0);

    const dibujarCaraVidrio = (pts, esFrontal) => {
      const pr = pts.map(proj);
      if (pr.some((p) => !p)) return;
      ctx.beginPath();
      ctx.moveTo(pr[0].sx, pr[0].sy);
      pr.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
      ctx.closePath();
      ctx.fillStyle = esFrontal ? "rgba(198, 234, 236, 0.11)" : "rgba(176, 214, 218, 0.22)";
      ctx.fill();
      ctx.strokeStyle = esFrontal ? "rgba(102, 158, 166, 0.85)" : "rgba(128, 174, 178, 0.55)";
      ctx.lineWidth = esFrontal ? 1.5 : 1.0;
      ctx.stroke();

      if (esFrontal) {
        ctx.save();
        ctx.clip();
        ctx.fillStyle = "rgba(255, 255, 255, 0.15)";
        const xA = lerp(pr[0].sx, pr[1].sx, 0.14);
        const xB = lerp(pr[0].sx, pr[1].sx, 0.25);
        ctx.beginPath();
        ctx.moveTo(xA, pr[3].sy);
        ctx.lineTo(xB, pr[3].sy);
        ctx.lineTo(lerp(pr[3].sx, pr[2].sx, 0.56), pr[0].sy);
        ctx.lineTo(lerp(pr[3].sx, pr[2].sx, 0.45), pr[0].sy);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    };

    // 1) Base madera ranurada
    const baseSup = [[-hx, 0.04, -hz], [hx, 0.04, -hz], [hx, 0.04, hz], [-hx, 0.04, hz]].map(proj);
    if (baseSup.every(Boolean)) {
      ctx.beginPath();
      ctx.moveTo(baseSup[0].sx, baseSup[0].sy);
      baseSup.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
      ctx.closePath();
      ctx.fillStyle = "#876742";
      ctx.fill();
      ctx.strokeStyle = "#5c4428";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 2) Vidrios traseros
    traseras.forEach((p) => dibujarCaraVidrio(p.pts, false));

    // 3) Capas sólidas reales pegadas a las 4 paredes del vidrio + textura densa por capa
    const capas = construirCapasOrdenadas(mixKg, persMap, matPorClave);
    const layerTemps = Array.isArray(frame.capas_temp_c) && frame.capas_temp_c.length === 6
      ? frame.capas_temp_c
      : [tempC - 3, tempC, tempC + 2, tempC + 2, tempC, tempC - 2];

    const humusColor = esFallaHum ? [54, 52, 46] : [58, 40, 26];
    const blendHomogeneo = hayVolteo ? Math.max(0.75, bioFrac) : clamp((bioFrac - 0.18) / 0.72, 0, 1);

    let capaActivaInfo = null;
    const carasBloques = [];
    const capasVisibles = [];
    const caidaPiezas = [];

    const mhx = hx * 0.968;
    const mhz = hz * 0.968;
    const yBasePila = 0.045;

    // Calcula qué altura actual tiene cada capa (según porcentaje real + fillMode)
    capas.forEach((c) => {
      let cFill = 1.0;
      if (fillFrac < 0.999) {
        if (fillMode === "capas") {
          const span = Math.max(0.08, c.f1 - c.f0);
          cFill = clamp((fillFrac - c.f0) / span, 0, 1);
          if (cFill > 0 && cFill < 1) {
            capaActivaInfo = { idx: c.idx + 1, total: capas.length, nombre: c.nombre, pct: Math.round(c.frac * 100), fillPct: Math.round(cFill * 100) };
          }
        } else {
          // Modo todos directo: cada capa aparece rápida en paralelo hasta su nivel
          cFill = clamp((fillFrac - c.f0 * 0.45) / 0.55, 0, 1);
        }
      }
      if (cFill <= 0.005) return;

      const y0 = yBasePila + c.f0 * hCapacidadTotal;
      const y1 = yBasePila + lerp(c.f0, c.f1, cFill) * hCapacidadTotal;
      if (y1 - y0 < 0.006) return;

      const colFresco = c.est.capaBg;
      const decompCapa = clamp(bioFrac * (0.45 + 0.65 * c.est.r), 0, 1);
      const colCapa = mixRgb(colFresco, humusColor, clamp(blendHomogeneo * 0.9 + decompCapa * 0.75, 0, 0.96));

      capasVisibles.push({ c, y0, y1, cFill, colCapa, decompCapa });

      // Si esta capa está cayendo en este momento, generar lluvia densa cayendo desde arriba hasta y1
      if (cFill > 0.01 && cFill < 0.98) {
        const nDrop = fillMode === "capas" ? 36 : 12;
        for (let d = 0; d < nDrop; d++) {
          const seedD = (c.idx + 1) * 197 + d * 31;
          const tLocal = ((fillFrac * (fillMode === "capas" ? 7.5 : 3.5) + rand01(seedD)) % 1);
          const yDrop = lerp(boxH + 0.42, y1 + 0.03, tLocal * tLocal);
          const xDrop = (rand01(seedD * 1.7) - 0.5) * mhx * 1.76;
          const zDrop = (rand01(seedD * 2.3) - 0.5) * mhz * 1.76;
          const prD = proj([xDrop, yDrop, zDrop]);
          if (prD) {
            caidaPiezas.push({
              pr: prD,
              est: c.est,
              rot: rand01(seedD * 3.1) * Math.PI * 2,
              sz: clamp(prD.scale * 0.085, 5.5, 19),
            });
          }
        }
      }
    });

    // Construir caras sólidas de todas las capas visibles
    const yCimaGlobal = capasVisibles.length ? capasVisibles[capasVisibles.length - 1].y1 : yBasePila;

    const addCaraCapa = (pts, rgb, shFactor, esTapa, refCapa) => {
      const pr = pts.map(proj);
      if (pr.some((p) => !p)) return;
      carasBloques.push({
        pr,
        depth: pr.reduce((s, p) => s + p.depth, 0) / pr.length + (esTapa ? 0.01 : 0),
        fill: shade(rgb, shFactor, 0.96),
        stroke: shade(rgb, shFactor * 0.76, 0.45),
        esTapa,
        refCapa,
      });
    };

    capasVisibles.forEach((cv, i) => {
      const { y0, y1, colCapa } = cv;
      const colFinal = (hayVolteo || blendHomogeneo > 0.85)
        ? mixRgb(colCapa, humusColor, 0.88)
        : colCapa;
      // Solo las caras visibles desde la cámara (y tapa superior solo en la capa más alta visible)
      if (rotZ(0, -1) < 0) addCaraCapa([[-mhx, y0, -mhz], [mhx, y0, -mhz], [mhx, y1, -mhz], [-mhx, y1, -mhz]], colFinal, 0.84, false, cv);
      if (rotZ(0, 1) < 0) addCaraCapa([[mhx, y0, mhz], [-mhx, y0, mhz], [-mhx, y1, mhz], [mhx, y1, mhz]], colFinal, 0.94, false, cv);
      if (rotZ(1, 0) < 0) addCaraCapa([[mhx, y0, -mhz], [mhx, y0, mhz], [mhx, y1, mhz], [mhx, y1, -mhz]], colFinal, 0.88, false, cv);
      if (rotZ(-1, 0) < 0) addCaraCapa([[-mhx, y0, mhz], [-mhx, y0, -mhz], [-mhx, y1, -mhz], [-mhx, y1, mhz]], colFinal, 0.78, false, cv);
      if (i === capasVisibles.length - 1) {
        addCaraCapa([[-mhx, y1, -mhz], [mhx, y1, -mhz], [mhx, y1, mhz], [-mhx, y1, mhz]], colFinal, 1.04, true, cv);
      }
    });

    carasBloques.sort((a, b) => b.depth - a.depth);
    for (const cb of carasBloques) {
      ctx.beginPath();
      ctx.moveTo(cb.pr[0].sx, cb.pr[0].sy);
      cb.pr.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
      ctx.closePath();
      ctx.fillStyle = cb.fill;
      ctx.fill();
      ctx.strokeStyle = cb.stroke;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // 4) Textura orgánica densa pegada directamente a las paredes del vidrio y en la cara superior (CERO elementos flotando)
    const piezasSuperficie = [];
    for (const cv of capasVisibles) {
      const hLay = cv.y1 - cv.y0;
      const nWall = Math.max(8, Math.round(cv.c.frac * cv.cFill * 95));
      for (const wall of delanteras) {
        for (let k = 0; k < nWall; k++) {
          const sd = (cv.c.idx + 1) * 911 + (wall.id.charCodeAt(0) * 53) + k * 17;
          const u = (rand01(sd) - 0.5) * 1.92;
          const yP = lerp(cv.y0 + 0.012, cv.y1 - 0.012, rand01(sd * 1.37));
          if (hLay < 0.025 && k % 2 === 1) continue;
          const xW = wall.nx !== 0 ? wall.nx * mhx : u * mhx;
          const zW = wall.nz !== 0 ? wall.nz * mhz : u * mhz;
          const prW = proj([xW, yP, zW]);
          if (prW) {
            piezasSuperficie.push({
              pr: prW,
              est: hayVolteo ? capas[k % capas.length].est : cv.c.est,
              rot: rand01(sd * 2.13) * Math.PI * 2,
              decomp: cv.decompCapa,
              sz: clamp(prW.scale * 0.068 * (0.8 + rand01(sd * 3.1) * 0.45), 4.5, 16),
            });
          }
        }
      }
    }

    // Cara superior tapizada densamente con los componentes de la capa superior (o mezclados tras volteo/madurez)
    if (capasVisibles.length) {
      const topCv = capasVisibles[capasVisibles.length - 1];
      const nTop = Math.max(24, Math.round(58 * topCv.cFill));
      for (let t = 0; t < nTop; t++) {
        const sd = 4099 + topCv.c.idx * 131 + t * 29;
        const xT = (rand01(sd * 1.11) - 0.5) * mhx * 1.88;
        const zT = (rand01(sd * 2.23) - 0.5) * mhz * 1.88;
        const prT = proj([xT, topCv.y1 + 0.008, zT]);
        if (prT) {
          const estUse = (hayVolteo || bioFrac > 0.7) ? capas[t % capas.length].est : topCv.c.est;
          piezasSuperficie.push({
            pr: prT,
            est: estUse,
            rot: rand01(sd * 3.7) * Math.PI * 2,
            decomp: topCv.decompCapa,
            sz: clamp(prT.scale * 0.074 * (0.82 + rand01(sd * 4.3) * 0.42), 5.0, 17),
          });
        }
      }
    }

    piezasSuperficie.sort((a, b) => b.pr.depth - a.pr.depth);
    for (const item of piezasSuperficie) {
      dibujarComponenteReal(ctx, item.pr.sx, item.pr.sy, item.sz, item.rot, item.est, item.decomp, esFallaHum);
    }

    // Dibujar los componentes cayendo desde arriba hacia la capa en construcción
    caidaPiezas.sort((a, b) => b.pr.depth - a.pr.depth);
    for (const d of caidaPiezas) {
      dibujarComponenteReal(ctx, d.pr.sx, d.pr.sy, d.sz, d.rot, d.est, 0, false);
    }

    // Corte térmico opcional superpuesto (6 franjas horizontales de temperatura)
    if (cam.cutaway && yCimaGlobal > yBasePila + 0.08) {
      const zMid = 0;
      for (let lay = 0; lay < 6; lay++) {
        const y0 = yBasePila + ((yCimaGlobal - yBasePila) * lay) / 6;
        const y1 = yBasePila + ((yCimaGlobal - yBasePila) * (lay + 1)) / 6;
        const pLay = [[-mhx, y0, zMid], [mhx, y0, zMid], [mhx, y1, zMid], [-mhx, y1, zMid]].map(proj);
        if (pLay.every(Boolean)) {
          ctx.beginPath();
          ctx.moveTo(pLay[0].sx, pLay[0].sy);
          pLay.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
          ctx.closePath();
          ctx.fillStyle = shade(tempToRgb(layerTemps[lay]), 1.0, 0.78);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.4)";
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }

    // Brote simbólico al terminar maduración
    if (esCompostListo && fillFrac >= 0.99) {
      const pBaseB = proj([0, yCimaGlobal + 0.01, 0]);
      const pTipB = proj([0, yCimaGlobal + 0.25, 0]);
      if (pBaseB && pTipB) {
        ctx.strokeStyle = "#2d6a3e";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(pBaseB.sx, pBaseB.sy);
        ctx.lineTo(pTipB.sx, pTipB.sy);
        ctx.stroke();
        ctx.fillStyle = "#488f54";
        ctx.beginPath();
        ctx.ellipse(pTipB.sx - 8, pTipB.sy - 2, 8, 4.2, -0.45, 0, Math.PI * 2);
        ctx.ellipse(pTipB.sx + 8, pTipB.sy - 4, 8, 4.2, 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Halo térmico y vapor en fase termófila (>= 42 °C)
    if (tempC >= 42 && fillFrac >= 0.96) {
      const pCore = proj([0, yCimaGlobal * 0.55, 0]);
      if (pCore) {
        const rg = ctx.createRadialGradient(pCore.sx, pCore.sy, 6, pCore.sx, pCore.sy, 86 * cam.zoom);
        const intenGlow = clamp((tempC - 40) / 28, 0.1, 0.38);
        rg.addColorStop(0, `rgba(220, 92, 32, ${intenGlow.toFixed(2)})`);
        rg.addColorStop(1, "rgba(220, 92, 32, 0)");
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
      }
      const countV = Math.round(5 + clamp((tempC - 42) / 22, 0, 1) * 7);
      const faseV = (frame.dia ?? 0) * 0.55;
      for (let i = 0; i < countV; i++) {
        const ux = ((i / countV) - 0.5) * hx * 1.4;
        const lift = (i * 0.37 + faseV) % 1;
        const ptV = proj([ux, Math.max(yCimaGlobal, boxH * 0.85) + lift * 0.55, Math.sin(i * 2.1 + faseV * 3) * 0.18]);
        if (ptV) {
          ctx.beginPath();
          ctx.arc(ptV.sx, ptV.sy, 4.5 + lift * 6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,255,255,${((1 - lift) * 0.38).toFixed(2)})`;
          ctx.fill();
        }
      }
    }

    // 5) Vidrios delanteros + gotitas de condensación + esquineros del biorreactor
    delanteras.forEach((p) => dibujarCaraVidrio(p.pts, true));

    if (tempC >= 36 && humPct >= 44 && fillFrac >= 0.96) {
      const fWall = delanteras[0]?.pts;
      if (fWall) {
        for (let g = 0; g < 18; g++) {
          const fx = 0.08 + rand01(g * 4.1 + 3) * 0.84;
          const fy = 0.14 + rand01(g * 5.7 + 9) * 0.7;
          const px3 = [
            lerp(lerp(fWall[0][0], fWall[1][0], fx), lerp(fWall[3][0], fWall[2][0], fx), fy),
            lerp(fWall[0][1], fWall[3][1], fy),
            lerp(lerp(fWall[0][2], fWall[1][2], fx), lerp(fWall[3][2], fWall[2][2], fx), fy),
          ];
          const pg = proj(px3);
          if (pg) {
            ctx.fillStyle = "rgba(255,255,255,0.48)";
            ctx.beginPath();
            ctx.arc(pg.sx, pg.sy, 1.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Marco y esquineros metálicos
    const esquinasBase = [[-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz]];
    const esquinasTop = [[-hx, boxH, -hz], [hx, boxH, -hz], [hx, boxH, hz], [-hx, boxH, hz]];
    ctx.strokeStyle = "#3c4b43";
    ctx.lineWidth = 2.2;
    for (let k = 0; k < 4; k++) {
      const pb = proj(esquinasBase[k]);
      const pt = proj(esquinasTop[k]);
      const ptNext = proj(esquinasTop[(k + 1) % 4]);
      if (pb && pt) { ctx.beginPath(); ctx.moveTo(pb.sx, pb.sy); ctx.lineTo(pt.sx, pt.sy); ctx.stroke(); }
      if (pt && ptNext) { ctx.beginPath(); ctx.moveTo(pt.sx, pt.sy); ctx.lineTo(ptNext.sx, ptNext.sy); ctx.stroke(); }
    }

    // Flechas de aireación entrando
    const o2Color = o2Pct >= 10 ? "rgba(47, 107, 69, 0.9)" : "rgba(180, 84, 26, 0.9)";
    const o2Count = o2Pct >= 10 ? 3 : 1;
    for (let i = 0; i < o2Count; i++) {
      const ux = (i - (o2Count - 1) / 2) * boxL * 0.28;
      drawArrow(ctx, proj([ux, 0.08, hz + 0.34]), proj([ux, 0.14, hz - 0.04]), o2Color);
    }

    // Sonda térmica
    const pBase = proj([0.08, Math.max(0.24, yCimaGlobal * 0.5), 0]);
    const pTop = proj([0.08, boxH + 0.28, 0]);
    if (pBase && pTop) {
      ctx.strokeStyle = "#1f2a24";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pBase.sx, pBase.sy);
      ctx.lineTo(pTop.sx, pTop.sy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pTop.sx, pTop.sy, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = shade(tempToRgb(tempC), 1.0);
      ctx.fill();
      ctx.stroke();

      let lbl;
      if (fillFrac < 0.99) {
        lbl = capaActivaInfo
          ? `Capa ${capaActivaInfo.idx}/${capaActivaInfo.total}: ${capaActivaInfo.nombre} (${capaActivaInfo.pct}%) · ${capaActivaInfo.fillPct}%`
          : `Llenando caja · ${Math.round(fillFrac * 100)} %`;
      } else {
        lbl = `${fmtNum(tempC, 1)} °C · ${fmtNum(humPct, 0)} % H · ${Math.round(bioFrac * 100)} % composta`;
      }
      ctx.font = "700 12px system-ui, sans-serif";
      const tw = ctx.measureText(lbl).width + 16;
      const bx = clamp(pTop.sx + 10, 8, w - tw - 8);
      const by = clamp(pTop.sy - 13, 8, h - 40);
      ctx.fillStyle = "rgba(31, 42, 36, 0.92)";
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 25, 6);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(lbl, bx + 8, by + 12.5);
    }

    if (esCompostListo && fillFrac >= 0.99) {
      const tag = `¡Composta lista! (Día ${diaListoEst || frame.dia})`;
      ctx.font = "700 12.5px system-ui, sans-serif";
      const tw = ctx.measureText(tag).width + 18;
      ctx.fillStyle = "#2d6a3e";
      ctx.beginPath();
      ctx.roundRect(12, 12, tw, 27, 999);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, 21, 25.5);
    }

    // Leyenda inferior en orden de armado (con porcentaje real)
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const ley = capas.map((c) => ({
      t: `${c.est.nombreCorto} ${Math.round(c.frac * 100)}%`,
      c: shade(c.est.rgb, 1.0),
    }));
    ley.push({ t: `Madurez ${Math.round(bioFrac * 100)}%`, c: "rgb(58,40,26)" });
    ley.push({ t: `O₂ ${fmtNum(o2Pct, 0)}%`, c: o2Color });
    let lx = 12;
    const ly = h - 14;
    for (const it of ley) {
      const nextW = ctx.measureText(it.t).width + 22;
      if (lx + nextW > w - 8) break;
      ctx.fillStyle = it.c;
      ctx.beginPath();
      ctx.arc(lx + 4, ly, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1f2a24";
      ctx.fillText(it.t, lx + 12, ly);
      lx += nextW;
    }
  }

  function renderChart(canvas, series, curDayIdx) {
    const box = resizeDpr(canvas, 210);
    if (!box) return;
    const { ctx, w, h } = box;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    if (!series || !series.dias?.length) {
      ctx.fillStyle = "#5f6b64";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Sin trayectoria activa", w * 0.5, h * 0.5);
      return;
    }

    const padL = 42, padR = 18, padT = 22, padB = 26;
    const pw = Math.max(80, w - padL - padR);
    const ph = Math.max(60, h - padT - padB);
    const n = series.dias.length;
    const maxY = 85;
    const xAt = (i) => padL + (n > 1 ? (i / (n - 1)) * pw : pw * 0.5);
    const yAt = (v) => padT + ph - (clamp(v, 0, maxY) / maxY) * ph;

    ctx.fillStyle = "rgba(230, 240, 232, 0.7)";
    ctx.fillRect(padL, yAt(65), pw, yAt(45) - yAt(65));

    ctx.strokeStyle = "#e2ded3";
    ctx.lineWidth = 1;
    ctx.font = "500 11px system-ui, sans-serif";
    ctx.fillStyle = "#5f6b64";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let t = 0; t <= 80; t += 20) {
      const y = yAt(t);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(`${t}°`, padL - 6, y);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const step = Math.max(1, Math.floor(n / 7));
    for (let i = 0; i < n; i += step) {
      ctx.fillText(`d${series.dias[i]}`, xAt(i), padT + ph + 5);
    }

    const drawLine = (arr, color, dash = [], scale100 = false) => {
      if (!Array.isArray(arr) || !arr.length) return;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < Math.min(n, arr.length); i++) {
        const val = arr[i];
        if (val == null || !Number.isFinite(Number(val))) continue;
        const y = scale100 ? padT + ph - (clamp(Number(val), 0, 100) / 100) * ph : yAt(Number(val));
        const x = xAt(i);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      if (started) {
        ctx.setLineDash(dash);
        ctx.strokeStyle = color;
        ctx.lineWidth = dash.length ? 1.6 : 2.5;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    };

    drawLine(series.amb, "#5f6b64", [4, 4], false);
    drawLine(series.humedades, "#8a5a2b", [3, 3], true);
    drawLine(series.temperaturas, "#2d6a3e", [], false);

    const idx = clamp(Math.round(curDayIdx), 0, n - 1);
    const cx = xAt(idx);
    ctx.strokeStyle = "#b4541a";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + ph);
    ctx.stroke();

    const curT = series.temperaturas[idx];
    if (curT != null) {
      ctx.beginPath();
      ctx.arc(cx, yAt(curT), 5, 0, Math.PI * 2);
      ctx.fillStyle = "#2d6a3e";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#2d6a3e";
    ctx.fillText("— Temp (°C)", w - padR - 140, 4);
    ctx.fillStyle = "#8a5a2b";
    ctx.fillText("-- Humedad (%)", w - padR - 55, 4);
    ctx.fillStyle = "#5f6b64";
    ctx.fillText("-- Amb", w - padR, 4);
  }

  return { render3D, renderChart, construirCapasOrdenadas };
})();
