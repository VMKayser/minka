/**
 * BIO TWIN — Motor visual 3D científico (Canvas 2D con proyección en perspectiva,
 * mallas onduladas por capa con sombreado N·L, texturas orgánicas procedurales y
 * modos unificados físico, químico, microbiológico, térmico, hídrico y O₂).
 *
 * Restricciones respetadas:
 *  - 100 % offline, sin librerías externas ni CDNs.
 *  - No modifica dimensiones de .canvas-3d ni oculta controles previos.
 *  - Toda proyección 3D usa la misma cámara orbital, caja de vidrio y serie diaria.
 */
(function () {
  "use strict";

  const ORDEN_CAPAS = ["estructurante_seco", "estiercol", "residuo_humedo", "rico_nitrogeno"];

  const ESTILOS_MATERIAL = {
    tomate: {
      base: "#a83324",
      claro: "#d9573f",
      oscuro: "#661b12",
      fibra: "#edc27e",
      tipoTex: "tomate",
      claseDeg: "rapida",
    },
    verduras_mercado: {
      base: "#487537",
      claro: "#70a357",
      oscuro: "#28471d",
      fibra: "#a6c782",
      tipoTex: "verdura",
      claseDeg: "rapida",
    },
    frutas_citricos: {
      base: "#c47c27",
      claro: "#e09f42",
      oscuro: "#7d4a11",
      fibra: "#f0d497",
      tipoTex: "fruta",
      claseDeg: "rapida",
    },
    pasto_cortado: {
      base: "#4f7c34",
      claro: "#7ca854",
      oscuro: "#2b4a1a",
      fibra: "#b0cc7e",
      tipoTex: "poda",
      claseDeg: "media",
    },
    flores_poda: {
      base: "#5b823f",
      claro: "#96b56b",
      oscuro: "#354d22",
      fibra: "#d67a69",
      tipoTex: "poda",
      claseDeg: "media",
    },
    papa_descarte: {
      base: "#9e8558",
      claro: "#c9b385",
      oscuro: "#665231",
      fibra: "#e3d6b8",
      tipoTex: "verdura",
      claseDeg: "rapida",
    },
    estiercol_vaca: {
      base: "#5c4329",
      claro: "#785c3d",
      oscuro: "#3b2917",
      fibra: "#ad9362",
      tipoTex: "estiercol",
      claseDeg: "media",
    },
    estiercol_cerdo: {
      base: "#543f2c",
      claro: "#70563f",
      oscuro: "#332518",
      fibra: "#9c825a",
      tipoTex: "estiercol",
      claseDeg: "media",
    },
    gallinaza: {
      base: "#6b5435",
      claro: "#8c7049",
      oscuro: "#45341e",
      fibra: "#c4b082",
      tipoTex: "estiercol",
      claseDeg: "rapida",
    },
    cascarilla_arroz: {
      base: "#bf9e60",
      claro: "#dec38a",
      oscuro: "#8a6d39",
      fibra: "#edd9a8",
      tipoTex: "cascarilla",
      claseDeg: "lenta",
    },
    hojas_secas: {
      base: "#8a5a30",
      claro: "#ad7847",
      oscuro: "#59371a",
      fibra: "#c99a69",
      tipoTex: "hojas",
      claseDeg: "lenta",
    },
    aserrin: {
      base: "#ad8252",
      claro: "#cc9f6e",
      oscuro: "#78542e",
      fibra: "#e3bf94",
      tipoTex: "aserrin",
      claseDeg: "lenta",
    },
    restos_poda: {
      base: "#7a5e39",
      claro: "#9e7e52",
      oscuro: "#4f3b21",
      fibra: "#889e64",
      tipoTex: "hojas",
      claseDeg: "lenta",
    },
    tierra_negra: {
      base: "#403226",
      claro: "#594839",
      oscuro: "#241b14",
      fibra: "#786552",
      tipoTex: "compost",
      claseDeg: "inerte",
    },
  };

  const TEXTURAS_CACHE = {};
  const ESTADO_INTERACTIVO = { hitboxes: [], ultimoBboxCaja: null };

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function hexRgb(hex) {
    const h = String(hex || "#5c4329").replace("#", "");
    return [
      parseInt(h.slice(0, 2), 16) || 90,
      parseInt(h.slice(2, 4), 16) || 70,
      parseInt(h.slice(4, 6), 16) || 45,
    ];
  }

  function mezclarRgb(rgb1, rgb2, t) {
    const k = clamp(t, 0, 1);
    return [
      Math.round(lerp(rgb1[0], rgb2[0], k)),
      Math.round(lerp(rgb1[1], rgb2[1], k)),
      Math.round(lerp(rgb1[2], rgb2[2], k)),
    ];
  }

  function rgbCss(rgb, a = 1) {
    return a >= 0.999
      ? `rgb(${clamp(Math.round(rgb[0]), 0, 255)},${clamp(Math.round(rgb[1]), 0, 255)},${clamp(Math.round(rgb[2]), 0, 255)})`
      : `rgba(${clamp(Math.round(rgb[0]), 0, 255)},${clamp(Math.round(rgb[1]), 0, 255)},${clamp(Math.round(rgb[2]), 0, 255)},${clamp(a, 0, 1).toFixed(3)})`;
  }

  function seededRand(seed) {
    let s = (Math.floor(seed * 9301) + 49297) % 233280;
    if (s <= 0) s += 233280;
    return function () {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  function inferirEstilo(clave, mat) {
    if (ESTILOS_MATERIAL[clave]) return ESTILOS_MATERIAL[clave];
    const c = (clave || "").toLowerCase();
    const cat = (mat && mat.categoria) || "";
    if (c.includes("tomat")) return ESTILOS_MATERIAL.tomate;
    if (c.includes("citric") || c.includes("naranj") || c.includes("frut") || c.includes("platan") || c.includes("banan")) {
      return ESTILOS_MATERIAL.frutas_citricos;
    }
    if (c.includes("casc") || c.includes("arroz") || c.includes("paja")) return ESTILOS_MATERIAL.cascarilla_arroz;
    if (c.includes("hoja")) return ESTILOS_MATERIAL.hojas_secas;
    if (c.includes("aserr") || c.includes("virut") || c.includes("madera")) return ESTILOS_MATERIAL.aserrin;
    if (c.includes("pasto") || c.includes("cesped")) return ESTILOS_MATERIAL.pasto_cortado;
    if (c.includes("flor") || c.includes("poda")) return ESTILOS_MATERIAL.flores_poda;
    if (c.includes("gallin") || c.includes("estierc") || c.includes("guano") || cat === "estiercol") {
      return ESTILOS_MATERIAL.estiercol_vaca;
    }
    if (cat === "estructurante_seco") return ESTILOS_MATERIAL.hojas_secas;
    if (cat === "rico_nitrogeno") return ESTILOS_MATERIAL.pasto_cortado;
    if (cat === "mineral") return ESTILOS_MATERIAL.tierra_negra;
    return ESTILOS_MATERIAL.verduras_mercado;
  }

  function texturaOrganica(clave, estilo, madurezBucket) {
    // Discretizamos madurez en 5 etapas (0..4) para caché rápido sin parpadeos.
    const cacheKey = `${clave}_${estilo.tipoTex}_${madurezBucket}`;
    if (TEXTURAS_CACHE[cacheKey]) return TEXTURAS_CACHE[cacheKey];
    if (typeof document === "undefined") return null;

    const c = document.createElement("canvas");
    c.width = 112;
    c.height = 112;
    const g = c.getContext("2d");
    if (!g) return null;

    const prog = madurezBucket / 4;
    const humosRgb = [48, 35, 24];
    const oscuroHumos = [29, 21, 14];
    const baseRgb = mezclarRgb(hexRgb(estilo.base), humosRgb, prog * 0.85);
    const claroRgb = mezclarRgb(hexRgb(estilo.claro), [74, 55, 38], prog * 0.82);
    const oscRgb = mezclarRgb(hexRgb(estilo.oscuro), oscuroHumos, prog * 0.88);
    const fibRgb = mezclarRgb(hexRgb(estilo.fibra), [122, 98, 65], prog * 0.65);

    g.fillStyle = rgbCss(baseRgb);
    g.fillRect(0, 0, 112, 112);

    const rnd = seededRand(clave.length * 17 + madurezBucket * 31);
    const tipo = estilo.tipoTex;

    // Fondo poroso de base para que ninguna textura parezca plana.
    for (let i = 0; i < 120; i++) {
      const x = rnd() * 112;
      const y = rnd() * 112;
      const r = 2 + rnd() * 5.5;
      g.fillStyle = i % 3 === 0 ? rgbCss(oscRgb, 0.45) : rgbCss(claroRgb, 0.35);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    if (tipo === "tomate" && prog < 0.82) {
      // Pulpa húmeda, piel partida y semillas
      for (let i = 0; i < 24; i++) {
        const x = rnd() * 112;
        const y = rnd() * 112;
        const rx = 5 + rnd() * 8;
        const ry = 3.5 + rnd() * 6;
        const ang = rnd() * Math.PI;
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.fillStyle = i % 2 === 0 ? rgbCss(claroRgb, 0.82) : rgbCss(oscRgb, 0.72);
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
        if (i % 3 === 0) {
          g.fillStyle = rgbCss(fibRgb, 0.88);
          g.beginPath();
          g.arc(-2, 0, 1.1, 0, Math.PI * 2);
          g.arc(2.2, 1.2, 1.0, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
    } else if (tipo === "verdura" || tipo === "fruta") {
      // Fragmentos irregulares de hojas, tallos y cáscaras
      for (let i = 0; i < 34; i++) {
        const x = rnd() * 112;
        const y = rnd() * 112;
        const ang = rnd() * Math.PI;
        const w = 7 + rnd() * 11;
        const h = 3 + rnd() * 5;
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.fillStyle = i % 4 === 0 ? rgbCss(fibRgb, 0.78) : i % 2 === 0 ? rgbCss(claroRgb, 0.75) : rgbCss(oscRgb, 0.72);
        g.beginPath();
        g.moveTo(-w * 0.5, 0);
        g.quadraticCurveTo(0, -h, w * 0.5, 0);
        g.quadraticCurveTo(0, h * 0.85, -w * 0.5, 0);
        g.fill();
        g.restore();
      }
    } else if (tipo === "cascarilla" || tipo === "aserrin") {
      // Acumulación densa granular y fibrosa de cascarillas / virutas
      for (let i = 0; i < 85; i++) {
        const x = rnd() * 112;
        const y = rnd() * 112;
        const ang = rnd() * Math.PI;
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.fillStyle = i % 3 === 0 ? rgbCss(fibRgb, 0.85) : i % 2 === 0 ? rgbCss(claroRgb, 0.8) : rgbCss(oscRgb, 0.75);
        g.beginPath();
        g.ellipse(0, 0, 4.5 + rnd() * 4.5, 1.3 + rnd() * 1.1, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    } else if (tipo === "hojas" || tipo === "poda") {
      // Hojas dobladas/superpuestas o briznas
      for (let i = 0; i < 36; i++) {
        const x = rnd() * 112;
        const y = rnd() * 112;
        const ang = rnd() * Math.PI * 2;
        const len = 7 + rnd() * 9;
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.fillStyle = i % 3 === 0 ? rgbCss(claroRgb, 0.84) : rgbCss(oscRgb, 0.8);
        g.beginPath();
        g.moveTo(-len, 0);
        g.quadraticCurveTo(0, -4.5, len, -1);
        g.quadraticCurveTo(0, 4.5, -len, 0);
        g.fill();
        g.strokeStyle = rgbCss(fibRgb, 0.45);
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(-len * 0.8, 0);
        g.lineTo(len * 0.75, -0.5);
        g.stroke();
        g.restore();
      }
    } else {
      // Estiércol fibroso o compost granulado poroso
      for (let i = 0; i < 95; i++) {
        const x = rnd() * 112;
        const y = rnd() * 112;
        const r = 1.4 + rnd() * 3.4;
        g.fillStyle = i % 5 === 0 ? rgbCss(fibRgb, 0.6) : i % 2 === 0 ? rgbCss(oscRgb, 0.85) : rgbCss(claroRgb, 0.7);
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
    }

    // Poros oscuros y microagregados crecientes al avanzar la humificación
    const numPoros = 25 + Math.round(prog * 75);
    for (let i = 0; i < numPoros; i++) {
      const x = rnd() * 112;
      const y = rnd() * 112;
      g.fillStyle = rgbCss([18, 12, 8], 0.35 + prog * 0.35);
      g.beginPath();
      g.arc(x, y, 0.9 + rnd() * 2.1, 0, Math.PI * 2);
      g.fill();
    }

    TEXTURAS_CACHE[cacheKey] = c;
    return c;
  }

  function rotarYProyectar(x, y, z, cam, cx, cy, escala) {
    const yaw = cam.yaw || -0.62;
    const pitch = cam.pitch || 0.44;
    const cyaw = Math.cos(yaw);
    const syaw = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);

    const x1 = x * cyaw - z * syaw;
    const z1 = x * syaw + z * cyaw;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;

    const fov = 5.4;
    const d = fov / Math.max(0.85, fov - z2);
    return {
      x: cx + x1 * escala * d,
      y: cy - y2 * escala * d,
      z: z2,
      d,
    };
  }

  function construirCapasOrdenadas(mixKg, materialesPorClave) {
    const entries = Object.entries(mixKg || {}).filter(([, kg]) => (Number(kg) || 0) > 0.01);
    const total = entries.reduce((acc, [, kg]) => acc + Number(kg), 0);
    if (total <= 0) return [];

    entries.sort(([ka], [kb]) => {
      const ma = materialesPorClave[ka] || {};
      const mb = materialesPorClave[kb] || {};
      const ia = ORDEN_CAPAS.indexOf(ma.categoria || "");
      const ib = ORDEN_CAPAS.indexOf(mb.categoria || "");
      return (ia === -1 ? 9 : ia) - (ib === -1 ? 9 : ib);
    });

    let accFrac = 0;
    return entries.map(([clave, kg]) => {
      const mat = materialesPorClave[clave] || {};
      const frac = Number(kg) / total;
      const estilo = inferirEstilo(clave, mat);
      const capa = {
        clave,
        nombre: mat.nombre || clave,
        categoria: mat.categoria || "residuo_humedo",
        kg: Number(kg),
        frac,
        f0: accFrac,
        f1: accFrac + frac,
        estilo,
      };
      accFrac += frac;
      return capa;
    });
  }

  // Onda orgánica determinista para romper bloques planos entre estratos
  function ondaSuperficie(u, v, seed, amplitud, homogenizado) {
    const m = (1 - homogenizado * 0.55) * amplitud;
    return (
      m *
      (0.55 * Math.sin(u * 4.4 + seed) * Math.cos(v * 3.8 - seed * 0.6) +
        0.3 * Math.sin((u + v) * 7.6 + seed * 1.9) +
        0.18 * Math.cos((u - v * 1.2) * 10.4 + seed * 0.4))
    );
  }

  function colorTermicoRgb(tempC) {
    const t = clamp(Number(tempC) || 20, 10, 72);
    if (t < 25) return mezclarRgb([47, 111, 143], [86, 150, 98], (t - 10) / 15);
    if (t < 38) return mezclarRgb([86, 150, 98], [217, 147, 38], (t - 25) / 13);
    if (t < 52) return mezclarRgb([217, 147, 38], [214, 86, 36], (t - 38) / 14);
    return mezclarRgb([214, 86, 36], [166, 35, 30], (t - 52) / 20);
  }

  function colorHumedadRgb(humPct) {
    const h = clamp(Number(humPct) || 55, 15, 85);
    if (h < 42) return mezclarRgb([196, 155, 84], [94, 156, 108], (h - 15) / 27);
    if (h < 63) return mezclarRgb([94, 156, 108], [46, 130, 150], (h - 42) / 21);
    return mezclarRgb([46, 130, 150], [32, 66, 130], (h - 63) / 22);
  }

  function colorOxigenoRgb(o2Pct) {
    const o = clamp(Number(o2Pct) ?? 18, 0, 21);
    if (o < 7) return mezclarRgb([92, 42, 68], [138, 105, 88], o / 7);
    if (o < 13) return mezclarRgb([138, 105, 88], [58, 132, 168], (o - 7) / 6);
    return mezclarRgb([58, 132, 168], [94, 178, 212], (o - 13) / 8);
  }

  function interpolarVariable6Capas(capasArr, fracY, fallback) {
    if (!Array.isArray(capasArr) || capasArr.length === 0) return fallback;
    const n = capasArr.length;
    const idxFloat = clamp(fracY, 0, 1) * (n - 1);
    const i0 = Math.floor(idxFloat);
    const i1 = Math.min(n - 1, i0 + 1);
    return lerp(Number(capasArr[i0]) || fallback, Number(capasArr[i1]) || fallback, idxFloat - i0);
  }

  function dibujarPoly(ctx, pts, fillStyle, strokeStyle, lineWidth) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth || 1;
      ctx.stroke();
    }
  }

  function puntoEnPoly(px, py, pts) {
    let dentro = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x;
      const yi = pts[i].y;
      const xj = pts[j].x;
      const yj = pts[j].y;
      const intersecta = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
      if (intersecta) dentro = !dentro;
    }
    return dentro;
  }

  function renderFragmentoOrganico(ctx, x, y, r, estilo, rnd, progDeg, alpha) {
    const t = estilo.tipoTex;
    const humos = [44, 32, 21];
    const cMain = mezclarRgb(hexRgb(estilo.claro), humos, progDeg * 0.85);
    const cEdge = mezclarRgb(hexRgb(estilo.oscuro), [24, 17, 11], progDeg * 0.9);
    const cFib = mezclarRgb(hexRgb(estilo.fibra), [120, 96, 66], progDeg * 0.65);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rnd() - 0.5) * Math.PI * 1.8);
    ctx.globalAlpha = clamp(alpha, 0, 1);

    if (t === "tomate" && progDeg < 0.78) {
      ctx.fillStyle = rgbCss(cMain);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.15, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgbCss(cEdge);
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.fillStyle = rgbCss(cFib, 0.85);
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.1, r * 0.16, 0, Math.PI * 2);
      ctx.arc(r * 0.28, r * 0.12, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (t === "cascarilla" || t === "aserrin") {
      ctx.fillStyle = rgbCss(cMain);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.45, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgbCss(cEdge, 0.7);
      ctx.lineWidth = 0.7;
      ctx.stroke();
    } else if (t === "hojas" || t === "poda" || t === "verdura") {
      ctx.fillStyle = rgbCss(cMain);
      ctx.beginPath();
      ctx.moveTo(-r * 1.3, 0);
      ctx.quadraticCurveTo(0, -r * 0.9, r * 1.3, -r * 0.15);
      ctx.quadraticCurveTo(0, r * 0.85, -r * 1.3, 0);
      ctx.fill();
      ctx.strokeStyle = rgbCss(cFib, 0.55);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, 0);
      ctx.lineTo(r * 0.9, -r * 0.08);
      ctx.stroke();
    } else {
      ctx.fillStyle = rgbCss(cMain);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgbCss(cEdge, 0.65);
      ctx.beginPath();
      ctx.arc(r * 0.25, r * 0.2, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function render3D(canvas, frame, cam, maxIdx, arg5, arg6, arg7) {
    if (!canvas) return;
    let materialesPorClave = {};
    let mixKg = {};
    let o = {};
    if (typeof arg5 === "number") {
      o = arg6 || {};
      materialesPorClave = { ...(o.matPorClave || o.materialesPorClave || {}), ...(o.personalizados || {}) };
      mixKg = o.mixKg || {};
    } else if (arg5 && !arg6 && arg5.mixKg) {
      o = arg5;
      materialesPorClave = { ...(o.matPorClave || o.materialesPorClave || {}), ...(o.personalizados || {}) };
      mixKg = o.mixKg || {};
    } else {
      o = arg7 || {};
      materialesPorClave = { ...(arg5 || o.matPorClave || {}), ...(o.personalizados || {}) };
      mixKg = arg6 || o.mixKg || {};
    }
    const modo = o.modoVisual || "realista";
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;

    const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 820, height: 495 };
    const W = Math.max(300, Math.round(rect.width || canvas.clientWidth || 820));
    const H = Math.max(240, Math.round(rect.height || canvas.clientHeight || 495));
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ESTADO_INTERACTIVO.hitboxes = [];

    // Fondo limpio de laboratorio
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#eef3ec");
    bgGrad.addColorStop(0.58, "#f7f5ee");
    bgGrad.addColorStop(1, "#e8e3d5");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const layers = construirCapasOrdenadas(mixKg, materialesPorClave || {});
    if (!layers.length) {
      ctx.fillStyle = "#5b6658";
      ctx.font = "600 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Ajusta kg de materiales a la izquierda para proyectar la cámara 3D", W / 2, H / 2);
      return;
    }

    const zoom = clamp(cam.zoom || 1.05, 0.65, 1.9);
    const escala = Math.min(W * 0.25, H * 0.39) * zoom;
    const cx = W * 0.48;
    const cy = H * 0.68;

    // Dimensiones cámara de vidrio (en unidades 3D)
    const boxHx = 1.24;
    const boxHz = 0.84;
    const boxH = 1.56;
    const mhx = boxHx * 0.94;
    const mhz = boxHz * 0.94;
    const mhzEfectivo = cam.cutaway ? 0.0 : mhz;

    const proj = (x, y, z) => rotarYProyectar(x, y, z, cam, cx, cy, escala);

    // Sombra de piso / mesa de laboratorio
    const mesaPts = [
      proj(-boxHx * 1.48, -0.02, -boxHz * 1.45),
      proj(boxHx * 1.48, -0.02, -boxHz * 1.45),
      proj(boxHx * 1.48, -0.02, boxHz * 1.45),
      proj(-boxHx * 1.48, -0.02, boxHz * 1.45),
    ];
    dibujarPoly(ctx, mesaPts, "rgba(182, 173, 152, 0.34)", "rgba(155, 145, 124, 0.35)", 1);

    // Base oscura del contenedor de vidrio
    const basePts = [
      proj(-boxHx, 0, -boxHz),
      proj(boxHx, 0, -boxHz),
      proj(boxHx, 0, boxHz),
      proj(-boxHx, 0, boxHz),
    ];
    dibujarPoly(ctx, basePts, "#4a4337", "#2c2821", 1.5);

    // Determinar fase temporal: llenado (diaFloat < 0) o compostaje (diaFloat >= 0)
    const estadoInst = o.estadoInst || null;
    const diaFloat = Number(o.diaFloat ?? (estadoInst ? estadoInst.dia : frame ? frame.dia : 0));
    const esCarga = Boolean(o.esCarga || (estadoInst && estadoInst.esCarga) || diaFloat < 0);
    const fillMode = o.fillMode || "capas";
    const fillFrac = esCarga ? clamp(o.fillFrac ?? (diaFloat + 10) / 10, 0, 1) : 1.0;

    // Variables científicas reales de KMSWC
    const fObj = (estadoInst && estadoInst.frame) || frame || {};
    const tempNucleo = Number(fObj.temp_c ?? 22);
    const tempAmb = Number(fObj.temp_ambiente_c ?? fObj.temp_amb_c ?? 20);
    const humNucleo = Number(fObj.humedad_pct ?? 58);
    const o2Nucleo = Number(fObj.oxigeno_pct ?? fObj.o2_pct ?? 18);
    const volPct = esCarga ? 100 : clamp(Number(fObj.volumen_relativo_pct ?? fObj.volumen_pct ?? 100), 34, 100);
    const vsIni = Number(o.paramIni?.vs_inicial_kg || estadoInst?.paramIni?.vs_inicial_kg || o.vsInicialKg || 500);
    const vsAct = Number(fObj.vs_kg ?? vsIni);
    const progVS = esCarga ? 0 : clamp((vsIni - vsAct) / Math.max(1, vsIni * 0.58), 0, 1);
    const maxCapas = Array.isArray(fObj.capas_temp_c) ? fObj.capas_temp_c : [tempNucleo];
    const humCapas = Array.isArray(fObj.capas_humedad_pct) ? fObj.capas_humedad_pct : [humNucleo];
    const o2Capas = Array.isArray(fObj.capas_o2_pct)
      ? fObj.capas_o2_pct
      : Array.isArray(fObj.capas_oxigeno_pct)
      ? fObj.capas_oxigeno_pct
      : [o2Nucleo];
    const fk = fObj.factores_cineticos || estadoInst?.factores || o.factores || {};

    // Cálculo de espesor individual (permite colapso diferencial por tipo bioquímico)
    const hBaseInicial = boxH * 0.84;
    let accPeso = 0;
    const pesosLayers = layers.map((ly) => {
      const factorClase =
        ly.estilo.claseDeg === "rapida" ? 1.38 : ly.estilo.claseDeg === "lenta" ? 0.62 : 1.0;
      const degCapa = clamp(progVS * factorClase, 0, 0.94);
      const encogCapa = 1 - degCapa * (1 - volPct / 100) * 1.15;
      const peso = Math.max(0.03, ly.frac * clamp(encogCapa, 0.36, 1.05));
      accPeso += peso;
      return { degCapa, peso };
    });

    const escalaAlturaTotal = esCarga ? 1 : clamp(volPct / 100, 0.36, 1.0);
    const alturaTotalDia = hBaseInicial * escalaAlturaTotal;

    let hAcum = 0;
    const geometriaCapas = [];
    for (let i = 0; i < layers.length; i++) {
      const ly = layers[i];
      const normEsp = (pesosLayers[i].peso / Math.max(0.01, accPeso)) * alturaTotalDia;
      let yFracFill = 1;
      if (esCarga) {
        if (fillMode === "todos") {
          yFracFill = clamp((fillFrac - i * 0.05) / 0.8, 0, 1);
        } else {
          const span = Math.max(0.05, ly.f1 - ly.f0);
          yFracFill = clamp((fillFrac - ly.f0) / span, 0, 1);
        }
      }
      const espVis = normEsp * yFracFill;
      geometriaCapas.push({
        ...ly,
        idx: i,
        degCapa: pesosLayers[i].degCapa,
        y0: hAcum,
        y1: hAcum + espVis,
        yFracFill,
      });
      hAcum += espVis;
    }

    const hPilaActual = Math.max(0.04, hAcum);

    // Función altura de la superficie orgánica k (0 = piso, layers.length = techo de pila)
    function hCampo(kIdx, nx, nz) {
      if (kIdx <= 0) return 0;
      const g = geometriaCapas[Math.min(kIdx - 1, geometriaCapas.length - 1)];
      if (!g) return 0;
      const yNom = g.y1;
      const amp = kIdx === geometriaCapas.length ? 0.068 : 0.042;
      // En cutaway no distorsionamos excesivamente el borde para mantener lectura limpia
      const dom = Math.sin(nx * 1.3) * Math.cos(nz * 1.1) * 0.025 * (kIdx / geometriaCapas.length);
      return Math.max(0.01, yNom + dom + ondaSuperficie(nx, nz, kIdx * 2.13, amp, progVS));
    }

    // Dibujar paredes traseras de la caja de vidrio primero (detrás de la pila)
    const dirCam = {
      x: Math.sin(cam.yaw || -0.62),
      z: -Math.cos(cam.yaw || -0.62),
    };
    const dibujarVidrioCara = (pts, esFrontal) => {
      dibujarPoly(
        ctx,
        pts,
        esFrontal ? "rgba(218, 232, 224, 0.08)" : "rgba(205, 222, 215, 0.16)",
        "rgba(88, 108, 98, 0.42)",
        1.15
      );
    };

    const carasVidrio = [
      {
        n: [0, 0, -1],
        pts: [proj(-boxHx, 0, -boxHz), proj(boxHx, 0, -boxHz), proj(boxHx, boxH, -boxHz), proj(-boxHx, boxH, -boxHz)],
      },
      {
        n: [0, 0, 1],
        pts: [proj(-boxHx, 0, boxHz), proj(boxHx, 0, boxHz), proj(boxHx, boxH, boxHz), proj(-boxHx, boxH, boxHz)],
      },
      {
        n: [-1, 0, 0],
        pts: [proj(-boxHx, 0, -boxHz), proj(-boxHx, 0, boxHz), proj(-boxHx, boxH, boxHz), proj(-boxHx, boxH, -boxHz)],
      },
      {
        n: [1, 0, 0],
        pts: [proj(boxHx, 0, -boxHz), proj(boxHx, 0, boxHz), proj(boxHx, boxH, boxHz), proj(boxHx, boxH, -boxHz)],
      },
    ];
    carasVidrio.sort((a, b) => {
      const da = a.n[0] * dirCam.x + a.n[2] * dirCam.z;
      const db = b.n[0] * dirCam.x + b.n[2] * dirCam.z;
      return db - da;
    });
    for (let i = 0; i < 2; i++) dibujarVidrioCara(carasVidrio[i].pts, false);

    // Luz direccional fija en escena
    const luz = [-0.46, 0.84, 0.29];
    const resaltarClave = o.resaltarActivo ? o.resaltarClave : null;

    // Color o patrón orgánico por estrato según modo
    function estiloSuperficieCapa(cap, fracY, lumNL, modoAct, humLocal) {
      const humMod = clamp((humLocal - 55) * 0.008, -0.1, 0.22);
      const madBucket = Math.min(4, Math.floor(cap.degCapa * 4.5));
      const texCanvas = texturaOrganica(cap.clave, cap.estilo, madBucket);

      const esAtenuada = Boolean(resaltarClave && resaltarClave !== cap.clave);
      const osc = clamp(lumNL - humMod, 0.38, 1.18);

      if (texCanvas && ctx.createPattern) {
        const pat = ctx.createPattern(texCanvas, "repeat");
        return { pat, osc, esAtenuada };
      }
      const rgb = mezclarRgb(hexRgb(cap.estilo.base), [42, 30, 20], cap.degCapa * 0.85);
      return { fallbackCss: rgbCss(rgb.map((v) => v * osc)), osc, esAtenuada };
    }

    function obtenerColorOverlayModo(modoAct, fracY) {
      const tVal = interpolarVariable6Capas(maxCapas, fracY, tempNucleo);
      const hVal = interpolarVariable6Capas(humCapas, fracY, humNucleo);
      const oVal = interpolarVariable6Capas(o2Capas, fracY, o2Nucleo);
      if (modoAct === "temperatura") return colorTermicoRgb(tVal);
      if (modoAct === "humedad") return colorHumedadRgb(hVal);
      if (modoAct === "oxigenacion") return colorOxigenoRgb(oVal);
      if (modoAct === "microbiologico") {
        if (tVal >= 45) return [214, 108, 42];
        if (tVal >= 22) return [72, 148, 86];
        return [82, 126, 152];
      }
      if (modoAct === "fisico") {
        const pFactor = Number(fk.factor_porosidad ?? 0.9);
        return pFactor < 0.7 ? [102, 110, 128] : [78, 138, 114];
      }
      return null;
    }

    // Subdividir paredes laterales visibles de cada estrato orgánico para mostrar borde ondulado real
    const paredesDef = [
      { id: "back", n: [0, 0, -1], segs: 6, ptFn: (u) => [lerp(-mhx, mhx, u), -mhz], nl: 0.72 },
      { id: "front", n: [0, 0, 1], segs: 6, ptFn: (u) => [lerp(-mhx, mhx, u), mhzEfectivo], nl: 0.96 },
      { id: "left", n: [-1, 0, 0], segs: 5, ptFn: (u) => [-mhx, lerp(-mhz, mhzEfectivo, u)], nl: 0.82 },
      { id: "right", n: [1, 0, 0], segs: 5, ptFn: (u) => [mhx, lerp(-mhz, mhzEfectivo, u)], nl: 1.04 },
    ];

    // Ordenar caras por profundidad respecto a la cámara (painter's algorithm)
    paredesDef.sort((a, b) => {
      const ca = a.ptFn(0.5);
      const cb = b.ptFn(0.5);
      const pa = proj(ca[0], hPilaActual * 0.5, ca[1]);
      const pb = proj(cb[0], hPilaActual * 0.5, cb[1]);
      return pa.z - pb.z;
    });

    const ovIntegral = o.overlaysIntegral || {};
    const opTerm = clamp(Number(o.opacidadTermica ?? 0.58), 0.15, 0.95);
    const overlayOpacity =
      modo === "temperatura"
        ? opTerm
        : modo === "humedad" || modo === "oxigenacion"
        ? 0.64
        : modo === "microbiologico"
        ? 0.44
        : modo === "integral" && ovIntegral.termica
        ? opTerm * 0.75
        : 0;

    // 1) Dibujar paredes orgánicas onduladas de los estratos
    for (let pi = 0; pi < paredesDef.length; pi++) {
      const pared = paredesDef[pi];
      if (cam.cutaway && pared.id === "front") {
        // El corte térmico frontal se dibuja con máximo detalle sobre z=0
      }
      for (let gi = 0; gi < geometriaCapas.length; gi++) {
        const cap = geometriaCapas[gi];
        if (cap.y1 - cap.y0 < 0.006) continue;

        const polyPts = [];
        for (let s = 0; s <= pared.segs; s++) {
          const u = s / pared.segs;
          const [wx, wz] = pared.ptFn(u);
          const nx = wx / mhx;
          const nz = wz / mhz;
          polyPts.push(proj(wx, hCampo(gi, nx, nz), wz));
        }
        for (let s = pared.segs; s >= 0; s--) {
          const u = s / pared.segs;
          const [wx, wz] = pared.ptFn(u);
          const nx = wx / mhx;
          const nz = wz / mhz;
          polyPts.push(proj(wx, hCampo(gi + 1, nx, nz), wz));
        }

        const fracMidY = clamp(((cap.y0 + cap.y1) * 0.5) / hPilaActual, 0, 1);
        const humLoc = interpolarVariable6Capas(humCapas, fracMidY, humNucleo);
        const st = estiloSuperficieCapa(cap, fracMidY, pared.nl, modo, humLoc);

        ctx.save();
        if (st.esAtenuada) ctx.globalAlpha = 0.42;
        dibujarPoly(ctx, polyPts, st.pat || st.fallbackCss, null, 0);

        // Sombreado direccional sobre la cara
        if (st.osc < 0.96) {
          dibujarPoly(ctx, polyPts, `rgba(22, 18, 12, ${(1 - st.osc) * 0.48})`, null, 0);
        }

        // Borde orgánico irregular sin líneas duras artificiales (o resaltado si seleccionado)
        if (resaltarClave === cap.clave) {
          dibujarPoly(ctx, polyPts, "rgba(217, 147, 38, 0.22)", "#d99326", 2.0);
        }

        // Superposición científica por 6 bandas verticales si el modo lo requiere
        if (overlayOpacity > 0) {
          const subBands = pared.id === "front" && cam.cutaway ? 6 : 3;
          for (let b = 0; b < subBands; b++) {
            const fb0 = b / subBands;
            const fb1 = (b + 1) / subBands;
            const fracSub = lerp(cap.y0, cap.y1, (fb0 + fb1) * 0.5) / hPilaActual;
            const modoTint = modo === "integral" ? "temperatura" : modo;
            const rgbOv = obtenerColorOverlayModo(modoTint, fracSub);
            if (!rgbOv) continue;
            // Franja aproximada en polígono
            const subPoly = [];
            for (let s = 0; s <= pared.segs; s++) {
              const u = s / pared.segs;
              const [wx, wz] = pared.ptFn(u);
              const nx = wx / mhx;
              const nz = wz / mhz;
              const yb = lerp(hCampo(gi, nx, nz), hCampo(gi + 1, nx, nz), fb0);
              subPoly.push(proj(wx, yb, wz));
            }
            for (let s = pared.segs; s >= 0; s--) {
              const u = s / pared.segs;
              const [wx, wz] = pared.ptFn(u);
              const nx = wx / mhx;
              const nz = wz / mhz;
              const yt = lerp(hCampo(gi, nx, nz), hCampo(gi + 1, nx, nz), fb1);
              subPoly.push(proj(wx, yt, wz));
            }
            dibujarPoly(ctx, subPoly, rgbCss(rgbOv, overlayOpacity), null, 0);
          }
        }
        ctx.restore();

        // Guardar hitbox de estrato
        ESTADO_INTERACTIVO.hitboxes.push({
          tipo: "material",
          clave: cap.clave,
          nombre: cap.nombre,
          capaIdx: clamp(Math.floor(fracMidY * maxCapas.length), 0, maxCapas.length - 1),
          zonaLabel: fracMidY > 0.68 ? "Zona superior" : fracMidY > 0.32 ? "Núcleo medio" : "Zona inferior",
          fracY: fracMidY,
          poly: polyPts,
        });

        // Fragmentos orgánicos reales pegados contra las caras laterales/frontales
        if (pared.id === "front" || pared.id === "right" || pared.id === "left") {
          const rndWall = seededRand(gi * 101 + pi * 17 + 7);
          const numChunks = Math.max(4, Math.round(cap.frac * 22));
          for (let k = 0; k < numChunks; k++) {
            const u = 0.08 + rndWall() * 0.84;
            const [wx, wz] = pared.ptFn(u);
            const nx = wx / mhx;
            const nz = wz / mhz;
            const yBot = hCampo(gi, nx, nz);
            const yTop = hCampo(gi + 1, nx, nz);
            const yMid = lerp(yBot, yTop, 0.14 + rndWall() * 0.74);
            const pChunk = proj(wx, yMid, wz);
            renderFragmentoOrganico(
              ctx,
              pChunk.x,
              pChunk.y,
              (2.8 + rndWall() * 3.4) * pChunk.d,
              cap.estilo,
              rndWall,
              cap.degCapa,
              st.esAtenuada ? 0.35 : 0.88 - overlayOpacity * 0.45
            );
          }
        }
      }
    }

    // 2) Malla topográfica orgánica superior 6x4 con sombreado real N·L
    const lastGeo = geometriaCapas[geometriaCapas.length - 1];
    if (lastGeo && hPilaActual > 0.02) {
      const GX = 6;
      const GZ = 4;
      const topCapIdx = geometriaCapas.length;
      const quadsTop = [];
      for (let ix = 0; ix < GX; ix++) {
        for (let iz = 0; iz < GZ; iz++) {
          const ux0 = -1 + (2 * ix) / GX;
          const ux1 = -1 + (2 * (ix + 1)) / GX;
          const vz0 = lerp(-1, cam.cutaway ? 0 : 1, iz / GZ);
          const vz1 = lerp(-1, cam.cutaway ? 0 : 1, (iz + 1) / GZ);

          const p00 = [ux0 * mhx, hCampo(topCapIdx, ux0, vz0), vz0 * mhz];
          const p10 = [ux1 * mhx, hCampo(topCapIdx, ux1, vz0), vz0 * mhz];
          const p11 = [ux1 * mhx, hCampo(topCapIdx, ux1, vz1), vz1 * mhz];
          const p01 = [ux0 * mhx, hCampo(topCapIdx, ux0, vz1), vz1 * mhz];

          // Normal de la celda (p10 - p00) x (p01 - p00)
          const ax = p10[0] - p00[0];
          const ay = p10[1] - p00[1];
          const az = p10[2] - p00[2];
          const bx = p01[0] - p00[0];
          const by = p01[1] - p00[1];
          const bz = p01[2] - p00[2];
          let nVec = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
          if (nVec[1] < 0) nVec = [-nVec[0], -nVec[1], -nVec[2]];
          const len = Math.hypot(nVec[0], nVec[1], nVec[2]) || 1;
          const nl = clamp((nVec[0] * luz[0] + nVec[1] * luz[1] + nVec[2] * luz[2]) / len, 0.35, 1.0);

          const scrPts = [
            proj(p00[0], p00[1], p00[2]),
            proj(p10[0], p10[1], p10[2]),
            proj(p11[0], p11[1], p11[2]),
            proj(p01[0], p01[1], p01[2]),
          ];
          const zAvg = (scrPts[0].z + scrPts[1].z + scrPts[2].z + scrPts[3].z) * 0.25;
          quadsTop.push({ scrPts, nl, zAvg, cxWorld: (p00[0] + p11[0]) * 0.5, czWorld: (p00[2] + p11[2]) * 0.5, cyWorld: (p00[1] + p11[1]) * 0.5 });
        }
      }
      quadsTop.sort((a, b) => a.zAvg - b.zAvg);

      const stTop = estiloSuperficieCapa(lastGeo, 0.92, 0.95, modo, interpolarVariable6Capas(humCapas, 0.95, humNucleo));
      const ovTop = overlayOpacity > 0 ? obtenerColorOverlayModo(modo === "integral" ? "temperatura" : modo, 0.92) : null;

      for (const q of quadsTop) {
        ctx.save();
        if (stTop.esAtenuada) ctx.globalAlpha = 0.45;
        dibujarPoly(ctx, q.scrPts, stTop.pat || stTop.fallbackCss, null, 0);
        const shade = clamp(1 - q.nl, 0, 0.45);
        if (shade > 0.03) {
          dibujarPoly(ctx, q.scrPts, `rgba(26, 20, 12, ${shade * 0.55})`, null, 0);
        }
        if (ovTop) {
          dibujarPoly(ctx, q.scrPts, rgbCss(ovTop, overlayOpacity * 0.8), null, 0);
        }
        ctx.restore();
        ESTADO_INTERACTIVO.hitboxes.push({
          tipo: "material",
          clave: lastGeo.clave,
          nombre: lastGeo.nombre,
          capaIdx: maxCapas.length - 1,
          zonaLabel: "Zona superior",
          fracY: 0.92,
          poly: q.scrPts,
        });
      }

      // Fragmentos sueltos de corona superior para dar volumen irregular real
      const rndTop = seededRand(907 + Math.round(progVS * 10));
      for (let f = 0; f < 26; f++) {
        const ux = -0.88 + rndTop() * 1.76;
        const vz = lerp(-0.88, cam.cutaway ? -0.1 : 0.88, rndTop());
        const wy = hCampo(topCapIdx, ux, vz) + 0.015;
        const pt = proj(ux * mhx, wy, vz * mhz);
        renderFragmentoOrganico(
          ctx,
          pt.x,
          pt.y,
          (3.4 + rndTop() * 3.8) * pt.d,
          lastGeo.estilo,
          rndTop,
          lastGeo.degCapa,
          0.9 - overlayOpacity * 0.4
        );
      }
    }

    // 3) Si el modo es térmico / humedad / oxigenación o corte 6 capas, marcar bandas 1-6 en el corte / frente
    if (cam.cutaway || modo === "temperatura" || modo === "humedad" || modo === "oxigenacion") {
      const zPlane = cam.cutaway ? 0.01 : mhz + 0.01;
      for (let cIdx = 0; cIdx < maxCapas.length; cIdx++) {
        const f0 = cIdx / maxCapas.length;
        const f1 = (cIdx + 1) / maxCapas.length;
        const yb = f0 * hPilaActual;
        const yt = f1 * hPilaActual;
        const bandPoly = [
          proj(-mhx, yb, zPlane),
          proj(mhx, yb, zPlane),
          proj(mhx, yt, zPlane),
          proj(-mhx, yt, zPlane),
        ];
        const esCapaSel = Number(o.capaSeleccionada) === cIdx;
        if (esCapaSel) {
          dibujarPoly(ctx, bandPoly, "rgba(255,255,255,0.14)", "#ffffff", 1.8);
        } else {
          dibujarPoly(ctx, bandPoly, null, "rgba(255,255,255,0.22)", 0.8);
        }
        ESTADO_INTERACTIVO.hitboxes.push({
          tipo: "capa",
          clave: null,
          capaIdx: cIdx,
          zonaLabel: cIdx === 0 ? "Capa 1 (base)" : cIdx === 5 ? "Capa 6 (exterior)" : `Capa ${cIdx + 1}`,
          fracY: (f0 + f1) * 0.5,
          poly: bandPoly,
        });
      }
    }

    // 4) Partículas cayendo durante llenado (diaFloat < 0)
    if (esCarga && fillFrac < 0.99) {
      const rndFall = seededRand(Math.round(fillFrac * 200) + 19);
      for (const g of geometriaCapas) {
        if (g.yFracFill > 0.02 && g.yFracFill < 0.98) {
          for (let p = 0; p < 14; p++) {
            const wx = (rndFall() - 0.5) * mhx * 1.65;
            const wz = (rndFall() - 0.5) * mhz * 1.45;
            const wy = lerp(boxH + 0.52, Math.max(g.y1, 0.15), rndFall());
            const pt = proj(wx, wy, wz);
            renderFragmentoOrganico(ctx, pt.x, pt.y, (3.5 + rndFall() * 3.5) * pt.d, g.estilo, rndFall, 0, 0.95);
          }
        }
      }
    }

    // 5) Superposiciones científicas por modo (Vectores Físicos, Químicos, Microbiológicos, O₂)
    if (!esCarga) {
      // A) Modo Oxigenación o Integral+O2: flujo conceptual de O2 azul (nunca verde/rojo, no CFD)
      if (modo === "oxigenacion" || (modo === "integral" && ovIntegral.oxigeno)) {
        const penetracion = clamp(o2Nucleo / 18, 0.25, 1.0);
        const flechas = [
          { from: [-boxHx * 1.15, hPilaActual * 0.28, 0.2], to: [-mhx * (1 - 0.45 * penetracion), hPilaActual * 0.34, 0.1] },
          { from: [-boxHx * 1.15, hPilaActual * 0.68, -0.2], to: [-mhx * (1 - 0.62 * penetracion), hPilaActual * 0.72, -0.1] },
          { from: [boxHx * 1.15, hPilaActual * 0.32, 0.2], to: [mhx * (1 - 0.45 * penetracion), hPilaActual * 0.38, 0.1] },
          { from: [boxHx * 1.15, hPilaActual * 0.72, -0.15], to: [mhx * (1 - 0.65 * penetracion), hPilaActual * 0.74, -0.1] },
          { from: [0, boxH * 0.98, 0], to: [0, hPilaActual * 0.82, 0] },
        ];
        ctx.save();
        ctx.strokeStyle = o2Nucleo < 8 ? "#b03a2e" : "#256d9c";
        ctx.fillStyle = o2Nucleo < 8 ? "#b03a2e" : "#256d9c";
        ctx.lineWidth = 2.0;
        for (const fl of flechas) {
          const pA = proj(fl.from[0], fl.from[1], fl.from[2]);
          const pB = proj(fl.to[0], fl.to[1], fl.to[2]);
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
          ctx.setLineDash([]);
          const ang = Math.atan2(pB.y - pA.y, pB.x - pA.x);
          ctx.beginPath();
          ctx.moveTo(pB.x, pB.y);
          ctx.lineTo(pB.x - 7 * Math.cos(ang - 0.45), pB.y - 7 * Math.sin(ang - 0.45));
          ctx.lineTo(pB.x - 7 * Math.cos(ang + 0.45), pB.y - 7 * Math.sin(ang + 0.45));
          ctx.closePath();
          ctx.fill();
        }
        ctx.font = "600 10.5px system-ui, sans-serif";
        ctx.fillStyle = o2Nucleo < 8 ? "#8f271d" : "#1c547a";
        const tagPt = proj(0, hPilaActual + 0.22, 0);
        ctx.fillText(
          o2Nucleo < 8 ? "O₂ núcleo bajo (hipoxia — no CFD)" : `O₂ ${o2Nucleo.toFixed(1)}% (difusión ilustrativa, no CFD)`,
          tagPt.x,
          tagPt.y
        );
        ctx.restore();
      }

      // B) Modo Físico: línea punteada altura inicial + flechas compactación + vapor térmico
      if (modo === "fisico") {
        const yIni = hBaseInicial;
        const rim = [
          proj(-mhx, yIni, -mhz),
          proj(mhx, yIni, -mhz),
          proj(mhx, yIni, mhz),
          proj(-mhx, yIni, mhz),
        ];
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "#596354";
        ctx.lineWidth = 1.4;
        dibujarPoly(ctx, rim, null, "#596354", 1.3);
        ctx.setLineDash([]);
        // Flechas de asentamiento / reducción de volumen
        if (yIni - hPilaActual > 0.08) {
          ctx.strokeStyle = "#2d5a3c";
          ctx.fillStyle = "#2d5a3c";
          for (const xs of [-0.65, 0.65]) {
            const pT = proj(xs, yIni, 0);
            const pB = proj(xs, hPilaActual + 0.04, 0);
            ctx.beginPath();
            ctx.moveTo(pT.x, pT.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(pB.x, pB.y);
            ctx.lineTo(pB.x - 4, pB.y - 6);
            ctx.lineTo(pB.x + 4, pB.y - 6);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // C) Vapor térmico real / convección ascendente cuando T > Amb + 6 °C o en físico/realista
      if (tempNucleo > tempAmb + 6 && (modo === "realista" || modo === "fisico" || modo === "quimico" || modo === "integral")) {
        const intensidad = clamp((tempNucleo - tempAmb - 6) / 36, 0.18, 0.9);
        const faseT = (Date.now ? (Date.now() % 4000) / 4000 : 0.25);
        ctx.save();
        for (let i = 0; i < 6; i++) {
          const sx = (i - 2.5) * 0.34;
          const sz = (i % 2 === 0 ? 0.2 : -0.2);
          const off = (faseT + i * 0.17) % 1;
          const pSt = proj(sx, hPilaActual + 0.06 + off * 0.42, sz);
          ctx.strokeStyle = `rgba(225, 232, 224, ${(1 - off) * intensidad * 0.72})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(pSt.x, pSt.y);
          ctx.quadraticCurveTo(pSt.x + Math.sin(off * 6 + i) * 7, pSt.y - 12, pSt.x + Math.cos(off * 5) * 5, pSt.y - 24);
          ctx.stroke();
        }
        ctx.restore();
      }

      // D) Modo Químico o Integral+Química: etiquetas de flujo de compuestos (O2 in, CO2/H2O out, N)
      if (modo === "quimico" || (modo === "integral" && ovIntegral.quimica)) {
        const rateDia = Number(fObj.tasa_degradacion_kg_dia ?? 0);
        const pGas = proj(-0.35, hPilaActual + 0.26, 0.15);
        const pO2 = proj(-boxHx * 0.96, hPilaActual * 0.56, 0.35);
        const pNit = proj(0.55, hPilaActual + 0.24, -0.1);
        const dibujarEtiquetaQ = (pt, txt, bg, fg) => {
          ctx.save();
          ctx.font = "700 10.5px system-ui, sans-serif";
          const tw = ctx.measureText(txt).width + 12;
          ctx.fillStyle = bg;
          ctx.strokeStyle = fg;
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(pt.x - tw / 2, pt.y - 10, tw, 19, 6);
          else ctx.rect(pt.x - tw / 2, pt.y - 10, tw, 19);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = fg;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(txt, pt.x, pt.y);
          ctx.restore();
        };
        if (rateDia > 0.1 || o2Nucleo >= 10) {
          dibujarEtiquetaQ(pGas, "CO₂ ↑ + H₂O(v)↑ [Conceptual]", "rgba(255,250,242,0.92)", "#7d4a11");
          dibujarEtiquetaQ(pO2, `O₂ ↓ (${o2Nucleo.toFixed(1)}%)`, "rgba(235,246,255,0.94)", "#1c547a");
        }
        const alertaCn = Boolean(fObj.alerta_cn);
        const faseMadura = tempNucleo < 40 && diaFloat > 14 && o2Nucleo >= 10;
        const txtN = alertaCn
          ? "Riesgo NH₃ ↑ [Conceptual]"
          : faseMadura
          ? "NH₄⁺ → NO₃⁻ [Conceptual]"
          : "NH₄⁺ / Proteólisis [Conceptual]";
        dibujarEtiquetaQ(pNit, txtN, "rgba(244,249,243,0.94)", alertaCn ? "#a62b21" : "#2d5a3c");
      }

      // E) Modo Microbiológico: retícula de lupa sobre la zona seleccionada
      if (modo === "microbiologico") {
        const zFrac = clamp(Number(o.zonaMicro?.fracY ?? 0.55), 0.1, 0.92);
        const ptZ = proj(0, hPilaActual * zFrac, mhzEfectivo * 0.9);
        ctx.save();
        ctx.strokeStyle = "#f2c14e";
        ctx.fillStyle = "rgba(242, 193, 78, 0.16)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(ptZ.x, ptZ.y, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = "700 10.5px system-ui, sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#1b281c";
        ctx.lineWidth = 2.8;
        const lblM = o.zonaMicro?.label || "Zona observada (µm conceptual)";
        ctx.strokeText(lblM, ptZ.x + 22, ptZ.y + 3);
        ctx.fillText(lblM, ptZ.x + 22, ptZ.y + 3);
        ctx.restore();
      }
    }

    // 6) Caras frontales de la caja de vidrio (por delante del compost)
    for (let i = 2; i < 4; i++) dibujarVidrioCara(carasVidrio[i].pts, true);

    // Aristas crisp del cristal
    const esq = [
      proj(-boxHx, 0, -boxHz),
      proj(boxHx, 0, -boxHz),
      proj(boxHx, 0, boxHz),
      proj(-boxHx, 0, boxHz),
      proj(-boxHx, boxH, -boxHz),
      proj(boxHx, boxH, -boxHz),
      proj(boxHx, boxH, boxHz),
      proj(-boxHx, boxH, boxHz),
    ];
    ctx.save();
    ctx.strokeStyle = "rgba(62, 78, 69, 0.72)";
    ctx.lineWidth = 1.45;
    for (const [a, b] of [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ]) {
      ctx.beginPath();
      ctx.moveTo(esq[a].x, esq[a].y);
      ctx.lineTo(esq[b].x, esq[b].y);
      ctx.stroke();
    }
    ctx.restore();

    // Regla discreta de altura inicial vs actual en la esquina derecha de la caja
    const r0 = proj(boxHx + 0.12, 0, boxHz * 0.4);
    const rIni = proj(boxHx + 0.12, hBaseInicial, boxHz * 0.4);
    const rAct = proj(boxHx + 0.12, hPilaActual, boxHz * 0.4);
    ctx.save();
    ctx.strokeStyle = "rgba(65, 76, 63, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(r0.x, r0.y);
    ctx.lineTo(rIni.x, rIni.y);
    ctx.stroke();
    ctx.fillStyle = "#5c6859";
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.fillText(`Ini 100%`, rIni.x + 5, rIni.y + 3);
    if (!esCarga && volPct < 98) {
      ctx.fillStyle = "#2d5a3c";
      ctx.fillRect(rAct.x - 4, rAct.y - 1, 8, 2);
      ctx.fillText(`${Math.round(volPct)}%`, rAct.x + 6, rAct.y + 3);
    }
    ctx.restore();

    // Sonda térmica y etiqueta superior anclada al centro del núcleo
    const pSondaBase = proj(0, hPilaActual * 0.45, 0);
    const pSondaTop = proj(0, Math.max(boxH + 0.18, hPilaActual + 0.34), 0);
    ctx.save();
    ctx.strokeStyle = "#1f2e24";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pSondaBase.x, pSondaBase.y);
    ctx.lineTo(pSondaTop.x, pSondaTop.y);
    ctx.stroke();
    ctx.fillStyle = "#1f2e24";
    ctx.beginPath();
    ctx.arc(pSondaBase.x, pSondaBase.y, 3.2, 0, Math.PI * 2);
    ctx.fill();

    const pillTxt = esCarga
      ? `Cargando caja · ${Math.round(fillFrac * 100)}%`
      : `${tempNucleo.toFixed(1)} °C · ${humNucleo.toFixed(0)}% H · O₂ ${o2Nucleo.toFixed(1)}%`;
    ctx.font = "700 11.5px system-ui, sans-serif";
    const pw = ctx.measureText(pillTxt).width + 16;
    const px = clamp(pSondaTop.x - pw / 2, 10, W - pw - 10);
    const py = clamp(pSondaTop.y - 22, 8, H - 30);
    ctx.fillStyle = "#1f2e24";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(px, py, pw, 22, 6);
    else ctx.rect(px, py, pw, 22);
    ctx.fill();
    ctx.fillStyle = "#f7f5ee";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(pillTxt, px + 8, py + 11.5);
    ctx.restore();

    // Escala de colores científica en esquina cuando el modo es térmico/humedad/O2
    if (modo === "temperatura" || modo === "humedad" || modo === "oxigenacion") {
      const lx = 14;
      const ly = 14;
      const lw = 152;
      const lh = 40;
      ctx.save();
      ctx.fillStyle = "rgba(252, 250, 245, 0.9)";
      ctx.strokeStyle = "rgba(180, 174, 158, 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(lx, ly, lw, lh, 7);
      else ctx.rect(lx, ly, lw, lh);
      ctx.fill();
      ctx.stroke();

      const tituloEsc =
        modo === "temperatura" ? "Temperatura (°C)" : modo === "humedad" ? "Humedad (%)" : "Oxígeno O₂ (%)";
      ctx.fillStyle = "#2b372c";
      ctx.font = "700 10px system-ui, sans-serif";
      ctx.fillText(tituloEsc, lx + 8, ly + 13);

      const gBar = ctx.createLinearGradient(lx + 8, 0, lx + lw - 8, 0);
      if (modo === "temperatura") {
        gBar.addColorStop(0, "#2f6f8f");
        gBar.addColorStop(0.35, "#70a357");
        gBar.addColorStop(0.65, "#d99326");
        gBar.addColorStop(1, "#a6231e");
      } else if (modo === "humedad") {
        gBar.addColorStop(0, "#c49b54");
        gBar.addColorStop(0.5, "#5e9c6c");
        gBar.addColorStop(1, "#204282");
      } else {
        gBar.addColorStop(0, "#5c2a44");
        gBar.addColorStop(0.45, "#8a6958");
        gBar.addColorStop(1, "#5eb2d4");
      }
      ctx.fillStyle = gBar;
      ctx.fillRect(lx + 8, ly + 18, lw - 16, 7);
      ctx.fillStyle = "#525e50";
      ctx.font = "600 9.5px system-ui, sans-serif";
      ctx.fillText(modo === "temperatura" ? "15" : modo === "humedad" ? "20" : "0%", lx + 8, ly + 35);
      ctx.textAlign = "right";
      ctx.fillText(modo === "temperatura" ? "70 °C" : modo === "humedad" ? "85 %" : "21%", lx + lw - 8, ly + 35);
      ctx.restore();
    }

    // Leyenda compacta inferior de materiales reales presentes en la caja
    ctx.save();
    let curX = 14;
    const baseY = H - 15;
    ctx.font = "600 10.5px system-ui, sans-serif";
    for (const cap of layers) {
      const swatchColor = cap.estilo.base;
      const lbl = `${cap.nombre.split("(")[0].trim()} ${Math.round(cap.frac * 100)}%`;
      const tw = ctx.measureText(lbl).width + 20;
      if (curX + tw > W - 12) break;
      ctx.fillStyle = swatchColor;
      ctx.beginPath();
      ctx.arc(curX + 5, baseY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = resaltarClave === cap.clave ? "#9a5d07" : "#3a4538";
      ctx.fillText(lbl, curX + 13, baseY + 3.5);
      curX += tw + 4;
    }
    ctx.restore();
  }

  function hitTest(px, py) {
    const hbs = ESTADO_INTERACTIVO.hitboxes;
    for (let i = hbs.length - 1; i >= 0; i--) {
      const hb = hbs[i];
      if (hb.poly && puntoEnPoly(px, py, hb.poly)) {
        return hb;
      }
    }
    return null;
  }

  function renderChart(canvas, serie, activeDia) {
    if (!canvas) return;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;

    const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 540, height: 210 };
    const W = Math.max(260, Math.round(rect.width || canvas.clientWidth || 540));
    const H = Math.max(160, Math.round(rect.height || canvas.clientHeight || 210));
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (!Array.isArray(serie) || serie.length < 2) {
      ctx.fillStyle = "#626d5f";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Sin trayectoria activa", W / 2, H / 2);
      return;
    }

    const pad = { l: 38, r: 16, t: 14, b: 28 };
    const gw = W - pad.l - pad.r;
    const gh = H - pad.t - pad.b;
    const maxDia = Math.max(1, Number(serie[serie.length - 1].dia) || 56);
    const toX = (d) => pad.l + (clamp(d, 0, maxDia) / maxDia) * gw;
    const toY = (v) => pad.t + gh - (clamp(v, 0, 85) / 85) * gh;

    canvas._minkaChartMeta = { padL: pad.l, gw, maxDia };

    // Franja termófila 45–65 °C
    const y65 = toY(65);
    const y45 = toY(45);
    ctx.fillStyle = "rgba(45, 90, 60, 0.09)";
    ctx.fillRect(pad.l, y65, gw, y45 - y65);

    ctx.strokeStyle = "#e3dfd1";
    ctx.lineWidth = 1;
    ctx.font = "500 10px system-ui, sans-serif";
    ctx.fillStyle = "#626d5f";
    for (const v of [0, 20, 40, 60, 80]) {
      const yy = toY(v);
      ctx.beginPath();
      ctx.moveTo(pad.l, yy);
      ctx.lineTo(W - pad.r, yy);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(`${v}`, pad.l - 6, yy + 3);
    }

    const numTicks = 6;
    ctx.textAlign = "center";
    for (let i = 0; i <= numTicks; i++) {
      const dd = Math.round((maxDia * i) / numTicks);
      ctx.fillText(`d${dd}`, toX(dd), H - 8);
    }

    const trazar = (getter, color, dash, lw) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw || 2;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      serie.forEach((f, idx) => {
        const x = toX(Number(f.dia) || idx);
        const y = toY(getter(f));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    };

    trazar((f) => Number(f.temp_ambiente_c ?? f.temp_amb_c ?? 20), "#a8a393", [3, 3], 1.3);
    trazar((f) => Number(f.humedad_pct ?? 55), "#3b7a8c", [5, 3], 1.8);
    trazar((f) => Number(f.oxigeno_pct ?? f.o2_pct ?? 18) * 3.5, "#2b6c94", [2, 3], 1.5);
    trazar((f) => Number(f.temp_c ?? 20), "#2d5a3c", null, 2.3);

    const xCur = toX(Number(activeDia) || 0);
    ctx.strokeStyle = "#d99326";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(xCur, pad.t);
    ctx.lineTo(xCur, H - pad.b);
    ctx.stroke();
  }

  function chartDayAtX(canvas, px) {
    const m = canvas && canvas._minkaChartMeta;
    if (!m || !m.gw) return 0;
    return clamp(((px - m.padL) / m.gw) * m.maxDia, 0, m.maxDia);
  }

  window.MinkaLabVisual = {
    render3D,
    renderChart,
    chartDayAtX,
    construirCapasOrdenadas,
    hitTest,
  };
})();
