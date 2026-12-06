"use strict";

/* Módulos científicos y educativos para BIO TWIN (Lab 3D).
 * Separa responsabilidades sin duplicar cálculos del motor KMSWC:
 * - SimulationStateAdapter: adapta estado del instante temporal exacto (sin desincronización)
 * - ScientificEventEngine: deduce procesos activos, limitantes y clasificación de evidencia
 * - MaterialInspector: propiedades Cornell/MMAyA y grupos bioquímicos por material
 * - MolecularViewer: render educativo SVG de estructuras reales (O2, CO2, H2O, NH3, NH4+, NO2-, NO3-)
 * - MicrobialViewer: observación microscópica conceptual (escala µm) según fase térmica y zona
 */

window.MinkaLabCiencia = (() => {
  const fmt = (n, d = 1) =>
    n == null || !Number.isFinite(Number(n))
      ? "—"
      : Number(n).toLocaleString("es-BO", { maximumFractionDigits: d, minimumFractionDigits: d });

  const el = (tag, attrs = {}, ...hijos) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") e.className = v;
      else if (k === "style") e.style.cssText = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const h of hijos.flat()) {
      if (h != null) e.append(h instanceof Node ? h : document.createTextNode(String(h)));
    }
    return e;
  };

  const EVIDENCIA = {
    CALCULADO: { id: "calculado", etiqueta: "Calculado", desc: "Resultado directo del balance físico KMSWC / Mezcla." },
    ESTIMADO: { id: "estimado", etiqueta: "Estimado", desc: "Derivado con parámetros bibliográficos (Cornell/MMAyA/Rosa) y región." },
    CONCEPTUAL: { id: "conceptual", etiqueta: "Conceptual", desc: "Esquema científico cualitativo sin cuantificación estequiométrica ni conteo microbiológico." },
    NO_DISPONIBLE: { id: "no_disponible", etiqueta: "No disponible", desc: "Sin ecuación ni datos experimentales suficientes en el modelo actual." },
  };

  const badgeEvidencia = (tipo) => {
    const info = EVIDENCIA[tipo] || EVIDENCIA.CONCEPTUAL;
    return el("span", { class: `ev-badge ev-${info.id}`, title: info.desc }, info.etiqueta);
  };

  const MODOS_VISUALES = [
    { id: "realista", nombre: "Vista realista", hint: "Acumulación orgánica real por capas e ingredientes." },
    { id: "fisico", nombre: "Procesos físicos", hint: "Contracción de volumen, estructura, movimiento del agua y poros." },
    { id: "quimico", nombre: "Procesos químicos", hint: "Degradación aeróbica, carbono, ciclo de nitrógeno y moléculas." },
    { id: "microbiologico", nombre: "Actividad microbiológica", hint: "Observación microscópica conceptual por fase y zona." },
    { id: "temperatura", nombre: "Temperatura", hint: "Mapa térmico interpolado de las 6 capas (°C)." },
    { id: "humedad", nombre: "Humedad", hint: "Humedad por capa, evaporación y riesgo de saturación." },
    { id: "oxigenacion", nombre: "Oxigenación", hint: "Ingreso de aire, O₂ por capa y riesgo hipóxico." },
    { id: "integral", nombre: "Vista integral", hint: "Combina vista orgánica con capas científicas activables." },
  ];

  // Etiquetas legibles de grupos de compuestos bioquímicos (cualitativo, Cornell/MMAyA)
  const ETIQUETAS_COMPUESTOS = {
    azucares_simples: "Azúcares simples (asimilación rápida)",
    carbohidratos: "Carbohidratos solubles",
    pectinas: "Pectinas y ácidos orgánicos suaves",
    proteinas: "Proteínas y aminoácidos (aporte de N)",
    compuestos_nitrogenados: "Compuestos nitrogenados amonificables",
    lipidos_menores: "Lípidos vegetales en baja fracción",
    celulosa_blanda: "Celulosa vegetal blanda",
    celulosa: "Celulosa estructural",
    hemicelulosa: "Hemicelulosa",
    lignina_moderada: "Lignina moderada y cutículas",
    lignina: "Lignina resistente (degradación lenta)",
    silice: "Sílice biogénica (cascarilla de arroz)",
    agua_libre: "Agua libre intracelular",
    agua_celular: "Agua en tejidos vegetales",
    fibra: "Fibra vegetal residual",
    minerales_arcilla: "Fracción mineral inerte",
    humus_residual: "Humus e inóculo nativo",
  };

  function inferirPerfilMaterial(clave, matPorClave, persMap) {
    const base = matPorClave?.[clave];
    if (base?.perfil_quimico) {
      return { ...base, ...base.perfil_quimico };
    }
    const cust = persMap?.[clave];
    const nom = String(cust?.nombre || clave || "").toLowerCase();
    const hum = Number(cust?.humedad_pct ?? 55);
    const cn = Number(cust?.cn ?? 25);
    let compuestos = ["carbohidratos", "celulosa_blanda", "agua_libre"];
    let clase = "tejidos_blandos_rapido";
    let funcion = "Aporte orgánico local dentro de la mezcla.";
    let nota = "Material personalizado; el ritmo individual es aproximación visual de la degradación global.";

    if (/naranja|citric|limon|fruta|mango|banano|platano|manzana/.test(nom)) {
      compuestos = ["azucares_simples", "carbohidratos", "pectinas", "agua_libre"];
      clase = "azucares_y_pectinas_rapido";
      funcion = "Residuo frutal húmedo de arranque rápido; equilibrar con seco por acidez cítrica.";
    } else if (/cafe|borra|cacao/.test(nom)) {
      compuestos = ["celulosa", "hemicelulosa", "proteinas", "lignina_moderada"];
      clase = "celulosa_intermedia";
      funcion = "Sustrato granuloso rico en N moderado y compuestos fenólicos/lignina moderada.";
    } else if (/aserrin|viruta|madera|poda|cascar/.test(nom) || cn > 45 || hum < 35) {
      compuestos = ["celulosa", "hemicelulosa", "lignina"];
      clase = "lignocelulosa_lenta";
      funcion = "Estructurante carbonado que aporta porosidad y carbono de degradación más lenta.";
    } else if (cn < 20) {
      compuestos = ["proteinas", "azucares_simples", "agua_celular"];
      clase = "facil_degradacion_rico_n";
      funcion = "Fuente rica en nitrógeno mineralizable.";
    }
    return {
      clave,
      nombre: cust?.nombre || base?.nombre || clave,
      n_pct: cust?.n_pct ?? base?.n_pct,
      cn: cust?.cn ?? base?.cn,
      humedad_pct: cust?.humedad_pct ?? base?.humedad_pct,
      fuente: cust?.origen || base?.fuente || "Cornell Tabla A.1",
      funcion,
      compuestos_dominantes: compuestos,
      clase_degradacion_conceptual: clase,
      nota,
    };
  }

  /* ---- 1. SimulationStateAdapter ---- */
  function adaptarEstadoInstantaneo(sim, serie, diaFloat, mixKg) {
    if (!serie || !serie.frames?.length) return null;
    const maxIdx = serie.frames.length - 1;
    const raw = Math.max(-10, Math.min(maxIdx, Number(diaFloat) || 0));
    const idx = Math.max(0, Math.min(maxIdx, Math.round(raw)));
    const f = serie.frames[idx];
    const pIni = sim?.parametros_iniciales || {};
    const ult = serie.frames[maxIdx];
    const totalKgMix = Object.values(mixKg || {}).reduce((s, v) => s + (Number(v) || 0), 0);
    return {
      esCarga: raw < 0,
      fillFrac: raw < 0 ? Math.max(0, (raw + 10) / 10) : 1,
      dia: f.dia,
      maxDia: maxIdx,
      frame: f,
      frameFinal: ult,
      paramIni: pIni,
      estimacionDur: sim?.estimacion_duracion || {},
      resultadoFinal: sim?.resultado_final || {},
      totalKgMix,
      alturaInicialCm: Math.round((serie.frames[0]?.altura_m || 1.0) * 100),
      alturaActualCm: Math.round((f.altura_m || 0.8) * 100),
      reduccionVolPct: Math.max(0, 100 - (f.volumen_relativo_pct ?? 100)),
      factores: f.factores_cineticos || {},
    };
  }

  /* ---- 2. ScientificEventEngine ---- */
  function analizarEventosInstante(estadoInst) {
    if (!estadoInst) return null;
    const { frame: f, paramIni, factores, esCarga, maxDia } = estadoInst;
    if (esCarga) {
      return {
        tituloFase: "Armado de la mezcla dentro de la caja",
        evidenciaFase: "CALCULADO",
        activos: ["Estratificación de estructurantes secos en la base", "Aporte de humedad y nutrientes en capas superiores"],
        queCambia: "Se acomoda el inventario por capas según orden de mezclado para asegurar porosidad inicial.",
        porQue: "Colocar material fibroso/seco abajo evita compactación e ingreso deficiente de O₂ desde el fondo.",
        factoresFreno: [],
        rutasQuimicas: { aerobica: false, amonificacion: false, volatilizacionNh3: false, nitrificacion: false, hipoxia: false },
      };
    }

    const T = Number(f.temp_c ?? 20);
    const H = Number(f.humedad_pct ?? 55);
    const O2 = Number(f.oxigeno_pct ?? 18);
    const cn = Number(paramIni.cn_inicial ?? 25);
    const tasa = Number(f.tasa_degradacion_kg_dia ?? 0);
    const prog = Number(f.progreso_compost_pct ?? 0);

    const nombresFase = {
      mesofila: "Fase mesófila inicial",
      termofila: "Fase termófila activa (≥45 °C)",
      enfriamiento: "Fase de enfriamiento",
      maduracion: "Fase de maduración",
      detenida_fria: "Actividad detenida / pila fría o seca",
      hipoxica_anaerobica: "Condición hipóxica / riesgo anaeróbico",
    };

    const activos = [];
    if (tasa > 0.5 && O2 >= 8) activos.push(`Degradación aeróbica de materia orgánica (${fmt(tasa, 1)} kg VS/día calculados)`);
    if (O2 < 10 || H > 68) activos.push("Restricción difusiva de O₂ en poros saturados");
    else if (tasa > 0.3) activos.push("Consumo metabólico de O₂ y respiración aeróbica");
    if (T > Number(f.temp_ambiente_c ?? 20) + 2) activos.push("Generación neta de calor biológico sobre temperatura ambiente");
    if (Number(f.agua_evaporada_acum_kg ?? 0) > 1) activos.push(`Evaporación de agua superficial (${fmt(f.agua_evaporada_acum_kg, 0)} kg acumulados)`);
    if (prog > 5) activos.push("Transformación conceptual del carbono orgánico hacia biomasa, CO₂ y humus estable");

    const frenos = [];
    if (H < 40) frenos.push(`Humedad baja (${fmt(H, 1)} %): f_humedad = ${fmt(factores.f_humedad, 2)} restringe difusión microbiana.`);
    if (H > 64) frenos.push(`Exceso de humedad (${fmt(H, 1)} %): factor de porosidad reducido a ${fmt(factores.factor_porosidad, 2)}.`);
    if (O2 < 10) frenos.push(`Oxígeno bajo (${fmt(O2, 1)} %): f_oxígeno = ${fmt(factores.f_oxigeno, 2)} frena oxidación aeróbica.`);
    if (T > 65) frenos.push(`Temperatura muy alta (${fmt(T, 1)} °C): inhibición térmica de biomasa activa.`);
    if (T < 30 && f.dia >= 2 && f.dia < 25 && H >= 40) frenos.push(`Temperatura fría (${fmt(T, 1)} °C): cinética lenta respecto a núcleo ≥45 °C.`);
    if (cn > 32) frenos.push(`C/N inicial alto (${fmt(cn, 1)}): déficit relativo de nitrógeno (f_CN = ${fmt(factores.f_cn, 2)}).`);
    if (cn < 18) frenos.push(`C/N inicial bajo (${fmt(cn, 1)}): exceso de N eleva riesgo de volatilización de NH₃.`);

    let queCambia = "Estabilidad térmica relativa con menor tasa de cambio.";
    let porQue = "Los balances diarios de agua, energía y sólidos volátiles convergen cerca del equilibrio ambiental.";
    if (f.fase === "termofila") {
      queCambia = `El calor metabólico elevó el núcleo a ${fmt(T, 1)} °C mientras el volumen cayó ${fmt(estadoInst.reduccionVolPct, 1)} %.`;
      porQue = "La oxidación rápida de compuestos biodegradables supera temporalmente las pérdidas conductivas y evaporativas.";
    } else if (f.fase === "mesofila") {
      queCambia = "Tejidos blandos comienzan a ablandarse y arranca el ascenso térmico.";
      porQue = `Humedad ${fmt(H, 1)} % y O₂ ${fmt(O2, 1)} % permiten la reactivación biológica desde la temperatura inicial.`;
    } else if (f.fase === "enfriamiento" || f.fase === "maduracion") {
      queCambia = "Disminuye la temperatura térmica y predominan restos lignocelulósicos y humus oscuro.";
      porQue = "Ya se degradó la fracción más lábil de sólidos volátiles; cae la demanda de O₂ y la liberación de calor.";
    } else if (f.fase === "hipoxica_anaerobica") {
      queCambia = `Humedad alta (${fmt(H, 1)} %) y O₂ bajo (${fmt(O2, 1)} %) bloquean el calentamiento sano.`;
      porQue = "El agua desplazó al aire en los poros reduciendo factor_porosidad y aireación efectiva.";
    } else if (f.fase === "detenida_fria") {
      queCambia = `La temperatura (${fmt(T, 1)} °C) permanece fría y los trozos secos apenas pierden volumen.`;
      porQue = "Sin agua suficiente o con baja temperatura ambiental/bajo N, f_humedad o f_temperatura frenan el metabolismo.";
    }

    const rutasQuimicas = {
      aerobica: O2 >= 8 && tasa > 0.2,
      amonificacion: tasa > 0.2 && O2 >= 8,
      volatilizacionNh3: (cn < 20 || (T >= 52 && cn < 24)) && O2 >= 6,
      nitrificacion: T < 40 && O2 >= 14 && (f.fase === "enfriamiento" || f.fase === "maduracion" || prog >= 55),
      hipoxia: O2 < 8 || H > 68,
    };

    return {
      tituloFase: `Día ${f.dia}/${maxDia} — ${nombresFase[f.fase] || f.fase}`,
      evidenciaFase: "CALCULADO",
      activos,
      queCambia,
      porQue,
      factoresFreno: frenos,
      rutasQuimicas,
    };
  }

  /* ---- 3. MolecularViewer (estructuras geométricas correctas CPK) ---- */
  const MOLECULAS = [
    {
      formula: "O₂",
      nombre: "Oxígeno molecular",
      rol: "Aceptor terminal de electrones en respiración aeróbica; entra por aireación.",
      rutaKey: "aerobica",
      atoms: [{ e: "O", x: 30, y: 34, c: "#d93829" }, { e: "O", x: 70, y: 34, c: "#d93829" }],
      bonds: [[0, 1, 2]],
    },
    {
      formula: "CO₂",
      nombre: "Dióxido de carbono",
      rol: "Producto respiratorio gaseoso liberado al oxidar parte del carbono orgánico.",
      rutaKey: "aerobica",
      atoms: [
        { e: "O", x: 20, y: 34, c: "#d93829" },
        { e: "C", x: 50, y: 34, c: "#3a4240" },
        { e: "O", x: 80, y: 34, c: "#d93829" },
      ],
      bonds: [[0, 1, 2], [1, 2, 2]],
    },
    {
      formula: "H₂O",
      nombre: "Agua (geometría angular ~104,5°)",
      rol: "Solvente celular, producto metabólico y vapor liberado por calor.",
      rutaKey: "aerobica",
      atoms: [
        { e: "O", x: 50, y: 24, c: "#d93829" },
        { e: "H", x: 27, y: 46, c: "#e6ebe8" },
        { e: "H", x: 73, y: 46, c: "#e6ebe8" },
      ],
      bonds: [[0, 1, 1], [0, 2, 1]],
    },
    {
      formula: "NH₄⁺",
      nombre: "Ion amonio (amonificación)",
      rol: "Forma nitrogenada mineralizada desde proteínas; retenida mejor si C/N es balanceado.",
      rutaKey: "amonificacion",
      atoms: [
        { e: "N", x: 50, y: 34, c: "#2b6cb0" },
        { e: "H", x: 50, y: 12, c: "#e6ebe8" },
        { e: "H", x: 28, y: 45, c: "#e6ebe8" },
        { e: "H", x: 72, y: 45, c: "#e6ebe8" },
        { e: "H", x: 50, y: 55, c: "#e6ebe8" },
      ],
      bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]],
    },
    {
      formula: "NH₃",
      nombre: "Amoníaco gaseoso (volatilización)",
      rol: "Pérdida posible de nitrógeno en gas si C/N < 20 o calor excesivo.",
      rutaKey: "volatilizacionNh3",
      atoms: [
        { e: "N", x: 50, y: 24, c: "#2b6cb0" },
        { e: "H", x: 26, y: 48, c: "#e6ebe8" },
        { e: "H", x: 50, y: 52, c: "#e6ebe8" },
        { e: "H", x: 74, y: 48, c: "#e6ebe8" },
      ],
      bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]],
    },
    {
      formula: "NO₂⁻",
      nombre: "Ion nitrito (paso 1 nitrificación)",
      rol: "Intermediario conceptual en oxidación biológica tras enfriarse la pila (<40 °C).",
      rutaKey: "nitrificacion",
      atoms: [
        { e: "N", x: 50, y: 24, c: "#2b6cb0" },
        { e: "O", x: 24, y: 46, c: "#d93829" },
        { e: "O", x: 76, y: 46, c: "#d93829" },
      ],
      bonds: [[0, 1, 2], [0, 2, 1]],
    },
    {
      formula: "NO₃⁻",
      nombre: "Ion nitrato (nitrificación final)",
      rol: "Forma nitrogenada estable asociada a compost bien oxigenado y en maduración.",
      rutaKey: "nitrificacion",
      atoms: [
        { e: "N", x: 50, y: 34, c: "#2b6cb0" },
        { e: "O", x: 50, y: 12, c: "#d93829" },
        { e: "O", x: 27, y: 48, c: "#d93829" },
        { e: "O", x: 73, y: 48, c: "#d93829" },
      ],
      bonds: [[0, 1, 2], [0, 2, 1], [0, 3, 1]],
    },
  ];

  function svgMolecula(mol, activa) {
    const NS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 100 66");
    s.setAttribute("class", "mol-svg");
    s.setAttribute("aria-label", `Estructura molecular conceptual de ${mol.formula}`);
    mol.bonds.forEach(([i, j, ord]) => {
      const a = mol.atoms[i];
      const b = mol.atoms[j];
      const drawLine = (dx, dy) => {
        const l = document.createElementNS(NS, "line");
        l.setAttribute("x1", String(a.x + dx));
        l.setAttribute("y1", String(a.y + dy));
        l.setAttribute("x2", String(b.x + dx));
        l.setAttribute("y2", String(b.y + dy));
        l.setAttribute("stroke", activa ? "#3c4a42" : "#9aa59e");
        l.setAttribute("stroke-width", "2.4");
        s.append(l);
      };
      if (ord === 2) {
        drawLine(0, -2.2);
        drawLine(0, 2.2);
      } else {
        drawLine(0, 0);
      }
    });
    mol.atoms.forEach((a) => {
      const rad = a.e === "H" ? 7.5 : 11.5;
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", String(a.x));
      c.setAttribute("cy", String(a.y));
      c.setAttribute("r", String(rad));
      c.setAttribute("fill", a.c);
      c.setAttribute("stroke", "#243028");
      c.setAttribute("stroke-width", "1.2");
      s.append(c);
      const t = document.createElementNS(NS, "text");
      t.setAttribute("x", String(a.x));
      t.setAttribute("y", String(a.y + 3.5));
      t.setAttribute("text-anchor", "middle");
      t.setAttribute("font-size", a.e === "H" ? "8" : "9.5");
      t.setAttribute("font-weight", "700");
      t.setAttribute("fill", a.e === "H" ? "#1f2a24" : "#fff");
      t.textContent = a.e;
      s.append(t);
    });
    return s;
  }

  function renderVistaMolecular(rutas) {
    return el(
      "div",
      { class: "lab-subpanel" },
      el(
        "div",
        { class: "tarjeta-cab", style: "margin-bottom:.4rem" },
        el("strong", {}, "Vista molecular educativa (geometrías CPK: C gris · O rojo · N azul · H blanco)"),
        badgeEvidencia("CONCEPTUAL")
      ),
      el(
        "p",
        { class: "ayuda", style: "margin:0 0 .5rem" },
        "Esquema cualitativo de transformación: el motor calcula masa/energía, O₂, humedad y C/N globales; no calcula concentraciones en ppm ni estequiometría de especies N."
      ),
      el(
        "div",
        { class: "mol-grid" },
        ...MOLECULAS.map((mol) => {
          const activa = Boolean(rutas?.[mol.rutaKey]);
          return el(
            "article",
            { class: `mol-card ${activa ? "activa" : "inactiva"}` },
            svgMolecula(mol, activa),
            el(
              "div",
              { class: "mol-info" },
              el("div", { class: "mol-tit" }, el("b", {}, mol.formula), " ", el("span", {}, mol.nombre)),
              el("span", { class: "mol-estado" }, activa ? "Ruta compatible hoy" : "Ruta atenuada / inactiva hoy"),
              el("p", { style: "margin:.15rem 0 0" }, mol.rol)
            )
          );
        })
      )
    );
  }

  /* ---- 4. MicrobialViewer (observación microscópica conceptual) ---- */
  function dibujarCanvasMicroscopio(canvas, frame, zonaNombre) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || 320));
    const h = 185;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Campo óptico circular iluminado en fondo oscuro
    ctx.fillStyle = "#16211a";
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, rad = Math.min(w, h) * 0.44;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();

    const fase = frame?.fase || "mesofila";
    const T = Number(frame?.temp_c ?? 25);
    const O2 = Number(frame?.oxigeno_pct ?? 18);
    const rg = ctx.createRadialGradient(cx, cy, 8, cx, cy, rad);
    rg.addColorStop(0, fase === "termofila" ? "#f5ead6" : "#edf5ed");
    rg.addColorStop(1, fase === "hipoxica_anaerobica" ? "#c2c7bd" : "#cfe0d2");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);

    // Fibra vegetal de sustrato ampliada (células/tejido degradado)
    const rand = (s) => {
      const x = Math.sin(s * 91.7 + (frame?.dia || 0) * 0.7) * 43758.5;
      return x - Math.floor(x);
    };
    ctx.strokeStyle = "rgba(116, 82, 46, 0.35)";
    ctx.lineWidth = 7;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - rad, cy - 35 + i * 24);
      ctx.bezierCurveTo(cx - 25, cy - 18 + i * 16, cx + 25, cy + 12 + i * 14, cx + rad, cy - 28 + i * 22);
      ctx.stroke();
    }

    // Halos enzimáticos alrededor de tejidos colonizados
    if (fase !== "detenida_fria") {
      for (let i = 0; i < 5; i++) {
        const px = cx + (rand(i * 3 + 1) - 0.5) * rad * 1.1;
        const py = cy + (rand(i * 3 + 2) - 0.5) * rad * 1.1;
        ctx.fillStyle = T >= 45 ? "rgba(214, 124, 40, 0.16)" : "rgba(45, 106, 62, 0.15)";
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hifas fúngicas (filamentos septados ramificados, más abundantes en mesófila / enfriamiento / maduración)
    if (T < 54 && O2 >= 8) {
      ctx.strokeStyle = "#6b4f35";
      ctx.lineWidth = 1.6;
      const nHifas = fase === "enfriamiento" || fase === "maduracion" ? 9 : 4;
      for (let h0 = 0; h0 < nHifas; h0++) {
        const ax = cx + (rand(h0 * 11 + 1) - 0.5) * rad * 1.2;
        const ay = cy + (rand(h0 * 11 + 2) - 0.5) * rad * 1.2;
        const bx = ax + (rand(h0 * 11 + 3) - 0.5) * 48;
        const by = ay + (rand(h0 * 11 + 4) - 0.5) * 48;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo((ax + bx) * 0.5 + 8, (ay + by) * 0.5 - 6, bx, by);
        ctx.stroke();
      }
    }

    // Actinomicetos filamentosos finos (activos en transición termófila/enfriamiento sobre celulosa)
    if (T >= 36 && O2 >= 9) {
      ctx.strokeStyle = "rgba(210, 224, 214, 0.9)";
      ctx.lineWidth = 1.3;
      const nAct = T >= 45 ? 10 : 5;
      for (let a = 0; a < nAct; a++) {
        const ax = cx + (rand(a * 17 + 7) - 0.5) * rad * 1.1;
        const ay = cy + (rand(a * 17 + 8) - 0.5) * rad * 1.1;
        ctx.beginPath();
        for (let r = 0; r < 4; r++) {
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax + Math.cos(r * 1.5 + a) * 14, ay + Math.sin(r * 1.5 + a) * 14);
        }
        ctx.stroke();
      }
    }

    // Bacterias conceptuales (bacilos/cocos; menor densidad visual si fría/seca o hipóxica)
    const nBac = fase === "detenida_fria" ? 6 : fase === "termofila" ? 24 : 15;
    for (let b = 0; b < nBac; b++) {
      const bx = cx + (rand(b * 23 + 3) - 0.5) * rad * 1.35;
      const by = cy + (rand(b * 23 + 4) - 0.5) * rad * 1.35;
      const ang = rand(b * 23 + 5) * Math.PI;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang);
      ctx.fillStyle = T >= 45 ? "#c25922" : O2 < 8 ? "#5c6460" : "#2d6a3e";
      ctx.beginPath();
      ctx.roundRect(-4.5, -1.8, 9, 3.6, 1.8);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Borde de lente + escala conceptual µm
    ctx.strokeStyle = "#48594f";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#e6ece8";
    ctx.font = "600 10.5px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`Zona: ${zonaNombre}`, 10, 16);
    ctx.textAlign = "right";
    ctx.fillText("Lupa conceptual (µm) · no cuantifica UFC", w - 10, h - 10);
  }

  function renderVistaMicroscopica(estadoInst, zonaMicro) {
    const f = estadoInst.frame;
    const fase = f.fase || "mesofila";
    const textosFase = {
      mesofila: "Fase mesófila: bacterias mesófilas y hongos tempranos colonizan azúcares simples y tejidos tiernos mediante enzimas hidrolíticas.",
      termofila: "Fase termófila: predominan bacterias termotolerantes y actinomicetos sobre materia orgánica activa. La simulación estima tiempo térmico, no certifica ausencia real de patógenos.",
      enfriamiento: "Enfriamiento: recolonización fúngica y de actinomicetos degradando celulosa y hemicelulosa remanentes.",
      maduracion: "Maduración: actividad microbiana lenta y estabilización de fracciones húmicas. Requiere prueba de laboratorio para validar madurez o sanidad.",
      detenida_fria: "Actividad reducida: baja humedad o baja temperatura limitan el transporte de nutrientes y la actividad enzimática.",
      hipoxica_anaerobica: "Restricción de oxígeno: la falta de O₂ frena la respiración aeróbica eficiente y favorece fermentaciones indeseadas.",
    };

    const wrap = el(
      "div",
      { class: "lab-subpanel" },
      el(
        "div",
        { class: "tarjeta-cab", style: "margin-bottom:.45rem" },
        el("strong", {}, `Microscopio virtual conceptual — Zona: ${zonaMicro.label}`),
        badgeEvidencia("CONCEPTUAL")
      ),
      el(
        "div",
        { class: "micro-grid" },
        el("canvas", { id: "lab-micro-canvas", class: "micro-canvas" }),
        el(
          "div",
          { class: "micro-info" },
          el("p", { style: "margin:0 0 .4rem" }, textosFase[fase] || textosFase.mesofila),
          el(
            "ul",
            { class: "micro-leyenda" },
            el("li", {}, el("b", {}, "Bacterias (verde/ámbar): "), "Colonización superficial y consumo de nutrientes solubles."),
            el("li", {}, el("b", {}, "Hongos (filamentos marrones): "), "Penetración en tejidos vegetales y fibras de celulosa."),
            el("li", {}, el("b", {}, "Actinomicetos (redes claras): "), "Descomposición de polímeros resistentes en enfriamiento/transición.")
          ),
          el(
            "p",
            { class: "fuente", style: "margin:.35rem 0 0" },
            "Transición de escala: caja macro (cm–m) → observación microscópica conceptual (µm). No identifica especies, UFC ni eliminación real de patógenos."
          )
        )
      )
    );
    requestAnimationFrame(() => dibujarCanvasMicroscopio(wrap.querySelector("#lab-micro-canvas"), f, zonaMicro.label));
    return wrap;
  }

  /* ---- 5. Panel Contextual + Inspector + O2/H2O/Capas + Integración BIO DOCTOR ---- */
  function renderPanelCientifico({
    contenedor,
    estadoInst,
    modoVisual,
    verMolecular,
    onToggleMolecular,
    mixKg,
    matPorClave,
    persMap,
    materialInspecClave,
    onSelectMaterial,
    resaltarMaterial,
    onToggleResaltar,
    capaSel,
    onSelectCapa,
    zonaMicro,
    diagDoctor,
    onSimularDoctorFix,
  }) {
    if (!contenedor) return;
    if (!estadoInst) {
      contenedor.replaceChildren(el("p", { class: "ayuda", style: "margin:0" }, "Agrega materiales para inspeccionar las variables físicas y químicas."));
      return;
    }
    const ev = analizarEventosInstante(estadoInst);
    const f = estadoInst.frame;
    const pIni = estadoInst.paramIni;

    const barraEvidencias = el(
      "div",
      { class: "ev-leyenda-bar" },
      el("span", { style: "font-weight:600;font-size:.75rem;color:var(--suave)" }, "Niveles de evidencia: "),
      badgeEvidencia("CALCULADO"),
      el("span", { class: "ev-txt" }, "balance masa/energía/6 capas"),
      badgeEvidencia("ESTIMADO"),
      el("span", { class: "ev-txt" }, "volumen y duración"),
      badgeEvidencia("CONCEPTUAL"),
      el("span", { class: "ev-txt" }, "rutas químicas/moléculas/microscopio"),
      badgeEvidencia("NO_DISPONIBLE"),
      el("span", { class: "ev-txt" }, "CH₄/H₂S, ppm NH₄⁺/NO₃⁻, patógenos")
    );

    // Bloque BIO DOCTOR si viene una incidencia o si el modelo detectó alerta que coincide
    let doctorCard = null;
    if (diagDoctor) {
      doctorCard = el(
        "div",
        { class: "doctor-bridge-box" },
        el(
          "div",
          { class: "tarjeta-cab", style: "margin-bottom:.3rem" },
          el("strong", {}, `Incidencia BIO DOCTOR: ${diagDoctor.hipotesis}`),
          el("span", { class: "estado no" }, `MMAyA p. ${diagDoctor.pagina || "—"}`)
        ),
        el("p", { style: "margin:0 0 .35rem;font-size:.81rem" }, el("b", {}, "Acción recomendada: "), diagDoctor.accion),
        diagDoctor.correccion_mezcla?.requiere_ajuste_humedad
          ? el("p", { style: "margin:0 0 .35rem;font-size:.8rem" }, el("b", {}, "Cálculo BIO FORMULA: "), `agregar ${fmt(diagDoctor.correccion_mezcla.kg_agregar, 1)} kg de ${diagDoctor.correccion_mezcla.material_nombre} (humedad resultante estimada ${fmt(diagDoctor.correccion_mezcla.humedad_resultante_pct, 1)} %).`)
          : null,
        diagDoctor.intervencion_lab
          ? el(
              "div",
              { class: "acciones-fila" },
              el("button", { type: "button", class: "btn-accion-chica", onclick: onSimularDoctorFix }, `Simular intervención recomendada (Día ${diagDoctor.intervencion_lab.dia})`),
              el("span", { class: "ayuda-inline" }, "Confirmación del operador requerida; no altera ningún lote real.")
            )
          : null
      );
    }

    // Balance de Carbono / Nitrógeno / Agua / Capas según modo activo
    const cIni = pIni.carbono_inicial_kg;
    const nIni = pIni.nitrogeno_inicial_kg;
    const vsDeg = f.vs_degradado_acum_kg ?? 0;
    const aguaEvap = f.agua_evaporada_acum_kg ?? 0;
    const aguaRest = f.agua_kg ?? 0;

    let moduloDetalle = null;
    if (modoVisual === "quimico") {
      const rut = ev.rutasQuimicas;
      moduloDetalle = el(
        "div",
        { class: "lab-subpanel" },
        el(
          "div",
          { class: "tarjeta-cab", style: "margin-bottom:.45rem" },
          el("strong", {}, "Transformaciones químicas (C, N y reacción aeróbica general)"),
          el(
            "button",
            {
              type: "button",
              class: `combo-chip ${verMolecular ? "activa" : ""}`,
              onclick: onToggleMolecular,
            },
            verMolecular ? "Ocultar vista molecular" : "Abrir vista molecular"
          )
        ),
        el(
          "div",
          { class: "quim-grid" },
          el(
            "div",
            { class: "quim-card" },
            el("div", { class: "quim-cab" }, el("b", {}, "1. Degradación aeróbica general"), badgeEvidencia("CONCEPTUAL")),
            el("p", { style: "margin:.25rem 0" }, el("code", {}, "MO + O₂ → CO₂ + H₂O + calor + biomasa + MO residual")),
            el("small", {}, "Representación conceptual (no ecuación estequiométrica completa). No se inventan masas de CO₂ ni de biomasa nueva.")
          ),
          el(
            "div",
            { class: "quim-card" },
            el("div", { class: "quim-cab" }, el("b", {}, "2. Destinos del carbono (C)"), cIni != null ? badgeEvidencia("ESTIMADO") : badgeEvidencia("CONCEPTUAL")),
            el("p", { style: "margin:.25rem 0" }, `C inicial total en receta (Cornell): ${cIni != null ? `${fmt(cIni, 1)} kg` : "—"} · VS degradados acumulados: ${fmt(vsDeg, 1)} kg (calculado KMSWC).`),
            el("small", {}, "El C degradado se reparte conceptualmente entre CO₂ respirado y biomasa microbiana; el remanente queda como carbono orgánico residual/humus (no todo el C se convierte directo a CO₂).")
          ),
          el(
            "div",
            { class: "quim-card" },
            el("div", { class: "quim-cab" }, el("b", {}, "3. Ciclo del nitrógeno (N)"), badgeEvidencia("CONCEPTUAL")),
            el("p", { style: "margin:.25rem 0" }, `N inicial en receta: ${nIni != null ? `${fmt(nIni, 2)} kg` : "—"} · C/N inicial: ${fmt(pIni.cn_inicial, 1)}:1.`),
            el(
              "ul",
              { class: "micro-leyenda" },
              el("li", {}, el("b", {}, "Amonificación: "), "N orgánico → NH₄⁺ ", rut.amonificacion ? "(condiciones activas)" : "(lenta hoy)"),
              el("li", {}, el("b", {}, "Nitrificación: "), "NH₄⁺ → NO₂⁻ → NO₃⁻ ", rut.nitrificacion ? "(favorecida <40 °C aeróbica)" : "(inhibida sobre >40–45 °C o sin maduración)"),
              el("li", {}, el("b", {}, "Pérdida por NH₃: "), rut.volatilizacionNh3 ? "Riesgo presente (C/N bajo o calor termófilo)" : "Riesgo bajo con C/N actual")
            ),
            el("small", {}, "Concentraciones numéricas de NH₄⁺, NO₂⁻, NO₃⁻ o NH₃: no disponibles sin ensayo químico.")
          )
        ),
        verMolecular ? renderVistaMolecular(rut) : null
      );
    } else if (modoVisual === "microbiologico") {
      moduloDetalle = renderVistaMicroscopica(estadoInst, zonaMicro);
    } else if (modoVisual === "temperatura" || modoVisual === "humedad" || modoVisual === "oxigenacion") {
      const ts = f.capas_temp_c || [];
      const hs = f.capas_humedad_pct || [];
      const os = f.capas_o2_pct || [];
      moduloDetalle = el(
        "div",
        { class: "lab-subpanel" },
        el(
          "div",
          { class: "tarjeta-cab", style: "margin-bottom:.45rem" },
          el("strong", {}, "Perfil vertical por capas (Modelo KMSWC 6 capas — clic para inspeccionar capa)"),
          badgeEvidencia("CALCULADO")
        ),
        el(
          "div",
          { class: "capas-tabla-wrap" },
          ...[5, 4, 3, 2, 1, 0].map((idx) =>
            el(
              "button",
              {
                type: "button",
                class: `capa-fila-btn ${capaSel === idx ? "activa" : ""}`,
                onclick: () => onSelectCapa(idx),
              },
              el("span", {}, el("b", {}, `Capa ${idx + 1}`), idx === 5 ? " (tope)" : idx === 0 ? " (base)" : ""),
              el("span", {}, `T: ${fmt(ts[idx], 1)} °C`),
              el("span", {}, `Hum: ${fmt(hs[idx], 1)} %`),
              el("span", {}, `O₂: ${fmt(os[idx], 1)} %`)
            )
          )
        ),
        modoVisual === "humedad"
          ? el("p", { class: "ayuda", style: "margin:.45rem 0 0" }, `Humedad inicial: ${fmt(pIni.humedad_inicial_pct, 1)} % · Actual: ${fmt(f.humedad_pct, 1)} % · Agua restante: ${fmt(aguaRest, 0)} kg · Agua evaporada acum.: ${fmt(aguaEvap, 0)} kg. (No cuantifica volumen de lixiviado drenado).`)
          : modoVisual === "oxigenacion"
            ? el("p", { class: "ayuda", style: "margin:.45rem 0 0" }, `Aireación: ${pIni.aireacion} · Factor porosidad actual: ${fmt(estadoInst.factores.factor_porosidad, 2)} · O₂ promedio: ${fmt(f.oxigeno_pct, 1)} %. Flujo visual conceptual sobre datos de las 6 capas (no CFD; no modela concentraciones de CH₄/H₂S).`)
            : el("p", { class: "ayuda", style: "margin:.45rem 0 0" }, `Amb: ${fmt(f.temp_ambiente_c, 1)} °C · Núcleo promedio: ${fmt(f.temp_c, 1)} °C · Máxima histórica: ${fmt(estadoInst.resultadoFinal?.temp_maxima_c, 1)} °C. Gradiente interpolado entre las 6 capas del modelo.`)
      );
    } else if (modoVisual === "fisico") {
      moduloDetalle = el(
        "div",
        { class: "lab-subpanel" },
        el("div", { class: "tarjeta-cab", style: "margin-bottom:.35rem" }, el("strong", {}, "Variables físicas sincronizadas"), badgeEvidencia("ESTIMADO")),
        el(
          "div",
          { class: "quim-grid" },
          el("div", { class: "quim-card" }, el("b", {}, "Volumen vs Masa"), el("p", { style: "margin:.2rem 0" }, `Altura est.: ${estadoInst.alturaInicialCm} cm → ${estadoInst.alturaActualCm} cm (−${fmt(estadoInst.reduccionVolPct, 1)} % volumen) · Masa: ${fmt(pIni.total_kg, 0)} → ${fmt(f.masa_humeda_kg, 0)} kg.`), el("small", {}, "La reducción de volumen depende de asentamiento de fibra y degradación; no es equivalente 1:1 a la pérdida de masa.")),
          el("div", { class: "quim-card" }, el("b", {}, "Agua y porosidad"), el("p", { style: "margin:.2rem 0" }, `Agua inicial: ${fmt(pIni.agua_inicial_kg, 0)} kg · Restante: ${fmt(aguaRest, 0)} kg · Evaporada: ${fmt(aguaEvap, 0)} kg · Factor porosidad: ${fmt(estadoInst.factores.factor_porosidad, 2)}.`), el("small", {}, f.humedad_pct > 68 ? "Riesgo de saturación hídrica en base (sin cuantificación volumétrica de lixiviado)." : "Porosidad disponible para circulación gaseosa."))
        )
      );
    }

    // Inspector individual de materiales (Sección 12)
    const clavesActivas = Object.keys(mixKg || {}).filter((k) => Number(mixKg[k]) > 0);
    const claveInsp = (materialInspecClave && clavesActivas.includes(materialInspecClave)) ? materialInspecClave : clavesActivas[0];
    let inspectorCard = null;
    if (claveInsp) {
      const perf = inferirPerfilMaterial(claveInsp, matPorClave, persMap);
      const kgMat = Number(mixKg[claveInsp] || 0);
      const totM = Object.values(mixKg || {}).reduce((s, v) => s + (Number(v) || 0), 0) || 1;
      const pctReceta = (100 * kgMat) / totM;
      inspectorCard = el(
        "div",
        { class: "lab-subpanel inspector-card" },
        el(
          "div",
          { class: "tarjeta-cab", style: "margin-bottom:.4rem" },
          el("strong", {}, "Inspección individual de residuos (toca una capa en la caja o elige abajo)"),
          el("button", {
            type: "button",
            class: `combo-chip ${resaltarMaterial ? "activa" : ""}`,
            onclick: onToggleResaltar,
          }, resaltarMaterial ? "Quitar resaltado 3D" : "Resaltar en caja 3D")
        ),
        el(
          "div",
          { class: "lab-combos-fila", style: "margin-bottom:.45rem" },
          ...clavesActivas.map((c) => {
            const pf = inferirPerfilMaterial(c, matPorClave, persMap);
            return el(
              "button",
              {
                type: "button",
                class: `combo-chip ${c === claveInsp ? "activa" : ""}`,
                onclick: () => onSelectMaterial(c),
              },
              `${pf.nombre} (${fmt((100 * Number(mixKg[c])) / totM, 0)}%)`
            );
          })
        ),
        el(
          "div",
          { class: "insp-grid" },
          el("div", {}, el("b", {}, perf.nombre), ` · ${fmt(kgMat, 1)} kg (${fmt(pctReceta, 1)} % de mezcla) · Humedad inicial ${fmt(perf.humedad_pct, 0)} % · C/N ${fmt(perf.cn, 0)}`),
          el("div", {}, el("b", {}, "Función: "), perf.funcion),
          el("div", {}, el("b", {}, "Compuestos presentes: "), (perf.compuestos_dominantes || []).map((k) => ETIQUETAS_COMPUESTOS[k] || k).join(" · "), " ", badgeEvidencia("ESTIMADO")),
          el("div", {}, el("b", {}, "Estado visual estimado: "), `Avance global del lote ${fmt(f.progreso_compost_pct, 0)} % (${perf.clase_degradacion_conceptual === "lignocelulosa_lenta" ? "estructura fibrosa persistente por más tiempo" : "pérdida estructural rápida en fase activa"}). `, badgeEvidencia("CONCEPTUAL"), " Aproximación visual: KMSWC calcula sólidos volátiles totales de la mezcla, no tiempos separados por ingrediente."),
          el("div", { class: "fuente" }, `Fuente fisicoquímica: ${perf.fuente}`)
        )
      );
    }

    contenedor.replaceChildren(
      barraEvidencias,
      doctorCard,
      el(
        "div",
        { class: "cientifico-resumen" },
        el(
          "div",
          { class: "tarjeta-cab", style: "margin-bottom:.35rem" },
          el("strong", {}, ev.tituloFase),
          badgeEvidencia(ev.evidenciaFase)
        ),
        el("p", { style: "margin:0 0 .28rem;font-size:.83rem" }, el("b", {}, "Qué cambia: "), ev.queCambia),
        el("p", { style: "margin:0 0 .35rem;font-size:.83rem" }, el("b", {}, "Por qué: "), ev.porQue),
        ev.activos.length
          ? el("div", { class: "ev-chips" }, el("span", { style: "font-size:.76rem;font-weight:600;color:var(--suave)" }, "Procesos activos: "), ...ev.activos.map((a) => el("span", { class: "ev-pill" }, a)))
          : null,
        ev.factoresFreno.length
          ? el("ul", { class: "limitantes", style: "margin:.35rem 0 0" }, ...ev.factoresFreno.map((fr) => el("li", {}, fr)))
          : null
      ),
      moduloDetalle,
      inspectorCard
    );
  }

  return {
    MODOS_VISUALES,
    EVIDENCIA,
    inferirPerfilMaterial,
    adaptarEstadoInstantaneo,
    analizarEventosInstante,
    renderPanelCientifico,
    dibujarCanvasMicroscopio,
  };
})();
