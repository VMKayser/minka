"use strict";

/* Motor visual 3D de Minka Lab (BIO TWIN):
 * Renderiza la pila trapezoidal/windrow de 6 capas verticales, corte térmico,
 * contracción volumétrica por degradación, flechas de flujo de O2,
 * indicador de humedad/lixiviado o compost maduro y gráfico temporal.
 */

window.MinkaLabVisual = (() => {
  const fmtNum = (n, d = 1) =>
    n == null || !Number.isFinite(Number(n))
      ? "—"
      : Number(n).toLocaleString("es-BO", { maximumFractionDigits: d, minimumFractionDigits: d });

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
      { t: 20, r: 108, g: 94, b: 78 },
      { t: 35, r: 168, g: 132, b: 64 },
      { t: 48, r: 214, g: 124, b: 40 },
      { t: 60, r: 210, g: 76, b: 32 },
      { t: 72, r: 180, g: 50, b: 26 },
    ];
    if (t <= stops[0].t) return [stops[0].r, stops[0].g, stops[0].b];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (t <= b.t) {
        const f = (t - a.t) / (b.t - a.t);
        return [
          Math.round(a.r + (b.r - a.r) * f),
          Math.round(a.g + (b.g - a.g) * f),
          Math.round(a.b + (b.b - a.b) * f),
        ];
      }
    }
    const last = stops[stops.length - 1];
    return [last.r, last.g, last.b];
  }

  function shellRgbForState(humPct, phase, dayFrac, tempC) {
    const h = humPct == null ? 55 : Math.max(15, Math.min(85, Number(humPct)));
    if (phase === "hipoxica_anaerobica" || h > 68) {
      // Exceso húmedo/anaeróbico: oscuro fangoso grisáceo
      return [62, 58, 48];
    }
    if (phase === "detenida_fria" || h < 34) {
      // Seco/paja sin descomponer
      return [174, 146, 102];
    }
    if ((phase === "maduracion" || dayFrac > 0.72) && tempC < 36) {
      // Humus oscuro estabilizado
      return [64, 46, 31];
    }
    // Evolución gradual hacia humus
    const prog = Math.min(1, dayFrac * 0.85);
    return [
      Math.round(132 - 60 * prog),
      Math.round(102 - 50 * prog),
      Math.round(68 - 32 * prog),
    ];
  }

  function shade(rgb, factor, alpha) {
    const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
    const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
    const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
    return alpha !== undefined ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  function projector(w, h, yaw, pitch, zoom, centerY) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const dist = 6.2 / zoom;
    const fov = Math.min(w, h) * 0.92;
    return (pt) => {
      const dx = pt[0], dy = pt[1] - centerY, dz = pt[2];
      const x1 = dx * cy - dz * sy;
      const z1 = dx * sy + dz * cy;
      const y2 = dy * cp - z1 * sp;
      const z2 = dy * sp + z1 * cp;
      const depth = z2 + dist;
      if (depth <= 0.25) return null;
      return { sx: w * 0.5 + (x1 / depth) * fov, sy: h * 0.55 - (y2 / depth) * fov, depth };
    };
  }

  function normal(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  }

  function pilePoint(u, theta, L, W, H) {
    const taper = Math.sqrt(Math.max(0.06, 1 - Math.pow(Math.abs(u), 3.4)));
    return [
      u * (L * 0.5),
      Math.pow(Math.sin(theta), 0.78) * H * taper,
      Math.cos(theta) * (W * 0.5) * taper,
    ];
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
    ctx.lineTo(p1.sx - 7 * Math.cos(ang - 0.5), p1.sy - 7 * Math.sin(ang - 0.5));
    ctx.lineTo(p1.sx - 7 * Math.cos(ang + 0.5), p1.sy - 7 * Math.sin(ang + 0.5));
    ctx.closePath();
    ctx.fill();
  }

  function render3D(canvas, frame, cam, totalDays, totalMassKg) {
    const box = resizeDpr(canvas, 340);
    if (!box) return;
    const { ctx, w, h } = box;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#e6f0e8");
    bg.addColorStop(0.65, "#f6f4ee");
    bg.addColorStop(1, "#e2ded3");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (!frame) {
      ctx.fillStyle = "#5f6b64";
      ctx.font = "600 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Agrega materiales para proyectar la pila 3D", w * 0.5, h * 0.5);
      return;
    }

    const volFrac = Math.max(0.38, Math.min(1.0, (frame.volumen_relativo_pct ?? 100) / 100));
    const massScale = Math.max(0.62, Math.min(1.12, 0.72 + 0.3 * Math.pow(Math.max(100, totalMassKg || 1500) / 2500, 0.28)));
    const L = 3.05 * massScale;
    const W = 1.85 * massScale * (0.85 + 0.15 * volFrac);
    const H = 1.18 * massScale * (0.55 + 0.45 * volFrac);

    const proj = projector(w, h, cam.yaw, cam.pitch, cam.zoom, H * 0.42);
    const light = [0.46, 0.84, 0.28];
    const ll = Math.hypot(...light);
    light[0] /= ll; light[1] /= ll; light[2] /= ll;

    // Base del suelo
    const padX = 2.25, padZ = 1.65;
    const floor = [[-padX, 0, -padZ], [padX, 0, -padZ], [padX, 0, padZ], [-padX, 0, padZ]].map(proj);
    if (floor.every(Boolean)) {
      ctx.beginPath();
      ctx.moveTo(floor[0].sx, floor[0].sy);
      floor.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
      ctx.closePath();
      ctx.fillStyle = "#dfd8c8";
      ctx.fill();
      ctx.strokeStyle = "#b8ae99";
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // Grilla métrica
    ctx.strokeStyle = "rgba(95, 107, 100, 0.22)";
    ctx.lineWidth = 1;
    for (let gx = -2; gx <= 2; gx += 0.5) {
      const a = proj([gx, 0, -padZ]), b = proj([gx, 0, padZ]);
      if (a && b) { ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke(); }
    }
    for (let gz = -1.5; gz <= 1.5; gz += 0.5) {
      const a = proj([-padX, 0, gz]), b = proj([padX, 0, gz]);
      if (a && b) { ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke(); }
    }

    const tempC = frame.temp_c ?? 25;
    const humPct = frame.humedad_pct ?? 55;
    const o2Pct = frame.oxigeno_pct ?? 18;
    const dayFrac = totalDays > 0 ? (frame.dia ?? 0) / totalDays : 0;
    const shellRgb = shellRgbForState(humPct, frame.fase, dayFrac, tempC);
    const layerTemps = Array.isArray(frame.capas_temp_c) && frame.capas_temp_c.length === 6
      ? frame.capas_temp_c
      : [tempC - 4, tempC - 1, tempC + 1, tempC + 2, tempC + 1, tempC - 2];

    // Indicador visual de lixiviado alrededor de la base si hay exceso de agua (>68 %)
    if (humPct > 68 || frame.fase === "hipoxica_anaerobica") {
      const puddle = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const p = proj([Math.cos(a) * L * 0.56, 0.005, Math.sin(a) * W * 0.62]);
        if (p) puddle.push(p);
      }
      if (puddle.length === 16) {
        ctx.beginPath();
        ctx.moveTo(puddle[0].sx, puddle[0].sy);
        puddle.slice(1).forEach((p) => ctx.lineTo(p.sx, p.sy));
        ctx.closePath();
        ctx.fillStyle = "rgba(138, 90, 43, 0.34)";
        ctx.fill();
        ctx.strokeStyle = "rgba(180, 84, 26, 0.7)";
        ctx.stroke();
      }
    }

    const faces = [];
    const addQuad = (pts, rgb, alpha, strokeCss) => {
      const pr = pts.map(proj);
      if (pr.some((p) => !p)) return;
      const n = normal(pts[0], pts[1], pts[2]);
      const diff = Math.abs(n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
      const sh = 0.56 + 0.44 * diff;
      const depth = pr.reduce((s, p) => s + p.depth, 0) / pr.length;
      faces.push({
        pr,
        depth,
        fill: shade(rgb, sh, alpha),
        stroke: strokeCss || shade(rgb, sh * 0.85, alpha != null ? Math.min(1, alpha + 0.15) : 0.38),
      });
    };

    const cutaway = cam.cutaway;
    const uCut = cutaway ? 0.12 : 1.0;
    const nu = cutaway ? 9 : 14;
    const nv = 10;

    // Cascarón exterior
    for (let iu = 0; iu < nu; iu++) {
      const u0 = -1 + (uCut + 1) * (iu / nu);
      const u1 = -1 + (uCut + 1) * ((iu + 1) / nu);
      for (let iv = 0; iv < nv; iv++) {
        const t0 = Math.PI * (iv / nv);
        const t1 = Math.PI * ((iv + 1) / nv);
        addQuad(
          [pilePoint(u0, t0, L, W, H), pilePoint(u1, t0, L, W, H), pilePoint(u1, t1, L, W, H), pilePoint(u0, t1, L, W, H)],
          shellRgb
        );
      }
    }

    if (cutaway) {
      // Corte transversal mostrando las 6 capas térmicas verticales (0 = base .. 5 = superior)
      for (let lay = 5; lay >= 0; lay--) {
        const fOuter = (lay + 1) / 6;
        const rgbLay = tempToRgb(layerTemps[lay]);
        const ring = [];
        for (let iv = 0; iv <= 12; iv++) {
          const th = Math.PI * (iv / 12);
          const pt = pilePoint(uCut, th, L, W * (0.28 + 0.72 * fOuter), H * (0.28 + 0.72 * fOuter));
          pt[1] = Math.max(0.015, pt[1]);
          ring.push(pt);
        }
        const prRing = ring.map(proj);
        if (prRing.every(Boolean)) {
          const avgD = prRing.reduce((s, p) => s + p.depth, 0) / prRing.length - (5 - lay) * 0.012;
          faces.push({
            pr: prRing,
            depth: avgD,
            fill: shade(rgbLay, 0.96),
            stroke: shade(rgbLay, 0.72),
          });
        }
      }

      // Silueta translúcida de la mitad frontal
      for (let iu = 0; iu < 5; iu++) {
        const u0 = uCut + (1 - uCut) * (iu / 5);
        const u1 = uCut + (1 - uCut) * ((iu + 1) / 5);
        for (let iv = 0; iv < 8; iv++) {
          const t0 = Math.PI * (iv / 8);
          const t1 = Math.PI * ((iv + 1) / 8);
          addQuad(
            [pilePoint(u0, t0, L, W, H), pilePoint(u1, t0, L, W, H), pilePoint(u1, t1, L, W, H), pilePoint(u0, t1, L, W, H)],
            shellRgb,
            0.14,
            "rgba(138, 90, 43, 0.16)"
          );
        }
      }
    }

    faces.sort((a, b) => b.depth - a.depth);
    for (const f of faces) {
      ctx.beginPath();
      ctx.moveTo(f.pr[0].sx, f.pr[0].sy);
      for (let i = 1; i < f.pr.length; i++) ctx.lineTo(f.pr[i].sx, f.pr[i].sy);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.strokeStyle = f.stroke;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }

    // Flechas simbólicas de aireación / flujo O2
    const o2Color = o2Pct >= 10 ? "rgba(47, 107, 69, 0.85)" : "rgba(180, 84, 26, 0.85)";
    const o2Count = o2Pct >= 10 ? 3 : 1;
    for (let i = 0; i < o2Count; i++) {
      const ux = (i - (o2Count - 1) / 2) * L * 0.28;
      drawArrow(ctx, proj([ux, 0.04, W * 0.52]), proj([ux, H * 0.32, W * 0.28]), o2Color);
    }

    // Sonda térmica en núcleo
    const pBase = proj([0.05, H * 0.45, 0]);
    const pTop = proj([0.05, H + 0.42, 0]);
    if (pBase && pTop) {
      ctx.strokeStyle = "#1f2a24";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pBase.sx, pBase.sy);
      ctx.lineTo(pTop.sx, pTop.sy);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pTop.sx, pTop.sy, 6, 0, Math.PI * 2);
      ctx.fillStyle = shade(tempToRgb(tempC), 1.0);
      ctx.fill();
      ctx.stroke();

      const lbl = `${fmtNum(tempC, 1)} °C · ${fmtNum(humPct, 0)} % H`;
      ctx.font = "700 12px system-ui, sans-serif";
      const tw = ctx.measureText(lbl).width + 14;
      const bx = Math.min(w - tw - 8, Math.max(8, pTop.sx + 10));
      const by = Math.max(8, pTop.sy - 13);
      ctx.fillStyle = "rgba(31, 42, 36, 0.9)";
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 24, 6);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(lbl, bx + 7, by + 12);
    }

    // Vapor si T >= 45 °C
    if (tempC >= 45) {
      const inten = Math.min(1, (tempC - 45) / 22);
      const count = Math.round(5 + inten * 7);
      const phase = (frame.dia ?? 0) * 0.6;
      for (let i = 0; i < count; i++) {
        const ux = ((i / count) - 0.5) * L * 0.5;
        const lift = (i * 0.37 + phase) % 1;
        const pt = proj([ux, H * 0.88 + lift * 0.52, Math.sin(i * 2.1 + phase * 3) * 0.16]);
        if (pt) {
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, 4 + lift * 6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,255,255,${((1 - lift) * (0.25 + 0.25 * inten)).toFixed(2)})`;
          ctx.fill();
        }
      }
    }

    // Leyenda compacta abajo
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const ley = [
      { t: "<35 °C", c: "rgb(108,94,78)" },
      { t: "35–50 °C", c: "rgb(214,124,40)" },
      { t: "50–65 °C", c: "rgb(210,76,32)" },
      { t: `O₂ ${fmtNum(o2Pct, 0)}%`, c: o2Color },
    ];
    let lx = 12;
    const ly = h - 16;
    ley.forEach((it) => {
      ctx.fillStyle = it.c;
      ctx.fillRect(lx, ly - 5, 10, 10);
      ctx.fillStyle = "#1f2a24";
      ctx.fillText(it.t, lx + 14, ly);
      lx += ctx.measureText(it.t).width + 24;
    });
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
    const yAt = (v) => padT + ph - (Math.max(0, Math.min(maxY, v)) / maxY) * ph;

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
        const y = scale100 ? padT + ph - (Math.max(0, Math.min(100, Number(val))) / 100) * ph : yAt(Number(val));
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
    drawLine(series.temperaturas, "#2f6b45", [], false);

    // Cursor del día
    const idx = Math.max(0, Math.min(n - 1, Math.round(curDayIdx)));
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
      ctx.fillStyle = "#2f6b45";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Leyenda superior
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#2f6b45";
    ctx.fillText("— Temp (°C)", w - padR - 140, 4);
    ctx.fillStyle = "#8a5a2b";
    ctx.fillText("-- Humedad (%)", w - padR - 55, 4);
    ctx.fillStyle = "#5f6b64";
    ctx.fillText("-- Amb", w - padR, 4);
  }

  return { render3D, renderChart };
})();
