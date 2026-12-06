"use strict";

/* Motor visual 3D de Minka Lab (BIO TWIN):
 * Renderiza una caja de vidrio 3D interactiva (rotación/zoom) donde ingresan los materiales
 * reales seleccionados (verduras, tomates, hojas secas, cascarilla, cáscaras, poda, etc.),
 * se observa su descomposición progresiva y pérdida real de volumen hasta transformarse
 * en composta oscura madura, con opción de superponer el corte térmico de 6 capas.
 */

window.MinkaLabVisual = (() => {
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

  // Estilos y forma orgánica real de cada ingrediente seleccionado en Mezcla/Lab
  const ESTILOS_MATERIAL = {
    residuo_tomate: { forma: "tomate", label: "Tomate", rgb: [204, 52, 40], rgbSec: [74, 134, 54], zona: [0.35, 0.94], r: 1.0, nombreCorto: "Tomate" },
    verduras: { forma: "verdura", label: "Verduras", rgb: [72, 146, 62], rgbSec: [128, 184, 86], zona: [0.32, 0.92], r: 1.0, nombreCorto: "Verduras" },
    fruta: { forma: "cascara_naranja", label: "Frutas/cáscaras", rgb: [228, 122, 34], rgbSec: [246, 198, 120], zona: [0.38, 0.95], r: 0.95, nombreCorto: "Frutas/cáscaras" },
    hojas_secas: { forma: "hoja_seca", label: "Hojas secas", rgb: [182, 118, 48], rgbSec: [134, 78, 28], zona: [0.18, 0.78], r: 0.72, nombreCorto: "Hojas secas" },
    cascarilla_arroz: { forma: "cascarilla", label: "Cascarilla", rgb: [214, 186, 110], rgbSec: [184, 152, 82], zona: [0.02, 0.48], r: 0.45, nombreCorto: "Cascarilla" },
    paja: { forma: "paja", label: "Paja seca", rgb: [216, 192, 122], rgbSec: [178, 154, 90], zona: [0.04, 0.52], r: 0.5, nombreCorto: "Paja" },
    poda_arbustos: { forma: "rama", label: "Poda leñosa", rgb: [124, 84, 52], rgbSec: [92, 62, 38], zona: [0.02, 0.44], r: 0.35, nombreCorto: "Poda" },
    poda_verde: { forma: "verdura", label: "Poda verde", rgb: [82, 142, 66], rgbSec: [108, 158, 72], zona: [0.28, 0.84], r: 0.88, nombreCorto: "Poda verde" },
    pasto: { forma: "pasto", label: "Pasto", rgb: [88, 158, 60], rgbSec: [126, 182, 74], zona: [0.28, 0.85], r: 0.95, nombreCorto: "Pasto" },
    aserrin: { forma: "viruta", label: "Aserrín", rgb: [204, 174, 124], rgbSec: [176, 146, 98], zona: [0.05, 0.55], r: 0.4, nombreCorto: "Aserrín" },
    estiercol_bovino: { forma: "grumo", label: "Estiércol bov.", rgb: [112, 76, 46], rgbSec: [82, 54, 32], zona: [0.25, 0.78], r: 0.9, nombreCorto: "Estiércol bov." },
    estiercol_equino: { forma: "grumo", label: "Estiércol eq.", rgb: [122, 84, 50], rgbSec: [88, 60, 34], zona: [0.22, 0.75], r: 0.85, nombreCorto: "Estiércol eq." },
    gallinaza: { forma: "grumo", label: "Gallinaza", rgb: [134, 102, 64], rgbSec: [96, 72, 44], zona: [0.28, 0.8], r: 0.92, nombreCorto: "Gallinaza" },
    tierra: { forma: "tierra", label: "Tierra/inóculo", rgb: [72, 56, 42], rgbSec: [52, 40, 30], zona: [0.7, 0.98], r: 0.15, nombreCorto: "Tierra" },
  };

  function resolverEstiloMaterial(clave, persMap) {
    if (ESTILOS_MATERIAL[clave]) return ESTILOS_MATERIAL[clave];
    const cust = persMap?.[clave];
    const nom = String(cust?.nombre || clave || "").toLowerCase();
    if (/naranja|citric|limon|mandarina|pomelo|fruta|mango|banano|platano|manzana/.test(nom)) {
      return { ...ESTILOS_MATERIAL.fruta, nombreCorto: cust?.nombre || "Cáscaras" };
    }
    if (/cafe|borra|cacao/.test(nom)) {
      return { forma: "grumo", rgb: [76, 52, 38], rgbSec: [48, 32, 24], zona: [0.3, 0.82], r: 0.75, nombreCorto: cust?.nombre || "Café/cacao" };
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
      ? { forma: "hoja_seca", rgb: [176, 138, 82], rgbSec: [132, 98, 54], zona: [0.1, 0.65], r: 0.6, nombreCorto: cust?.nombre || "Seco local" }
      : { forma: "verdura", rgb: [108, 146, 68], rgbSec: [148, 168, 78], zona: [0.35, 0.9], r: 0.88, nombreCorto: cust?.nombre || "Orgánico local" };
  }

  function resizeDpr(canvas, fallbackH) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(280, Math.round(rect.width || canvas.parentElement?.clientWidth || 640));
    const h = Math.max(180, Math.round(rect.height || fallbackH));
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
    const dist = 5.9 / zoom;
    const fov = Math.min(w, h) * 0.94;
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
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.stroke();
    const ang = Math.atan2(p1.sy - p0.sy, p1.sx - p0.sx);
    ctx.beginPath();
    ctx.moveTo(p1.sx, p1.sy);
    ctx.lineTo(p1.sx - 6.5 * Math.cos(ang - 0.5), p1.sy - 6.5 * Math.sin(ang - 0.5));
    ctx.lineTo(p1.sx - 6.5 * Math.cos(ang + 0.5), p1.sy - 6.5 * Math.sin(ang + 0.5));
    ctx.closePath();
    ctx.fill();
  }

  // PRNG determinista para ubicar componentes reales sin parpadeos cuadro a cuadro
  function rand01(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function construirPiezasMix(mixKg, persMap, hayVolteo) {
    const entries = Object.entries(mixKg || {}).filter(([, kg]) => Number(kg) > 0);
    if (!entries.length) return [];
    const total = entries.reduce((s, [, kg]) => s + Number(kg), 0);
    const totalPiezas = 132;
    const piezas = [];
    let seed = 1;

    // Primero estructurantes en la base y luego hojas/frescos encima en secuencia de armado
    const ordenados = [...entries].sort((a, b) => {
      const ea = resolverEstiloMaterial(a[0], persMap);
      const eb = resolverEstiloMaterial(b[0], persMap);
      return ea.zona[0] - eb.zona[0];
    });

    const nTipos = ordenados.length;
    ordenados.forEach(([clave, kg], tipoIdx) => {
      const est = resolverEstiloMaterial(clave, persMap);
      const count = Math.max(4, Math.round((Number(kg) / total) * totalPiezas));
      const ordBase = tipoIdx / Math.max(1, nTipos);
      const ordSpan = 1 / Math.max(1, nTipos);

      for (let i = 0; i < count; i++) {
        seed += 1;
        const ux = (rand01(seed * 1.13) - 0.5) * 1.82; // [-0.91 .. 0.91]
        const uz = (rand01(seed * 2.41) - 0.5) * 1.80;
        const yMin = hayVolteo ? 0.05 : est.zona[0];
        const yMax = hayVolteo ? 0.96 : est.zona[1];
        const uy = lerp(yMin, yMax, rand01(seed * 3.77));
        piezas.push({
          clave,
          est,
          ux,
          uy,
          uz,
          rot: rand01(seed * 5.19) * Math.PI * 2,
          tam: 0.78 + rand01(seed * 6.31) * 0.48,
          entryFrac: clamp(ordBase + (i / count) * ordSpan * 0.92, 0, 0.96),
          jitter: rand01(seed * 7.83),
        });
      }
    });
    return piezas;
  }

  function dibujarComponenteReal(ctx, sx, sy, pxSize, rot, est, decompLocal, esFallaHumeda) {
    const HUMUS = esFallaHumeda ? [54, 52, 46] : [58, 41, 27];
    const TOSTADO = [110, 74, 42];
    const tCol = decompLocal < 0.45 ? decompLocal / 0.45 : 1;
    const tHum = clamp((decompLocal - 0.25) / 0.75, 0, 1);
    const c1 = mixRgb(mixRgb(est.rgb, TOSTADO, tCol * 0.55), HUMUS, tHum * 0.92);
    const c2 = mixRgb(mixRgb(est.rgbSec, TOSTADO, tCol * 0.45), HUMUS, tHum * 0.95);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);

    // Si ya se transformó casi por completo en composta, dibuja migas esponjosas de humus oscuro
    if (decompLocal > 0.78 && est.r >= 0.45) {
      const sz = Math.max(2.6, pxSize * 0.46);
      ctx.fillStyle = shade(HUMUS, 0.92);
      ctx.beginPath();
      ctx.arc(0, 0, sz, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shade(HUMUS, 1.18);
      ctx.beginPath();
      ctx.arc(-sz * 0.45, -sz * 0.3, sz * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const s = Math.max(2.8, pxSize * (1 - 0.48 * decompLocal));

    if (est.forma === "tomate") {
      // Tomate real con brillo y cáliz verde
      ctx.fillStyle = shade(c1, 0.98);
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.62, s * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = shade(c1, 0.68);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      if (decompLocal < 0.6) {
        ctx.fillStyle = "rgba(255,255,255,0.42)";
        ctx.beginPath();
        ctx.ellipse(-s * 0.2, -s * 0.16, s * 0.16, s * 0.09, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = shade(c2, 1.0);
        ctx.beginPath();
        ctx.arc(0, -s * 0.36, s * 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (est.forma === "cascara_naranja") {
      // Media luna de cáscara cítrica (naranja por fuera, albedo claro por dentro)
      ctx.fillStyle = shade(c1, 1.02);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.66, 0.1, Math.PI - 0.1);
      ctx.quadraticCurveTo(0, s * 0.22, Math.cos(0.1) * s * 0.66, Math.sin(0.1) * s * 0.66);
      ctx.fill();
      ctx.strokeStyle = shade(c2, 0.95);
      ctx.lineWidth = Math.max(1.1, s * 0.16);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.48, 0.25, Math.PI - 0.25);
      ctx.stroke();
    } else if (est.forma === "hoja_seca" || est.forma === "verdura") {
      // Hoja orgánica con nervadura central
      const al = est.forma === "hoja_seca" ? 0.86 : 0.72;
      ctx.fillStyle = shade(c1, 1.0);
      ctx.beginPath();
      ctx.moveTo(-s * al, 0);
      ctx.quadraticCurveTo(0, -s * 0.56, s * al, 0);
      ctx.quadraticCurveTo(0, s * 0.56, -s * al, 0);
      ctx.fill();
      ctx.strokeStyle = shade(c2, 0.82);
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * al * 0.72, 0);
      ctx.lineTo(s * al * 0.72, 0);
      ctx.stroke();
    } else if (est.forma === "cascarilla" || est.forma === "paja") {
      // Granos dorados de cascarilla de arroz o hebras de paja
      ctx.strokeStyle = shade(c1, 1.04);
      ctx.lineWidth = Math.max(1.4, s * 0.24);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-s * 0.75, -s * 0.18);
      ctx.lineTo(s * 0.75, s * 0.12);
      ctx.moveTo(-s * 0.45, s * 0.28);
      ctx.lineTo(s * 0.55, -s * 0.25);
      ctx.stroke();
    } else if (est.forma === "rama") {
      // Ramita de poda leñosa con horquilla
      ctx.strokeStyle = shade(c1, 0.94);
      ctx.lineWidth = Math.max(1.8, s * 0.26);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-s * 0.9, 0);
      ctx.lineTo(s * 0.88, s * 0.1);
      ctx.moveTo(0, 0);
      ctx.lineTo(s * 0.55, -s * 0.48);
      ctx.stroke();
    } else if (est.forma === "pasto") {
      ctx.strokeStyle = shade(c1, 1.02);
      ctx.lineWidth = 1.4;
      for (let b = -1; b <= 1; b++) {
        ctx.beginPath();
        ctx.moveTo(b * s * 0.25, s * 0.35);
        ctx.quadraticCurveTo(b * s * 0.4, -s * 0.1, b * s * 0.65, -s * 0.55);
        ctx.stroke();
      }
    } else {
      // Viruta / grumo orgánico / estiércol / tierra
      ctx.fillStyle = shade(c1, 0.95);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.48, 0, Math.PI * 2);
      ctx.arc(s * 0.3, s * 0.12, s * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shade(c2, 1.05);
      ctx.beginPath();
      ctx.arc(-s * 0.22, -s * 0.15, s * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function render3D(canvas, frame, cam, totalDays, totalMassKg, opts = {}) {
    const box = resizeDpr(canvas, 360);
    if (!box) return;
    const { ctx, w, h } = box;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#e7f1ea");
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
    const fillFrac = clamp(opts.fillFrac != null ? opts.fillFrac : 1.0, 0, 1);
    const hayVolteo = (opts.intervenciones || []).some((iv) => iv.tipo === "volteo" && iv.dia <= (frame.dia ?? 0));
    const diaListoEst = opts.diaListoEst;
    const estadoFinal = opts.estadoFinal;

    const volFrac = clamp((frame.volumen_relativo_pct ?? 100) / 100, 0.36, 1.0);
    const massScale = clamp(0.84 + 0.16 * Math.pow(Math.max(150, totalMassKg || 1500) / 2500, 0.24), 0.78, 1.04);
    const boxL = 2.75 * massScale;
    const boxW = 1.65 * massScale;
    const boxH = 1.46 * massScale;
    const hContenido = boxH * 0.83 * volFrac;

    const proj = projector(w, h, cam.yaw, cam.pitch, cam.zoom, boxH * 0.48);

    // Plataforma / mesa de suelo bajo la caja de vidrio
    const padX = boxL * 0.66;
    const padZ = boxW * 0.72;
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

    // Lixiviado oscuro abajo si hay exceso de agua
    if (esFallaHum) {
      const pLix = [[-boxL * 0.48, 0.01, -boxW * 0.48], [boxL * 0.48, 0.01, -boxW * 0.48], [boxL * 0.48, 0.01, boxW * 0.48], [-boxL * 0.48, 0.01, boxW * 0.48]].map(proj);
      if (pLix.every(Boolean)) {
        ctx.beginPath();
        ctx.moveTo(pLix[0].sx, pLix[0].sy);
        pLix.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
        ctx.closePath();
        ctx.fillStyle = "rgba(110, 68, 28, 0.48)";
        ctx.fill();
      }
    }

    // Caras de la caja de vidrio clasificadas dinámicamente en traseras y frontales respecto a la cámara
    const hx = boxL * 0.5;
    const hz = boxW * 0.5;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const rotZ = (nx, nz) => nx * sy + nz * cy;

    const paredes = [
      { id: "N", nzCam: rotZ(0, -1), pts: [[-hx, 0, -hz], [hx, 0, -hz], [hx, boxH, -hz], [-hx, boxH, -hz]] },
      { id: "S", nzCam: rotZ(0, 1), pts: [[hx, 0, hz], [-hx, 0, hz], [-hx, boxH, hz], [hx, boxH, hz]] },
      { id: "E", nzCam: rotZ(1, 0), pts: [[hx, 0, -hz], [hx, 0, hz], [hx, boxH, hz], [hx, boxH, -hz]] },
      { id: "O", nzCam: rotZ(-1, 0), pts: [[-hx, 0, hz], [-hx, 0, -hz], [-hx, boxH, -hz], [-hx, boxH, hz]] },
    ];
    // Con rotZ positivo apuntando hacia +z cámara (fondo detrás de la caja en nuestro proyector)
    const traseras = paredes.filter((w0) => w0.nzCam >= 0);
    const delanteras = paredes.filter((w0) => w0.nzCam < 0);

    const dibujarCaraVidrio = (pts, esFrontal) => {
      const pr = pts.map(proj);
      if (pr.some((p) => !p)) return;
      ctx.beginPath();
      ctx.moveTo(pr[0].sx, pr[0].sy);
      pr.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
      ctx.closePath();
      ctx.fillStyle = esFrontal ? "rgba(196, 232, 234, 0.13)" : "rgba(176, 214, 218, 0.22)";
      ctx.fill();
      ctx.strokeStyle = esFrontal ? "rgba(112, 164, 170, 0.85)" : "rgba(128, 174, 178, 0.55)";
      ctx.lineWidth = esFrontal ? 1.5 : 1.0;
      ctx.stroke();

      // Reflejo diagonal cristalino en vidrio delantero
      if (esFrontal) {
        ctx.save();
        ctx.clip();
        ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
        const xA = lerp(pr[0].sx, pr[1].sx, 0.14);
        const xB = lerp(pr[0].sx, pr[1].sx, 0.26);
        ctx.beginPath();
        ctx.moveTo(xA, pr[3].sy);
        ctx.lineTo(xB, pr[3].sy);
        ctx.lineTo(lerp(pr[3].sx, pr[2].sx, 0.56), pr[0].sy);
        ctx.lineTo(lerp(pr[3].sx, pr[2].sx, 0.44), pr[0].sy);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    };

    // 1) Base madera ranurada de la compostera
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

    // 2) Vidrios traseros primero
    traseras.forEach((p) => dibujarCaraVidrio(p.pts, false));

    // 3) Contenido interno: cama de humus creciente + corte térmico opcional + componentes reales
    const layerTemps = Array.isArray(frame.capas_temp_c) && frame.capas_temp_c.length === 6
      ? frame.capas_temp_c
      : [tempC - 3, tempC, tempC + 2, tempC + 2, tempC, tempC - 2];

    const humusNivel = fillFrac >= 0.99 ? hContenido * clamp(0.18 + bioFrac * 0.82, 0.18, 1.0) : hContenido * fillFrac * 0.25;
    if (humusNivel > 0.04) {
      const mhx = hx * 0.94, mhz = hz * 0.94;
      const colHumus = mixRgb([138, 108, 72], esFallaHum ? [58, 56, 48] : [60, 42, 27], clamp(bioFrac * 1.15, 0.05, 1));
      const carasBloque = [];
      const addBloqueCara = (pts, factor, alpha) => {
        const pr = pts.map(proj);
        if (pr.some((p) => !p)) return;
        carasBloque.push({ pr, d: pr.reduce((s, p) => s + p.depth, 0) / pr.length, f: shade(colHumus, factor, alpha) });
      };
      const yTop = Math.max(0.06, humusNivel);
      addBloqueCara([[-mhx, 0.04, -mhz], [mhx, 0.04, -mhz], [mhx, yTop, -mhz], [-mhx, yTop, -mhz]], 0.78, 0.45 + 0.42 * bioFrac);
      addBloqueCara([[-mhx, 0.04, mhz], [mhx, 0.04, mhz], [mhx, yTop, mhz], [-mhx, yTop, mhz]], 0.88, 0.45 + 0.42 * bioFrac);
      addBloqueCara([[-mhx, 0.04, -mhz], [-mhx, 0.04, mhz], [-mhx, yTop, mhz], [-mhx, yTop, -mhz]], 0.72, 0.45 + 0.42 * bioFrac);
      addBloqueCara([[mhx, 0.04, -mhz], [mhx, 0.04, mhz], [mhx, yTop, mhz], [mhx, yTop, -mhz]], 0.82, 0.45 + 0.42 * bioFrac);
      addBloqueCara([[-mhx, yTop, -mhz], [mhx, yTop, -mhz], [mhx, yTop, mhz], [-mhx, yTop, mhz]], 1.0, 0.55 + 0.40 * bioFrac);
      carasBloque.sort((a, b) => b.d - a.d);
      carasBloque.forEach((c0) => {
        ctx.beginPath();
        ctx.moveTo(c0.pr[0].sx, c0.pr[0].sy);
        c0.pr.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
        ctx.closePath();
        ctx.fillStyle = c0.f;
        ctx.fill();
      });
    }

    // Corte térmico superpuesto en 6 franjas si el usuario activa "Corte térmico 6 capas"
    if (cam.cutaway && hContenido > 0.08) {
      const mhx = hx * 0.92;
      for (let lay = 0; lay < 6; lay++) {
        const y0 = 0.05 + (hContenido * lay) / 6;
        const y1 = 0.05 + (hContenido * (lay + 1)) / 6;
        const pLay = [[-mhx, y0, 0], [mhx, y0, 0], [mhx, y1, 0], [-mhx, y1, 0]].map(proj);
        if (pLay.every(Boolean)) {
          ctx.beginPath();
          ctx.moveTo(pLay[0].sx, pLay[0].sy);
          pLay.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
          ctx.closePath();
          ctx.fillStyle = shade(tempToRgb(layerTemps[lay]), 1.0, 0.72);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.35)";
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }

    // 4) Componentes orgánicos reales dentro de la caja (Z-ordenados)
    const piezas = construirPiezasMix(mixKg, persMap, hayVolteo);
    const drawList = [];
    for (const p of piezas) {
      if (fillFrac < 0.999 && p.entryFrac > fillFrac) continue;
      let yWorld = 0.07 + p.uy * Math.max(0.18, hContenido - 0.08);
      if (fillFrac < 0.999) {
        const rel = clamp((fillFrac - p.entryFrac) / 0.14, 0, 1);
        const yDrop = boxH + 0.55;
        // Caída acelerada suave hasta aterrizar en su capa
        const ease = 1 - Math.pow(1 - rel, 2);
        yWorld = lerp(yDrop, yWorld, ease);
      }
      const xWorld = p.ux * hx * 0.88;
      const zWorld = p.uz * hz * 0.86;
      const pr = proj([xWorld, yWorld, zWorld]);
      if (!pr) continue;
      const decompLocal = clamp(bioFrac * (0.45 + 0.72 * p.est.r) + (p.jitter - 0.5) * 0.1, 0, 1);
      drawList.push({
        pr,
        p,
        decompLocal,
        pxSize: clamp(pr.scale * 0.078 * p.tam, 5.5, 19),
      });
    }
    drawList.sort((a, b) => b.pr.depth - a.pr.depth);
    for (const item of drawList) {
      dibujarComponenteReal(
        ctx,
        item.pr.sx,
        item.pr.sy,
        item.pxSize,
        item.p.rot,
        item.p.est,
        item.decompLocal,
        esFallaHum
      );
    }

    // Pequeño brote simbólico en la superficie cuando el compost maduró exitosamente
    if (esCompostListo && fillFrac >= 0.99) {
      const pBaseB = proj([0, hContenido + 0.02, 0]);
      const pTipB = proj([0, hContenido + 0.24, 0]);
      if (pBaseB && pTipB) {
        ctx.strokeStyle = "#2d6a3e";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(pBaseB.sx, pBaseB.sy);
        ctx.lineTo(pTipB.sx, pTipB.sy);
        ctx.stroke();
        ctx.fillStyle = "#488f54";
        ctx.beginPath();
        ctx.ellipse(pTipB.sx - 7, pTipB.sy - 2, 7, 3.8, -0.45, 0, Math.PI * 2);
        ctx.ellipse(pTipB.sx + 7, pTipB.sy - 4, 7, 3.8, 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Resplandor térmico suave y vapor cuando está en etapa termófila
    if (tempC >= 42 && fillFrac >= 0.95) {
      const pCore = proj([0, hContenido * 0.52, 0]);
      if (pCore) {
        const rg = ctx.createRadialGradient(pCore.sx, pCore.sy, 4, pCore.sx, pCore.sy, 72 * cam.zoom);
        const intenGlow = clamp((tempC - 40) / 28, 0.1, 0.45);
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
        const ptV = proj([ux, Math.max(hContenido, boxH * 0.82) + lift * 0.56, Math.sin(i * 2.1 + faseV * 3) * 0.18]);
        if (ptV) {
          ctx.beginPath();
          ctx.arc(ptV.sx, ptV.sy, 4 + lift * 6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,255,255,${((1 - lift) * 0.38).toFixed(2)})`;
          ctx.fill();
        }
      }
    }

    // 5) Vidrios delanteros + gotitas de condensación + esquineros del biorreactor
    delanteras.forEach((p) => dibujarCaraVidrio(p.pts, true));

    if (tempC >= 36 && humPct >= 44 && fillFrac >= 0.95) {
      const fWall = delanteras[0]?.pts;
      if (fWall) {
        for (let g = 0; g < 16; g++) {
          const fx = 0.1 + rand01(g * 4.1 + 3) * 0.8;
          const fy = 0.15 + rand01(g * 5.7 + 9) * 0.65;
          const px3 = [
            lerp(lerp(fWall[0][0], fWall[1][0], fx), lerp(fWall[3][0], fWall[2][0], fx), fy),
            lerp(fWall[0][1], fWall[3][1], fy),
            lerp(lerp(fWall[0][2], fWall[1][2], fx), lerp(fWall[3][2], fWall[2][2], fx), fy),
          ];
          const pg = proj(px3);
          if (pg) {
            ctx.fillStyle = "rgba(255,255,255,0.48)";
            ctx.beginPath();
            ctx.arc(pg.sx, pg.sy, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Esquineros y marco superior de la caja de vidrio
    const esquinasBase = [[-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz]];
    const esquinasTop = [[-hx, boxH, -hz], [hx, boxH, -hz], [hx, boxH, hz], [-hx, boxH, hz]];
    ctx.strokeStyle = "#3c4b43";
    ctx.lineWidth = 2.1;
    for (let k = 0; k < 4; k++) {
      const pb = proj(esquinasBase[k]);
      const pt = proj(esquinasTop[k]);
      const ptNext = proj(esquinasTop[(k + 1) % 4]);
      if (pb && pt) {
        ctx.beginPath(); ctx.moveTo(pb.sx, pb.sy); ctx.lineTo(pt.sx, pt.sy); ctx.stroke();
      }
      if (pt && ptNext) {
        ctx.beginPath(); ctx.moveTo(pt.sx, pt.sy); ctx.lineTo(ptNext.sx, ptNext.sy); ctx.stroke();
      }
    }

    // Flechas de aireación entrando a la caja
    const o2Color = o2Pct >= 10 ? "rgba(47, 107, 69, 0.9)" : "rgba(180, 84, 26, 0.9)";
    const o2Count = o2Pct >= 10 ? 3 : 1;
    for (let i = 0; i < o2Count; i++) {
      const ux = (i - (o2Count - 1) / 2) * boxL * 0.28;
      drawArrow(ctx, proj([ux, 0.08, hz + 0.34]), proj([ux, 0.14, hz - 0.04]), o2Color);
    }

    // Sonda térmica en núcleo
    const pBase = proj([0.08, Math.max(0.2, hContenido * 0.48), 0]);
    const pTop = proj([0.08, boxH + 0.32, 0]);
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

      const lbl = fillFrac < 0.99
        ? `Ingresando mezcla · ${Math.round(fillFrac * 100)} %`
        : `${fmtNum(tempC, 1)} °C · ${fmtNum(humPct, 0)} % H · ${Math.round(bioFrac * 100)} % composta`;
      ctx.font = "700 11.5px system-ui, sans-serif";
      const tw = ctx.measureText(lbl).width + 14;
      const bx = clamp(pTop.sx + 10, 8, w - tw - 8);
      const by = clamp(pTop.sy - 13, 8, h - 36);
      ctx.fillStyle = "rgba(31, 42, 36, 0.9)";
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 24, 6);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(lbl, bx + 7, by + 12);
    }

    // Badge de ¡Composta lista! cuando completa maduración
    if (esCompostListo && fillFrac >= 0.99) {
      const tag = `¡Composta lista! (Día ${diaListoEst || frame.dia})`;
      ctx.font = "700 12px system-ui, sans-serif";
      const tw = ctx.measureText(tag).width + 18;
      ctx.fillStyle = "#2d6a3e";
      ctx.beginPath();
      ctx.roundRect(12, 12, tw, 26, 999);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, 21, 25);
    }

    // Leyenda dinámica de componentes activos en la mezcla + O2 abajo
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const ley = Object.entries(mixKg)
      .filter(([, kg]) => Number(kg) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 4)
      .map(([k]) => {
        const est = resolverEstiloMaterial(k, persMap);
        return { t: est.nombreCorto, c: shade(est.rgb, 1.0) };
      });
    ley.push({ t: `Humus ${Math.round(bioFrac * 100)}%`, c: "rgb(58,41,27)" });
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

    // Franja termófila (45-65 °C)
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

    // Cursor del día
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

    // Leyenda superior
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

  return { render3D, renderChart };
})();
