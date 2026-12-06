/**
 * BIO TWIN — Motor 3D PBR científico para visualización realista e integral del compostaje.
 *
 * Arquitectura híbrida 100 % offline:
 *  - Render principal WebGL con shader PBR procedural (normales 3D analíticas por material,
 *    rugosidad diferenciada húmedo/seco, oclusión ambiental en poros, vidrio con Fresnel y
 *    condensación interna, sombra blanda sobre mesa y malla + ~1.000 fragmentos 3D orgánicos).
 *  - Capa HUD Canvas 2D superpuesta (sin eventos de puntero) para sonda limpia en Vista realista
 *    y escalas/vectores no-CFD/etiquetas conceptuales en Vista integral.
 *  - Fallback Canvas 2D automático si el navegador/entorno no expone WebGL.
 */
(function () {
  "use strict";

  const ORDEN_CAPAS = ["estructurante_seco", "estiercol", "residuo_humedo", "rico_nitrogeno"];

  // matId en shader GLSL:
  // 0=tomate, 1=verdura, 2=fruta, 3=cascarilla, 4=hojas, 5=aserrin, 6=poda, 7=estiercol, 8=compost
  const ESTILOS_MATERIAL = {
    tomate: { base: "#a82d20", claro: "#db4e35", oscuro: "#5e150e", fibra: "#ebc275", tipoTex: "tomate", matId: 0, claseDeg: "rapida" },
    verduras_mercado: { base: "#437333", claro: "#6fa653", oscuro: "#224219", fibra: "#a8c77f", tipoTex: "verdura", matId: 1, claseDeg: "rapida" },
    frutas_citricos: { base: "#c47822", claro: "#e39c3b", oscuro: "#78420d", fibra: "#f0d38b", tipoTex: "fruta", matId: 2, claseDeg: "rapida" },
    pasto_cortado: { base: "#4a782f", claro: "#7aa650", oscuro: "#274717", fibra: "#b0cc7a", tipoTex: "poda", matId: 6, claseDeg: "media" },
    flores_poda: { base: "#57803b", claro: "#91b364", oscuro: "#304a1e", fibra: "#d67765", tipoTex: "poda", matId: 6, claseDeg: "media" },
    papa_descarte: { base: "#9e8355", claro: "#cbb483", oscuro: "#634f2f", fibra: "#e3d6b8", tipoTex: "verdura", matId: 1, claseDeg: "rapida" },
    estiercol_vaca: { base: "#573f26", claro: "#75583a", oscuro: "#362514", fibra: "#ad9260", tipoTex: "estiercol", matId: 7, claseDeg: "media" },
    estiercol_cerdo: { base: "#4f3b28", claro: "#6e533c", oscuro: "#302115", fibra: "#9c8056", tipoTex: "estiercol", matId: 7, claseDeg: "media" },
    gallinaza: { base: "#664f31", claro: "#8a6d45", oscuro: "#40301b", fibra: "#c4ad7e", tipoTex: "estiercol", matId: 7, claseDeg: "rapida" },
    cascarilla_arroz: { base: "#bd9a5b", claro: "#dfc185", oscuro: "#856734", fibra: "#f0dca8", tipoTex: "cascarilla", matId: 3, claseDeg: "lenta" },
    hojas_secas: { base: "#85532a", claro: "#ab7442", oscuro: "#523115", fibra: "#c79563", tipoTex: "hojas", matId: 4, claseDeg: "lenta" },
    aserrin: { base: "#ad804e", claro: "#cf9f6c", oscuro: "#755029", fibra: "#e6c093", tipoTex: "aserrin", matId: 5, claseDeg: "lenta" },
    restos_poda: { base: "#755934", claro: "#99794c", oscuro: "#4a361d", fibra: "#849c5e", tipoTex: "hojas", matId: 4, claseDeg: "lenta" },
    tierra_negra: { base: "#3a2c20", claro: "#544232", oscuro: "#1f160f", fibra: "#735f4c", tipoTex: "compost", matId: 8, claseDeg: "inerte" },
  };

  const ESTADO_INTERACTIVO = { hitboxes: [] };
  const FALLBACK_TEX = {};
  const GL_CACHE = new WeakMap();

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function hexRgbFloat(hex) {
    const h = String(hex || "#5c4329").replace("#", "");
    return [
      (parseInt(h.slice(0, 2), 16) || 90) / 255,
      (parseInt(h.slice(2, 4), 16) || 70) / 255,
      (parseInt(h.slice(4, 6), 16) || 45) / 255,
    ];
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
    let s = (Math.floor(Math.abs(seed) * 9301) + 49297) % 233280;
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

  // Onda orgánica multiarmónica para relieve de montículos, hundimientos y contacto natural con vidrio
  function ondaSuperficie(u, v, seed, amplitud, homogenizado) {
    const m = (1 - homogenizado * 0.42) * amplitud;
    const f1 = Math.sin(u * 4.3 + seed) * Math.cos(v * 3.9 - seed * 0.7);
    const f2 = Math.sin((u * 1.4 + v) * 7.8 + seed * 1.9);
    const f3 = Math.cos((u - v * 1.35) * 12.6 + seed * 0.45);
    const hoyo = Math.sin(u * 2.8 - 0.5) * Math.sin(v * 3.1 + 0.4);
    return m * (0.48 * f1 + 0.27 * f2 + 0.14 * f3 + 0.16 * hoyo);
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

  function interpolarVariable6Capas(capasArr, fracY, fallback) {
    if (!Array.isArray(capasArr) || capasArr.length === 0) return fallback;
    const n = capasArr.length;
    const idxFloat = clamp(fracY, 0, 1) * (n - 1);
    const i0 = Math.floor(idxFloat);
    const i1 = Math.min(n - 1, i0 + 1);
    return lerp(Number(capasArr[i0]) || fallback, Number(capasArr[i1]) || fallback, idxFloat - i0);
  }

  /* ==================== Álgebra 3D unificada (GPU + CPU hitTest + HUD) ==================== */
  function mulM4(a, b) {
    const o = new Float32Array(16);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        o[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  function perspM4(fovyRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovyRad * 0.5);
    const nf = 1.0 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function lookAtM4(eye, target) {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    const zLen = Math.hypot(zx, zy, zz) || 1;
    zx /= zLen; zy /= zLen; zz /= zLen;

    let xx = 0 * zz - 1 * zy; // cross(up=[0,1,0], z)
    let xy = 0;
    let xz = 1 * zx - 0 * zz;
    xy = zz * 0 - zx * 0; // wait: up=(0,1,0) => up x z = (1*zz - 0*zy, 0*zx - 0*zz, 0*zy - 1*zx) = (zz, 0, -zx)
    xx = zz;
    xy = 0;
    xz = -zx;
    const xLen = Math.hypot(xx, xy, xz) || 1;
    xx /= xLen; xz /= xLen;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  }

  function crearCamaraMatrices(cam, W, H) {
    const yaw = Number(cam?.yaw ?? -0.62);
    const pitch = clamp(Number(cam?.pitch ?? 0.44), 0.14, 1.38);
    const zoom = clamp(Number(cam?.zoom ?? 1.05), 0.55, 2.3);
    const dist = 4.65 / zoom;
    const target = [0.0, 0.56, 0.0];
    const eye = [
      target[0] + dist * Math.cos(pitch) * Math.sin(-yaw),
      target[1] + dist * Math.sin(pitch),
      target[2] + dist * Math.cos(pitch) * Math.cos(-yaw),
    ];
    const proj = perspM4((34 * Math.PI) / 180, Math.max(0.5, W / Math.max(1, H)), 0.1, 32.0);
    const view = lookAtM4(eye, target);
    const mvp = mulM4(proj, view);

    function projectPt(wx, wy, wz) {
      const cx = mvp[0] * wx + mvp[4] * wy + mvp[8] * wz + mvp[12];
      const cy = mvp[1] * wx + mvp[5] * wy + mvp[9] * wz + mvp[13];
      const cw = mvp[3] * wx + mvp[7] * wy + mvp[11] * wz + mvp[15];
      const invW = 1.0 / (Math.abs(cw) < 1e-5 ? 1e-5 : cw);
      return {
        x: (cx * invW * 0.5 + 0.5) * W,
        y: (0.5 - cy * invW * 0.5) * H,
        w: cw,
      };
    }

    return { mvp, eye, projectPt };
  }

  /* ==================== Shaders WebGL PBR Orgánicos ==================== */
  const VS_OPAQUE = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    attribute vec4 aMeta;
    uniform mat4 uMVP;
    varying vec3 vPos;
    varying vec3 vNorm;
    varying vec3 vCol;
    varying vec4 vMeta;
    void main() {
      vPos = aPos;
      vNorm = aNorm;
      vCol = aCol;
      vMeta = aMeta;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;

  const FS_OPAQUE = `
    precision mediump float;
    varying vec3 vPos;
    varying vec3 vNorm;
    varying vec3 vCol;
    varying vec4 vMeta;

    uniform vec3 uEye;
    uniform float uProgVS;
    uniform float uHumGlob;
    uniform float uBoxHx;
    uniform float uBoxHz;
    uniform float uHMax;
    uniform float uNumLayers;
    uniform float uLayerTop0;
    uniform float uLayerTop1;
    uniform float uLayerTop2;
    uniform float uLayerTop3;
    uniform float uLayerTop4;
    uniform float uLayerTop5;
    uniform float uLayerMat0;
    uniform float uLayerMat1;
    uniform float uLayerMat2;
    uniform float uLayerMat3;
    uniform float uLayerMat4;
    uniform float uLayerMat5;
    uniform float uLayerDeg0;
    uniform float uLayerDeg1;
    uniform float uLayerDeg2;
    uniform float uLayerDeg3;
    uniform float uLayerDeg4;
    uniform float uLayerDeg5;
    uniform float uHiliteMat;
    uniform float uHiliteLayer;
    uniform float uHiliteAct;
    uniform float uOvTermica;
    uniform float uOvHumedad;
    uniform float uCapasTemp[6];
    uniform float uCapasHum[6];

    float hash3(vec3 p) {
      p = fract(p * vec3(443.8975, 397.2973, 491.1871));
      p += dot(p, p.yxz + 19.19);
      return fract((p.x + p.y) * p.z);
    }

    float vnoise(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      vec3 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash3(i + vec3(0.0,0.0,0.0)), hash3(i + vec3(1.0,0.0,0.0)), u.x),
            mix(hash3(i + vec3(0.0,1.0,0.0)), hash3(i + vec3(1.0,1.0,0.0)), u.x), u.y),
        mix(mix(hash3(i + vec3(0.0,0.0,1.0)), hash3(i + vec3(1.0,0.0,1.0)), u.x),
            mix(hash3(i + vec3(0.0,1.0,1.0)), hash3(i + vec3(1.0,1.0,1.0)), u.x), u.y),
        u.z
      );
    }

    float fbm(vec3 p) {
      float v = 0.55 * vnoise(p);
      v += 0.28 * vnoise(p * 2.13 + vec3(7.1, 3.7, 5.3));
      v += 0.17 * vnoise(p * 4.41 + vec3(13.4, 9.2, 2.9));
      return v;
    }

    // Relieve celular granular / fibroso para perturbación normal PBR 3D
    vec4 evalMaterialSurface(vec3 p, float matId, float deg) {
      // Devuelve vec4(r, g, b, heightVal)
      float nMacro = fbm(p * 6.5);
      float nFine = vnoise(p * 24.0);
      float nMicro = vnoise(p * 54.0);

      // Base de humus/compost oscuro granular poroso en múltiples escalas (destino final)
      float nGrain = vnoise(p * 88.0);
      float crumb = vnoise(p * 20.0) * 0.45 + nMicro * 0.35 + nGrain * 0.20;
      float pore = smoothstep(0.28, 0.74, crumb);
      vec3 colCompost = mix(vec3(0.055, 0.038, 0.025), vec3(0.24, 0.165, 0.105), pore);
      colCompost = mix(colCompost, vec3(0.35, 0.24, 0.15), smoothstep(0.72, 0.93, nFine) * 0.55);
      colCompost = mix(colCompost, vec3(0.035, 0.024, 0.015), smoothstep(0.78, 0.95, 1.0 - nGrain) * 0.45);
      float hCompost = 0.28 * nMacro + 0.38 * crumb + 0.20 * nMicro + 0.14 * nGrain;

      vec3 colMat = colCompost;
      float hMat = hCompost;

      if (matId < 0.5) {
        // 0: Tomate (pulpa jugosa, piel partida, semillas doradas)
        float lobe = fbm(p * 11.0);
        float seed = smoothstep(0.84, 0.92, vnoise(p * 42.0 + vec3(2.0)));
        colMat = mix(vec3(0.34, 0.05, 0.03), vec3(0.76, 0.17, 0.10), smoothstep(0.30, 0.75, lobe));
        colMat = mix(colMat, vec3(0.88, 0.68, 0.28), seed * (1.0 - deg * 0.85));
        hMat = 0.65 * lobe + 0.35 * nFine;
      } else if (matId < 1.5) {
        // 1: Verdura (hojas rasgadas, nervaduras y tallos pálidos)
        float fiber = vnoise(vec3(p.x * 26.0 + p.y * 8.0, p.y * 18.0, p.z * 26.0));
        float stem = smoothstep(0.68, 0.82, nMacro);
        colMat = mix(vec3(0.11, 0.25, 0.08), vec3(0.33, 0.53, 0.22), fiber);
        colMat = mix(colMat, vec3(0.58, 0.70, 0.38), stem * 0.65);
        hMat = 0.5 * fiber + 0.5 * nMacro;
      } else if (matId < 2.5) {
        // 2: Fruta / cítrico / cáscaras
        float rind = fbm(p * 14.0);
        colMat = mix(vec3(0.46, 0.22, 0.04), vec3(0.84, 0.50, 0.14), rind);
        hMat = 0.55 * rind + 0.45 * nMicro;
      } else if ((matId > 2.5 && matId < 3.5) || (matId > 4.5 && matId < 5.5)) {
        // 3: Cascarilla de arroz / 5: Aserrín (fibras secas direccionales y poros entre cascarillas)
        float chaff = vnoise(vec3(p.x * 46.0 + nMacro * 3.0, p.y * 22.0, p.z * 46.0 - nMacro * 3.0));
        vec3 dor = matId < 4.0 ? vec3(0.79, 0.64, 0.34) : vec3(0.75, 0.56, 0.34);
        vec3 gap = vec3(0.28, 0.20, 0.11);
        colMat = mix(gap, dor, smoothstep(0.28, 0.78, chaff));
        hMat = 0.72 * chaff + 0.28 * nFine;
        // Persisten pequeñas motas fibrosas en composta madura
        colCompost = mix(colCompost, colMat * 0.65, smoothstep(0.76, 0.90, chaff) * 0.32);
      } else if (matId < 4.5) {
        // 4: Hojas secas quebradas y superpuestas
        float leaf = fbm(vec3(p.x * 16.0, p.y * 12.0, p.z * 16.0));
        colMat = mix(vec3(0.26, 0.14, 0.07), vec3(0.60, 0.37, 0.17), leaf);
        colCompost = mix(colCompost, colMat * 0.58, smoothstep(0.78, 0.92, leaf) * 0.22);
        hMat = 0.62 * leaf + 0.38 * nMicro;
      } else if (matId < 6.5) {
        // 6: Pasto / poda verde
        float blade = vnoise(vec3(p.x * 38.0, p.y * 18.0, p.z * 38.0));
        colMat = mix(vec3(0.14, 0.27, 0.08), vec3(0.39, 0.56, 0.24), blade);
        hMat = 0.65 * blade + 0.35 * nMacro;
      } else if (matId < 7.5) {
        // 7: Estiércol fibroso con restos de paja
        float cake = fbm(p * 15.0);
        float straw = smoothstep(0.77, 0.87, nFine);
        colMat = mix(vec3(0.17, 0.12, 0.07), vec3(0.34, 0.24, 0.15), cake);
        colMat = mix(colMat, vec3(0.62, 0.50, 0.28), straw * 0.75);
        hMat = 0.55 * cake + 0.45 * nFine;
      }

      // Transición progresiva realista a compost maduro poroso
      float degBlend = clamp(deg * 1.12, 0.0, 0.96);
      vec3 finalC = mix(colMat, colCompost, degBlend);
      float finalH = mix(hMat, hCompost, degBlend);
      return vec4(finalC, finalH);
    }

    float matRoughness(float matId, float deg) {
      float r = 0.55;
      if (matId < 0.5) r = 0.18;
      else if (matId < 2.5) r = 0.38;
      else if (matId < 5.5) r = 0.86;
      else if (matId < 7.5) r = 0.62;
      else r = 0.70;
      r = mix(r, 0.68, clamp(deg, 0.0, 1.0));
      if (uHumGlob > 62.0) r *= clamp(1.0 - (uHumGlob - 62.0) * 0.015, 0.55, 1.0);
      return clamp(r, 0.14, 0.94);
    }

    float sample6(float arr[6], float f) {
      float x = clamp(f, 0.0, 1.0) * 5.0;
      if (x < 1.0) return mix(arr[0], arr[1], x);
      if (x < 2.0) return mix(arr[1], arr[2], x - 1.0);
      if (x < 3.0) return mix(arr[2], arr[3], x - 2.0);
      if (x < 4.0) return mix(arr[3], arr[4], x - 3.0);
      return mix(arr[4], arr[5], x - 4.0);
    }

    vec3 colorTemp(float t) {
      float x = clamp(t, 12.0, 72.0);
      if (x < 25.0) return mix(vec3(0.18, 0.44, 0.56), vec3(0.34, 0.59, 0.38), (x - 12.0) / 13.0);
      if (x < 38.0) return mix(vec3(0.34, 0.59, 0.38), vec3(0.85, 0.58, 0.15), (x - 25.0) / 13.0);
      if (x < 52.0) return mix(vec3(0.85, 0.58, 0.15), vec3(0.84, 0.34, 0.14), (x - 38.0) / 14.0);
      return mix(vec3(0.84, 0.34, 0.14), vec3(0.65, 0.14, 0.12), (x - 52.0) / 20.0);
    }

    vec3 colorHum(float h) {
      float x = clamp(h, 15.0, 85.0);
      if (x < 42.0) return mix(vec3(0.77, 0.61, 0.33), vec3(0.37, 0.61, 0.42), (x - 15.0) / 27.0);
      if (x < 63.0) return mix(vec3(0.37, 0.61, 0.42), vec3(0.18, 0.51, 0.59), (x - 42.0) / 21.0);
      return mix(vec3(0.18, 0.51, 0.59), vec3(0.12, 0.25, 0.52), (x - 63.0) / 22.0);
    }

    void main() {
      vec3 Ngeom = normalize(gl_FrontFacing ? vNorm : -vNorm);
      vec3 V = normalize(uEye - vPos);
      vec3 L = normalize(vec3(-0.46, 0.84, 0.36));
      vec3 Lrim = normalize(vec3(0.65, 0.38, -0.65));

      float matCode = vMeta.x;
      float degV = vMeta.y;
      float bedFrac = vMeta.z;
      float chunkFlag = vMeta.w;

      // Mesa de laboratorio con sombra suave direccional proyectada por la caja
      if (matCode > 8.5 && matCode < 9.5) {
        float g = vnoise(vPos * 14.0) * 0.03;
        vec3 albedoM = vCol + vec3(g);
        // Proyección hacia dirección de luz desde vPos.xz al volumen [boxHx, boxHz, h=1.45]
        float sx = abs(vPos.x) / (uBoxHx * 1.06);
        float sz = abs(vPos.z) / (uBoxHz * 1.06);
        float underBox = (1.0 - smoothstep(0.88, 1.24, max(sx, sz)));
        vec2 shPt = vPos.xz - (L.xz / max(0.25, L.y)) * 0.52;
        float castDist = max(abs(shPt.x) / (uBoxHx * 1.15), abs(shPt.y) / (uBoxHz * 1.15));
        float castSh = (1.0 - smoothstep(0.75, 1.28, castDist)) * 0.28;
        float aoM = clamp(1.0 - underBox * 0.44 - castSh, 0.38, 1.0);
        float lit = 0.62 + 0.38 * max(dot(Ngeom, L), 0.0);
        gl_FragColor = vec4(albedoM * aoM * lit, 1.0);
        return;
      }

      // Bandeja oscura antideslizante bajo los vidrios
      if (matCode > 9.5) {
        float microT = vnoise(vPos * 42.0) * 0.04;
        float NoL_t = max(dot(Ngeom, L), 0.0);
        vec3 H_t = normalize(V + L);
        float spec_t = pow(max(dot(Ngeom, H_t), 0.0), 22.0) * 0.14;
        vec3 cTray = (vCol + vec3(microT)) * (0.36 + 0.64 * NoL_t) + vec3(spec_t);
        gl_FragColor = vec4(cTray, 1.0);
        return;
      }

      // Determinar material y mezcla orgánica irregular entre estratos cuando chunkFlag < 0.5
      float actMat = matCode;
      float actDeg = degV;
      float actLayer = chunkFlag >= 0.5 ? (chunkFlag - 1.0) : 0.0;
      vec4 surf;
      float rough;

      if (chunkFlag < 0.5 && uNumLayers > 1.5) {
        // Fronteras rotas por ruido 3D multi-escala (elimina bloques uniformes)
        float nRagged = (fbm(vPos * 4.5) - 0.5) * 0.14 + (vnoise(vPos * 16.0) - 0.5) * 0.045;
        float hP = clamp(bedFrac + nRagged * (1.0 - 0.3 * uProgVS), 0.0, 0.999);
        float wBlend = mix(0.035, 0.20, uProgVS);

        float mA = uLayerMat0; float dA = uLayerDeg0; float lA = 0.0;
        float mB = uLayerMat0; float dB = uLayerDeg0; float lB = 0.0;
        float mixK = 0.0;

        if (hP < uLayerTop0 || uNumLayers < 1.5) {
          mA = uLayerMat0; dA = uLayerDeg0; lA = 0.0;
          mB = uLayerMat1; dB = uLayerDeg1; lB = 1.0;
          mixK = smoothstep(uLayerTop0 - wBlend, uLayerTop0 + wBlend, hP);
        } else if (hP < uLayerTop1 || uNumLayers < 2.5) {
          mA = uLayerMat1; dA = uLayerDeg1; lA = 1.0;
          if (hP < uLayerTop0 + wBlend) { mB = uLayerMat0; dB = uLayerDeg0; lB = 0.0; mixK = 1.0 - smoothstep(uLayerTop0 - wBlend, uLayerTop0 + wBlend, hP); }
          else { mB = uLayerMat2; dB = uLayerDeg2; lB = 2.0; mixK = smoothstep(uLayerTop1 - wBlend, uLayerTop1 + wBlend, hP); }
        } else if (hP < uLayerTop2 || uNumLayers < 3.5) {
          mA = uLayerMat2; dA = uLayerDeg2; lA = 2.0;
          if (hP < uLayerTop1 + wBlend) { mB = uLayerMat1; dB = uLayerDeg1; lB = 1.0; mixK = 1.0 - smoothstep(uLayerTop1 - wBlend, uLayerTop1 + wBlend, hP); }
          else { mB = uLayerMat3; dB = uLayerDeg3; lB = 3.0; mixK = smoothstep(uLayerTop2 - wBlend, uLayerTop2 + wBlend, hP); }
        } else if (hP < uLayerTop3 || uNumLayers < 4.5) {
          mA = uLayerMat3; dA = uLayerDeg3; lA = 3.0;
          if (hP < uLayerTop2 + wBlend) { mB = uLayerMat2; dB = uLayerDeg2; lB = 2.0; mixK = 1.0 - smoothstep(uLayerTop2 - wBlend, uLayerTop2 + wBlend, hP); }
          else { mB = uLayerMat4; dB = uLayerDeg4; lB = 4.0; mixK = smoothstep(uLayerTop3 - wBlend, uLayerTop3 + wBlend, hP); }
        } else if (hP < uLayerTop4 || uNumLayers < 5.5) {
          mA = uLayerMat4; dA = uLayerDeg4; lA = 4.0;
          if (hP < uLayerTop3 + wBlend) { mB = uLayerMat3; dB = uLayerDeg3; lB = 3.0; mixK = 1.0 - smoothstep(uLayerTop3 - wBlend, uLayerTop3 + wBlend, hP); }
          else { mB = uLayerMat5; dB = uLayerDeg5; lB = 5.0; mixK = smoothstep(uLayerTop4 - wBlend, uLayerTop4 + wBlend, hP); }
        } else {
          mA = uLayerMat5; dA = uLayerDeg5; lA = 5.0;
          mB = uLayerMat4; dB = uLayerDeg4; lB = 4.0;
          mixK = 1.0 - smoothstep(uLayerTop4 - wBlend, uLayerTop4 + wBlend, hP);
        }

        vec4 sA = evalMaterialSurface(vPos, mA, dA);
        vec4 sB = evalMaterialSurface(vPos, mB, dB);
        surf = mix(sA, sB, mixK);
        actMat = mixK > 0.5 ? mB : mA;
        actDeg = mix(dA, dB, mixK);
        actLayer = mixK > 0.5 ? lB : lA;
        rough = mix(matRoughness(mA, dA), matRoughness(mB, dB), mixK);
      } else {
        surf = evalMaterialSurface(vPos + vec3(chunkFlag * 0.37), actMat, actDeg);
        rough = matRoughness(actMat, actDeg);
      }

      // Micro-normal mapping PBR en espacio tangente usando gradiente 3D real
      float eps = 0.008;
      float hC = surf.w;
      float hx = evalMaterialSurface(vPos + vec3(eps, 0.0, 0.0), actMat, actDeg).w;
      float hy = evalMaterialSurface(vPos + vec3(0.0, eps, 0.0), actMat, actDeg).w;
      float hz = evalMaterialSurface(vPos + vec3(0.0, 0.0, eps), actMat, actDeg).w;
      vec3 grad = vec3(hx - hC, hy - hC, hz - hC) / eps;
      grad -= Ngeom * dot(grad, Ngeom);
      vec3 N = normalize(Ngeom - grad * 0.42);

      vec3 albedo = mix(surf.rgb, surf.rgb * vCol, 0.32);

      // Oscurecimiento orgánico en zonas más húmedas
      if (uHumGlob > 58.0) {
        albedo *= clamp(1.0 - (uHumGlob - 58.0) * 0.0085, 0.72, 1.0);
      }

      // Atenuación / resaltado si el usuario seleccionó un material en el inspector
      if (uHiliteAct > 0.5) {
        bool matchL = uHiliteLayer >= -0.2 ? (abs(actLayer - uHiliteLayer) < 0.45) : (abs(actMat - uHiliteMat) < 0.45);
        if (matchL) {
          albedo = mix(albedo, vec3(0.95, 0.66, 0.16), 0.24);
        } else {
          float lumG = dot(albedo, vec3(0.299, 0.587, 0.114));
          albedo = mix(albedo, vec3(lumG), 0.55) * 0.56;
        }
      }

      // Overlays de Vista integral respetando relieve normal PBR
      if (uOvTermica > 0.02) {
        float tVal = sample6(uCapasTemp, bedFrac);
        albedo = mix(albedo, colorTemp(tVal), clamp(uOvTermica, 0.0, 0.9));
      }
      if (uOvHumedad > 0.02) {
        float hVal = sample6(uCapasHum, bedFrac);
        albedo = mix(albedo, colorHum(hVal), clamp(uOvHumedad, 0.0, 0.8));
      }

      // Modelo PBR: Difuso orgánico (wrap para translucidez vegetal) + Specular GGX + AO + Rim
      float rawNoL = dot(N, L);
      float NoL = clamp((rawNoL + 0.26) / 1.26, 0.0, 1.0);
      float NoV = max(dot(N, V), 0.02);
      vec3 H = normalize(V + L);
      float NoH = max(dot(N, H), 0.0);

      float a = rough * rough;
      float a2 = a * a;
      float dDen = (NoH * NoH * (a2 - 1.0) + 1.0);
      float D = a2 / (3.14159 * max(0.001, dDen * dDen));
      float fres = mix(0.035, 0.35, pow(1.0 - NoV, 4.0));
      float spec = clamp(D * fres * 0.24 * max(rawNoL, 0.0), 0.0, 0.75);

      // Oclusión ambiental en poros profundos y esquina inferior del vidrio
      float aoPoro = clamp(0.45 + 0.55 * smoothstep(0.15, 0.78, hC), 0.36, 1.0);
      float aoBase = mix(0.68, 1.0, smoothstep(0.0, 0.18, bedFrac));
      float ao = aoPoro * aoBase;

      vec3 hemiAmb = mix(vec3(0.20, 0.16, 0.12), vec3(0.36, 0.40, 0.37), 0.5 + 0.5 * N.y);
      float rim = pow(1.0 - NoV, 3.0) * max(dot(N, Lrim), 0.0) * 0.18;

      vec3 litCol = albedo * (hemiAmb * ao + vec3(1.04, 1.00, 0.92) * NoL * 0.88 * ao)
                  + vec3(1.0, 0.97, 0.90) * spec
                  + albedo * rim;

      gl_FragColor = vec4(clamp(litCol, 0.0, 1.0), 1.0);
    }
  `;

  const VS_GLASS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    uniform mat4 uMVP;
    varying vec3 vPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    void main() {
      vPos = aPos;
      vNorm = aNorm;
      vUv = aUv;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;

  const FS_GLASS = `
    precision mediump float;
    varying vec3 vPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    uniform vec3 uEye;
    uniform float uCondensacion;
    uniform float uEsFrontal;

    float hash2(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uEye - vPos);
      vec3 L = normalize(vec3(-0.46, 0.84, 0.36));
      vec3 H = normalize(V + L);

      float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.5);
      float edgeB = smoothstep(0.955, 0.996, max(abs(vUv.x * 2.0 - 1.0), abs(vUv.y * 2.0 - 1.0)));
      float glint = pow(max(abs(dot(N, H)), 0.0), 54.0) * 0.45;
      // Banda suave diagonal de reflejo de ventana de laboratorio
      float diag = smoothstep(0.45, 0.56, vUv.x + vUv.y * 0.35) * (1.0 - smoothstep(0.58, 0.72, vUv.x + vUv.y * 0.35));
      float sheen = diag * 0.11;

      // Condensación húmeda en la mitad superior interior del vidrio
      float drop = 0.0;
      if (uCondensacion > 0.04 && vUv.y > 0.34) {
        vec2 cell = floor(vUv * vec2(52.0, 34.0));
        vec2 f = fract(vUv * vec2(52.0, 34.0)) - 0.5;
        float rnd = hash2(cell);
        if (rnd > (1.0 - 0.55 * uCondensacion)) {
          float d = length(f);
          drop = smoothstep(0.32, 0.12, d) * 0.35 * uCondensacion * smoothstep(0.34, 0.62, vUv.y);
        }
      }

      vec3 glassCol = mix(vec3(0.84, 0.91, 0.88), vec3(0.24, 0.40, 0.36), edgeB);
      glassCol = mix(glassCol, vec3(0.96, 0.98, 0.97), clamp(glint + sheen + drop, 0.0, 1.0));
      float baseAlpha = uEsFrontal > 0.5 ? 0.075 : 0.14;
      float alpha = clamp(baseAlpha + fresnel * 0.24 + edgeB * 0.44 + glint + sheen + drop * 0.55, 0.05, 0.82);
      gl_FragColor = vec4(glassCol, alpha);
    }
  `;

  function compilarShader(gl, tipo, src) {
    const sh = gl.createShader(tipo);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function crearPrograma(gl, vsSrc, fsSrc) {
    const vs = compilarShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compilarShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function obtenerEstadoGL(canvas) {
    if (GL_CACHE.has(canvas)) return GL_CACHE.get(canvas);
    let gl = null;
    try {
      gl =
        canvas.getContext("webgl", { alpha: false, antialias: true, preserveDrawingBuffer: false }) ||
        canvas.getContext("experimental-webgl", { alpha: false, antialias: true });
    } catch (_) {
      gl = null;
    }
    if (!gl) {
      GL_CACHE.set(canvas, null);
      return null;
    }
    const progOpaque = crearPrograma(gl, VS_OPAQUE, FS_OPAQUE);
    const progGlass = crearPrograma(gl, VS_GLASS, FS_GLASS);
    if (!progOpaque || !progGlass) {
      GL_CACHE.set(canvas, null);
      return null;
    }

    const st = {
      gl,
      progOpaque,
      progGlass,
      vboOpaque: gl.createBuffer(),
      iboOpaque: gl.createBuffer(),
      iboCount: 0,
      vboGlass: gl.createBuffer(),
      iboGlass: gl.createBuffer(),
      glassNormals: [[0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]],
      lastGeomKey: "",
      locsOp: {
        aPos: gl.getAttribLocation(progOpaque, "aPos"),
        aNorm: gl.getAttribLocation(progOpaque, "aNorm"),
        aCol: gl.getAttribLocation(progOpaque, "aCol"),
        aMeta: gl.getAttribLocation(progOpaque, "aMeta"),
        uMVP: gl.getUniformLocation(progOpaque, "uMVP"),
        uEye: gl.getUniformLocation(progOpaque, "uEye"),
        uProgVS: gl.getUniformLocation(progOpaque, "uProgVS"),
        uHumGlob: gl.getUniformLocation(progOpaque, "uHumGlob"),
        uBoxHx: gl.getUniformLocation(progOpaque, "uBoxHx"),
        uBoxHz: gl.getUniformLocation(progOpaque, "uBoxHz"),
        uHMax: gl.getUniformLocation(progOpaque, "uHMax"),
        uNumLayers: gl.getUniformLocation(progOpaque, "uNumLayers"),
        uLayerTop0: gl.getUniformLocation(progOpaque, "uLayerTop0"),
        uLayerTop1: gl.getUniformLocation(progOpaque, "uLayerTop1"),
        uLayerTop2: gl.getUniformLocation(progOpaque, "uLayerTop2"),
        uLayerTop3: gl.getUniformLocation(progOpaque, "uLayerTop3"),
        uLayerTop4: gl.getUniformLocation(progOpaque, "uLayerTop4"),
        uLayerTop5: gl.getUniformLocation(progOpaque, "uLayerTop5"),
        uLayerMat0: gl.getUniformLocation(progOpaque, "uLayerMat0"),
        uLayerMat1: gl.getUniformLocation(progOpaque, "uLayerMat1"),
        uLayerMat2: gl.getUniformLocation(progOpaque, "uLayerMat2"),
        uLayerMat3: gl.getUniformLocation(progOpaque, "uLayerMat3"),
        uLayerMat4: gl.getUniformLocation(progOpaque, "uLayerMat4"),
        uLayerMat5: gl.getUniformLocation(progOpaque, "uLayerMat5"),
        uLayerDeg0: gl.getUniformLocation(progOpaque, "uLayerDeg0"),
        uLayerDeg1: gl.getUniformLocation(progOpaque, "uLayerDeg1"),
        uLayerDeg2: gl.getUniformLocation(progOpaque, "uLayerDeg2"),
        uLayerDeg3: gl.getUniformLocation(progOpaque, "uLayerDeg3"),
        uLayerDeg4: gl.getUniformLocation(progOpaque, "uLayerDeg4"),
        uLayerDeg5: gl.getUniformLocation(progOpaque, "uLayerDeg5"),
        uHiliteMat: gl.getUniformLocation(progOpaque, "uHiliteMat"),
        uHiliteLayer: gl.getUniformLocation(progOpaque, "uHiliteLayer"),
        uHiliteAct: gl.getUniformLocation(progOpaque, "uHiliteAct"),
        uOvTermica: gl.getUniformLocation(progOpaque, "uOvTermica"),
        uOvHumedad: gl.getUniformLocation(progOpaque, "uOvHumedad"),
        uCapasTemp: gl.getUniformLocation(progOpaque, "uCapasTemp[0]"),
        uCapasHum: gl.getUniformLocation(progOpaque, "uCapasHum[0]"),
      },
      locsGl: {
        aPos: gl.getAttribLocation(progGlass, "aPos"),
        aNorm: gl.getAttribLocation(progGlass, "aNorm"),
        aUv: gl.getAttribLocation(progGlass, "aUv"),
        uMVP: gl.getUniformLocation(progGlass, "uMVP"),
        uEye: gl.getUniformLocation(progGlass, "uEye"),
        uCondensacion: gl.getUniformLocation(progGlass, "uCondensacion"),
        uEsFrontal: gl.getUniformLocation(progGlass, "uEsFrontal"),
      },
    };
    GL_CACHE.set(canvas, st);
    return st;
  }

  /* ==================== Generación de Geometría Orgánica 3D + Vidrio ==================== */
  function pushVert(verts, x, y, z, nx, ny, nz, r, g, b, matCode, deg, bedFrac, chunkFlag) {
    verts.push(x, y, z, nx, ny, nz, r, g, b, matCode, deg, bedFrac, chunkFlag);
  }

  function pushBoxMesh(verts, idxs, x0, y0, z0, x1, y1, z1, r, g, b, matCode) {
    const caras = [
      { n: [0, 1, 0], pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]] },
      { n: [0, -1, 0], pts: [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]] },
      { n: [0, 0, 1], pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
      { n: [0, 0, -1], pts: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] },
      { n: [-1, 0, 0], pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] },
      { n: [1, 0, 0], pts: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] },
    ];
    for (const c of caras) {
      const base = verts.length / 13;
      for (const p of c.pts) {
        pushVert(verts, p[0], p[1], p[2], c.n[0], c.n[1], c.n[2], r, g, b, matCode, 0, 0, 0);
      }
      idxs.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  // Geometrías orgánicas individuales de fragmentos 3D (hojas dobladas, cuñas de tomate, cáscaras, cascarillas, terrones)
  function pushChunkOrganico(verts, idxs, cx, cy, cz, rx, ry, rz, yaw, tilt, estilo, deg, bedFrac, rnd, layerIdx) {
    const tipo = estilo.tipoTex;
    const matId = estilo.matId;
    const cFlag = 1.0 + (layerIdx || 0);
    const humus = [0.22, 0.16, 0.11];
    const toneMix = rnd();
    const baseRgb = hexRgbFloat(toneMix > 0.55 ? estilo.claro : toneMix < 0.25 ? estilo.oscuro : estilo.base);
    const cr = lerp(baseRgb[0], humus[0], deg * 0.85);
    const cg = lerp(baseRgb[1], humus[1], deg * 0.85);
    const cb = lerp(baseRgb[2], humus[2], deg * 0.85);

    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    const xf = (lx, ly, lz) => {
      const ly1 = ly * cosT - lz * sinT;
      const lz1 = ly * sinT + lz * cosT;
      return [
        cx + lx * cosY - lz1 * sinY,
        cy + ly1,
        cz + lx * sinY + lz1 * cosY,
      ];
    };
    const nf = (nx, ny, nz) => {
      const ny1 = ny * cosT - nz * sinT;
      const nz1 = ny * sinT + nz * cosT;
      return [nx * cosY - nz1 * sinY, ny1, nx * sinY + nz1 * cosY];
    };

    if (tipo === "hojas" || tipo === "verdura" || tipo === "poda" || tipo === "fruta") {
      // Hoja o cáscara doblada en V curva (6 vértices, 4 triángulos con doble volumen)
      const base = verts.length / 13;
      const bend = (rnd() - 0.5) * ry * 0.9;
      const ptsL = [
        [-rx, 0, 0, -0.3, 0.9, 0],
        [0, ry * 0.45, -rz * 0.65, 0, 0.85, -0.45],
        [0, bend, 0, 0, 1, 0],
        [0, ry * 0.4, rz * 0.65, 0, 0.85, 0.45],
        [rx, ry * 0.22, 0, 0.3, 0.9, 0],
      ];
      for (const pl of ptsL) {
        const w = xf(pl[0], pl[1], pl[2]);
        const wn = nf(pl[3], pl[4], pl[5]);
        pushVert(verts, w[0], w[1], w[2], wn[0], wn[1], wn[2], cr, cg, cb, matId, deg, bedFrac, cFlag);
      }
      idxs.push(base, base + 1, base + 2, base, base + 2, base + 3);
      idxs.push(base + 4, base + 2, base + 1, base + 4, base + 3, base + 2);
      return;
    }

    // Terrón orgánico irregular 3D / cuña de tomate / grano (octaedro deformado 6 vértices, 8 caras)
    const base = verts.length / 13;
    const pts = [
      xf(0, ry * 1.15, 0),
      xf(rx, (rnd() - 0.5) * ry * 0.4, 0),
      xf(0, (rnd() - 0.5) * ry * 0.4, rz),
      xf(-rx, (rnd() - 0.5) * ry * 0.4, 0),
      xf(0, (rnd() - 0.5) * ry * 0.4, -rz),
      xf(0, -ry * 0.85, 0),
    ];
    const norms = [
      nf(0, 1, 0), nf(1, 0.2, 0), nf(0, 0.2, 1), nf(-1, 0.2, 0), nf(0, 0.2, -1), nf(0, -1, 0),
    ];
    for (let i = 0; i < 6; i++) {
      pushVert(verts, pts[i][0], pts[i][1], pts[i][2], norms[i][0], norms[i][1], norms[i][2], cr, cg, cb, matId, deg, bedFrac, cFlag);
    }
    const tris = [
      [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1],
      [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4],
    ];
    for (const t of tris) idxs.push(base + t[0], base + t[1], base + t[2]);
  }

  function construirEscenaGL(st, params) {
    const {
      boxHx, boxHz, boxH, mhx, mhz, cutaway, geometriaCapas, hPilaActual,
      progVS, fillFrac, esCarga, diaBucket,
    } = params;

    const geomKey = [
      cutaway ? 1 : 0,
      esCarga ? 1 : 0,
      Math.round(fillFrac * 35),
      Math.round(progVS * 36),
      Math.round(hPilaActual * 80),
      geometriaCapas.map((g) => `${g.clave}:${Math.round(g.y1 * 100)}`).join(","),
      diaBucket,
    ].join("|");

    if (st.lastGeomKey === geomKey && st.iboCount > 0) return;
    st.lastGeomKey = geomKey;

    const gl = st.gl;
    const verts = [];
    const idxs = [];
    const mhzEf = cutaway ? 0.0 : mhz;

    // 1) Mesa de laboratorio + bandeja base de apoyo
    pushBoxMesh(verts, idxs, -3.6, -0.14, -2.8, 3.6, -0.025, 2.8, 0.90, 0.88, 0.82, 9.0);
    pushBoxMesh(verts, idxs, -boxHx - 0.045, -0.025, -boxHz - 0.045, boxHx + 0.045, 0.015, boxHz + 0.045, 0.18, 0.17, 0.15, 10.0);

    if (geometriaCapas.length && hPilaActual > 0.02) {
      // Mapeo continuo de altura de techo orgánico con montículos, depresiones y asentamiento
      const hCampoTop = (nx, nz) => {
        const crownDom = 0.095 * (1 - 0.34 * nx * nx) * (1 - 0.34 * nz * nz);
        const edgeDip = (Math.abs(nx) > 0.88 || Math.abs(nz) > 0.88) ? -0.026 : 0.0;
        const und = ondaSuperficie(nx, nz, 3.17, 0.078, progVS);
        return Math.max(0.025, hPilaActual + crownDom + edgeDip + und);
      };

      const findLayerAt = (fracY) => {
        for (let i = 0; i < geometriaCapas.length; i++) {
          if (fracY <= geometriaCapas[i].y1 / hPilaActual + 1e-4) return geometriaCapas[i];
        }
        return geometriaCapas[geometriaCapas.length - 1];
      };

      const GX = 24;
      const GZ = 18;
      // 2) Corona superior desplazada (sin plano liso)
      const topBase = verts.length / 13;
      const topCapa = geometriaCapas[geometriaCapas.length - 1];
      for (let ix = 0; ix <= GX; ix++) {
        const nx = -1 + (2 * ix) / GX;
        for (let iz = 0; iz <= GZ; iz++) {
          const nz = lerp(-1, cutaway ? 0.0 : 1.0, iz / GZ);
          const wx = nx * mhx;
          const wz = nz * mhz;
          const wy = hCampoTop(nx, nz);

          const e = 0.04;
          const hx = (hCampoTop(nx + e, nz) - hCampoTop(nx - e, nz)) / (2 * e * mhx);
          const hz = (hCampoTop(nx, nz + e) - hCampoTop(nx, nz - e)) / (2 * e * mhz);
          const nLen = Math.hypot(hx, 1, hz) || 1;
          pushVert(verts, wx, wy, wz, -hx / nLen, 1 / nLen, -hz / nLen, 1, 1, 1, topCapa.estilo.matId, topCapa.degCapa, 0.99, 0.0);
        }
      }
      for (let ix = 0; ix < GX; ix++) {
        for (let iz = 0; iz < GZ; iz++) {
          const a = topBase + ix * (GZ + 1) + iz;
          const b = a + (GZ + 1);
          const c = b + 1;
          const d = a + 1;
          idxs.push(a, d, c, a, c, b);
        }
      }

      // 3) Paredes laterales con micro-cavidades e irregularidad orgánica contra el vidrio
      const GY = 16;
      const buildWall = (segsU, ptFn, nOut, esCorte) => {
        const wBase = verts.length / 13;
        for (let iu = 0; iu <= segsU; iu++) {
          const u = iu / segsU;
          const [wx0, wz0] = ptFn(u);
          const nx = wx0 / mhx;
          const nz = wz0 / mhz;
          const yTop = hCampoTop(nx, nz);
          for (let iy = 0; iy <= GY; iy++) {
            const fy = iy / GY;
            const wy = lerp(0.01, yTop, fy);
            // Cavidad sutil donde los residuos no tocan uniformemente el vidrio (salvo corte térmico)
            const cav = esCorte ? 0.0 : -0.022 * (0.5 + 0.5 * Math.sin(u * 19.0 + fy * 14.0)) * (1 - fy * 0.35);
            const wx = wx0 + nOut[0] * cav;
            const wz = wz0 + nOut[2] * cav;
            const l = findLayerAt(fy);
            pushVert(verts, wx, wy, wz, nOut[0], nOut[1], nOut[2], 1, 1, 1, l.estilo.matId, l.degCapa, fy, 0.0);
          }
        }
        for (let iu = 0; iu < segsU; iu++) {
          for (let iy = 0; iy < GY; iy++) {
            const a = wBase + iu * (GY + 1) + iy;
            const b = a + (GY + 1);
            const c = b + 1;
            const d = a + 1;
            idxs.push(a, b, c, a, c, d);
          }
        }
      };

      buildWall(22, (u) => [lerp(-mhx, mhx, u), mhzEf], [0, 0, 1], cutaway);
      buildWall(22, (u) => [lerp(mhx, -mhx, u), -mhz], [0, 0, -1], false);
      buildWall(16, (u) => [mhx, lerp(mhzEf, -mhz, u)], [1, 0, 0], false);
      buildWall(16, (u) => [-mhx, lerp(-mhz, mhzEf, u)], [-1, 0, 0], false);

      // 4) ~1.050 fragmentos orgánicos 3D reales empacados en corona, paredes visibles y caída
      const rndCrown = seededRand(401 + geometriaCapas.length * 13);
      for (let k = 0; k < 440; k++) {
        const nx = (rndCrown() - 0.5) * 1.92;
        const nz = lerp(-0.96, cutaway ? -0.03 : 0.96, rndCrown());
        const wy = hCampoTop(nx, nz) + 0.008;
        const sizeScale = topCapa.estilo.tipoTex === "cascarilla" || topCapa.estilo.tipoTex === "aserrin" ? 0.038 : 0.068;
        const sc = sizeScale * (0.65 + rndCrown() * 0.85) * (1 - 0.25 * topCapa.degCapa);
        pushChunkOrganico(
          verts, idxs,
          nx * mhx, wy, nz * mhz,
          sc * (0.9 + rndCrown() * 0.7), sc * (0.45 + rndCrown() * 0.45), sc * (0.8 + rndCrown() * 0.6),
          rndCrown() * Math.PI * 2, (rndCrown() - 0.5) * 0.9,
          topCapa.estilo, topCapa.degCapa, 0.98, rndCrown, geometriaCapas.length - 1
        );
      }

      // Fragmentos presionados contra los vidrios laterales/frontales por cada capa real
      for (let gi = 0; gi < geometriaCapas.length; gi++) {
        const cap = geometriaCapas[gi];
        if (cap.y1 - cap.y0 < 0.015) continue;
        const rndW = seededRand(97 + gi * 37);
        const count = Math.max(26, Math.round(cap.frac * 240));
        const faces = [
          (u) => [lerp(-mhx * 0.96, mhx * 0.96, u), mhzEf - 0.018],
          (u) => [mhx - 0.018, lerp(-mhz * 0.95, cutaway ? -0.04 : mhz * 0.95, u)],
          (u) => [-mhx + 0.018, lerp(-mhz * 0.95, cutaway ? -0.04 : mhz * 0.95, u)],
          (u) => [lerp(-mhx * 0.96, mhx * 0.96, u), -mhz + 0.018],
        ];
        for (let k = 0; k < count; k++) {
          const fIdx = cutaway ? 1 + (k % 3) : k % 4;
          const fn = faces[fIdx];
          const [wx, wz] = fn(rndW());
          const nx = wx / mhx;
          const nz = wz / mhz;
          const yTopC = hCampoTop(nx, nz);
          const fLayer = clamp(lerp(cap.y0, cap.y1, rndW()) / hPilaActual, 0.02, 0.97);
          // Permitir leve entremezclado en fronteras +/- 0.045 para aspecto orgánico depositado
          const wy = clamp(fLayer * yTopC + (rndW() - 0.5) * 0.045, 0.03, yTopC - 0.01);
          const sz = cap.estilo.tipoTex === "cascarilla" || cap.estilo.tipoTex === "aserrin" ? 0.034 : 0.056;
          const sc = sz * (0.65 + rndW() * 0.75);
          pushChunkOrganico(
            verts, idxs,
            wx, wy, wz,
            sc, sc * 0.6, sc,
            rndW() * Math.PI * 2, (rndW() - 0.5) * 1.1,
            cap.estilo, cap.degCapa, fLayer, rndW, gi
          );
        }
      }

      // Fragmentos cayendo durante llenado (diaFloat < 0)
      if (esCarga && fillFrac < 0.985) {
        const rndF = seededRand(Math.round(fillFrac * 180) + 19);
        for (const cap of geometriaCapas) {
          if (cap.yFracFill > 0.02 && cap.yFracFill < 0.98) {
            for (let p = 0; p < 22; p++) {
              const wx = (rndF() - 0.5) * mhx * 1.55;
              const wz = (rndF() - 0.5) * mhz * 1.45;
              const wy = lerp(boxH + 0.52, Math.max(cap.y1, 0.14), rndF());
              const sc = 0.052 * (0.7 + rndF() * 0.7);
              pushChunkOrganico(verts, idxs, wx, wy, wz, sc, sc * 0.65, sc, rndF() * 6.2, rndF() * 1.6, cap.estilo, 0, 0.95, rndF, cap.idx);
            }
          }
        }
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, st.vboOpaque);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, st.iboOpaque);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idxs), gl.STATIC_DRAW);
    st.iboCount = idxs.length;

    // 5) 4 caras de vidrio templado ordenadas dinámicamente 360° en tiempo de dibujo
    const gv = [], gi = [];
    const glassCaras = [
      { n: [0, 0, -1], pts: [[-boxHx, 0.015, -boxHz, 0, 0], [boxHx, 0.015, -boxHz, 1, 0], [boxHx, boxH, -boxHz, 1, 1], [-boxHx, boxH, -boxHz, 0, 1]] },
      { n: [0, 0, 1], pts: [[-boxHx, 0.015, boxHz, 0, 0], [boxHx, 0.015, boxHz, 1, 0], [boxHx, boxH, boxHz, 1, 1], [-boxHx, boxH, boxHz, 0, 1]] },
      { n: [-1, 0, 0], pts: [[-boxHx, 0.015, -boxHz, 0, 0], [-boxHx, 0.015, boxHz, 1, 0], [-boxHx, boxH, boxHz, 1, 1], [-boxHx, boxH, -boxHz, 0, 1]] },
      { n: [1, 0, 0], pts: [[boxHx, 0.015, -boxHz, 0, 0], [boxHx, 0.015, boxHz, 1, 0], [boxHx, boxH, boxHz, 1, 1], [boxHx, boxH, -boxHz, 0, 1]] },
    ];
    for (const c of glassCaras) {
      const b = gv.length / 8;
      for (const v of c.pts) gv.push(v[0], v[1], v[2], c.n[0], c.n[1], c.n[2], v[3], v[4]);
      gi.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, st.vboGlass);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gv), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, st.iboGlass);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(gi), gl.STATIC_DRAW);
  }

  function registrarHitboxes3D(camMat, geometriaCapas, hPilaActual, maxCapasLen, boxHx, boxHz, cutaway) {
    ESTADO_INTERACTIVO.hitboxes = [];
    if (!geometriaCapas.length || hPilaActual <= 0.02) return;
    const mhx = boxHx * 0.94;
    const mhz = boxHz * 0.94;
    const mhzEf = cutaway ? 0.0 : mhz;

    // Registrar capas materiales proyectando su banda frontal y derecha
    for (let gi = 0; gi < geometriaCapas.length; gi++) {
      const cap = geometriaCapas[gi];
      const fracMidY = clamp(((cap.y0 + cap.y1) * 0.5) / hPilaActual, 0, 1);
      const polyFront = [
        camMat.projectPt(-mhx, cap.y0, mhzEf),
        camMat.projectPt(mhx, cap.y0, mhzEf),
        camMat.projectPt(mhx, cap.y1, mhzEf),
        camMat.projectPt(-mhx, cap.y1, mhzEf),
      ];
      const polyRight = [
        camMat.projectPt(mhx, cap.y0, -mhz),
        camMat.projectPt(mhx, cap.y0, mhzEf),
        camMat.projectPt(mhx, cap.y1, mhzEf),
        camMat.projectPt(mhx, cap.y1, -mhz),
      ];
      const hb = {
        tipo: "material",
        clave: cap.clave,
        nombre: cap.nombre,
        capaIdx: clamp(Math.floor(fracMidY * maxCapasLen), 0, maxCapasLen - 1),
        zonaLabel: fracMidY > 0.68 ? "Zona superior" : fracMidY > 0.32 ? "Núcleo medio" : "Zona inferior",
        fracY: fracMidY,
      };
      ESTADO_INTERACTIVO.hitboxes.push({ ...hb, poly: polyFront });
      ESTADO_INTERACTIVO.hitboxes.push({ ...hb, poly: polyRight });
    }

    // Corona superior asignada al estrato superior
    const topCap = geometriaCapas[geometriaCapas.length - 1];
    ESTADO_INTERACTIVO.hitboxes.push({
      tipo: "material",
      clave: topCap.clave,
      nombre: topCap.nombre,
      capaIdx: maxCapasLen - 1,
      zonaLabel: "Zona superior",
      fracY: 0.92,
      poly: [
        camMat.projectPt(-mhx, hPilaActual, -mhz),
        camMat.projectPt(mhx, hPilaActual, -mhz),
        camMat.projectPt(mhx, hPilaActual, mhzEf),
        camMat.projectPt(-mhx, hPilaActual, mhzEf),
      ],
    });
  }

  /* ==================== HUD Vectorial 2D (sobre WebGL o Fallback) ==================== */
  function dibujarHudSobreEscena(hudCtx, W, H, camMat, state) {
    if (!hudCtx) return;
    hudCtx.clearRect(0, 0, W, H);

    const {
      esCarga, fillFrac, modo, ovIntegral, tempNucleo, tempAmb, humNucleo, o2Nucleo,
      volPct, boxHx, boxH, hBaseInicial, hPilaActual, fObj, diaFloat, zonaMicro, capaSeleccionada, maxCapasLen,
    } = state;

    const proj = camMat.projectPt;

    // 1) Regla discreta de altura inicial vs actual
    const r0 = proj(boxHx + 0.10, 0.02, 0.32);
    const rIni = proj(boxHx + 0.10, hBaseInicial, 0.32);
    const rAct = proj(boxHx + 0.10, hPilaActual, 0.32);
    hudCtx.save();
    hudCtx.strokeStyle = "rgba(68, 78, 66, 0.55)";
    hudCtx.lineWidth = 1.25;
    hudCtx.beginPath();
    hudCtx.moveTo(r0.x, r0.y);
    hudCtx.lineTo(rIni.x, rIni.y);
    hudCtx.stroke();
    hudCtx.fillStyle = "#525e50";
    hudCtx.font = "600 10px system-ui, sans-serif";
    hudCtx.fillText("100%", rIni.x + 5, rIni.y + 3);
    if (!esCarga && volPct < 98) {
      hudCtx.fillStyle = "#1d4a2a";
      hudCtx.fillRect(rAct.x - 4, rAct.y - 1, 8, 2);
      hudCtx.fillText(`${Math.round(volPct)}%`, rAct.x + 6, rAct.y + 3);
    }
    hudCtx.restore();

    // 2) Sonda térmica sobria anclada al centro del núcleo (limpia en Vista realista)
    const pSondaBase = proj(0, hPilaActual * 0.48, 0);
    const pSondaTop = proj(0, Math.max(boxH + 0.16, hPilaActual + 0.32), 0);
    hudCtx.save();
    hudCtx.strokeStyle = "rgba(31, 46, 36, 0.85)";
    hudCtx.lineWidth = 1.6;
    hudCtx.beginPath();
    hudCtx.moveTo(pSondaBase.x, pSondaBase.y);
    hudCtx.lineTo(pSondaTop.x, pSondaTop.y);
    hudCtx.stroke();
    hudCtx.fillStyle = "#1f2e24";
    hudCtx.beginPath();
    hudCtx.arc(pSondaBase.x, pSondaBase.y, 3.0, 0, Math.PI * 2);
    hudCtx.fill();

    const pillTxt = esCarga
      ? `Cargando residuos · ${Math.round(fillFrac * 100)}%`
      : `${tempNucleo.toFixed(1)} °C · ${humNucleo.toFixed(0)}% H · O₂ ${o2Nucleo.toFixed(1)}%`;
    hudCtx.font = "700 11px system-ui, sans-serif";
    const pw = hudCtx.measureText(pillTxt).width + 16;
    const px = clamp(pSondaTop.x - pw / 2, 10, W - pw - 10);
    const py = clamp(pSondaTop.y - 22, 8, H - 30);
    hudCtx.fillStyle = "rgba(28, 39, 31, 0.9)";
    hudCtx.beginPath();
    if (hudCtx.roundRect) hudCtx.roundRect(px, py, pw, 22, 6);
    else hudCtx.rect(px, py, pw, 22);
    hudCtx.fill();
    hudCtx.fillStyle = "#f7f5ee";
    hudCtx.textAlign = "left";
    hudCtx.textBaseline = "middle";
    hudCtx.fillText(pillTxt, px + 8, py + 11.5);
    hudCtx.restore();

    // 3) Vapor sutil real cuando T núcleo > Temp ambiente + 6 °C
    if (!esCarga && tempNucleo > tempAmb + 6) {
      const intensidad = clamp((tempNucleo - tempAmb - 6) / 36, 0.16, 0.78);
      const faseT = Date.now ? (Date.now() % 4200) / 4200 : 0.25;
      hudCtx.save();
      for (let i = 0; i < 6; i++) {
        const off = (faseT + i * 0.165) % 1;
        const pSt = proj((i - 2.5) * 0.34, hPilaActual + 0.08 + off * 0.38, (i % 2 === 0 ? 0.18 : -0.18));
        hudCtx.strokeStyle = `rgba(232, 238, 232, ${(1 - off) * intensidad * 0.55})`;
        hudCtx.lineWidth = 2.0;
        hudCtx.beginPath();
        hudCtx.moveTo(pSt.x, pSt.y);
        hudCtx.quadraticCurveTo(pSt.x + Math.sin(off * 6 + i) * 7, pSt.y - 11, pSt.x + Math.cos(off * 5) * 5, pSt.y - 22);
        hudCtx.stroke();
      }
      hudCtx.restore();
    }

    // Vista realista termina aquí para mantenerse limpia y sin contaminación de etiquetas
    if (modo !== "integral" || esCarga) return;

    // 4) Overlays científicos exclusivos de Vista integral según checkboxes activos
    if (ovIntegral.oxigeno) {
      const penetracion = clamp(o2Nucleo / 18, 0.25, 1.0);
      const flechas = [
        { from: [-boxHx * 1.14, hPilaActual * 0.28, 0.2], to: [-boxHx * (0.94 - 0.42 * penetracion), hPilaActual * 0.34, 0.1] },
        { from: [-boxHx * 1.14, hPilaActual * 0.70, -0.2], to: [-boxHx * (0.94 - 0.58 * penetracion), hPilaActual * 0.72, -0.1] },
        { from: [boxHx * 1.14, hPilaActual * 0.32, 0.2], to: [boxHx * (0.94 - 0.42 * penetracion), hPilaActual * 0.38, 0.1] },
        { from: [boxHx * 1.14, hPilaActual * 0.72, -0.15], to: [boxHx * (0.94 - 0.62 * penetracion), hPilaActual * 0.74, -0.1] },
        { from: [0, boxH * 0.98, 0], to: [0, hPilaActual * 0.84, 0] },
      ];
      hudCtx.save();
      hudCtx.strokeStyle = o2Nucleo < 8 ? "#b03a2e" : "#1d6fa3";
      hudCtx.fillStyle = o2Nucleo < 8 ? "#b03a2e" : "#1d6fa3";
      hudCtx.lineWidth = 2.1;
      for (const fl of flechas) {
        const pA = proj(fl.from[0], fl.from[1], fl.from[2]);
        const pB = proj(fl.to[0], fl.to[1], fl.to[2]);
        hudCtx.setLineDash([4, 3]);
        hudCtx.beginPath();
        hudCtx.moveTo(pA.x, pA.y);
        hudCtx.lineTo(pB.x, pB.y);
        hudCtx.stroke();
        hudCtx.setLineDash([]);
        const ang = Math.atan2(pB.y - pA.y, pB.x - pA.x);
        hudCtx.beginPath();
        hudCtx.moveTo(pB.x, pB.y);
        hudCtx.lineTo(pB.x - 7 * Math.cos(ang - 0.45), pB.y - 7 * Math.sin(ang - 0.45));
        hudCtx.lineTo(pB.x - 7 * Math.cos(ang + 0.45), pB.y - 7 * Math.sin(ang + 0.45));
        hudCtx.closePath();
        hudCtx.fill();
      }
      hudCtx.font = "600 10.5px system-ui, sans-serif";
      const tagPt = proj(0, hPilaActual + 0.22, 0.2);
      hudCtx.fillStyle = o2Nucleo < 8 ? "#8f271d" : "#154f75";
      hudCtx.fillText(o2Nucleo < 8 ? "O₂ bajo (hipoxia — no CFD)" : `O₂ ${o2Nucleo.toFixed(1)}% (flujo ilustrativo, no CFD)`, tagPt.x, tagPt.y);
      hudCtx.restore();
    }

    if (ovIntegral.quimica) {
      const rateDia = Number(fObj.tasa_degradacion_kg_dia ?? 0);
      const pGas = proj(-0.38, hPilaActual + 0.26, 0.1);
      const pNit = proj(0.55, hPilaActual + 0.24, -0.1);
      const dibujarTag = (pt, txt, bg, fg) => {
        hudCtx.save();
        hudCtx.font = "700 10px system-ui, sans-serif";
        const tw = hudCtx.measureText(txt).width + 12;
        hudCtx.fillStyle = bg;
        hudCtx.strokeStyle = fg;
        hudCtx.lineWidth = 1;
        hudCtx.beginPath();
        if (hudCtx.roundRect) hudCtx.roundRect(pt.x - tw / 2, pt.y - 9, tw, 18, 6);
        else hudCtx.rect(pt.x - tw / 2, pt.y - 9, tw, 18);
        hudCtx.fill();
        hudCtx.stroke();
        hudCtx.fillStyle = fg;
        hudCtx.textAlign = "center";
        hudCtx.textBaseline = "middle";
        hudCtx.fillText(txt, pt.x, pt.y);
        hudCtx.restore();
      };
      if (rateDia > 0.1 || o2Nucleo >= 10) {
        dibujarTag(pGas, "CO₂ ↑ + H₂O(v)↑ [Conceptual]", "rgba(255,250,242,0.92)", "#7d4a11");
      }
      const alertaCn = Boolean(fObj.alerta_cn);
      const faseMadura = tempNucleo < 40 && diaFloat > 14 && o2Nucleo >= 10;
      const txtN = alertaCn ? "Riesgo NH₃ ↑ [Conceptual]" : faseMadura ? "NH₄⁺ → NO₃⁻ [Conceptual]" : "NH₄⁺ / Proteólisis [Conceptual]";
      dibujarTag(pNit, txtN, "rgba(244,249,243,0.94)", alertaCn ? "#a62b21" : "#2d5a3c");
    }

    if (ovIntegral.micro) {
      const zFrac = clamp(Number(zonaMicro?.fracY ?? 0.55), 0.1, 0.92);
      const ptZ = proj(0, hPilaActual * zFrac, boxHx * 0.45);
      hudCtx.save();
      hudCtx.strokeStyle = "#e9b949";
      hudCtx.fillStyle = "rgba(233, 185, 73, 0.18)";
      hudCtx.lineWidth = 2.0;
      hudCtx.beginPath();
      hudCtx.arc(ptZ.x, ptZ.y, 16, 0, Math.PI * 2);
      hudCtx.fill();
      hudCtx.stroke();
      hudCtx.font = "700 10.5px system-ui, sans-serif";
      hudCtx.fillStyle = "#ffffff";
      hudCtx.strokeStyle = "#1b281c";
      hudCtx.lineWidth = 2.6;
      const lblM = zonaMicro?.label || "Zona observada (µm conceptual)";
      hudCtx.strokeText(lblM, ptZ.x + 20, ptZ.y + 3);
      hudCtx.fillText(lblM, ptZ.x + 20, ptZ.y + 3);
      hudCtx.restore();
    }

    if (ovIntegral.termica || ovIntegral.humedad) {
      const esTerm = Boolean(ovIntegral.termica);
      const lx = 14, ly = 14, lw = 152, lh = 40;
      hudCtx.save();
      hudCtx.fillStyle = "rgba(255, 252, 246, 0.92)";
      hudCtx.strokeStyle = "rgba(180, 174, 158, 0.75)";
      hudCtx.lineWidth = 1;
      hudCtx.beginPath();
      if (hudCtx.roundRect) hudCtx.roundRect(lx, ly, lw, lh, 7);
      else hudCtx.rect(lx, ly, lw, lh);
      hudCtx.fill();
      hudCtx.stroke();
      hudCtx.fillStyle = "#2b1d14";
      hudCtx.font = "700 10px system-ui, sans-serif";
      hudCtx.fillText(esTerm ? "Temperatura 6 capas (°C)" : "Humedad 6 capas (%)", lx + 8, ly + 13);
      const gBar = hudCtx.createLinearGradient(lx + 8, 0, lx + lw - 8, 0);
      if (esTerm) {
        gBar.addColorStop(0, "#2f6f8f");
        gBar.addColorStop(0.35, "#70a357");
        gBar.addColorStop(0.65, "#d99326");
        gBar.addColorStop(1, "#a6231e");
      } else {
        gBar.addColorStop(0, "#c49b54");
        gBar.addColorStop(0.5, "#5e9c6c");
        gBar.addColorStop(1, "#204282");
      }
      hudCtx.fillStyle = gBar;
      hudCtx.fillRect(lx + 8, ly + 18, lw - 16, 7);
      hudCtx.fillStyle = "#525e50";
      hudCtx.font = "600 9.5px system-ui, sans-serif";
      hudCtx.fillText(esTerm ? "15" : "20", lx + 8, ly + 35);
      hudCtx.textAlign = "right";
      hudCtx.fillText(esTerm ? "70 °C" : "85 %", lx + lw - 8, ly + 35);
      hudCtx.restore();
    }

    if (capaSeleccionada != null && capaSeleccionada >= 0 && capaSeleccionada < maxCapasLen) {
      const fC = (Number(capaSeleccionada) + 0.5) / maxCapasLen;
      const pC = proj(0, hPilaActual * fC, boxHx * 0.45);
      hudCtx.save();
      hudCtx.strokeStyle = "#ffffff";
      hudCtx.lineWidth = 2;
      hudCtx.strokeRect(pC.x - 18, pC.y - 8, 36, 16);
      hudCtx.restore();
    }
  }

  /* ==================== Fallback Canvas 2D (Node / sin WebGL) ==================== */
  function texturaFallback2D(clave, estilo, madurezBucket) {
    const cacheKey = `${clave}_${estilo.tipoTex}_${madurezBucket}`;
    if (FALLBACK_TEX[cacheKey]) return FALLBACK_TEX[cacheKey];
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 96;
    const g = c.getContext && c.getContext("2d");
    if (!g) return null;
    const prog = madurezBucket / 4;
    const baseRgb = mezclarRgb(hexRgb(estilo.base), [42, 30, 20], prog * 0.85);
    g.fillStyle = rgbCss(baseRgb);
    g.fillRect(0, 0, 96, 96);
    const rnd = seededRand(clave.length * 19 + madurezBucket * 29);
    const cl = mezclarRgb(hexRgb(estilo.claro), [70, 52, 36], prog * 0.8);
    const os = mezclarRgb(hexRgb(estilo.oscuro), [22, 15, 10], prog * 0.88);
    for (let i = 0; i < 80; i++) {
      g.fillStyle = i % 2 === 0 ? rgbCss(os, 0.55) : rgbCss(cl, 0.45);
      g.beginPath();
      g.arc(rnd() * 96, rnd() * 96, 1.5 + rnd() * 4, 0, Math.PI * 2);
      g.fill();
    }
    FALLBACK_TEX[cacheKey] = c;
    return c;
  }

  function dibujarPoly2D(ctx, pts, fillStyle, strokeStyle, lw) {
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
      ctx.lineWidth = lw || 1;
      ctx.stroke();
    }
  }

  function renderFallback2D(canvas, W, H, camMat, state) {
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#eef3ec");
    bg.addColorStop(0.6, "#f7f5ee");
    bg.addColorStop(1, "#e7e1d2");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const proj = camMat.projectPt;
    const { boxHx, boxHz, boxH, mhx, mhz, cutaway, geometriaCapas, hPilaActual, modo, ovIntegral, opTerm, maxCapas, humCapas, tempNucleo, humNucleo, progVS } = state;
    const mhzEf = cutaway ? 0 : mhz;

    dibujarPoly2D(
      ctx,
      [proj(-boxHx, 0, -boxHz), proj(boxHx, 0, -boxHz), proj(boxHx, 0, boxHz), proj(-boxHx, 0, boxHz)],
      "#363028",
      "#1c1814",
      1.5
    );

    if (geometriaCapas.length) {
      const segs = 8;
      const caras = [
        (u) => [lerp(-mhx, mhx, u), mhzEf],
        (u) => [mhx, lerp(-mhz, mhzEf, u)],
        (u) => [-mhx, lerp(-mhz, mhzEf, u)],
      ];
      for (const ptFn of caras) {
        for (let gi = 0; gi < geometriaCapas.length; gi++) {
          const cap = geometriaCapas[gi];
          if (cap.y1 - cap.y0 < 0.008) continue;
          const pts = [];
          for (let s = 0; s <= segs; s++) {
            const [wx, wz] = ptFn(s / segs);
            const y0 = cap.y0 + (gi === 0 ? 0 : ondaSuperficie(wx / mhx, wz / mhz, gi * 2.1, 0.04, progVS));
            pts.push(proj(wx, Math.max(0.01, y0), wz));
          }
          for (let s = segs; s >= 0; s--) {
            const [wx, wz] = ptFn(s / segs);
            const y1 = cap.y1 + ondaSuperficie(wx / mhx, wz / mhz, (gi + 1) * 2.1, 0.05, progVS);
            pts.push(proj(wx, Math.max(0.02, y1), wz));
          }
          const tx = texturaFallback2D(cap.clave, cap.estilo, Math.min(4, Math.floor(cap.degCapa * 4.5)));
          const pat = tx && ctx.createPattern ? ctx.createPattern(tx, "repeat") : null;
          dibujarPoly2D(ctx, pts, pat || cap.estilo.base, null, 0);
          if (modo === "integral" && (ovIntegral.termica || ovIntegral.humedad)) {
            const fY = (cap.y0 + cap.y1) * 0.5 / hPilaActual;
            const cOv = ovIntegral.termica
              ? colorTermicoRgb(interpolarVariable6Capas(maxCapas, fY, tempNucleo))
              : colorHumedadRgb(interpolarVariable6Capas(humCapas, fY, humNucleo));
            dibujarPoly2D(ctx, pts, rgbCss(cOv, ovIntegral.termica ? opTerm : 0.52), null, 0);
          }
        }
      }
      const lastCap = geometriaCapas[geometriaCapas.length - 1];
      dibujarPoly2D(
        ctx,
        [proj(-mhx, hPilaActual, -mhz), proj(mhx, hPilaActual, -mhz), proj(mhx, hPilaActual, mhzEf), proj(-mhx, hPilaActual, mhzEf)],
        rgbCss(mezclarRgb(hexRgb(lastCap.estilo.base), [42, 30, 20], lastCap.degCapa * 0.85)),
        null,
        0
      );
    }

    const esq = [
      proj(-boxHx, 0, -boxHz), proj(boxHx, 0, -boxHz), proj(boxHx, 0, boxHz), proj(-boxHx, 0, boxHz),
      proj(-boxHx, boxH, -boxHz), proj(boxHx, boxH, -boxHz), proj(boxHx, boxH, boxHz), proj(-boxHx, boxH, boxHz),
    ];
    ctx.strokeStyle = "rgba(62, 78, 69, 0.68)";
    ctx.lineWidth = 1.4;
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) {
      ctx.beginPath();
      ctx.moveTo(esq[a].x, esq[a].y);
      ctx.lineTo(esq[b].x, esq[b].y);
      ctx.stroke();
    }
    if (!geometriaCapas.length) {
      ctx.fillStyle = "#4d594a";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Ajusta kg de materiales a la izquierda para proyectar la cámara 3D", W / 2, H * 0.44);
      return;
    }
    dibujarHudSobreEscena(ctx, W, H, camMat, state);
  }

  /* ==================== Entrada principal render3D ==================== */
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

    const modo = o.modoVisual === "integral" ? "integral" : "realista";
    const dpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2);
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 820, height: 495 };
    const W = Math.max(300, Math.round(rect.width || canvas.clientWidth || 820));
    const H = Math.max(240, Math.round(rect.height || canvas.clientHeight || 495));

    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }

    const hudCanvas = o.hudCanvas || (typeof document !== "undefined" ? document.getElementById("lab-3d-hud") : null);
    let hudCtx = null;
    if (hudCanvas && hudCanvas.getContext) {
      if (hudCanvas.width !== Math.round(W * dpr) || hudCanvas.height !== Math.round(H * dpr)) {
        hudCanvas.width = Math.round(W * dpr);
        hudCanvas.height = Math.round(H * dpr);
      }
      hudCtx = hudCanvas.getContext("2d");
      if (hudCtx) hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const layers = construirCapasOrdenadas(mixKg, materialesPorClave || {});
    const boxHx = 1.24;
    const boxHz = 0.84;
    const boxH = 1.56;
    const mhx = boxHx * 0.94;
    const mhz = boxHz * 0.94;
    const hBaseInicial = boxH * 0.84;
    const camMat = crearCamaraMatrices(cam, W, H);

    const estadoInst = o.estadoInst || null;
    const diaFloat = Number(o.diaFloat ?? (estadoInst ? estadoInst.dia : frame ? frame.dia : 0));
    const esCarga = Boolean(o.esCarga || (estadoInst && estadoInst.esCarga) || diaFloat < 0);
    const fillMode = o.fillMode || "capas";
    const fillFrac = esCarga ? clamp(o.fillFrac ?? (diaFloat + 10) / 10, 0, 1) : 1.0;

    const fObj = (estadoInst && estadoInst.frame) || frame || {};
    const tempNucleo = Number(fObj.temp_c ?? 22);
    const tempAmb = Number(fObj.temp_ambiente_c ?? fObj.temp_amb_c ?? 20);
    const humNucleo = Number(fObj.humedad_pct ?? 58);
    const o2Nucleo = Number(fObj.oxigeno_pct ?? fObj.o2_pct ?? 18);
    const volPct = esCarga ? 100 : clamp(Number(fObj.volumen_relativo_pct ?? fObj.volumen_pct ?? 100), 34, 100);
    const vsIni = Number(o.paramIni?.vs_inicial_kg || estadoInst?.paramIni?.vs_inicial_kg || o.vsInicialKg || 500);
    const vsAct = Number(fObj.vs_kg ?? vsIni);
    const progVS = esCarga ? 0 : clamp((vsIni - vsAct) / Math.max(1, vsIni * 0.56), 0, 1);
    const maxCapas = Array.isArray(fObj.capas_temp_c) ? fObj.capas_temp_c : [tempNucleo, tempNucleo, tempNucleo, tempNucleo, tempNucleo, tempNucleo];
    const humCapas = Array.isArray(fObj.capas_humedad_pct) ? fObj.capas_humedad_pct : [humNucleo, humNucleo, humNucleo, humNucleo, humNucleo, humNucleo];

    let accPeso = 0;
    const pesosLayers = layers.map((ly) => {
      const factorClase = ly.estilo.claseDeg === "rapida" ? 1.38 : ly.estilo.claseDeg === "lenta" ? 0.62 : 1.0;
      const degCapa = clamp(progVS * factorClase, 0, 0.96);
      const encogCapa = 1 - degCapa * (1 - volPct / 100) * 1.15;
      const peso = Math.max(0.03, ly.frac * clamp(encogCapa, 0.36, 1.05));
      accPeso += peso;
      return { degCapa, peso };
    });

    const alturaTotalDia = hBaseInicial * (esCarga ? 1 : clamp(volPct / 100, 0.36, 1.0));
    let hAcum = 0;
    const geometriaCapas = [];
    for (let i = 0; i < layers.length; i++) {
      const ly = layers[i];
      const normEsp = (pesosLayers[i].peso / Math.max(0.01, accPeso)) * alturaTotalDia;
      let yFracFill = 1;
      if (esCarga) {
        if (fillMode === "todos") yFracFill = clamp((fillFrac - i * 0.05) / 0.8, 0, 1);
        else yFracFill = clamp((fillFrac - ly.f0) / Math.max(0.05, ly.f1 - ly.f0), 0, 1);
      }
      const espVis = normEsp * yFracFill;
      geometriaCapas.push({ ...ly, idx: i, degCapa: pesosLayers[i].degCapa, y0: hAcum, y1: hAcum + espVis, yFracFill });
      hAcum += espVis;
    }

    const hPilaActual = Math.max(0.04, hAcum);
    const ovIntegral = o.overlaysIntegral || { termica: true, oxigeno: true, humedad: false, quimica: true, micro: false };
    const opTerm = clamp(Number(o.opacidadTermica ?? 0.58), 0.15, 0.95);

    const statePacked = {
      esCarga, fillFrac, modo, ovIntegral, opTerm, tempNucleo, tempAmb, humNucleo, o2Nucleo,
      volPct, boxHx, boxHz, boxH, mhx, mhz, cutaway: Boolean(cam?.cutaway),
      hBaseInicial, hPilaActual, geometriaCapas, maxCapas, humCapas, progVS,
      fObj, diaFloat, zonaMicro: o.zonaMicro, capaSeleccionada: o.capaSeleccionada, maxCapasLen: maxCapas.length,
    };

    registrarHitboxes3D(camMat, geometriaCapas, hPilaActual, maxCapas.length, boxHx, boxHz, Boolean(cam?.cutaway));

    const glSt = obtenerEstadoGL(canvas);
    if (!glSt) {
      renderFallback2D(canvas, W, H, camMat, statePacked);
      if (hudCtx) hudCtx.clearRect(0, 0, W, H);
      return;
    }

    const gl = glSt.gl;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.945, 0.942, 0.910, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    construirEscenaGL(glSt, {
      ...statePacked,
      diaBucket: esCarga ? Math.round(fillFrac * 35) : Math.round(progVS * 36),
    });

    // Preparar arreglo de hasta 6 capas para blending fragmentario
    const lTop = [1, 1, 1, 1, 1, 1], lMat = [1, 1, 1, 1, 1, 1], lDeg = [progVS, progVS, progVS, progVS, progVS, progVS];
    const usedLayers = geometriaCapas.slice(0, 6);
    for (let i = 0; i < usedLayers.length; i++) {
      lTop[i] = clamp(usedLayers[i].y1 / hPilaActual, 0.02, 1.0);
      lMat[i] = usedLayers[i].estilo.matId;
      lDeg[i] = usedLayers[i].degCapa;
    }
    const hiliteIdx = o.resaltarActivo && o.resaltarClave ? usedLayers.findIndex((g) => g.clave === o.resaltarClave) : -1;
    const hiliteStyle = o.resaltarActivo && o.resaltarClave ? inferirEstilo(o.resaltarClave, materialesPorClave[o.resaltarClave]) : null;
    const tArr = new Float32Array(6);
    const hArr = new Float32Array(6);
    for (let i = 0; i < 6; i++) {
      tArr[i] = Number(maxCapas[Math.min(i, maxCapas.length - 1)] ?? tempNucleo);
      hArr[i] = Number(humCapas[Math.min(i, humCapas.length - 1)] ?? humNucleo);
    }

    // Dibujo pasado 1: Mesa + bandeja + residuos PBR + fragmentos 3D opacos
    const L = glSt.locsOp;
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(glSt.progOpaque);
    gl.uniformMatrix4fv(L.uMVP, false, camMat.mvp);
    gl.uniform3fv(L.uEye, new Float32Array(camMat.eye));
    gl.uniform1f(L.uProgVS, progVS);
    gl.uniform1f(L.uHumGlob, humNucleo);
    gl.uniform1f(L.uBoxHx, boxHx);
    gl.uniform1f(L.uBoxHz, boxHz);
    gl.uniform1f(L.uHMax, hPilaActual);
    gl.uniform1f(L.uNumLayers, usedLayers.length);
    gl.uniform1f(L.uLayerTop0, lTop[0]);
    gl.uniform1f(L.uLayerTop1, lTop[1]);
    gl.uniform1f(L.uLayerTop2, lTop[2]);
    gl.uniform1f(L.uLayerTop3, lTop[3]);
    gl.uniform1f(L.uLayerTop4, lTop[4]);
    gl.uniform1f(L.uLayerTop5, lTop[5]);
    gl.uniform1f(L.uLayerMat0, lMat[0]);
    gl.uniform1f(L.uLayerMat1, lMat[1]);
    gl.uniform1f(L.uLayerMat2, lMat[2]);
    gl.uniform1f(L.uLayerMat3, lMat[3]);
    gl.uniform1f(L.uLayerMat4, lMat[4]);
    gl.uniform1f(L.uLayerMat5, lMat[5]);
    gl.uniform1f(L.uLayerDeg0, lDeg[0]);
    gl.uniform1f(L.uLayerDeg1, lDeg[1]);
    gl.uniform1f(L.uLayerDeg2, lDeg[2]);
    gl.uniform1f(L.uLayerDeg3, lDeg[3]);
    gl.uniform1f(L.uLayerDeg4, lDeg[4]);
    gl.uniform1f(L.uLayerDeg5, lDeg[5]);
    gl.uniform1f(L.uHiliteMat, hiliteStyle ? hiliteStyle.matId : -1.0);
    gl.uniform1f(L.uHiliteLayer, hiliteIdx >= 0 ? hiliteIdx : -1.0);
    gl.uniform1f(L.uHiliteAct, hiliteStyle ? 1.0 : 0.0);
    gl.uniform1f(L.uOvTermica, modo === "integral" && ovIntegral.termica ? opTerm : 0.0);
    gl.uniform1f(L.uOvHumedad, modo === "integral" && ovIntegral.humedad && !ovIntegral.termica ? 0.56 : 0.0);
    gl.uniform1fv(L.uCapasTemp, tArr);
    gl.uniform1fv(L.uCapasHum, hArr);

    gl.bindBuffer(gl.ARRAY_BUFFER, glSt.vboOpaque);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, glSt.iboOpaque);
    const STRIDE_OP = 13 * 4;
    gl.enableVertexAttribArray(L.aPos);
    gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, STRIDE_OP, 0);
    gl.enableVertexAttribArray(L.aNorm);
    gl.vertexAttribPointer(L.aNorm, 3, gl.FLOAT, false, STRIDE_OP, 12);
    gl.enableVertexAttribArray(L.aCol);
    gl.vertexAttribPointer(L.aCol, 3, gl.FLOAT, false, STRIDE_OP, 24);
    gl.enableVertexAttribArray(L.aMeta);
    gl.vertexAttribPointer(L.aMeta, 4, gl.FLOAT, false, STRIDE_OP, 36);
    gl.drawElements(gl.TRIANGLES, glSt.iboCount, gl.UNSIGNED_SHORT, 0);
    if (L.aPos >= 0) gl.disableVertexAttribArray(L.aPos);
    if (L.aNorm >= 0) gl.disableVertexAttribArray(L.aNorm);
    if (L.aCol >= 0) gl.disableVertexAttribArray(L.aCol);
    if (L.aMeta >= 0) gl.disableVertexAttribArray(L.aMeta);

    // Dibujo pasado 2: Caras de vidrio translúcido con Fresnel y condensación interna
    const G = glSt.locsGl;
    const cond = clamp((humNucleo - 52) / 28, 0, 1) * clamp((tempNucleo - tempAmb - 2) / 22, 0.15, 1.0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(glSt.progGlass);
    gl.uniformMatrix4fv(G.uMVP, false, camMat.mvp);
    gl.uniform3fv(G.uEye, new Float32Array(camMat.eye));
    gl.uniform1f(G.uCondensacion, esCarga ? 0.0 : cond);

    const drawGlassSorted = () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, glSt.vboGlass);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, glSt.iboGlass);
      const SG = 8 * 4;
      gl.enableVertexAttribArray(G.aPos);
      gl.vertexAttribPointer(G.aPos, 3, gl.FLOAT, false, SG, 0);
      gl.enableVertexAttribArray(G.aNorm);
      gl.vertexAttribPointer(G.aNorm, 3, gl.FLOAT, false, SG, 12);
      gl.enableVertexAttribArray(G.aUv);
      gl.vertexAttribPointer(G.aUv, 2, gl.FLOAT, false, SG, 24);

      const ex = camMat.eye[0], ez = camMat.eye[2];
      const orden = glSt.glassNormals
        .map((n, idx) => ({ idx, dot: n[0] * ex + n[2] * ez }))
        .sort((a, b) => a.dot - b.dot);
      for (let i = 0; i < orden.length; i++) {
        gl.uniform1f(G.uEsFrontal, i >= 2 ? 1.0 : 0.0);
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, orden[i].idx * 6 * 2);
      }
      if (G.aPos >= 0) gl.disableVertexAttribArray(G.aPos);
      if (G.aNorm >= 0) gl.disableVertexAttribArray(G.aNorm);
      if (G.aUv >= 0) gl.disableVertexAttribArray(G.aUv);
    };
    drawGlassSorted();

    gl.depthMask(true);
    gl.disable(gl.BLEND);

    if (!layers.length) {
      if (hudCtx) {
        hudCtx.clearRect(0, 0, W, H);
        hudCtx.fillStyle = "#4d594a";
        hudCtx.font = "600 13px system-ui, sans-serif";
        hudCtx.textAlign = "center";
        hudCtx.fillText("Ajusta kg de materiales a la izquierda para proyectar la cámara 3D", W / 2, H * 0.44);
      }
      return;
    }
    dibujarHudSobreEscena(hudCtx, W, H, camMat, statePacked);
  }

  function puntoEnPoly(px, py, pts) {
    let dentro = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      const intersecta = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
      if (intersecta) dentro = !dentro;
    }
    return dentro;
  }

  function hitTest(px, py) {
    const hbs = ESTADO_INTERACTIVO.hitboxes;
    for (let i = hbs.length - 1; i >= 0; i--) {
      if (hbs[i].poly && puntoEnPoly(px, py, hbs[i].poly)) return hbs[i];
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

    const frames = Array.isArray(serie) ? serie : Array.isArray(serie?.frames) ? serie.frames : [];
    if (frames.length < 2) {
      ctx.fillStyle = "#626d5f";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Sin trayectoria activa", W / 2, H / 2);
      return;
    }

    const pad = { l: 38, r: 16, t: 16, b: 28 };
    const gw = W - pad.l - pad.r;
    const gh = H - pad.t - pad.b;
    const maxDia = Math.max(1, Number(frames[frames.length - 1].dia) || frames.length - 1);
    const toX = (d) => pad.l + (clamp(d, 0, maxDia) / maxDia) * gw;
    const toY = (v) => pad.t + gh - (clamp(v, 0, 85) / 85) * gh;

    canvas._minkaChartMeta = { padL: pad.l, gw, maxDia };

    const y65 = toY(65), y45 = toY(45);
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

    ctx.textAlign = "center";
    for (let i = 0; i <= 6; i++) {
      const dd = Math.round((maxDia * i) / 6);
      ctx.fillText(`d${dd}`, toX(dd), H - 8);
    }

    const trazar = (getter, color, dash, lw) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw || 2;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      frames.forEach((f, idx) => {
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

    // Leyenda compacta superior del gráfico
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.textAlign = "left";
    const items = [
      ["Temp (°C)", "#2d5a3c"],
      ["Hum (%)", "#3b7a8c"],
      ["O₂ (×3,5 %)", "#2b6c94"],
      ["Amb (°C)", "#8e8878"],
    ];
    let lx = pad.l + 6;
    for (const [lbl, col] of items) {
      ctx.fillStyle = col;
      ctx.fillRect(lx, 5, 10, 3);
      ctx.fillText(lbl, lx + 14, 10);
      lx += ctx.measureText(lbl).width + 24;
    }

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
    crearCamaraMatrices,
  };
})();
