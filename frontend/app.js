"use strict";

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
const fmt = (n, d = 0) =>
  n == null || !Number.isFinite(Number(n))
    ? "—"
    : Number(n).toLocaleString("es-BO", { maximumFractionDigits: d, minimumFractionDigits: d });
// Límite de un rango tal como se ingresó: 20 o 22,5 (sin redondear 22,5 a 23).
const fmtLim = (n) => fmt(n, Number.isInteger(Number(n)) ? 0 : 1);

function el(tag, attrs = {}, ...hijos) {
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
}

function avisar(mensaje, ok = false) {
  let caja = $("#avisos");
  if (!caja) document.body.append((caja = el("div", { id: "avisos" })));
  const aviso = el("div", { class: ok ? "aviso-ok" : "aviso-error" }, String(mensaje));
  caja.append(aviso);
  setTimeout(() => aviso.remove(), ok ? 4500 : 11000);
}
window.addEventListener("error", (e) => avisar(e.message));
window.addEventListener("unhandledrejection", (e) => avisar(e.reason?.message || e.reason));

async function api(ruta, opciones) {
  const r = await fetch(ruta, opciones);
  if (!r.ok) {
    let txt = "";
    try {
      const j = await r.json();
      // FastAPI devuelve un texto (HTTPException) o una lista de errores de validación (Pydantic).
      txt = Array.isArray(j.detail)
        ? j.detail.map((d) => String(d.msg || "").replace(/^Value error, /, "")).join(" ")
        : j.detail || JSON.stringify(j);
    } catch {
      txt = "";
    }
    const err = new Error((r.status >= 500 && r.status !== 503) || !txt ? `El servidor no pudo responder (${r.status}). Intenta de nuevo.` : txt);
    err.status = r.status;
    throw err;
  }
  return r.json();
}


const ESTADO = {
  materiales: [],
  matPorClave: {},
  nombresCustom: {},
  regionesData: null,
  planUsoActivoIdx: 0,
  recetaDemo: null,
  ultimaMezcla: null,
  ultimoUso: null,
  lab: {
    kg: {},
    personalizados: {},
    stockOriginal: [],
    comboActivaId: "opt",
    planActivoIdx: 0,
    etiquetaMezcla: "Minka Mezcla optimizada",
    editadaManual: false,
    regionDepartamento: "",
    regionNombre: "",
    regionEditadaManual: false,
    simStale: false,
    balance: null,
    modo: "simulacion",
    sim: null,
    refs: null,
    intervenciones: [],
    diaFloat: 0,
    playing: false,
    stopAtZero: false,
    fillMode: "capas",
    climaEditadoManual: false,
    speed: 10,
    lastTs: 0,
    cam: { yaw: -0.62, pitch: 0.44, zoom: 1.05, cutaway: false, pointers: new Map(), pinch: null },
    modoVisual: "realista",
    verMolecular: false,
    opacidadTermica: 0.58,
    overlaysIntegral: { termica: true, oxigeno: true, humedad: false, quimica: true, micro: false },
    capaSeleccionada: null,
    materialInspec: null,
    resaltarInspec: false,
    zonaMicro: { label: "Núcleo medio", fracY: 0.55 },
    simPreDoctor: null,
  },
  doctor: {
    historial: [],
    ultimoDiag: null,
  },
  impacto: {
    lotes: {},
  },
};

const VISTAS = ["territorio", "conecta", "mezcla", "lab", "doctor", "agricultura", "impacto"];

function irAPestana(vista) {
  $$(".pestanas button").forEach((b) => {
    const act = b.dataset.vista === vista;
    b.classList.toggle("activa", act);
    b.setAttribute("aria-selected", act ? "true" : "false");
  });
  $$(".vista").forEach((v) => v.classList.toggle("activa", v.id === `vista-${vista}`));
  if (vista !== "territorio" && typeof detenerReproduccion === "function") detenerReproduccion();
  if (vista !== "lab") detenerTimelapse();
  if (vista === "territorio") iniciarTerritorio();
  if (vista === "conecta") iniciarConecta();
  if (vista === "lab") {
    if (!ESTADO.lab.regionEditadaManual) aplicarRegionDeMezclaALab();
    pintarOrigenMezclaEnLab();
    pintarSelectorCombinacionesLab();
    pintarSlidersLab();
    actualizarBotonSyncRegionLab();
    const deptLab = ($("#lab-departamento")?.value || "").trim() || null;
    const regLab = ($("#lab-region")?.value || "").trim() || null;
    const pIni = ESTADO.lab.sim?.parametros_iniciales;
    const cambioReg = pIni && ((pIni.departamento || null) !== deptLab || ((pIni.region || "").toLowerCase() !== (regLab || "").toLowerCase() && Boolean(regLab || pIni.region)));
    if (ESTADO.lab.simStale || cambioReg || !ESTADO.lab.sim) {
      ESTADO.lab.simStale = false;
      ejecutarSimulacionLab();
    } else {
      requestAnimationFrame(() => dibujarLab());
    }
  }
  if (vista === "impacto") actualizarEscenarioImpacto();
  if (!location.hash.startsWith(`#${vista}`)) history.replaceState(null, "", `#${vista}`);
}

$$(".pestanas button").forEach((b) => b.addEventListener("click", () => irAPestana(b.dataset.vista)));

/* ==================== 1. MEZCLA (BIO FORMULA) ==================== */
let customCounter = 0;
const nombreCatalogo = (clave) => ESTADO.matPorClave[clave]?.nombre || ESTADO.nombresCustom[clave] || clave;

function filaMaterial({ clave, kg, entrante, personalizado = false, nombre = "", n_pct = null, cn = null, humedad_pct = null }) {
  if (personalizado) {
    customCounter += 1;
    const cClave = `custom_${customCounter}`;
    const inpNombre = el("input", { type: "text", class: "custom-nombre", value: nombre, placeholder: "Ej: cáscara de naranja, borra de café, marlo..." });
    const inpN = el("input", { type: "number", class: "custom-n", min: "0", max: "20", step: "any", value: n_pct ?? "" });
    const inpCn = el("input", { type: "number", class: "custom-cn", min: "0", max: "1500", step: "any", value: cn ?? "" });
    const inpHum = el("input", { type: "number", class: "custom-hum", min: "0", max: "99", step: "any", value: humedad_pct ?? "" });
    const estadoDiv = el("div", { class: "custom-estado" }, "Escribe el nombre y pulsa Buscar para consultar datos reales en Cornell Tabla A.1.");
    const camposWrap = el(
      "div",
      { class: "custom-campos oculto" },
      el("label", {}, "% N", inpN),
      el("label", {}, "C/N", inpCn),
      el("label", {}, "Hum %", inpHum)
    );
    const btnManual = el(
      "button",
      {
        type: "button",
        class: "btn-secundario-chico oculto",
        onclick: () => {
          camposWrap.classList.remove("oculto");
          if (!inpN.value) inpN.value = "1.5";
          if (!inpCn.value) inpCn.value = "25";
          if (!inpHum.value) inpHum.value = "55";
          tr.dataset.origen = "manual";
        },
      },
      "Ingresar valores manualmente"
    );
    const btnBuscar = el("button", { type: "button", class: "btn-secundario-chico" }, "Buscar datos");
    const tr = el("tr", { "data-custom": cClave });

    const buscar = async () => {
      const q = (inpNombre.value || "").trim();
      if (!q) {
        estadoDiv.className = "custom-estado alerta";
        estadoDiv.textContent = "Escribe el nombre del material antes de buscar.";
        return;
      }
      btnBuscar.disabled = true;
      btnBuscar.textContent = "Buscando...";
      try {
        const res = await api(`/api/mezcla/buscar-material?q=${encodeURIComponent(q)}`);
        if (res.encontrado && res.completo && res.material) {
          const m = res.material;
          inpN.value = m.n_pct;
          inpCn.value = m.cn;
          inpHum.value = m.humedad_pct;
          tr.dataset.origen = "cornell";
          camposWrap.classList.add("oculto");
          btnManual.textContent = "Ajustar valores manualmente";
          btnManual.classList.remove("oculto");
          estadoDiv.className = "custom-estado ok";
          estadoDiv.replaceChildren(
            `${m.nombre_es} (${m.nombre_cornell}): %N ${fmt(m.n_pct, 1)} · C/N ${fmt(m.cn, 1)} · Hum ${fmt(m.humedad_pct, 0)} %. `,
            el("a", { href: res.url, target: "_blank", rel: "noopener" }, "Fuente Cornell Tabla A.1"),
            m.nota ? el("small", { style: "display:block;color:var(--suave);font-weight:400" }, m.nota) : null
          );
        } else {
          if (res.material) {
            if (res.material.n_pct != null) inpN.value = res.material.n_pct;
            if (res.material.cn != null) inpCn.value = res.material.cn;
            if (res.material.humedad_pct != null) inpHum.value = res.material.humedad_pct;
          }
          tr.dataset.origen = res.encontrado ? "parcial" : "sin_dato";
          estadoDiv.className = "custom-estado alerta";
          estadoDiv.replaceChildren(
            `${res.mensaje} `,
            res.url ? el("a", { href: res.url, target: "_blank", rel: "noopener" }, "Ver Cornell Tabla A.1") : null
          );
          btnManual.textContent = res.encontrado ? "Completar dato faltante manualmente" : "Ingresar valores manualmente";
          btnManual.classList.remove("oculto");
          if (res.encontrado) camposWrap.classList.remove("oculto");
        }
      } catch (err) {
        estadoDiv.className = "custom-estado alerta";
        estadoDiv.textContent = err.message;
      } finally {
        btnBuscar.disabled = false;
        btnBuscar.textContent = "Buscar datos";
      }
    };
    btnBuscar.addEventListener("click", buscar);
    inpNombre.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        buscar();
      }
    });

    const cBox = el(
      "div",
      { class: "custom-box" },
      el("div", { class: "custom-buscar-fila" }, inpNombre, btnBuscar),
      estadoDiv,
      btnManual,
      camposWrap
    );
    tr.append(
      el("td", {}, cBox),
      el("td", {}, el("input", { type: "number", class: "kg", min: "0", step: "any", value: kg })),
      el("td", {}, el("input", { type: "checkbox", class: "ent", ...(entrante ? { checked: "" } : {}) })),
      el("td", {}, el("button", { type: "button", class: "quitar", title: "Quitar", onclick: (e) => e.target.closest("tr").remove() }, "×"))
    );
    return tr;
  }
  const select = el(
    "select",
    { class: "mat" },
    ESTADO.materiales.map((m) => el("option", { value: m.clave }, m.nombre))
  );
  select.value = clave;
  return el(
    "tr",
    {},
    el("td", {}, select),
    el("td", {}, el("input", { type: "number", class: "kg", min: "0", step: "any", value: kg })),
    el("td", {}, el("input", { type: "checkbox", class: "ent", ...(entrante ? { checked: "" } : {}) })),
    el("td", {}, el("button", { type: "button", class: "quitar", title: "Quitar", onclick: (e) => e.target.closest("tr").remove() }, "×"))
  );
}

function leerFormularioMezcla() {
  ESTADO.nombresCustom = {};
  const disponibles = [];
  for (const tr of $$("#filas tr")) {
    const customId = tr.getAttribute("data-custom");
    if (customId) {
      const nom = ($(".custom-nombre", tr).value || "").trim();
      const rawN = $(".custom-n", tr).value;
      const rawCn = $(".custom-cn", tr).value;
      const rawH = $(".custom-hum", tr).value;
      const kgVal = Number($(".kg", tr).value) || 0;
      if (rawN === "" || rawCn === "" || rawH === "") {
        if (kgVal > 0 && nom) {
          throw new Error(`Pulsa "Buscar datos" o "Ingresar valores manualmente" para «${nom}» antes de calcular.`);
        }
        continue;
      }
      const suf = tr.dataset.origen === "cornell" ? "Cornell Tabla A.1" : "ingresado";
      ESTADO.nombresCustom[customId] = `${nom || "Material local"} (${suf})`;
      disponibles.push({
        clave: customId,
        kg: kgVal,
        entrante: $(".ent", tr).checked,
        nombre: nom || "Material local",
        n_pct: Number(rawN) || 0,
        cn: Number(rawCn) || 0,
        humedad_pct: Number(rawH) || 0,
      });
      continue;
    }
    disponibles.push({
      clave: $(".mat", tr).value,
      kg: Number($(".kg", tr).value) || 0,
      entrante: $(".ent", tr).checked,
    });
  }
  const rangos = Object.fromEntries(["cn_min", "cn_max", "humedad_min", "humedad_max"].map((k) => [k, Number($(`#${k}`).value)]));
  return { disponibles, capacidad_kg: Number($("#capacidad").value) || 7000, rangos, receta: ESTADO.recetaDemo };
}

function medidor(nombre, valor, min, max, escalaMax, unidad = "") {
  const pct = (v) => `${Math.max(0, Math.min(100, (v / escalaMax) * 100))}%`;
  return el(
    "div",
    { class: "medidor" },
    el("div", { class: "fila" }, el("span", {}, nombre), el("b", {}, valor == null ? "—" : `${fmt(valor, 1)}${unidad}`)),
    el(
      "div",
      { class: "barra-m" },
      el("div", { class: "rango", style: `left:${pct(min)};width:calc(${pct(max)} - ${pct(min)})` }),
      valor == null ? null : el("div", { class: "marca-m", style: `left:${pct(valor)}` })
    )
  );
}

function pintarResultadoMezcla(contenedor, r, rangos, entrantes) {
  contenedor.replaceChildren();
  if (!r) {
    contenedor.append(el("p", { class: "ayuda" }, "No aplica: la receta fija necesita sus tres materiales en la lista."));
    return;
  }
  const valido = r.cumple || r.aceptado_kg === 0;
  const max = Math.max(...Object.values(r.kg), 1);
  const total = r.total_kg || Object.values(r.kg).reduce((a, b) => a + b, 0) || 1;
  contenedor.append(
    el("div", { class: "cifra" }, fmt(r.aceptado_kg), " ", el("small", {}, "kg aceptables estimados")),
    el("span", { class: `estado ${r.cumple ? "ok" : "no"}` }, r.cumple ? "Cumple los rangos" : valido ? "Sin mezcla válida" : "Fuera de los rangos del modelo"),
    medidor("C/N", r.cn, rangos.cn_min, rangos.cn_max, 60),
    medidor("Humedad", r.humedad_pct, rangos.humedad_min, rangos.humedad_max, 100, " %"),
    el(
      "div",
      { class: "composicion" },
      Object.entries(r.kg)
        .filter(([, kg]) => kg > 0)
        .map(([clave, kg]) =>
          el(
            "div",
            { class: "item" },
            el("span", {}, nombreCatalogo(clave)),
            el("div", { class: `bar ${entrantes.has(clave) ? "entrante" : ""}`, style: `width:${(kg / max) * 100}%` }),
            el("span", { class: "kg" }, `${fmt(kg)} kg (${fmt((100 * kg) / total, 0)}%)`)
          )
        )
    ),
    r.limitantes?.length
      ? el(
          "ul",
          { class: r.cumple ? "notas-capacidad" : "limitantes" },
          r.limitantes.map((t) => el("li", {}, t))
        )
      : ""
  );
}

function pintarLoteSecuencial(lote, esUltimo, entrantes = new Set(), planIdx = 0, loteIdx = 0) {
  const rs = lote.resumen;
  const max = Math.max(...Object.values(rs.kg), 1);
  const sobrantes = Object.entries(lote.sobrante_tras_lote || {})
    .filter(([, v]) => v >= 0.4)
    .map(([k, v]) => `${nombreCatalogo(k)}: ${fmt(v)} kg`);

  return el(
    "article",
    { class: "lote-card" },
    el(
      "div",
      { class: "combo-cab" },
      el("div", {}, el("strong", {}, `${lote.lote_num}. ${lote.titulo}`)),
      el("button", {
        type: "button",
        class: "btn-accion-chica",
        onclick: () =>
          enviarMezclaALab(rs.kg, `Receta ${lote.lote_num} (${fmt(rs.total_kg)} kg)`, {
            comboId: `uso-p${planIdx}-l${loteIdx}`,
            planIdx,
          }),
      }, "Simular 3D →")
    ),
    el(
      "div",
      { class: "combo-badges", style: "margin-top:.3rem" },
      el("span", { class: "estado ok" }, `${fmt(rs.total_kg)} kg (${fmt(lote.aprovechamiento_paso_pct, 1)} % del stock inicial)`),
      el("span", { class: "etiqueta" }, `C/N ${fmt(rs.cn, 1)}`),
      el("span", { class: "etiqueta" }, `Hum. ${fmt(rs.humedad_pct, 1)} %`)
    ),
    el(
      "div",
      { class: "composicion", style: "margin-top:.45rem" },
      Object.entries(rs.kg)
        .filter(([, v]) => v > 0)
        .map(([k, v]) =>
          el(
            "div",
            { class: "item" },
            el("span", {}, nombreCatalogo(k)),
            el("div", { class: `bar ${entrantes.has(k) ? "entrante" : ""}`, style: `width:${(v / max) * 100}%` }),
            el("span", { class: "kg" }, `${fmt(v)} kg (${fmt(rs.porcentajes[k], 1)}%)`)
          )
        )
    ),
    el(
      "div",
      { class: "lote-sobrante" },
      el(
        "span",
        {},
        sobrantes.length
          ? `${esUltimo ? "Sobrante final después de esta receta" : `Sobra para la Receta ${lote.lote_num + 1}`}: `
          : "Todo el material compostable quedó aprovechado aquí.",
        sobrantes.length ? el("b", {}, sobrantes.join(" · ")) : null
      ),
      el("span", { class: "ayuda-inline" }, `Restante: ${fmt(lote.total_sobrante_tras_lote_kg)} kg`)
    )
  );
}

function pintarPlanElegido(contenedor, plan, entrantes, planIdx = 0) {
  const sobraFinal = Object.entries(plan.sobrante_final_kg || {})
    .filter(([, v]) => v >= 0.4)
    .map(([k, v]) => `${nombreCatalogo(k)}: ${fmt(v)} kg`);
  contenedor.replaceChildren(
    el(
      "div",
      { class: "cadena-lotes" },
      el("p", { class: "ayuda", style: "margin:0" }, plan.descripcion),
      plan.lotes.map((lote, lIdx) => pintarLoteSecuencial(lote, lIdx === plan.lotes.length - 1, entrantes, planIdx, lIdx))
    ),
    el(
      "div",
      { class: "plan-resumen-final" },
      el(
        "div",
        { style: "display:flex;justify-content:space-between;flex-wrap:wrap;gap:.5rem;margin-bottom:.3rem" },
        el("strong", {}, `Resumen del plan: ${fmt(plan.total_usado_kg)} de ${fmt(plan.total_inicial_kg)} kg aprovechados (${fmt(plan.aprovechamiento_total_pct, 1)} %) en ${plan.n_recetas} recetas`),
        el("span", { class: `estado ${plan.total_sobrante_kg < 1 ? "ok" : "no"}` }, plan.total_sobrante_kg < 1 ? "0 kg sin usar" : `Restante: ${fmt(plan.total_sobrante_kg)} kg`)
      ),
      sobraFinal.length
        ? el("p", { class: "ayuda", style: "margin:0 0 .25rem" }, `Saldo no combinado al final: ${sobraFinal.join(" · ")}.`)
        : null,
      el("p", { class: "fuente", style: "margin:0" }, plan.nota_sobrante)
    )
  );
}

function pintarPlanesEnContenedor(caja, planes, diagnostico, entrantes, prefijoId) {
  if (!planes?.length) {
    const msgs = diagnostico?.length
      ? diagnostico
      : ["No se encontró una combinación dentro de los rangos C/N y humedad con los materiales actuales."];
    caja.replaceChildren(
      el("p", { class: "aviso", style: "color:var(--alerta)" }, "Con estos materiales todavía no es posible equilibrar la pila:"),
      el("ul", { class: "limitantes" }, msgs.map((m) => el("li", {}, m)))
    );
    return;
  }
  const detalle = el("div", { id: `${prefijoId}-detalle` });
  let idxActivo = 0;
  ESTADO.planUsoActivoIdx = 0;
  const botones = planes.map((p, idx) =>
    el(
      "button",
      {
        type: "button",
        class: `plan-btn ${idx === 0 ? "activa" : ""}`,
        onclick: () => {
          idxActivo = idx;
          ESTADO.planUsoActivoIdx = idx;
          botones.forEach((b, j) => b.classList.toggle("activa", j === idxActivo));
          pintarPlanElegido(detalle, planes[idxActivo], entrantes, idxActivo);
        },
      },
      el(
        "div",
        { class: "plan-btn-cab" },
        el("span", {}, `Plan ${p.id} · ${fmt(p.aprovechamiento_total_pct, 1)} %`),
        p.es_mas_optimo ? el("span", { class: "estado ok" }, "Más óptimo") : el("span", { class: "etiqueta" }, `${p.n_recetas} recetas`)
      ),
      el("span", { style: "font-size:.8rem;font-weight:600" }, p.nombre),
      el("small", {}, `${fmt(p.total_usado_kg)} kg usados · sobra ${fmt(p.total_sobrante_kg)} kg`)
    )
  );
  pintarPlanElegido(detalle, planes[0], entrantes, 0);
  caja.replaceChildren(el("div", { class: "planes-lista" }, botones), detalle);
}

async function calcularMezcla(ev) {
  ev?.preventDefault();
  try {
    const datos = leerFormularioMezcla();
    const res = await api("/api/mezcla", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });
    ESTADO.ultimaMezcla = { entrada: datos, respuesta: res };
    const entrantes = new Set(datos.disponibles.filter((d) => d.entrante).map((d) => d.clave));
    pintarResultadoMezcla($("#tarjeta-fija .contenido"), res.receta_fija, res.rangos, entrantes);
    pintarResultadoMezcla($("#tarjeta-opt .contenido"), res.optimizada, res.rangos, entrantes);
    const caja = $("#mejora");
    if (res.mejora_kg == null || !res.receta_fija?.cumple || res.receta_fija.aceptado_kg <= 0) {
      caja.replaceChildren("Sin comparación contra receta fija (necesita verduras, cascarilla y tomate con stock positivo). Revisa abajo los planes secuenciales con tus materiales.");
      caja.classList.remove("oculto");
    } else if (res.mejora_kg > 0.5) {
      caja.replaceChildren(
        el("b", {}, `+${fmt(res.mejora_kg)} kg`),
        res.mejora_pct != null ? ` (+${fmt(res.mejora_pct)} %)` : "",
        " más que la receta fija con los mismos materiales, sin salir de los rangos de la guía.",
      );
      caja.classList.remove("oculto");
    } else {
      caja.classList.add("oculto");
    }
    const fBox = $("#mezcla-fuentes");
    if (res.fuentes?.length) {
      fBox.replaceChildren(
        el("b", {}, "Fuentes verificables de Receta fija y Minka Mezcla: "),
        ...res.fuentes.map((f, i) =>
          el("span", {}, i > 0 ? " · " : "", el("a", { href: f.url, target: "_blank", rel: "noopener" }, f.nombre))
        )
      );
      fBox.classList.remove("oculto");
    }
    document.dispatchEvent(new CustomEvent("minka:mezcla", { detail: res }));
    await calcularPorUso({ avisarUsuario: Boolean(ev) });
  } catch (e) {
    avisar(e.message);
  }
}

function pintarCajaRegional(info) {
  if (!info) return null;
  const c = info.clima || {};
  const s = info.suelo || {};
  const cl = info.clasificacion || {};
  const sueloDetalle =
    s.arcilla_pct != null
      ? `${cl.suelo_textura} · compactación ${cl.suelo_compactacion} (${fmt(s.densidad_aparente_kg_dm3, 2)} kg/dm³ · arcilla ${fmt(s.arcilla_pct, 1)}% / arena ${fmt(s.arena_pct, 1)}% / limo ${fmt(s.limo_pct, 1)}%) · SOC ${fmt(s.soc_g_kg, 1)} g/kg · pH ${fmt(s.ph, 1)}`
      : `${cl.suelo_textura} (sin dato de píxel en SoilGrids)`;
  return el(
    "div",
    { class: "region-info-box" },
    el(
      "div",
      { style: "display:flex;justify-content:space-between;flex-wrap:wrap;gap:.4rem;margin-bottom:.35rem" },
      el("strong", {}, `Región analizada: ${info.municipio}, ${info.departamento}`),
      el("span", { class: "etiqueta" }, `${cl.clima_etiqueta} · ${fmt(info.lat, 3)}, ${fmt(info.lon, 3)}`)
    ),
    info.nota_busqueda ? el("p", { style: "margin:0 0 .35rem;color:var(--suave);font-size:.78rem" }, info.nota_busqueda) : null,
    el(
      "div",
      { class: "region-grid" },
      el(
        "div",
        { class: "region-dato" },
        el("strong", {}, "Clima real (NASA POWER)"),
        `Temp. media ${fmt(c.t2m_c, 1)} °C (extremos ${fmt(c.t2m_min_c, 1)} / ${fmt(c.t2m_max_c, 1)} °C) · Humedad rel. aire ${fmt(c.rh2m_pct, 1)} % · Lluvia ${fmt(c.precip_anual_mm, 0)} mm/año`
      ),
      el(
        "div",
        { class: "region-dato" },
        el("strong", {}, "Suelo real (ISRIC SoilGrids v2.0)"),
        sueloDetalle
      )
    ),
    el("p", { style: "margin:.35rem 0 0" }, el("b", {}, "¿Cómo cambia la mezcla aquí? "), info.explicacion_ajuste)
  );
}

async function calcularPorUso(evOrOpts = {}) {
  const esSubmit = evOrOpts instanceof Event;
  if (esSubmit) evOrOpts.preventDefault();
  const notificar = esSubmit || Boolean(evOrOpts?.avisarUsuario);
  const uso = ($("#uso-cultivo").value || "").trim() || "general";
  const departamento = ($("#uso-departamento")?.value || "").trim() || null;
  const region = ($("#uso-region")?.value || "").trim() || null;
  const btn = $("#btn-uso-submit");
  const txtOriginal = btn?.textContent;
  if (btn && notificar) {
    btn.disabled = true;
    btn.textContent = "Calculando...";
  }
  try {
    const datosForm = leerFormularioMezcla();
    const res = await api("/api/mezcla/uso", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        uso,
        disponibles: datosForm.disponibles,
        capacidad_kg: datosForm.capacidad_kg,
        rangos: datosForm.rangos,
        departamento,
        region,
      }),
    });
    ESTADO.ultimoUso = res;
    $("#tarjeta-uso").classList.remove("oculto");
    const regTit = res.contexto_regional ? ` · ${res.contexto_regional.municipio} (${res.contexto_regional.departamento})` : "";
    $("#uso-titulo").textContent = `Planes en recetas sucesivas · ${res.titulo}${regTit}`;
    const entrantes = new Set(datosForm.disponibles.filter((d) => d.entrante).map((d) => d.clave));
    const rObj = res.rangos_objetivo;
    const planesContenedor = el("div");
    pintarPlanesEnContenedor(planesContenedor, res.planes || [], res.diagnostico, entrantes, "uso-planes");

    const fuentesUso = res.fuentes_detalladas?.length
      ? el(
          "div",
          { class: "fuentes-links", style: "margin-top:.85rem" },
          el("b", {}, "Fuentes reales y enlaces: "),
          ...res.fuentes_detalladas.map((f, idx) =>
            el("span", {}, idx > 0 ? " · " : "", el("a", { href: f.url, target: "_blank", rel: "noopener" }, `${f.nombre} (${f.licencia})`))
          )
        )
      : null;

    $("#uso-contenido").replaceChildren(
      el(
        "div",
        { class: "uso-info-box" },
        res.nota_mapeo ? el("p", { style: "margin:0 0 .35rem;font-weight:600" }, res.nota_mapeo) : null,
        res.uso_fallback_rangos_generales
          ? el("p", { style: "margin:0 0 .35rem;color:var(--alerta)" }, "Con tus materiales se aplicó la fórmula general de MMAyA (p. 52), con C/N 20–30 y humedad 40–60 %.")
          : null,
        el("p", { style: "margin:0 0 .35rem" }, el("b", {}, "¿Cambia la composta? "), res.si_cambia_por_planta),
        el("p", { style: "margin:0 0 .25rem" }, el("b", {}, "Objetivo de pila aplicado: "), `C/N ${fmtLim(rObj.cn_min)}–${fmtLim(rObj.cn_max)} · Humedad ${fmtLim(rObj.humedad_min)}–${fmtLim(rObj.humedad_max)} %`),
        el("p", { style: "margin:0;color:var(--suave)" }, res.dosis_referencia)
      ),
      // replaceChildren escribe un null como el texto "null": las piezas opcionales se filtran.
      ...[pintarCajaRegional(res.contexto_regional)].filter(Boolean),
      planesContenedor,
      // Sin receta posible no hay paso a paso ni plan de control: el diagnóstico de arriba dice qué falta.
      ...(!res.paso_a_paso.length ? [] : [
      el("h4", { style: "margin:1rem 0 .3rem;font-size:.9rem" }, "Paso a paso de elaboración"),
      el("ol", { class: "pasos-lista" }, res.paso_a_paso.map((p) => el("li", {}, String(p).replace(/^\d+\.\s*/, "")))),
      el("h4", { style: "margin:1rem 0 .3rem;font-size:.9rem" }, "Plan de control recomendado"),
      el(
        "div",
        { class: "tabla-scroll" },
        el(
          "table",
          { class: "tabla-simple" },
          el("thead", {}, el("tr", {}, el("th", {}, "Etapa"), el("th", {}, "Frecuencia"), el("th", {}, "Qué revisar"), el("th", {}, "Criterio correcto"))),
          el(
            "tbody",
            {},
            res.plan_control.map((c) =>
              el("tr", {}, el("td", {}, c.etapa), el("td", {}, c.frecuencia), el("td", {}, c.variables), el("td", {}, c.criterio_ok))
            )
          )
        )
      ),
      ]),
      ...[fuentesUso].filter(Boolean)
    );
    ESTADO.lab.editadaManual = false;
    sincronizarLabDesdeMezcla({ usarRegionDeMezcla: !ESTADO.lab.regionEditadaManual, forzarKg: true });
    if (notificar) {
      const topPct = res.planes?.[0]?.aprovechamiento_total_pct;
      avisar(
        topPct != null
          ? `Fórmulas actualizadas para ${res.titulo}${regTit} (hasta ${fmt(topPct, 1)} % aprovechado)`
          : `Actualizado para ${res.titulo}${regTit}`,
        true
      );
      if (esSubmit || evOrOpts?.scroll) {
        $("#tarjeta-uso").scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  } catch (e) {
    avisar(e.message);
  } finally {
    if (btn && txtOriginal) {
      btn.disabled = false;
      btn.textContent = txtOriginal;
    }
  }
}

function nombreMaterialLab(clave) {
  return ESTADO.matPorClave[clave]?.nombre || ESTADO.lab.personalizados[clave]?.nombre || ESTADO.nombresCustom[clave] || clave;
}

function vincularComboRegion({ selDept, inpRegion, btnMenu, menuEl, regionesData, textoVacio, alElegir, alCambiarDept, comboAttr }) {
  const porDept = regionesData?.por_departamento || {};
  selDept.replaceChildren(
    el("option", { value: "" }, textoVacio),
    ...(regionesData?.departamentos || []).map((d) => el("option", { value: d }, `${d} (${(porDept[d] || []).length} municipios)`))
  );
  const cerrarMenu = () => {
    menuEl.classList.add("oculto");
    btnMenu.setAttribute("aria-expanded", "false");
  };
  const poblar = () => {
    const dSel = selDept.value;
    const lista = dSel ? (porDept[dSel] || []) : Object.values(porDept).flat();
    const filtro = (inpRegion.value || "").trim().toLowerCase();
    const filtrada = filtro
      ? lista.filter((m) => m.municipio.toLowerCase().includes(filtro) || m.departamento.toLowerCase().includes(filtro))
      : lista;
    menuEl.replaceChildren(
      ...filtrada.slice(0, 60).map((m) =>
        el(
          "li",
          { role: "option" },
          el(
            "button",
            {
              type: "button",
              onclick: () => {
                selDept.value = m.departamento;
                inpRegion.value = m.municipio;
                cerrarMenu();
                alElegir?.(m);
              },
            },
            dSel ? m.municipio : `${m.municipio} (${m.departamento})`
          )
        )
      )
    );
  };
  poblar();
  selDept.addEventListener("change", () => {
    inpRegion.value = "";
    poblar();
    alCambiarDept?.();
  });
  inpRegion.addEventListener("input", () => {
    poblar();
    if (menuEl.children.length) {
      menuEl.classList.remove("oculto");
      btnMenu.setAttribute("aria-expanded", "true");
    }
  });
  btnMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    poblar();
    const abierto = !menuEl.classList.contains("oculto");
    menuEl.classList.toggle("oculto", abierto);
    btnMenu.setAttribute("aria-expanded", String(!abierto));
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(`[data-combo="${comboAttr}"]`)) cerrarMenu();
  });
  return { poblar, cerrarMenu };
}

function obtenerOpcionesDeMezcla() {
  const resp = ESTADO.ultimaMezcla?.respuesta;
  const principales = [];
  if (resp?.optimizada?.total_kg > 0) {
    principales.push({
      id: "opt",
      titulo: "Minka Mezcla",
      detalle: `Minka Mezcla optimizada (${fmt(resp.optimizada.total_kg)} kg)`,
      kg: resp.optimizada.kg,
      total_kg: resp.optimizada.total_kg,
    });
  }
  if (resp?.receta_fija?.cumple && resp.receta_fija.total_kg > 0) {
    principales.push({
      id: "fija",
      titulo: "Receta fija",
      detalle: `Receta fija (${fmt(resp.receta_fija.total_kg)} kg)`,
      kg: resp.receta_fija.kg,
      total_kg: resp.receta_fija.total_kg,
    });
  }
  const combs = resp?.combinaciones || [];
  combs.slice(1, 4).forEach((c, idx) => {
    if (c?.resumen?.total_kg > 0) {
      const nombreComb = String(c.nombre || c.titulo || `Alternativa ${idx + 2}`);
      principales.push({
        id: `comb-${idx + 1}`,
        titulo: nombreComb.replace(/^\d+\.\s*/, ""),
        detalle: `${nombreComb} (${fmt(c.resumen.total_kg)} kg)`,
        kg: c.resumen.kg,
        total_kg: c.resumen.total_kg,
      });
    }
  });
  const planes = ESTADO.ultimoUso?.planes?.length ? ESTADO.ultimoUso.planes : (resp?.planes || []);
  const tituloPlanes = ESTADO.ultimoUso?.planes?.length
    ? `Para ${ESTADO.ultimoUso.titulo}`
    : "Planes de aprovechamiento";
  return { principales, planes, tituloPlanes };
}

function actualizarMapaKgLab(kgMap) {
  const nuevo = {};
  Object.entries(kgMap || {}).forEach(([k, v]) => {
    if (Number(v) > 0) nuevo[k] = Number(v);
  });
  ESTADO.lab.kg = nuevo;
}

function pintarOrigenMezclaEnLab() {
  const box = $("#lab-origen-mezcla");
  if (!box) return;
  const orig = ESTADO.lab.stockOriginal || [];
  if (!orig.length) {
    box.replaceChildren(el("span", { style: "color:var(--suave)" }, "Ajusta materiales en Mezcla para traer tu inventario original."));
    return;
  }
  const totalOrig = orig.reduce((s, d) => s + (Number(d.kg) || 0), 0);
  const resumen = orig
    .map((d) => `${d.nombre}: ${fmt(d.kg)} kg${d.entrante ? " (entrante)" : ""}`)
    .join(" · ");
  box.replaceChildren(
    el("strong", {}, `Original puesto en Mezcla (${fmt(totalOrig)} kg): `),
    resumen
  );
}

function actualizarTituloActivoLab() {
  const lbl = $("#lab-mezcla-activa");
  if (!lbl) return;
  const total = Object.values(ESTADO.lab.kg).reduce((s, v) => s + (Number(v) || 0), 0);
  const baseSinPeso = String(ESTADO.lab.etiquetaMezcla || "Simulación").replace(/\s*\([^)]*kg\)\s*$/i, "").trim();
  const sufManual = ESTADO.lab.editadaManual ? " · ajustada manualmente" : "";
  lbl.textContent = `${baseSinPeso}${sufManual} (${fmt(total)} kg)`;
}

function seleccionarOpcionLab(id, opts = {}) {
  const { principales, planes } = obtenerOpcionesDeMezcla();
  let elegida = principales.find((o) => o.id === id);
  let planIdxOut = ESTADO.lab.planActivoIdx;
  if (!elegida && id.startsWith("uso-p")) {
    const m = id.match(/^uso-p(\d+)-l(\d+)$/);
    if (m) {
      const pIdx = Number(m[1]);
      const lIdx = Number(m[2]);
      const plan = planes[pIdx];
      const lote = plan?.lotes?.[lIdx];
      if (lote?.resumen?.kg) {
        planIdxOut = pIdx;
        elegida = {
          id,
          detalle: `Plan ${plan.id} · ${lote.titulo} (${fmt(lote.resumen.total_kg)} kg)`,
          kg: lote.resumen.kg,
        };
      }
    }
  }
  if (!elegida) elegida = principales[0];
  if (!elegida) return false;
  ESTADO.lab.planActivoIdx = planIdxOut;
  ESTADO.lab.comboActivaId = elegida.id;
  ESTADO.lab.etiquetaMezcla = elegida.detalle;
  ESTADO.lab.editadaManual = false;
  actualizarMapaKgLab(elegida.kg);
  if (opts.reiniciarTiempo !== false) {
    ESTADO.lab.modo = "simulacion";
    $("#lab-modo").value = "simulacion";
    ESTADO.lab.intervenciones = [];
    ESTADO.lab.diaFloat = 0;
  }
  pintarSelectorCombinacionesLab();
  pintarSlidersLab();
  pintarIntervencionesLab();
  actualizarTituloActivoLab();
  return true;
}

function pintarSelectorCombinacionesLab() {
  const box = $("#lab-combinaciones-box");
  if (!box) return;
  const { principales, planes, tituloPlanes } = obtenerOpcionesDeMezcla();
  if (!principales.length && !planes.length) {
    box.classList.add("oculto");
    return;
  }
  box.classList.remove("oculto");
  const filas = [];
  if (principales.length) {
    filas.push(
      el(
        "div",
        { class: "lab-combos-fila" },
        el("span", { class: "lab-combos-lbl" }, "Mezclas:"),
        ...principales.map((op) =>
          el(
            "button",
            {
              type: "button",
              class: `combo-chip ${ESTADO.lab.comboActivaId === op.id && !ESTADO.lab.editadaManual ? "activa" : ""}`,
              onclick: () => {
                seleccionarOpcionLab(op.id);
                ejecutarSimulacionLab();
              },
            },
            `${op.titulo} · ${fmt(op.total_kg)} kg`
          )
        )
      )
    );
  }
  if (planes.length) {
    const pIdx = Math.min(ESTADO.lab.planActivoIdx || 0, planes.length - 1);
    const planSel = planes[pIdx];
    filas.push(
      el(
        "div",
        { class: "lab-combos-fila" },
        el("span", { class: "lab-combos-lbl" }, `${tituloPlanes}:`),
        ...(planes.length > 1
          ? planes.map((p, idx) =>
              el(
                "button",
                {
                  type: "button",
                  class: `combo-chip plan ${idx === pIdx ? "activa" : ""}`,
                  onclick: () => {
                    ESTADO.lab.planActivoIdx = idx;
                    seleccionarOpcionLab(`uso-p${idx}-l0`);
                    ejecutarSimulacionLab();
                  },
                },
                `Plan ${p.id} (${fmt(p.aprovechamiento_total_pct, 0)} %)`
              )
            )
          : []),
        ...(planSel?.lotes || []).map((lote, lIdx) => {
          const idL = `uso-p${pIdx}-l${lIdx}`;
          return el(
            "button",
            {
              type: "button",
              class: `combo-chip ${ESTADO.lab.comboActivaId === idL && !ESTADO.lab.editadaManual ? "activa" : ""}`,
              onclick: () => {
                seleccionarOpcionLab(idL);
                ejecutarSimulacionLab();
              },
            },
            `Receta ${lote.lote_num} (${fmt(lote.resumen.total_kg)} kg)`
          );
        })
      )
    );
  }
  box.replaceChildren(...filas);
  actualizarTituloActivoLab();
}

function aplicarRegionDeMezclaALab() {
  const dept = ($("#uso-departamento")?.value || "").trim();
  const ctxReg = ESTADO.ultimoUso?.contexto_regional;
  const munInput = ($("#uso-region")?.value || "").trim();
  const reg = ctxReg?.municipio && munInput ? ctxReg.municipio : munInput;
  ESTADO.lab.regionDepartamento = dept;
  ESTADO.lab.regionNombre = reg;
  ESTADO.lab.regionEditadaManual = false;
  if ($("#lab-departamento")) $("#lab-departamento").value = dept;
  if ($("#lab-region")) $("#lab-region").value = reg;
  if ($("#lab-clima") && !ESTADO.lab.climaEditadoManual) {
    const esSczCap = !dept || (dept === "Santa Cruz" && (!reg || /santa cruz/i.test(reg)));
    $("#lab-clima").value = esSczCap ? "santa_cruz_seco" : "templado_25c";
  }
  labRegionCtrl?.poblar();
  actualizarBotonSyncRegionLab();
}

function actualizarBotonSyncRegionLab() {
  const btn = $("#btn-lab-region-mezcla");
  if (!btn) return;
  const deptMez = ($("#uso-departamento")?.value || "").trim();
  const regMez = ($("#uso-region")?.value || "").trim();
  const deptLab = ($("#lab-departamento")?.value || "").trim();
  const regLab = ($("#lab-region")?.value || "").trim();
  const distinto = deptMez !== deptLab || regMez.toLowerCase() !== regLab.toLowerCase();
  btn.classList.toggle("oculto", !distinto);
}

function sincronizarLabDesdeMezcla({ usarRegionDeMezcla = false, comboId = null, forzarKg = false } = {}) {
  const disponibles = ESTADO.ultimaMezcla?.entrada?.disponibles || [];
  const custMap = {};
  const stockOrig = [];
  disponibles.forEach((d) => {
    const esCustom = Boolean(d.nombre && d.n_pct != null && d.cn != null && d.humedad_pct != null);
    if (esCustom) {
      const etiquetaFull = ESTADO.nombresCustom[d.clave] || d.nombre;
      const origen = String(etiquetaFull).includes("Cornell") ? "Cornell Tabla A.1" : "ingresado";
      custMap[d.clave] = {
        clave: d.clave,
        nombre: d.nombre,
        n_pct: Number(d.n_pct),
        cn: Number(d.cn),
        humedad_pct: Number(d.humedad_pct),
        origen,
      };
    }
    if (Number(d.kg) > 0 || esCustom) {
      stockOrig.push({
        clave: d.clave,
        nombre: ESTADO.matPorClave[d.clave]?.nombre || d.nombre || d.clave,
        kg: Number(d.kg) || 0,
        entrante: Boolean(d.entrante),
      });
    }
  });
  ESTADO.lab.personalizados = custMap;
  ESTADO.lab.stockOriginal = stockOrig;

  if (!ESTADO.lab.editadaManual || forzarKg) {
    const objetivo = comboId || (ESTADO.ultimoUso?.planes?.length && comboId ? comboId : "opt");
    seleccionarOpcionLab(objetivo, { reiniciarTiempo: false });
  } else {
    pintarSelectorCombinacionesLab();
    pintarSlidersLab();
  }
  pintarOrigenMezclaEnLab();

  if (usarRegionDeMezcla || !ESTADO.lab.regionEditadaManual) {
    aplicarRegionDeMezclaALab();
  }
  if ($("#vista-lab")?.classList.contains("activa")) {
    ESTADO.lab.simStale = false;
  } else {
    ESTADO.lab.simStale = true;
  }
}

async function enviarMezclaALab(kgMap, etiqueta, opts = {}) {
  sincronizarLabDesdeMezcla({ usarRegionDeMezcla: !ESTADO.lab.regionEditadaManual });
  if (opts.planIdx != null) ESTADO.lab.planActivoIdx = opts.planIdx;
  if (opts.comboId && seleccionarOpcionLab(opts.comboId)) {
    // Cargado directo desde el catálogo de combinaciones de Mezcla
  } else {
    ESTADO.lab.comboActivaId = opts.comboId || "custom_envio";
    ESTADO.lab.etiquetaMezcla = etiqueta;
    ESTADO.lab.editadaManual = false;
    actualizarMapaKgLab(kgMap);
    ESTADO.lab.modo = "simulacion";
    $("#lab-modo").value = "simulacion";
    ESTADO.lab.intervenciones = [];
    ESTADO.lab.diaFloat = 0;
    pintarSelectorCombinacionesLab();
    pintarSlidersLab();
    pintarIntervencionesLab();
  }
  ESTADO.lab.simStale = false;
  irAPestana("lab");
  await ejecutarSimulacionLab();
  reproducirTimelapseLab({ desdeInicio: true, hastaDia0: true, fillMode: "capas" });
  avisar(`${etiqueta} cargada en Lab 3D`, true);
}

async function iniciarMezcla() {
  const [materiales, usos, demo, regionesData] = await Promise.all([
    api("/api/materiales"),
    api("/api/mezcla/usos"),
    api("/api/mezcla/demo"),
    api("/api/regiones/bolivia"),
  ]);
  MATERIALES = materiales;
  ESTADO.materiales = MATERIALES;
  ESTADO.matPorClave = Object.fromEntries(MATERIALES.map((m) => [m.clave, m]));
  ESTADO.recetaDemo = demo.receta;
  ESTADO.regionesData = regionesData;
  $("#capacidad").value = demo.capacidad_kg;
  $("#filas").replaceChildren(...demo.disponibles.map(filaMaterial));
  $("#agregar").addEventListener("click", () => $("#filas").append(filaMaterial({ clave: ESTADO.materiales[0].clave, kg: 0, entrante: false })));
  $("#agregar-custom").addEventListener("click", () => $("#filas").append(filaMaterial({ personalizado: true, kg: 100, entrante: false })));
  $("#form-mezcla").addEventListener("submit", calcularMezcla);
  $("#form-uso").addEventListener("submit", calcularPorUso);

  // Combobox único de cultivo
  const menu = $("#uso-menu");
  const btnMenu = $("#btn-uso-menu");
  const inpUso = $("#uso-cultivo");
  const cerrarMenu = () => {
    menu.classList.add("oculto");
    btnMenu.setAttribute("aria-expanded", "false");
  };
  menu.replaceChildren(
    ...usos.map((u) =>
      el(
        "li",
        { role: "option" },
        el(
          "button",
          {
            type: "button",
            onclick: () => {
              inpUso.value = u.titulo;
              cerrarMenu();
              calcularPorUso({ avisarUsuario: true, scroll: true });
            },
          },
          u.titulo
        )
      )
    )
  );
  btnMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    const abierto = !menu.classList.contains("oculto");
    menu.classList.toggle("oculto", abierto);
    btnMenu.setAttribute("aria-expanded", String(!abierto));
  });

  vincularComboRegion({
    selDept: $("#uso-departamento"),
    inpRegion: $("#uso-region"),
    btnMenu: $("#btn-region-menu"),
    menuEl: $("#region-menu"),
    regionesData,
    textoVacio: "Sin ajuste regional",
    comboAttr: "region",
    alElegir: () => calcularPorUso({ avisarUsuario: true, scroll: true }),
    alCambiarDept: () => {
      if (!ESTADO.lab.regionEditadaManual) sincronizarLabDesdeMezcla({ usarRegionDeMezcla: true });
    },
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest('[data-combo="uso"]')) cerrarMenu();
  });

  const SIN_RECETA = "No hay una mezcla dentro de los rangos para simular. Primero ajusta tus materiales.";
  $("#btn-opt-a-lab").addEventListener("click", () => {
    const opt = ESTADO.ultimaMezcla?.respuesta?.optimizada;
    if (opt?.kg && opt.total_kg > 0) {
      enviarMezclaALab(opt.kg, `Minka Mezcla optimizada (${fmt(opt.total_kg)} kg)`, { comboId: "opt" });
    } else avisar(SIN_RECETA);
  });
  $("#btn-uso-a-lab").addEventListener("click", () => {
    const idxP = ESTADO.planUsoActivoIdx || 0;
    const plan = ESTADO.ultimoUso?.planes?.[idxP];
    const loteTop = plan?.lotes?.[0]?.resumen?.kg;
    const kgEnviar = loteTop || ESTADO.ultimoUso?.receta_principal?.resumen?.kg;
    if (kgEnviar) {
      enviarMezclaALab(kgEnviar, `${ESTADO.ultimoUso.titulo} · Plan ${plan?.id || 1}`, {
        comboId: `uso-p${idxP}-l0`,
        planIdx: idxP,
      });
    } else avisar(SIN_RECETA);
  });

  await calcularMezcla();
}

/* ==================== 2. LAB 3D (BIO TWIN) ==================== */
let labTimer = null;
let labRegionCtrl = null;

function crearSliderFilaLab(clave, nombre, val, total, kgOriginal, origenTexto) {
  const pct = (100 * val) / (total || 1);
  const pctSpan = el("span", { class: "ayuda-inline", id: `lab-pct-${clave}` }, `${fmt(pct, 1)} %`);
  const maxSlider = Math.max(3000, Math.ceil(Math.max(val, kgOriginal || 0) * 1.2));
  const rng = el("input", { type: "range", min: "0", max: String(maxSlider), step: "25", value: String(val) });
  const num = el("input", { type: "number", min: "0", step: "any", value: String(val) });

  const aplicarNuevo = (nuevo) => {
    const v = Math.max(0, Math.round((Number(nuevo) || 0) * 10) / 10);
    ESTADO.lab.kg[clave] = v;
    ESTADO.lab.editadaManual = true;
    if (v > Number(rng.max)) rng.max = String(Math.ceil(v * 1.2));
    rng.value = String(v);
    num.value = String(v);
    actualizarPorcentajesLab();
    actualizarTituloActivoLab();
    $$("#lab-combinaciones-box .combo-chip:not(.plan)").forEach((b) => b.classList.remove("activa"));
    if (labTimer) clearTimeout(labTimer);
    labTimer = setTimeout(() => {
      ESTADO.lab.modo = "simulacion";
      $("#lab-modo").value = "simulacion";
      ejecutarSimulacionLab();
    }, 200);
  };

  const paso = () => (Number(ESTADO.lab.kg[clave] || 0) >= 200 ? 50 : 10);
  const btnMenos = el("button", { type: "button", class: "btn-paso", title: "Disminuir kg", onclick: () => aplicarNuevo(Math.max(0, (Number(ESTADO.lab.kg[clave]) || 0) - paso())) }, "−");
  const btnMas = el("button", { type: "button", class: "btn-paso", title: "Aumentar kg", onclick: () => aplicarNuevo((Number(ESTADO.lab.kg[clave]) || 0) + paso()) }, "+");

  rng.addEventListener("input", () => aplicarNuevo(rng.value));
  num.addEventListener("input", () => aplicarNuevo(num.value));

  const subTxt =
    kgOriginal != null
      ? `Original en Mezcla: ${fmt(kgOriginal)} kg${origenTexto ? ` · ${origenTexto}` : ""}`
      : origenTexto || "Material adicional del catálogo";

  return el(
    "div",
    { class: "slider-item" },
    el("div", { class: "slider-cab" }, el("span", {}, nombre), pctSpan),
    el("div", { class: "slider-sub" }, subTxt),
    el("div", { class: "slider-ctrl" }, rng, btnMenos, num, btnMas)
  );
}

function pintarSlidersLab() {
  const wrap = $("#lab-materiales-lista");
  const total = Object.values(ESTADO.lab.kg).reduce((a, b) => a + (Number(b) || 0), 0) || 1;
  const stockOrigMap = Object.fromEntries((ESTADO.lab.stockOriginal || []).map((d) => [d.clave, d]));

  const clavesOrdenadas = [];
  const vistas = new Set();
  const pushClave = (c) => {
    if (!c || vistas.has(c)) return;
    vistas.add(c);
    clavesOrdenadas.push(c);
  };
  Object.keys(ESTADO.lab.kg)
    .filter((c) => Number(ESTADO.lab.kg[c]) > 0)
    .forEach(pushClave);
  (ESTADO.lab.stockOriginal || []).forEach((d) => pushClave(d.clave));
  Object.keys(ESTADO.lab.personalizados || {}).forEach(pushClave);
  ESTADO.materiales.forEach((m) => pushClave(m.clave));

  wrap.replaceChildren(
    ...clavesOrdenadas.map((clave) => {
      const val = Number(ESTADO.lab.kg[clave] || 0);
      const orig = stockOrigMap[clave];
      const cust = ESTADO.lab.personalizados?.[clave];
      const nombre = nombreMaterialLab(clave);
      const origen = cust ? (cust.origen || "personalizado") : null;
      return crearSliderFilaLab(clave, nombre, val, total, orig ? orig.kg : null, origen);
    })
  );
}

function actualizarPorcentajesLab() {
  const total = Object.values(ESTADO.lab.kg).reduce((a, b) => a + (Number(b) || 0), 0) || 1;
  const claves = new Set([...ESTADO.materiales.map((m) => m.clave), ...Object.keys(ESTADO.lab.kg)]);
  claves.forEach((clave) => {
    const s = $(`#lab-pct-${clave}`);
    if (s) s.textContent = `${fmt((100 * (ESTADO.lab.kg[clave] || 0)) / total, 1)} %`;
  });
}

function pintarIntervencionesLab() {
  const ul = $("#iv-lista");
  if (!ESTADO.lab.intervenciones.length) {
    ul.replaceChildren(el("li", {}, "Sin intervenciones programadas."));
    return;
  }
  ul.replaceChildren(
    ...ESTADO.lab.intervenciones.map((iv, idx) =>
      el(
        "li",
        { style: "display:flex;justify-content:space-between;align-items:center" },
        el("span", {}, `Día ${iv.dia}: ${iv.tipo}${iv.cantidad ? ` (${iv.cantidad})` : ""}`),
        el("button", {
          type: "button",
          class: "quitar",
          onclick: () => {
            ESTADO.lab.intervenciones.splice(idx, 1);
            pintarIntervencionesLab();
            ejecutarSimulacionLab();
          },
        }, "×")
      )
    )
  );
}

async function ejecutarSimulacionLab() {
  const kgLimpio = {};
  let suma = 0;
  for (const [k, v] of Object.entries(ESTADO.lab.kg)) {
    const val = Math.max(0, Number(v) || 0);
    if (val > 0) {
      kgLimpio[k] = val;
      suma += val;
    }
  }
  const persLista = Object.values(ESTADO.lab.personalizados || {}).filter((p) => (kgLimpio[p.clave] || 0) > 0);
  const deptLab = ($("#lab-departamento")?.value || "").trim() || null;
  const regLab = ($("#lab-region")?.value || "").trim() || null;
  actualizarBotonSyncRegionLab();

  if (suma <= 0) {
    ESTADO.lab.sim = null;
    ESTADO.lab.balance = null;
    $("#lab-balance-box").textContent = "Agrega materiales mayores a 0 kg.";
    dibujarLab();
    return;
  }

  try {
    const [bal, sim] = await Promise.all([
      api("/api/mezcla/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kg: kgLimpio, personalizados: persLista }),
      }),
      api("/api/lab/simular", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kg: kgLimpio,
          personalizados: persLista,
          dias: 56,
          auto_duracion: true,
          clima: $("#lab-clima").value,
          aireacion: $("#lab-aireacion").value,
          protegida_lluvia: $("#lab-protegida").checked,
          intervenciones: ESTADO.lab.intervenciones,
          departamento: deptLab,
          region: regLab,
        }),
      }),
    ]);
    ESTADO.lab.balance = bal;
    ESTADO.lab.sim = sim;
    $("#lab-balance-box").replaceChildren(
      el("div", { style: "display:flex;justify-content:space-between;font-weight:600" },
        el("span", {}, `${fmt(bal.total_kg)} kg`),
        el("span", {}, `C/N ${fmt(bal.cn, 1)} · Hum ${fmt(bal.humedad_pct, 1)} %`),
        el("span", { class: `estado ${bal.cumple ? "ok" : "no"}` }, bal.cumple ? "En rango" : "Alerta")
      )
    );
    const estBox = $("#lab-tiempo-estimado");
    if (estBox) {
      const ed = sim.estimacion_duracion || {};
      estBox.classList.remove("oculto");
      if (ed.dia_listo_estimado != null) {
        estBox.className = "lab-tiempo-box";
        const rTxt = Array.isArray(ed.rango_dias) ? ` (ventana ${ed.rango_dias[0]}–${ed.rango_dias[1]} días)` : "";
        estBox.replaceChildren(
          el("strong", {}, `⏱ Compostaje listo estimado: ~${ed.dia_listo_estimado} días${rTxt}`),
          el("span", { style: "color:var(--suave)" }, `· Simulado hasta Día ${ed.dias_simulados}. ${ed.motivo || ""}`)
        );
      } else {
        estBox.className = "lab-tiempo-box alerta";
        estBox.replaceChildren(
          el("strong", {}, `⚠ Sin maduración estable en ${ed.dias_simulados || 56} días`),
          el("span", {}, `· ${ed.motivo || "Revisa humedad, C/N o agrega volteos/seco."}`)
        );
      }
    }
    const infoBox = $("#lab-region-info");
    if (infoBox) {
      const ctx = sim.contexto_regional;
      if (ctx) {
        const c = ctx.clima || {};
        infoBox.classList.remove("oculto");
        infoBox.replaceChildren(
          el("strong", {}, `Clima NASA POWER · ${ctx.municipio}, ${ctx.departamento}: `),
          `T media ${fmt(c.t2m_c, 1)} °C · HR ${fmt(c.rh2m_pct, 1)} % · Lluvia ${fmt(c.precip_anual_mm, 0)} mm/año `,
          c.url_fuente ? el("a", { href: c.url_fuente, target: "_blank", rel: "noopener" }, "Ver fuente") : null
        );
      } else {
        infoBox.classList.remove("oculto");
        infoBox.replaceChildren(
          el("strong", {}, "Clima base NASA POWER · Santa Cruz de la Sierra: "),
          "Serie diaria real 2025 (23,9 °C media anual · 71,2 % HR). Puedes elegir otro departamento o región arriba."
        );
      }
    }
    actualizarTituloActivoLab();
    pintarResultadoFinalLab();
    dibujarLab();
  } catch (e) {
    avisar(e.message);
  }
}

function pintarResultadoFinalLab() {
  const rf = ESTADO.lab.sim?.resultado_final;
  if (!rf) return;
  const ed = ESTADO.lab.sim?.estimacion_duracion;
  const titFinal = $("#lab-final-titulo");
  if (titFinal) {
    titFinal.textContent = ed?.dia_listo_estimado
      ? `Resultado final (Listo ~Día ${ed.dia_listo_estimado} · fin Día ${ed.dias_simulados})`
      : `Resultado final (Día ${ed?.dias_simulados || 56})`;
  }
  const bueno = rf.estado_final === "compost_estabilizado_estimado";
  const badge = $("#lab-final-badge");
  badge.className = `estado ${bueno ? "ok" : "no"}`;
  const etiquetas = {
    compost_estabilizado_estimado: "Composta buena estimada",
    fallo_anaerobico_humedad: "Fallo: exceso de humedad / anaeróbico",
    fallo_fria_seca: "Fallo: pila fría y seca",
    evolucion_incompleta: "Descomposición parcial",
  };
  badge.textContent = etiquetas[rf.estado_final] || rf.estado_final;
  $("#lab-final-resumen").textContent = rf.resumen;
  $("#lab-final-metricas").replaceChildren(
    el("div", {}, el("span", {}, "Masa inicial"), el("b", {}, `${fmt(rf.masa_inicial_kg)} kg`)),
    el("div", {}, el("span", {}, "Compost final est."), el("b", {}, `${fmt(rf.masa_final_kg)} kg`)),
    el("div", {}, el("span", {}, "Agua evaporada"), el("b", {}, `${fmt(rf.agua_perdida_kg)} kg`)),
    el("div", {}, el("span", {}, "MO degradada"), el("b", {}, `${fmt(rf.materia_organica_degradada_kg)} kg`)),
    el("div", {}, el("span", {}, "Reducción volumen"), el("b", {}, `${fmt(rf.reduccion_volumen_pct, 1)} %`)),
    el("div", {}, el("span", {}, "Temp. máxima"), el("b", {}, `${fmt(rf.temp_maxima_c, 1)} °C (${rf.dias_termofilos} d ≥45°)`))
  );
  $("#lab-final-alertas").replaceChildren(...(rf.alertas || []).map((a) => el("li", {}, a)));
}

function serieActivaLab() {
  if (ESTADO.lab.modo === "simulacion") {
    const frames = ESTADO.lab.sim?.frames || [];
    if (!frames.length) return null;
    return {
      esSim: true,
      frames,
      dias: frames.map((f) => f.dia),
      temperaturas: frames.map((f) => f.temp_c),
      humedades: frames.map((f) => f.humedad_pct),
      amb: frames.map((f) => f.temp_ambiente_c),
    };
  }
  const lcms = ESTADO.lab.refs?.lcms_temperaturas;
  if (!lcms?.temperaturas?.[ESTADO.lab.modo]) return null;
  const reps = lcms.temperaturas[ESTADO.lab.modo];
  const dias = lcms.dias;
  const temps = dias.map((_, i) => reps.reduce((s, r) => s + r[i], 0) / reps.length);
  return {
    esSim: false,
    dias,
    temperaturas: temps,
    humedades: dias.map(() => null),
    amb: lcms.temperaturas.ambiente || [],
    frames: dias.map((d, i) => ({
      dia: d,
      temp_c: temps[i],
      temp_ambiente_c: lcms.temperaturas.ambiente?.[i] ?? 25,
      humedad_pct: 58,
      oxigeno_pct: 16,
      masa_humeda_kg: 1000,
      vs_kg: 250,
      volumen_relativo_pct: 100 - i * 1.1,
      fase: temps[i] >= 45 ? "termofila" : d > 18 ? "enfriamiento" : "mesofila",
    })),
  };
}

function actualizarControlesModoLab() {
  const modo = ESTADO.lab.modoVisual === "integral" ? "integral" : "realista";
  ESTADO.lab.modoVisual = modo;
  $$("#lab-modos-bar .modo-lab-btn").forEach((b) => {
    const act = b.dataset.modo === modo;
    b.classList.toggle("activa", act);
    b.setAttribute("aria-selected", act ? "true" : "false");
  });
  const barOv = $("#lab-overlays-bar");
  const wrapOp = $("#lab-opacidad-wrap");
  if (!barOv) return;
  const esInt = modo === "integral";
  barOv.classList.toggle("oculto", !esInt);
  if (wrapOp) wrapOp.classList.toggle("oculto", !esInt || !ESTADO.lab.overlaysIntegral.termica);
  [
    ["#ov-int-termica", "termica"],
    ["#ov-int-oxigeno", "oxigeno"],
    ["#ov-int-humedad", "humedad"],
    ["#ov-int-quimica", "quimica"],
    ["#ov-int-micro", "micro"],
  ].forEach(([sel, k]) => {
    const inp = $(sel);
    if (inp) inp.checked = Boolean(ESTADO.lab.overlaysIntegral[k]);
  });
}

function pintarBarraModosLab() {
  const cont = $("#lab-modos-bar");
  if (!cont || !window.MinkaLabCiencia?.MODOS_VISUALES) return;
  cont.replaceChildren(
    ...window.MinkaLabCiencia.MODOS_VISUALES.map((m) => {
      const btn = el(
        "button",
        {
          type: "button",
          class: `modo-lab-btn${ESTADO.lab.modoVisual === m.id ? " activa" : ""}`,
          "data-modo": m.id,
          role: "tab",
          title: m.hint || m.nombre,
        },
        m.nombre
      );
      btn.addEventListener("click", () => {
        ESTADO.lab.modoVisual = m.id;
        actualizarControlesModoLab();
        dibujarLab();
      });
      return btn;
    })
  );
  actualizarControlesModoLab();
}

function activarOverlaysPorDiagnostico(diag) {
  const id = (diag?.diagnostico_id || "").toLowerCase();
  const txt = `${diag?.hipotesis || ""} ${diag?.accion || ""}`.toLowerCase();
  const ov = ESTADO.lab.overlaysIntegral;
  ov.termica = id.includes("fria") || id.includes("temp") || txt.includes("fría");
  ov.humedad = id.includes("hum") || txt.includes("encharc") || txt.includes("humedad");
  ov.oxigeno = id.includes("oxig") || id.includes("anaer") || id.includes("olor") || ov.humedad;
  ov.quimica = id.includes("cn") || txt.includes("amoniaco") || txt.includes("nitrógeno");
  ov.micro = false;
  if (!ov.termica && !ov.humedad && !ov.oxigeno && !ov.quimica) ov.termica = true;
}

async function irALabDesdeDoctor({ aplicarIntervencion = false } = {}) {
  const diag = ESTADO.doctor.ultimoDiag;
  if (!diag) return;
  activarOverlaysPorDiagnostico(diag);
  ESTADO.lab.modoVisual = "integral";
  ESTADO.lab.modo = "simulacion";
  if ($("#lab-modo")) $("#lab-modo").value = "simulacion";
  actualizarControlesModoLab();

  if (aplicarIntervencion && diag.intervencion_lab) {
    const prevRf = ESTADO.lab.sim?.resultado_final;
    if (prevRf && !ESTADO.lab.simPreDoctor) {
      ESTADO.lab.simPreDoctor = {
        etiqueta: "Antes de intervención",
        temp_maxima_c: prevRf.temp_maxima_c,
        dias_termofilos: prevRf.dias_termofilos,
        masa_final_kg: prevRf.masa_final_kg,
        estado_final: prevRf.estado_final,
      };
    }
    const iv = diag.intervencion_lab;
    ESTADO.lab.intervenciones.push(iv);
    pintarIntervencionesLab();
    irAPestana("lab");
    await ejecutarSimulacionLab();
    ESTADO.lab.diaFloat = Number(iv.dia) || 0;
    dibujarLab();
    avisar(`Intervención aplicada en Día ${iv.dia} en Lab 3D (Vista integral)`, true);
  } else {
    irAPestana("lab");
    if (diag.parametros?.dia_proceso != null && ESTADO.lab.sim?.frames?.length) {
      ESTADO.lab.diaFloat = Math.min(ESTADO.lab.sim.frames.length - 1, Math.max(0, Number(diag.parametros.dia_proceso)));
    }
    dibujarLab();
  }
}

function dibujarLab() {
  const serie = serieActivaLab();
  const modoChip = $("#lab-modo-chip");
  const notaEl = $("#lab-nota-origen");
  if (ESTADO.lab.modo === "simulacion") {
    const reg = ESTADO.lab.sim?.contexto_regional;
    const diasSim = ESTADO.lab.sim?.estimacion_duracion?.dias_simulados || (serie?.frames?.length ? serie.frames.length - 1 : 56);
    modoChip.className = "estado ok";
    modoChip.textContent = `Simulación física calibrada (6 capas · ${diasSim} días)`;
    notaEl.textContent = reg
      ? `Motor KMSWC + balance C/N · Clima NASA POWER (${reg.municipio}, ${reg.departamento})`
      : "Motor KMSWC + balance energético/C-N + clima NASA POWER (Santa Cruz)";
  } else {
    modoChip.className = "estado ok";
    modoChip.textContent = `Experimento real observado · LCMS-2024 (${ESTADO.lab.modo})`;
    notaEl.textContent = "DOI 10.17632/mszr2gddgj.1 (CC BY 4.0) · 35 días medidos";
  }

  const slider = $("#lab-slider-dia");
  const sliderLbl = $("#lab-slider-etiqueta");
  if (!serie || !serie.frames.length) {
    window.MinkaLabVisual.render3D($("#lab-3d-canvas"), null, ESTADO.lab.cam, 56, 0, { hudCanvas: $("#lab-3d-hud") });
    window.MinkaLabVisual.renderChart($("#lab-chart-canvas"), null, 0);
    return;
  }

  const maxIdx = serie.frames.length - 1;
  slider.min = "-10";
  slider.max = String(maxIdx);
  const rawDia = Math.max(-10, Math.min(maxIdx, ESTADO.lab.diaFloat));
  slider.value = String(rawDia);
  const fillFrac = rawDia < 0 ? Math.max(0.0, (rawDia + 10) / 10) : 1.0;
  const idx = Math.max(0, Math.min(maxIdx, Math.round(rawDia)));
  const f = serie.frames[idx];

  const faseTxt = {
    mesofila: "Fase mesófila",
    termofila: "Fase termófila (≥45 °C)",
    enfriamiento: "Enfriamiento",
    maduracion: "Maduración",
    detenida_fria: "Detenida / fría",
    hipoxica_anaerobica: "Hipóxica / anaeróbica",
  };
  const pctCompost = Math.round(f.progreso_compost_pct ?? (maxIdx > 0 ? (idx / maxIdx) * 100 : 0));
  if (rawDia < 0) {
    $("#lab-kpi-dia").textContent = "Armando caja";
    $("#lab-kpi-fase").textContent = ESTADO.lab.fillMode === "capas"
      ? `Poniendo por capas (${Math.round(fillFrac * 100)} %)`
      : `Poniendo todos (${Math.round(fillFrac * 100)} %)`;
    if (sliderLbl) sliderLbl.textContent = `Llenando (${Math.round(fillFrac * 100)} %)`;
  } else {
    $("#lab-kpi-dia").textContent = `Día ${f.dia}`;
    $("#lab-kpi-fase").textContent = faseTxt[f.fase] || f.fase;
    if (sliderLbl) sliderLbl.textContent = `Día ${f.dia}/${maxIdx} · ${pctCompost} % composta`;
  }
  $("#lab-kpi-temp").textContent = `${fmt(f.temp_c, 1)} °C`;
  $("#lab-kpi-amb").textContent = `Amb: ${fmt(f.temp_ambiente_c, 1)} °C`;
  $("#lab-kpi-hum-o2").textContent = `${fmt(f.humedad_pct, 1)} % · O₂ ${fmt(f.oxigeno_pct, 1)} %`;
  $("#lab-kpi-vol").textContent = `Volumen: ${fmt(f.volumen_relativo_pct, 0)} %`;
  $("#lab-kpi-masa").textContent = `${fmt(f.masa_humeda_kg, 0)} kg`;
  $("#lab-kpi-vs").textContent = `VS: ${fmt(f.vs_kg, 0)} kg`;

  const estadoInst = window.MinkaLabCiencia?.adaptarEstadoInstantaneo
    ? window.MinkaLabCiencia.adaptarEstadoInstantaneo(ESTADO.lab.sim, serie, rawDia, ESTADO.lab.kg)
    : null;

  window.MinkaLabVisual.render3D(
    $("#lab-3d-canvas"),
    f,
    ESTADO.lab.cam,
    maxIdx,
    ESTADO.lab.balance?.total_kg || 2000,
    {
      hudCanvas: $("#lab-3d-hud"),
      mixKg: ESTADO.lab.kg,
      personalizados: ESTADO.lab.personalizados,
      matPorClave: ESTADO.matPorClave,
      fillFrac,
      fillMode: ESTADO.lab.fillMode,
      diaFloat: rawDia,
      esCarga: rawDia < 0,
      estadoInst,
      paramIni: ESTADO.lab.sim?.parametros_iniciales,
      modoVisual: ESTADO.lab.modoVisual,
      opacidadTermica: ESTADO.lab.opacidadTermica,
      overlaysIntegral: ESTADO.lab.overlaysIntegral,
      capaSeleccionada: ESTADO.lab.capaSeleccionada,
      resaltarClave: ESTADO.lab.materialInspec,
      resaltarActivo: ESTADO.lab.resaltarInspec,
      zonaMicro: ESTADO.lab.zonaMicro,
      diaListoEst: ESTADO.lab.sim?.estimacion_duracion?.dia_listo_estimado,
      estadoFinal: ESTADO.lab.sim?.resultado_final?.estado_final,
      intervenciones: ESTADO.lab.intervenciones,
    }
  );
  window.MinkaLabVisual.renderChart($("#lab-chart-canvas"), serie, Math.max(0, rawDia));

  const panelCien = $("#lab-panel-cientifico");
  if (panelCien && window.MinkaLabCiencia?.renderPanelCientifico && estadoInst) {
    const ovStr = Object.entries(ESTADO.lab.overlaysIntegral).map(([k, v]) => `${k}${v ? 1 : 0}`).join("");
    const panelSig = [
      rawDia < 0 ? `L${Math.round(fillFrac * 20)}` : `D${idx}`,
      ESTADO.lab.modoVisual,
      ovStr,
      ESTADO.lab.verMolecular ? 1 : 0,
      ESTADO.lab.materialInspec || "",
      ESTADO.lab.resaltarInspec ? 1 : 0,
      ESTADO.lab.capaSeleccionada ?? "",
      ESTADO.lab.zonaMicro?.label || "",
      ESTADO.lab.sim?.resultado_final?.temp_maxima_c || 0,
      ESTADO.doctor.ultimoDiag?.diagnostico_id || "",
      ESTADO.lab.simPreDoctor ? 1 : 0,
      ESTADO.lab.intervenciones.length,
    ].join("|");
    if (panelCien._lastSig === panelSig) return;
    panelCien._lastSig = panelSig;

    window.MinkaLabCiencia.renderPanelCientifico({
      contenedor: panelCien,
      estadoInst,
      modoVisual: ESTADO.lab.modoVisual,
      overlaysIntegral: ESTADO.lab.overlaysIntegral,
      verMolecular: ESTADO.lab.verMolecular,
      onToggleMolecular: () => {
        ESTADO.lab.verMolecular = !ESTADO.lab.verMolecular;
        dibujarLab();
      },
      mixKg: ESTADO.lab.kg,
      matPorClave: ESTADO.matPorClave,
      persMap: ESTADO.lab.personalizados,
      materialInspecClave: ESTADO.lab.materialInspec,
      onSelectMaterial: (clave) => {
        ESTADO.lab.materialInspec = clave;
        ESTADO.lab.resaltarInspec = Boolean(clave);
        dibujarLab();
      },
      resaltarMaterial: ESTADO.lab.resaltarInspec,
      onToggleResaltar: () => {
        ESTADO.lab.resaltarInspec = !ESTADO.lab.resaltarInspec;
        dibujarLab();
      },
      capaSel: ESTADO.lab.capaSeleccionada,
      onSelectCapa: (idx) => {
        ESTADO.lab.capaSeleccionada = idx;
        ESTADO.lab.zonaMicro = { label: `Capa ${idx + 1}`, fracY: (idx + 0.5) / 6 };
        dibujarLab();
      },
      zonaMicro: ESTADO.lab.zonaMicro,
      diagDoctor: ESTADO.doctor.ultimoDiag,
      onSimularDoctorFix: () => irALabDesdeDoctor({ aplicarIntervencion: true }),
    });

    const pre = ESTADO.lab.simPreDoctor;
    const act = ESTADO.lab.sim?.resultado_final;
    if (pre && act) {
      const btnCerrar = el("button", { type: "button", class: "btn-secundario-chico" }, "Cerrar comparación");
      btnCerrar.addEventListener("click", () => {
        ESTADO.lab.simPreDoctor = null;
        dibujarLab();
      });
      panelCien.appendChild(
        el(
          "div",
          { class: "lab-sim-compare" },
          el(
            "div",
            { style: "display:flex;justify-content:space-between;align-items:center;gap:.5rem;flex-wrap:wrap" },
            el("strong", {}, "Comparación de simulación Doctor (antes vs después · lotes reales sin mutar)"),
            btnCerrar
          ),
          el(
            "div",
            { class: "compare-grid" },
            el("div", { class: "compare-cell" }, el("small", {}, "Temp. máx"), el("div", {}, el("b", {}, `${fmt(pre.temp_maxima_c, 1)}° → ${fmt(act.temp_maxima_c, 1)} °C`))),
            el("div", { class: "compare-cell" }, el("small", {}, "Días ≥45 °C"), el("div", {}, el("b", {}, `${pre.dias_termofilos} → ${act.dias_termofilos} d`))),
            el("div", { class: "compare-cell" }, el("small", {}, "Compost final est."), el("div", {}, el("b", {}, `${fmt(pre.masa_final_kg, 0)} → ${fmt(act.masa_final_kg, 0)} kg`))),
            el("div", { class: "compare-cell" }, el("small", {}, "Estado final"), el("div", {}, el("b", {}, act.estado_final)))
          )
        )
      );
    }
  }
}

function detenerTimelapse() {
  ESTADO.lab.playing = false;
  ESTADO.lab.stopAtZero = false;
  ESTADO.lab.lastTs = 0;
  $("#btn-lab-play").textContent = "▶ Reproducir timelapse";
}

function pasoTimelapse(ts) {
  if (!ESTADO.lab.playing) return;
  const serie = serieActivaLab();
  if (!serie || serie.frames.length <= 1) return detenerTimelapse();
  const maxIdx = serie.frames.length - 1;
  if (!ESTADO.lab.lastTs) ESTADO.lab.lastTs = ts;
  const dt = Math.min(0.08, (ts - ESTADO.lab.lastTs) / 1000);
  ESTADO.lab.lastTs = ts;
  let vel = ESTADO.lab.speed || 10;
  if (ESTADO.lab.diaFloat < 0) {
    if (ESTADO.lab.fillMode === "capas") {
      const nCapas = Object.values(ESTADO.lab.kg).filter((v) => Number(v) > 0).length || 3;
      vel = 10 / Math.max(2.6, nCapas * 1.45);
    } else {
      vel = 11.0;
    }
  }
  ESTADO.lab.diaFloat += dt * vel;
  if (ESTADO.lab.stopAtZero && ESTADO.lab.diaFloat >= 0) {
    ESTADO.lab.diaFloat = 0;
    dibujarLab();
    return detenerTimelapse();
  }
  if (ESTADO.lab.diaFloat >= maxIdx) {
    ESTADO.lab.diaFloat = maxIdx;
    detenerTimelapse();
  }
  dibujarLab();
  if (ESTADO.lab.playing) requestAnimationFrame(pasoTimelapse);
}

function reproducirTimelapseLab({ desdeInicio = false, hastaDia0 = false, fillMode = null } = {}) {
  const serie = serieActivaLab();
  if (!serie || serie.frames.length <= 1) return;
  if (fillMode) ESTADO.lab.fillMode = fillMode;
  if (desdeInicio || ESTADO.lab.diaFloat >= serie.frames.length - 1) {
    ESTADO.lab.diaFloat = -10;
  }
  ESTADO.lab.stopAtZero = Boolean(hastaDia0);
  ESTADO.lab.playing = true;
  ESTADO.lab.lastTs = 0;
  $("#btn-lab-play").textContent = hastaDia0 ? "Llenando..." : "Pausar";
  requestAnimationFrame(pasoTimelapse);
}

async function iniciarLab() {
  if (ESTADO.regionesData) {
    labRegionCtrl = vincularComboRegion({
      selDept: $("#lab-departamento"),
      inpRegion: $("#lab-region"),
      btnMenu: $("#btn-lab-region-menu"),
      menuEl: $("#lab-region-menu"),
      regionesData: ESTADO.regionesData,
      textoVacio: "Santa Cruz (estación NASA POWER diaria)",
      comboAttr: "lab-region",
      alElegir: () => {
        ESTADO.lab.regionEditadaManual = true;
        actualizarBotonSyncRegionLab();
        ejecutarSimulacionLab();
      },
      alCambiarDept: () => {
        ESTADO.lab.regionEditadaManual = true;
        actualizarBotonSyncRegionLab();
        ejecutarSimulacionLab();
      },
    });
  }
  $("#lab-region")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      ESTADO.lab.regionEditadaManual = true;
      $("#lab-region-menu")?.classList.add("oculto");
      ejecutarSimulacionLab();
    }
  });
  $("#btn-lab-region-mezcla")?.addEventListener("click", () => {
    aplicarRegionDeMezclaALab();
    ejecutarSimulacionLab();
  });

  sincronizarLabDesdeMezcla({ usarRegionDeMezcla: true, forzarKg: true });
  pintarBarraModosLab();
  pintarIntervencionesLab();

  const [refs, cal] = await Promise.all([api("/api/lab/referencias"), api("/api/lab/calibracion")]);
  ESTADO.lab.refs = refs;
  const rp = cal.resumen_promedio;
  $("#lab-calibracion-box").replaceChildren(
    el("p", { class: "ayuda" }, cal.protocolo),
    el(
      "table",
      { class: "tabla-simple" },
      el("thead", {}, el("tr", {}, el("th", {}, "Modelo"), el("th", {}, "MAE promedio (lotes independientes)"))),
      el(
        "tbody",
        {},
        el("tr", {}, el("td", {}, "Curva ambiente (sin física)"), el("td", {}, `${fmt(rp.mae_ambiente_c, 2)} °C`)),
        el("tr", {}, el("td", {}, "KMSWC sin calibrar"), el("td", {}, `${fmt(rp.mae_kmswc_sin_calibrar_c, 2)} °C`)),
        el("tr", {}, el("td", {}, el("b", {}, "Minka Lab calibrado")), el("td", {}, el("b", {}, `${fmt(rp.mae_calibrado_c, 2)} °C`)))
      )
    ),
    el("p", { class: "fuente" }, cal.nota)
  );

  $$(".presets-lab button").forEach((b) =>
    b.addEventListener("click", () => {
      const p = b.dataset.preset;
      ESTADO.lab.kg = {};
      if (p === "optima") {
        ESTADO.lab.kg = { verduras: 1200, cascarilla_arroz: 900, hojas_secas: 400, residuo_tomate: 500 };
        $("#lab-aireacion").value = "normal";
      } else if (p === "humeda") {
        ESTADO.lab.kg = { verduras: 2300, cascarilla_arroz: 100 };
        $("#lab-aireacion").value = "pasiva_baja";
      } else {
        ESTADO.lab.kg = { cascarilla_arroz: 1700, verduras: 300 };
        $("#lab-aireacion").value = "normal";
      }
      ESTADO.lab.comboActivaId = `preset-${p}`;
      ESTADO.lab.etiquetaMezcla = b.textContent;
      ESTADO.lab.editadaManual = false;
      ESTADO.lab.simPreDoctor = null;
      ESTADO.lab.diaFloat = 0;
      pintarSelectorCombinacionesLab();
      pintarSlidersLab();
      ejecutarSimulacionLab();
    })
  );

  $("#btn-lab-demo").addEventListener("click", () => {
    ESTADO.lab.editadaManual = false;
    ESTADO.lab.regionEditadaManual = false;
    sincronizarLabDesdeMezcla({ usarRegionDeMezcla: true, comboId: "opt", forzarKg: true });
    ejecutarSimulacionLab();
  });
  $("#lab-clima").addEventListener("change", () => {
    ESTADO.lab.climaEditadoManual = true;
    ejecutarSimulacionLab();
  });
  $("#lab-aireacion").addEventListener("change", ejecutarSimulacionLab);
  $("#lab-protegida").addEventListener("change", ejecutarSimulacionLab);
  $("#lab-modo").addEventListener("change", (e) => {
    ESTADO.lab.modo = e.target.value;
    ESTADO.lab.diaFloat = 0;
    detenerTimelapse();
    dibujarLab();
  });

  $("#btn-iv-agregar").addEventListener("click", () => {
    ESTADO.lab.intervenciones.push({
      dia: Number($("#iv-dia").value) || 10,
      tipo: $("#iv-tipo").value,
      cantidad: Number($("#iv-cantidad").value) || 0,
      material_clave: "cascarilla_arroz",
    });
    pintarIntervencionesLab();
    ejecutarSimulacionLab();
  });
  $("#btn-iv-limpiar").addEventListener("click", () => {
    ESTADO.lab.intervenciones = [];
    ESTADO.lab.simPreDoctor = null;
    pintarIntervencionesLab();
    ejecutarSimulacionLab();
  });

  $("#lab-termica-opacidad")?.addEventListener("input", (e) => {
    ESTADO.lab.opacidadTermica = Number(e.target.value) || 0.58;
    const valLbl = $("#lab-termica-opacidad-val");
    if (valLbl) valLbl.textContent = `${Math.round(ESTADO.lab.opacidadTermica * 100)} %`;
    dibujarLab();
  });
  [
    ["#ov-int-termica", "termica"],
    ["#ov-int-oxigeno", "oxigeno"],
    ["#ov-int-humedad", "humedad"],
    ["#ov-int-quimica", "quimica"],
    ["#ov-int-micro", "micro"],
  ].forEach(([sel, key]) => {
    $(sel)?.addEventListener("change", (e) => {
      ESTADO.lab.overlaysIntegral[key] = Boolean(e.target.checked);
      actualizarControlesModoLab();
      dibujarLab();
    });
  });

  $("#btn-lab-por-capas").addEventListener("click", () => {
    reproducirTimelapseLab({ desdeInicio: true, hastaDia0: true, fillMode: "capas" });
  });
  $("#btn-lab-todos").addEventListener("click", () => {
    reproducirTimelapseLab({ desdeInicio: true, hastaDia0: true, fillMode: "todos" });
  });
  $("#btn-lab-play").addEventListener("click", () => {
    if (ESTADO.lab.playing) return detenerTimelapse();
    const maxIdx = (serieActivaLab()?.frames?.length || 1) - 1;
    const alFinal = ESTADO.lab.diaFloat >= maxIdx;
    if (alFinal) ESTADO.lab.diaFloat = 0;
    reproducirTimelapseLab({ desdeInicio: ESTADO.lab.diaFloat < 0 });
  });
  $("#lab-slider-dia").addEventListener("input", (e) => {
    detenerTimelapse();
    ESTADO.lab.diaFloat = Number(e.target.value) || 0;
    dibujarLab();
  });
  $$(".vel-btn").forEach((b) =>
    b.addEventListener("click", () => {
      ESTADO.lab.speed = Number(b.dataset.vel) || 10;
      $$(".vel-btn").forEach((x) => x.classList.toggle("activa", x === b));
    })
  );
  $("#lab-corte").addEventListener("change", (e) => {
    ESTADO.lab.cam.cutaway = e.target.checked;
    dibujarLab();
  });
  $("#btn-3d-centrar").addEventListener("click", () => {
    ESTADO.lab.cam.yaw = -0.62;
    ESTADO.lab.cam.pitch = 0.48;
    ESTADO.lab.cam.zoom = 1.0;
    dibujarLab();
  });

  // Rotación, zoom (rueda y pellizco táctil) y clic de inspección sobre canvas 3D
  const c3d = $("#lab-3d-canvas");
  let ptrDownPos = null;
  let resizeRaf = 0;
  if (typeof ResizeObserver !== "undefined" && c3d) {
    new ResizeObserver(() => {
      if (!$("#vista-lab")?.classList.contains("activa")) return;
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => dibujarLab());
    }).observe(c3d);
  }
  const distPts = (m) => {
    const pts = [...m.values()];
    return pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
  };
  c3d.addEventListener("pointerdown", (e) => {
    c3d.setPointerCapture(e.pointerId);
    ptrDownPos = { x: e.clientX, y: e.clientY };
    ESTADO.lab.cam.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ESTADO.lab.cam.pointers.size === 2) {
      ESTADO.lab.cam.pinch = distPts(ESTADO.lab.cam.pointers);
    }
  });
  c3d.addEventListener("pointermove", (e) => {
    if (!ESTADO.lab.cam.pointers.has(e.pointerId)) return;
    const prev = ESTADO.lab.cam.pointers.get(e.pointerId);
    ESTADO.lab.cam.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ESTADO.lab.cam.pointers.size === 2) {
      const d = distPts(ESTADO.lab.cam.pointers);
      if (ESTADO.lab.cam.pinch > 10 && d > 10) {
        ESTADO.lab.cam.zoom = Math.max(0.55, Math.min(2.3, ESTADO.lab.cam.zoom * (d / ESTADO.lab.cam.pinch)));
        dibujarLab();
      }
      ESTADO.lab.cam.pinch = d;
      ptrDownPos = null;
      return;
    }
    if (ESTADO.lab.cam.pointers.size === 1) {
      ESTADO.lab.cam.yaw += (e.clientX - prev.x) * 0.0085;
      ESTADO.lab.cam.pitch = Math.max(0.14, Math.min(1.36, ESTADO.lab.cam.pitch + (e.clientY - prev.y) * 0.0075));
      dibujarLab();
    }
  });
  const finPtr = (e) => {
    const wasTap = ptrDownPos && ESTADO.lab.cam.pointers.size <= 1 && Math.hypot(e.clientX - ptrDownPos.x, e.clientY - ptrDownPos.y) < 5;
    ptrDownPos = null;
    ESTADO.lab.cam.pointers.delete(e.pointerId);
    if (ESTADO.lab.cam.pointers.size < 2) ESTADO.lab.cam.pinch = null;
    if (wasTap && window.MinkaLabVisual?.hitTest) {
      const rect = c3d.getBoundingClientRect();
      const hit = window.MinkaLabVisual.hitTest(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        if (hit.clave) {
          ESTADO.lab.materialInspec = hit.clave;
          ESTADO.lab.resaltarInspec = true;
        }
        if (hit.capaIdx != null) ESTADO.lab.capaSeleccionada = hit.capaIdx;
        if (hit.fracY != null) ESTADO.lab.zonaMicro = { label: hit.zonaLabel || "Zona", fracY: hit.fracY };
        dibujarLab();
      }
    }
  };
  c3d.addEventListener("pointerup", finPtr);
  c3d.addEventListener("pointercancel", (e) => {
    ptrDownPos = null;
    ESTADO.lab.cam.pinch = null;
    ESTADO.lab.cam.pointers.delete(e.pointerId);
  });
  c3d.addEventListener("wheel", (e) => {
    e.preventDefault();
    ESTADO.lab.cam.zoom = Math.max(0.55, Math.min(2.3, ESTADO.lab.cam.zoom * (e.deltaY < 0 ? 1.08 : 0.92)));
    dibujarLab();
  }, { passive: false });

  $("#lab-chart-canvas").addEventListener("pointerdown", (e) => {
    const serie = serieActivaLab();
    if (!serie || serie.frames.length <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const diaClick = window.MinkaLabVisual?.chartDayAtX
      ? window.MinkaLabVisual.chartDayAtX(e.currentTarget, e.clientX - rect.left)
      : Math.round(Math.max(0, Math.min(1, (e.clientX - rect.left - 38) / Math.max(1, rect.width - 54))) * (serie.frames.length - 1));
    detenerTimelapse();
    ESTADO.lab.diaFloat = Math.round(diaClick);
    dibujarLab();
  });

  $("#btn-lab-a-doctor").addEventListener("click", () => {
    const serie = serieActivaLab();
    const f = serie?.frames?.[Math.round(ESTADO.lab.diaFloat)];
    if (f) {
      $("#doc-dia").value = f.dia;
      $("#doc-humedad").value = Number(f.humedad_pct).toFixed(1);
      $("#doc-temp").value = Number(f.temp_c).toFixed(1);
      $("#doc-masa").value = Math.round(f.masa_humeda_kg);
      const rf = ESTADO.lab.sim?.resultado_final;
      if (rf?.estado_final === "fallo_anaerobico_humedad") {
        $("#doc-texto").value = "La pila presenta exceso de humedad, bajo oxígeno y riesgo de mal olor.";
      } else if (rf?.estado_final === "fallo_fria_seca") {
        $("#doc-texto").value = "La mezcla está fría y seca, no levanta temperatura.";
      }
    }
    irAPestana("doctor");
  });

  $("#btn-lab-a-agro").addEventListener("click", () => {
    const rf = ESTADO.lab.sim?.resultado_final;
    if (rf?.masa_final_kg) $("#agr-compost-kg").value = Math.round(rf.masa_final_kg);
    irAPestana("agricultura");
    $("#form-agricultura").dispatchEvent(new Event("submit"));
  });

  await ejecutarSimulacionLab();
}

/* ==================== 3. DOCTOR (BIO DOCTOR) ==================== */
const SINTOMAS_CHIPS = [
  "Mal olor a putrefacción y falta de aireación",
  "Olor picante a amoníaco",
  "Exceso de humedad por lluvia o lixiviado",
  "Pila fría y seca, no calienta",
  "Temperatura excesiva arriba de 68 °C",
  "Moscas sobre restos en superficie",
  "¿Qué bacteria tiene esta composta?",
];

async function iniciarDoctor() {
  $("#doc-chips").replaceChildren(
    ...SINTOMAS_CHIPS.map((s) =>
      el("button", {
        type: "button",
        class: "chip-btn",
        onclick: () => {
          $("#doc-texto").value = s;
        },
      }, s)
    )
  );

  const [ctrl, evalRes] = await Promise.all([api("/api/doctor/control"), api("/api/doctor/evaluacion")]);
  $("#doc-plan-control").replaceChildren(...ctrl.pasos.map((p) => el("li", {}, String(p).replace(/^\d+\.\s*/, ""))));
  $("#doc-eval-box").replaceChildren(
    el("p", { class: "ayuda" }, `Exactitud sobre ${evalRes.n_casos} casos verificados: Doctor RAG ${evalRes.exactitud_doctor_pct} % vs Reglas simples ${evalRes.exactitud_baseline_pct} % (abstenciones correctas ${evalRes.abstenciones_correctas}).`),
    el(
      "table",
      { class: "tabla-simple" },
      el("thead", {}, el("tr", {}, el("th", {}, "Caso"), el("th", {}, "Esperado"), el("th", {}, "Reglas"), el("th", {}, "Doctor RAG"))),
      el(
        "tbody",
        {},
        evalRes.detalle.map((d) =>
          el(
            "tr",
            {},
            el("td", {}, d.id),
            el("td", {}, d.esperado),
            el("td", { style: d.ok_baseline ? "" : "color:var(--alerta)" }, d.baseline_reglas),
            el("td", { style: "color:var(--verde);font-weight:600" }, d.doctor)
          )
        )
      )
    )
  );

  try {
    const raw = localStorage.getItem("minka_doctor_hist_v1");
    ESTADO.doctor.historial = raw ? JSON.parse(raw) : [];
  } catch {
    ESTADO.doctor.historial = [];
  }
  pintarHistorialDoctor();

  $("#btn-doc-desde-lab").addEventListener("click", () => {
    const serie = serieActivaLab();
    const f = serie?.frames?.[Math.round(ESTADO.lab.diaFloat)];
    if (f) {
      $("#doc-dia").value = f.dia;
      $("#doc-humedad").value = Number(f.humedad_pct).toFixed(1);
      $("#doc-temp").value = Number(f.temp_c).toFixed(1);
      $("#doc-masa").value = Math.round(f.masa_humeda_kg);
      avisar("Valores actuales del Lab 3D copiados", true);
    }
  });

  $("#btn-doc-limpiar-hist").addEventListener("click", () => {
    ESTADO.doctor.historial = [];
    localStorage.removeItem("minka_doctor_hist_v1");
    pintarHistorialDoctor();
  });

  $("#form-doctor").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      texto: $("#doc-texto").value,
      humedad_pct: $("#doc-humedad").value === "" ? null : Number($("#doc-humedad").value),
      temperatura_c: $("#doc-temp").value === "" ? null : Number($("#doc-temp").value),
      masa_lote_kg: $("#doc-masa").value === "" ? null : Number($("#doc-masa").value),
      material_seco_clave: $("#doc-seco").value,
      dia_proceso: $("#doc-dia").value === "" ? null : Number($("#doc-dia").value),
    };
    try {
      const res = await api("/api/doctor/diagnosticar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      ESTADO.doctor.ultimoDiag = res;
      $("#doc-resultado").classList.remove("oculto");
      const badge = $("#doc-estado-badge");
      badge.className = `estado ${res.estado === "orientacion" ? "ok" : "no"}`;
      badge.textContent = res.estado === "orientacion" ? `Orientación · MMAyA p. ${res.pagina}` : "Abstención segura";

      $("#doc-res-cuerpo").replaceChildren(
        el("p", {}, el("b", {}, "Hipótesis: "), res.hipotesis),
        el("p", {}, el("b", {}, "Verificar primero: "), res.verificar_primero),
        el("p", {}, el("b", {}, "Acción recomendada: "), res.accion),
        el("p", {}, el("b", {}, "Contraindicación: "), res.contraindicacion),
        el("p", {}, el("b", {}, "Plan de control: "), res.control),
        el("p", { class: "fuente" }, `Fuente: ${res.fuente}${res.pagina ? ` (pág. ${res.pagina})` : ""}`)
      );

      const corrBox = $("#doc-correccion-box");
      if (res.correccion_mezcla?.requiere_ajuste_humedad) {
        const cm = res.correccion_mezcla;
        corrBox.classList.remove("oculto");
        corrBox.replaceChildren(
          el("b", {}, `Corrección calculada (Minka Mezcla): agregar ${fmt(cm.kg_agregar, 1)} kg de ${cm.material_nombre}`),
          el("div", {}, `Humedad estimada resultante: ${fmt(cm.humedad_resultante_pct, 1)} % · Masa final lote: ${fmt(cm.masa_final_kg, 0)} kg`),
          el("small", {}, cm.nota)
        );
      } else {
        corrBox.classList.add("oculto");
      }

      const btnFix = $("#btn-doc-simular-fix");
      btnFix.classList.toggle("oculto", !res.intervencion_lab);
      const btnVerLab = $("#btn-doc-ver-lab");
      if (btnVerLab) btnVerLab.classList.toggle("oculto", res.estado !== "orientacion");

      ESTADO.doctor.historial.unshift({
        fecha: new Date().toLocaleString("es-BO"),
        lote: $("#doc-lote").value || "LOTE",
        texto: payload.texto,
        estado: res.estado,
        accion: res.accion,
      });
      ESTADO.doctor.historial = ESTADO.doctor.historial.slice(0, 15);
      localStorage.setItem("minka_doctor_hist_v1", JSON.stringify(ESTADO.doctor.historial));
      pintarHistorialDoctor();
    } catch (err) {
      avisar(err.message);
    }
  });

  $("#btn-doc-ver-lab")?.addEventListener("click", () => irALabDesdeDoctor({ aplicarIntervencion: false }));
  $("#btn-doc-simular-fix").addEventListener("click", () => irALabDesdeDoctor({ aplicarIntervencion: true }));
}

function pintarHistorialDoctor() {
  const box = $("#doc-historial");
  if (!ESTADO.doctor.historial.length) {
    box.replaceChildren(el("p", { class: "ayuda" }, "Todavía no hay reportes registrados."));
    return;
  }
  box.replaceChildren(
    ...ESTADO.doctor.historial.map((h) =>
      el(
        "div",
        { class: "hist-item" },
        el("div", { style: "display:flex;justify-content:space-between;font-weight:600" }, el("span", {}, h.lote), el("span", {}, h.fecha)),
        el("div", {}, h.texto),
        el("small", { class: "ayuda-inline" }, `→ ${h.accion}`)
      )
    )
  );
}
/* ---------- Territorio ---------- */
// Esri no tiene más detalle que z17 en gran parte de Santa Cruz: desde ahí se amplía la última imagen disponible.
const BASES = {
  satelite: {
    tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
    attribution: "Imagen © Esri, Maxar, Earthstar Geographics",
    maxzoom: 17,
  },
  calles: {
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    attribution: "© OpenStreetMap contributors",
    maxzoom: 19,
  },
};
const VISTA_INICIAL = { center: [-62.6, -17.4], zoom: 6.3 };
const COLOR_TIPO = { A: "#4b1d6b", B: "#7a4fa3", C: "#ab8fd0", R: "#d9cdee" };
const NS = "http://www.w3.org/2000/svg";

let mapa = null;
let mapaListo = null;
let SITIOS = [];
let POR_ID = {};
let EVALUACION = null;
let CRECIMIENTO = { sitios: {} };
let ANIOS = [];
const estado = {
  filtro: "todos",
  orden: "crece",
  texto: "",
  sitio: null,
  anio: null,
  comparar: false,
  capas: { imagen: true, ia: true, ref: true },
  temporizador: null,
};

const urlEditor = (lat, lon) =>
  `https://www.openstreetmap.org/edit?editor=id#background=EsriWorldImagery&map=17.00/${lat.toFixed(5)}/${lon.toFixed(5)}`;
const capa = (v) => ["==", ["get", "capa"], v];
const delSitio = (id) => ["==", ["get", "sitio_id"], id];
const fechaCorta = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-BO", { day: "numeric", month: "short" });

function s(tag, attrs = {}, ...hijos) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const h of hijos.flat()) if (h != null) e.append(h instanceof Node ? h : document.createTextNode(String(h)));
  return e;
}

const serieDe = (id) => CRECIMIENTO.sitios[id]?.area_ha_por_anio || {};
const revisarDe = (id) => CRECIMIENTO.sitios[id]?.revisar || null;

function resumenSerie(id, { aunqueNoConfiable = false } = {}) {
  if (revisarDe(id) && !aunqueNoConfiable) return null;
  const serie = serieDe(id);
  const anios = Object.keys(serie).map(Number).sort((a, b) => a - b);
  if (!anios.length) return null;
  const ini = serie[anios[0]];
  const fin = serie[anios.at(-1)];
  return { anios, ini, fin, cambio: fin - ini, pct: ini >= 1 ? ((fin - ini) / ini) * 100 : null };
}

function textoCambio(r) {
  const signo = r.cambio >= 0 ? "+" : "−";
  const pct = r.pct == null ? "" : ` (${signo}${fmt(Math.abs(r.pct))} %)`;
  return `${signo}${fmt(Math.abs(r.cambio), 1)} ha${pct} entre ${r.anios[0]} y ${r.anios.at(-1)}`;
}

function grafico(serie, { W = 320, H = 130, grande = true, activo = null, alElegir = null } = {}) {
  const anios = Object.keys(serie).map(Number).sort((a, b) => a - b);
  const vals = anios.map((a) => serie[a]);
  const max = Math.max(...vals, 1);
  const m = grande ? { l: 22, r: 22, t: 22, b: 22 } : { l: 2, r: 2, t: 3, b: 3 };
  const x = (i) => m.l + (anios.length === 1 ? 0.5 : i / (anios.length - 1)) * (W - m.l - m.r);
  const y = (v) => H - m.b - (v / max) * (H - m.t - m.b);
  const pts = vals.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const g = s("svg", {
    viewBox: `0 0 ${W} ${H}`,
    class: grande ? "grafico" : "mini",
    role: "img",
    "aria-label": `Área estimada: ${anios.map((a, i) => `${a}, ${fmt(vals[i], 1)} ha`).join("; ")}`,
  });
  g.append(
    s("polygon", { class: "area", points: `${x(0)},${H - m.b} ${pts} ${x(vals.length - 1)},${H - m.b}` }),
    s("polyline", { class: "trazo", points: pts }),
  );
  if (!grande) return g;
  g.append(s("line", { class: "base", x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }));
  anios.forEach((a, i) => {
    const grupo = s(
      "g",
      { class: `punto-anio${a === activo ? " activo" : ""}`, tabindex: 0, role: "button", "aria-label": `Ver ${a}: ${fmt(vals[i], 1)} ha` },
      s("rect", { class: "zona", x: x(i) - 20, y: 0, width: 40, height: H }),
      s("circle", { cx: x(i), cy: y(vals[i]), r: a === activo ? 6 : 4 }),
      s("text", { class: "valor", x: x(i), y: y(vals[i]) - 10 }, fmt(vals[i], 1)),
      s("text", { class: "eje", x: x(i), y: H - 6 }, a),
    );
    if (alElegir) {
      grupo.addEventListener("click", () => alElegir(a));
      grupo.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          alElegir(a);
        }
      });
    }
    g.append(grupo);
  });
  return g;
}

/* Vista general */

function kpi(valor, texto) {
  return el("div", { class: "kpi" }, el("b", {}, valor), el("span", {}, texto));
}

function pintarKpis() {
  const rs = SITIOS.map((f) => resumenSerie(f.properties.id)).filter(Boolean);
  const porRevisar = SITIOS.length - rs.length;
  const total = rs.reduce((t, r) => t + r.fin, 0);
  const crecen = rs.filter((r) => r.cambio >= 0.5).length;
  const [a0, a1] = [ANIOS[0], ANIOS.at(-1)];
  $("#kpis").replaceChildren(
    kpi(fmt(SITIOS.length), "botaderos en el inventario"),
    kpi(`${fmt(total)} ha`, `área estimada en ${a1}`),
    kpi(fmt(crecen), `crecieron 0,5 ha o más desde ${a0}`),
  );
  $("#kpis-nota").textContent = `Estimado por IA sobre Sentinel-2, por validar con el técnico. ${porRevisar} sitios quedan fuera de las cifras porque su estimación no pasó los controles (filtro «Por revisar»).`;
}

function pintarEvaluacion() {
  const caja = $("#evaluacion");
  if (!EVALUACION) {
    caja.replaceChildren(
      el("summary", {}, "¿Qué tan confiable es la IA?"),
      el("p", { class: "ayuda" }, "Todavía no hay evaluación: dibujar contornos y correr scripts/evaluar_territorio.py."),
    );
    return;
  }
  const r = EVALUACION.resumen;
  const hayVan = r.iou_mediana_vanguardia != null;
  const wp = r.wilcoxon_p != null ? ` · Wilcoxon p = ${fmt(r.wilcoxon_p, 4)}` : "";
  caja.replaceChildren(
    el(
      "summary",
      {},
      el("span", { class: "titulo" }, "¿Qué tan confiable es la IA?"),
      el(
        "span",
        { class: "resumen-eval" },
        hayVan
          ? `Minka ${fmt(r.iou_mediana_rf, 2)} · DINOv2 ${fmt(r.iou_mediana_vanguardia, 2)} · Sin IA ${fmt(r.iou_mediana_umbral, 2)}`
          : `Coincidencia ${fmt(r.iou_mediana_rf, 2)} con IA · ${fmt(r.iou_mediana_umbral, 2)} sin IA`,
      ),
    ),
    el(
      "table",
      { class: "tabla-eval" },
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          el("th", {}, ""),
          el("th", {}, "Sin IA"),
          hayVan ? el("th", {}, "DINOv2") : null,
          el("th", {}, "Minka IA"),
        ),
      ),
      el(
        "tbody",
        {},
        el(
          "tr",
          {},
          el("td", {}, "Coincidencia (IoU)"),
          el("td", {}, fmt(r.iou_mediana_umbral, 2)),
          hayVan ? el("td", {}, fmt(r.iou_mediana_vanguardia, 2)) : null,
          el("td", { class: "mejor" }, fmt(r.iou_mediana_rf, 2)),
        ),
        el(
          "tr",
          {},
          el("td", {}, "Error de área"),
          el("td", {}, `${fmt(r.error_area_mediano_pct_umbral)} %`),
          hayVan ? el("td", {}, `${fmt(r.error_area_mediano_pct_vanguardia)} %`) : null,
          el("td", { class: "mejor" }, `${fmt(r.error_area_mediano_pct_rf)} %`),
        ),
      ),
    ),
    el(
      "p",
      { class: "ayuda" },
      hayVan
        ? "La tabla muestra las medianas frente a los contornos humanos. En cada prueba se reserva un sitio y se entrena con los demás."
        : "Coincidencia: cuánto se superpone el contorno calculado con el que dibujaron personas (1 = idéntico). Cada sitio se mide con un modelo que no lo vio al entrenar.",
    ),
    el("p", { class: "ayuda nota" }, `Minka IA supera al umbral sin IA en coincidencia en ${r.sitios_donde_gana_rf} de ${r.n_sitios} sitios${wp}. ${r.nota}`),
  );
}

function visibles() {
  const t = estado.texto.trim().toLowerCase();
  const lista = SITIOS.filter((f) => {
    const p = f.properties;
    const pasaFiltro = estado.filtro === "todos" || p.tipo === estado.filtro || (estado.filtro === "revisar" && (p.coordenada_dudosa || revisarDe(p.id))) || (estado.filtro === "referencia" && p.osm);
    return pasaFiltro && (!t || p.municipio.toLowerCase().includes(t));
  });
  const clave = {
    crece: (f) => resumenSerie(f.properties.id)?.cambio ?? -Infinity,
    area: (f) => resumenSerie(f.properties.id)?.fin ?? -Infinity,
    poblacion: (f) => f.properties.poblacion,
  }[estado.orden];
  return lista.sort((a, b) => clave(b) - clave(a));
}

function itemSitio(f) {
  const p = f.properties;
  const r = resumenSerie(p.id);
  const sube = r && r.cambio >= 0.05;
  const baja = r && r.cambio <= -0.05;
  return el(
    "li",
    {},
    el(
      "button",
      { class: "fila-sitio", onclick: () => abrirSitio(p.id) },
      el("span", { class: "punto", style: `background:${COLOR_TIPO[p.tipo]}` }),
      el(
        "span",
        { class: "nombre" },
        el("b", {}, p.municipio),
        el(
          "small",
          {},
          `Tipo ${p.tipo} · ${fmt(p.poblacion)} hab.`,
          p.osm ? el("span", { class: "chip osm" }, "Referencia") : null,
          p.coordenada_dudosa || revisarDe(p.id) ? el("span", { class: "chip dudosa" }, "Por revisar") : null,
        ),
      ),
      r ? grafico(serieDe(p.id), { W: 60, H: 24, grande: false }) : el("span"),
      el(
        "span",
        { class: "cifras" },
        el("b", {}, r ? `${fmt(r.fin, 1)} ha` : "—"),
        r ? el("small", { class: sube ? "sube" : "" }, `${sube ? "▲ +" : baja ? "▼ −" : "= "}${fmt(Math.abs(r.cambio), 1)} ha`) : null,
      ),
    ),
  );
}

function pintarLista() {
  const lista = visibles();
  $("#conteo").textContent = `${lista.length} de ${SITIOS.length} botaderos`;
  $("#sitios").replaceChildren(...lista.map(itemSitio));
  if (mapa?.getLayer("sitios")) {
    const ids = lista.map((f) => f.properties.id);
    mapa.setFilter("sitios", ["in", ["get", "id"], ["literal", ids]]);
  }
}

/* Ficha del sitio */

function textoFuente(c, anio) {
  const fechas = c?.escenas?.[anio];
  if (!fechas) return "";
  return `Imagen ${anio}: Copernicus Sentinel-2 (ESA), mediana de ${fechas.length} escenas sin nubes de época seca (${fechas.map(fechaCorta).join(", ")}), 10 m por píxel.`;
}

function lineaTiempo(anios) {
  const rango = el("input", { type: "range", id: "d-rango", min: 0, max: anios.length - 1, step: 1, value: anios.indexOf(estado.anio), "aria-label": "Año de la imagen" });
  rango.addEventListener("input", () => {
    detenerReproduccion();
    elegirAnio(anios[Number(rango.value)]);
  });
  return el(
    "div",
    { class: "linea-tiempo" },
    el("button", { id: "d-play", class: "play", type: "button", "aria-label": "Reproducir los años", onclick: alternarReproduccion }, "▶"),
    el("div", { class: "rango-caja" }, rango, el("div", { class: "marcas" }, anios.map((a) => el("span", {}, a)))),
  );
}

function conmutador(k, texto, clase) {
  return el(
    "label",
    { class: "conmutador" },
    el("input", {
      type: "checkbox",
      ...(estado.capas[k] ? { checked: "" } : {}),
      onchange: (e) => {
        estado.capas[k] = e.target.checked;
        actualizarMapa();
      },
    }),
    el("span", { class: `muestra ${clase}` }),
    texto,
  );
}

function tarjetaEval(ev) {
  const hayVan = ev.iou_vanguardia != null;
  const mejorIou = Math.max(ev.iou_rf, ev.iou_umbral, hayVan ? ev.iou_vanguardia : -1);
  return el(
    "div",
    { class: "d-eval" },
    el("h3", {}, `Medido contra la referencia (imagen ${ev.anio})`),
    el(
      "table",
      { class: "tabla-eval" },
      el("thead", {}, el("tr", {}, el("th", {}, "Contorno"), el("th", {}, "Área"), el("th", {}, "Coincidencia"))),
      el(
        "tbody",
        {},
        el("tr", {}, el("td", {}, "Humano (referencia)"), el("td", {}, `${fmt(ev.area_ref_ha, 1)} ha`), el("td", {}, "1,00")),
        el("tr", {}, el("td", {}, "Minka IA (RF SWIR)"), el("td", {}, `${fmt(ev.area_rf_ha, 1)} ha`), el("td", { class: ev.iou_rf === mejorIou ? "mejor" : "" }, fmt(ev.iou_rf, 2))),
        hayVan
          ? el("tr", {}, el("td", {}, "IA vanguardia (DINOv2)"), el("td", {}, `${fmt(ev.area_vanguardia_ha, 1)} ha`), el("td", { class: ev.iou_vanguardia === mejorIou ? "mejor" : "" }, fmt(ev.iou_vanguardia, 2)))
          : null,
        el("tr", {}, el("td", {}, "Sin IA (umbral)"), el("td", {}, `${fmt(ev.area_umbral_ha, 1)} ha`), el("td", { class: ev.iou_umbral === mejorIou ? "mejor" : "" }, fmt(ev.iou_umbral, 2))),
      ),
    ),
    el(
      "label",
      { class: "conmutador" },
      el("input", {
        type: "checkbox",
        ...(estado.comparar ? { checked: "" } : {}),
        onchange: (e) => {
          estado.comparar = e.target.checked;
          if (estado.comparar && ev.anio in serieDe(estado.sitio)) elegirAnio(ev.anio);
          else actualizarMapa();
        },
      }),
      hayVan ? "Ver los cuatro contornos en el mapa" : "Ver los tres contornos en el mapa",
    ),
  );
}

function pintarDetalle() {
  const f = POR_ID[estado.sitio];
  const p = f.properties;
  const revisar = revisarDe(p.id);
  const r = resumenSerie(p.id, { aunqueNoConfiable: true });
  const ev = EVALUACION?.por_sitio?.find((x) => x.sitio_id === p.id);
  const [lon, lat] = f.geometry.coordinates;
  $("#t-detalle").replaceChildren(
    ...[
    el("button", { class: "volver", type: "button", onclick: cerrarSitio }, "← Todos los botaderos"),
    el("div", { class: "d-titulo" }, el("h2", {}, p.municipio), el("span", { class: "chip" }, `Tipo ${p.tipo}`)),
    el("p", { class: "ayuda" }, `${fmt(p.poblacion)} habitantes · Inventario Nacional de Botaderos 2025`),
    revisar ? el("p", { class: "aviso" }, el("b", {}, "Estimación por revisar. "), revisar, " No se suma a las cifras generales.") : null,
    r
      ? [
          el("div", { class: "cifra", id: "d-cifra" }),
          el("div", { class: "d-estado" }, el("span", { class: revisar ? "chip dudosa" : "chip ia" }, revisar ? "Estimado por IA · no confiable" : "Estimado por IA · por validar"), el("span", { class: "cambio" }, textoCambio(r))),
          el("div", { id: "d-grafico" }),
          lineaTiempo(r.anios),
          el("div", { class: "d-capas" }, conmutador("imagen", "Imagen satelital del año", "img"), conmutador("ia", "Contorno calculado por la IA", "ia"), conmutador("ref", "Contorno dibujado por personas", "ref")),
        ]
      : el("p", { class: "ayuda" }, "Todavía no hay imágenes para este sitio: correr scripts/descargar_sentinel.py."),
    ev ? tarjetaEval(ev) : null,
    el(
      "div",
      { class: "accion" },
      ...bloqueEquipo(),
      p.osm ? el("p", { class: "fuente" }, "Este sitio ya tiene un contorno dibujado por personas en OpenStreetMap. Si dibujas uno, se usa el tuyo.") : null,
      el("a", { class: "enlace-osm", href: urlEditor(lat, lon), target: "_blank", rel: "noopener" }, p.osm ? "Ver el contorno en OpenStreetMap ↗" : "O dibujarlo en OpenStreetMap ↗"),
    ),
    el("p", { class: "fuente", id: "d-fuente" }),
    ]
      .flat()
      .filter((x) => x != null),
  );
  if (r) elegirAnio(estado.anio);
}

function elegirAnio(anio) {
  estado.anio = anio;
  const serie = serieDe(estado.sitio);
  const r = resumenSerie(estado.sitio, { aunqueNoConfiable: true });
  $("#d-cifra").replaceChildren(fmt(serie[anio], 1), " ", el("small", {}, `ha en ${anio}`));
  $("#d-grafico").replaceChildren(grafico(serie, { activo: anio, alElegir: (a) => (detenerReproduccion(), elegirAnio(a)) }));
  $("#d-rango").value = r.anios.indexOf(anio);
  $("#d-fuente").textContent = textoFuente(CRECIMIENTO.sitios[estado.sitio], anio);
  actualizarMapa();
}

function alternarReproduccion() {
  if (estado.temporizador) return detenerReproduccion();
  const anios = resumenSerie(estado.sitio, { aunqueNoConfiable: true }).anios;
  const paso = () => elegirAnio(anios[(anios.indexOf(estado.anio) + 1) % anios.length]);
  if (estado.anio === anios.at(-1)) elegirAnio(anios[0]);
  else paso();
  estado.temporizador = setInterval(paso, 1300);
  $("#d-play").textContent = "❚❚";
  $("#d-play").setAttribute("aria-label", "Pausar");
}

function detenerReproduccion() {
  clearInterval(estado.temporizador);
  estado.temporizador = null;
  const b = $("#d-play");
  if (b) {
    b.textContent = "▶";
    b.setAttribute("aria-label", "Reproducir los años");
  }
}

async function abrirSitio(id, { volar = true } = {}) {
  const f = POR_ID[id];
  if (!f) return;
  if (DIBUJO.activo) salirDibujo();
  detenerReproduccion();
  estado.sitio = id;
  estado.comparar = false;
  estado.anio = resumenSerie(id, { aunqueNoConfiable: true })?.anios.at(-1) ?? null;
  await mapaListo;
  $("#t-general").classList.add("oculto");
  $("#t-detalle").classList.remove("oculto");
  $(".panel-t").scrollTop = 0;
  pintarDetalle();
  actualizarMapa();
  $(".leyenda").open = false;
  if (volar) mapa.flyTo({ center: f.geometry.coordinates, zoom: 14.8, speed: 1.8 });
  history.replaceState(null, "", `#territorio/${id}`);
}

function cerrarSitio() {
  if (DIBUJO.activo) salirDibujo();
  detenerReproduccion();
  estado.sitio = null;
  $("#t-detalle").classList.add("oculto");
  $("#t-general").classList.remove("oculto");
  actualizarMapa();
  mapa.flyTo({ ...VISTA_INICIAL, speed: 1.8 });
  history.replaceState(null, "", "#territorio");
}

/* Mapa */

function actualizarMapa() {
  if (!mapa?.getLayer("sitios")) return;
  const id = estado.sitio;
  const c = id && CRECIMIENTO.sitios[id];
  const ver = (capaId, si) => mapa.setLayoutProperty(capaId, "visibility", si ? "visible" : "none");

  const conImagen = Boolean(c?.esquinas && estado.anio && estado.capas.imagen);
  if (conImagen) mapa.getSource("s2").updateImage({ url: `/imagenes/${id}/${estado.anio}.jpg`, coordinates: c.esquinas });
  ver("s2", conImagen);

  const anioContorno = id ? estado.anio : ANIOS.at(-1);
  mapa.setFilter("c-estimado", ["all", capa("estimado"), ["==", ["get", "anio"], anioContorno], ...(id ? [delSitio(id)] : [])]);
  ver("c-estimado", !id || (estado.capas.ia && !estado.comparar));

  const comparar = Boolean(id && estado.comparar);
  for (const [k, nombre] of [["umbral", "umbral"], ["vanguardia", "vanguardia"], ["rf-relleno", "rf"], ["rf", "rf"], ["ref", "referencia"]]) {
    mapa.setFilter(`c-${k}`, ["all", capa(nombre), delSitio(id || "")]);
    ver(`c-${k}`, comparar);
  }
  const ref = !id || estado.capas.ref;
  ver("ref-relleno", ref && !comparar);
  ver("ref-borde", ref && !comparar);
  if (mapa.getLayer("equipo-borde")) {
    ver("equipo-relleno", (ref && !comparar) || DIBUJO.activo);
    ver("equipo-borde", (ref && !comparar) || DIBUJO.activo);
  }

  mapa.setFilter("sitio-activo", ["==", ["get", "id"], id || ""]);
  const sello = $("#sello-anio");
  sello.classList.toggle("oculto", !id || !estado.anio);
  const texto = comparar ? "humano (naranja) · Minka IA (morado) · DINOv2 (turquesa) · sin IA (punteado)" : "contorno estimado por IA";
  if (id && estado.anio) sello.replaceChildren(el("b", {}, estado.anio), el("span", {}, conImagen ? `Sentinel-2 · ${texto}` : texto));
  if (DIBUJO.activo) ocultarIA();
}

function cercaDePoligono(lon, lat, poligonos) {
  // Un sitio tiene referencia si algún contorno de OSM está a menos de ~1 km.
  return poligonos.some((p) =>
    p.geometry.coordinates[0].some(([x, y]) => Math.hypot((x - lon) * Math.cos((lat * Math.PI) / 180), y - lat) < 0.009),
  );
}

function crearMapa(referencia, contornos) {
  if (typeof maplibregl === "undefined") {
    mapaListo = Promise.resolve();
    avisar("MapLibre no está disponible sin conexión; mostrando lista de sitios.");
    return;
  }
  mapa = new maplibregl.Map({
    container: "mapa",
    ...VISTA_INICIAL,
    maxZoom: 18,
    attributionControl: { compact: true },
    style: {
      version: 8,
      sources: {
        satelite: { type: "raster", tileSize: 256, ...BASES.satelite },
        calles: { type: "raster", tileSize: 256, ...BASES.calles },
      },
      layers: [
        { id: "satelite", type: "raster", source: "satelite" },
        { id: "calles", type: "raster", source: "calles", layout: { visibility: "none" } },
      ],
    },
  });
  mapa.on("error", (e) => avisar(`Mapa: ${e.error?.message || e.error}`));
  mapa.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "top-right");
  mapa.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");

  mapaListo = new Promise((listo) =>
    mapa.on("load", () => {
      const primero = Object.values(CRECIMIENTO.sitios).find((c) => c.esquinas);
      mapa.addSource("s2", {
        type: "image",
        url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
        coordinates: primero?.esquinas || [[-63, -17], [-62.99, -17], [-62.99, -17.01], [-63, -17.01]],
      });
      mapa.addLayer({ id: "s2", type: "raster", source: "s2", layout: { visibility: "none" }, paint: { "raster-fade-duration": 0 } });

      mapa.addSource("referencia", { type: "geojson", data: referencia, attribution: "Contornos © OpenStreetMap (ODbL)" });
      mapa.addLayer({ id: "ref-relleno", type: "fill", source: "referencia", paint: { "fill-color": "#ff8c00", "fill-opacity": 0.18 } });
      mapa.addLayer({ id: "ref-borde", type: "line", source: "referencia", paint: { "line-color": "#ff8c00", "line-width": 2.4 } });

      mapa.addSource("contornos", { type: "geojson", data: contornos, attribution: "Sentinel-2 © Copernicus (ESA), modificado" });
      mapa.addLayer({ id: "c-estimado", type: "line", source: "contornos", filter: capa("estimado"), paint: { "line-color": "#c9a6ff", "line-width": 2.4, "line-dasharray": [2, 1.2] } });
      mapa.addLayer({ id: "c-umbral", type: "line", source: "contornos", filter: capa("umbral"), layout: { visibility: "none" }, paint: { "line-color": "#f2f2f2", "line-width": 2, "line-dasharray": [1, 1.2] } });
      mapa.addLayer({ id: "c-vanguardia", type: "line", source: "contornos", filter: capa("vanguardia"), layout: { visibility: "none" }, paint: { "line-color": "#0ea5a4", "line-width": 2.2, "line-dasharray": [4, 2] } });
      mapa.addLayer({ id: "c-rf-relleno", type: "fill", source: "contornos", filter: capa("rf"), layout: { visibility: "none" }, paint: { "fill-color": "#9b59ff", "fill-opacity": 0.25 } });
      mapa.addLayer({ id: "c-rf", type: "line", source: "contornos", filter: capa("rf"), layout: { visibility: "none" }, paint: { "line-color": "#9b59ff", "line-width": 2.4 } });
      mapa.addLayer({ id: "c-ref", type: "line", source: "contornos", filter: capa("referencia"), layout: { visibility: "none" }, paint: { "line-color": "#ff8c00", "line-width": 2.6 } });

      prepararCapasDibujo();
      mapa.addSource("sitios", { type: "geojson", data: { type: "FeatureCollection", features: SITIOS } });
      const opacidad = ["interpolate", ["linear"], ["zoom"], 12, 1, 14.5, 0.2];
      mapa.addLayer({
        id: "sitio-activo",
        type: "circle",
        source: "sitios",
        filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": 16, "circle-color": "rgba(255,255,255,0.25)", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2, "circle-opacity": opacidad, "circle-stroke-opacity": opacidad },
      });
      mapa.addLayer({
        id: "sitios",
        type: "circle",
        source: "sitios",
        paint: {
          "circle-radius": ["match", ["get", "tipo"], "A", 9, "B", 7, "C", 5.5, 4.5],
          "circle-color": ["match", ["get", "tipo"], "A", COLOR_TIPO.A, "B", COLOR_TIPO.B, "C", COLOR_TIPO.C, COLOR_TIPO.R],
          "circle-stroke-color": ["case", ["==", ["get", "coordenada_dudosa"], true], "#b4541a", "#ffffff"],
          "circle-stroke-width": ["case", ["==", ["get", "coordenada_dudosa"], true], 3, 2],
          "circle-opacity": opacidad,
          "circle-stroke-opacity": opacidad,
        },
      });

      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: "tip" });
      mapa.on("mousemove", "sitios", (e) => {
        if (DIBUJO.activo) return;
        const p = e.features[0].properties;
        const r = resumenSerie(p.id);
        mapa.getCanvas().style.cursor = "pointer";
        tip.setLngLat(e.features[0].geometry.coordinates).setDOMContent(el("div", {}, el("b", {}, p.municipio), r ? ` · ${fmt(r.fin, 1)} ha (IA)` : "")).addTo(mapa);
      });
      mapa.on("mouseleave", "sitios", () => {
        mapa.getCanvas().style.cursor = "";
        tip.remove();
      });
      mapa.on("click", "sitios", (e) => {
        if (DIBUJO.activo) return;
        tip.remove();
        abrirSitio(e.features[0].properties.id);
      });
      pintarLista();
      actualizarMapa();
      mapa.resize();
      listo();
    }),
  );

  $$(".capas button").forEach((b) =>
    b.addEventListener("click", () => {
      $$(".capas button").forEach((x) => x.classList.toggle("activa", x === b));
      for (const id of Object.keys(BASES)) mapa.setLayoutProperty(id, "visibility", id === b.dataset.base ? "visible" : "none");
    }),
  );
}

let inicioTerritorio = null;
function iniciarTerritorio() {
  if (mapa) mapa.resize();
  inicioTerritorio ??= cargarTerritorio();
  return inicioTerritorio;
}

async function cargarTerritorio() {
  const [sitios, referencia, contornos, evaluacion, crecimiento] = await Promise.all([
    api("/api/territorio/sitios"),
    api("/api/territorio/referencia"),
    api("/api/territorio/contornos"),
    api("/api/territorio/evaluacion"),
    api("/api/territorio/crecimiento"),
  ]);
  EVALUACION = evaluacion.resumen ? evaluacion : null;
  CRECIMIENTO = crecimiento;
  ANIOS = [...new Set(Object.values(crecimiento.sitios).flatMap((c) => Object.keys(c.area_ha_por_anio).map(Number)))].sort((a, b) => a - b);
  for (const f of sitios.features) {
    const [lon, lat] = f.geometry.coordinates;
    f.properties.osm = cercaDePoligono(lon, lat, referencia.features);
  }
  SITIOS = sitios.features;
  POR_ID = Object.fromEntries(SITIOS.map((f) => [f.properties.id, f]));

  pintarKpis();
  pintarEvaluacion();
  $("#filtros").replaceChildren(
    ...[
      ["todos", "Todos"],
      ["A", "Tipo A"],
      ["B", "Tipo B"],
      ["C", "Tipo C"],
      ["R", "Tipo R"],
      ["referencia", "Con referencia"],
      ["revisar", "Por revisar"],
    ].map(([v, t]) =>
      el(
        "button",
        {
          type: "button",
          class: v === estado.filtro ? "activa" : "",
          "aria-pressed": String(v === estado.filtro),
          onclick: (e) => {
            estado.filtro = v;
            $$("#filtros button").forEach((b) => {
              b.classList.toggle("activa", b === e.currentTarget);
              b.setAttribute("aria-pressed", String(b === e.currentTarget));
            });
            pintarLista();
          },
        },
        t,
      ),
    ),
  );
  $("#buscar").addEventListener("input", (e) => {
    estado.texto = e.target.value;
    pintarLista();
  });
  $("#orden").addEventListener("change", (e) => {
    estado.orden = e.target.value;
    pintarLista();
  });
  pintarLista();
  crearMapa(referencia, contornos);
  return mapaListo;
}


/* ---------- Conecta ---------- */
let MATERIALES = []; // perfiles para nombrar materiales en Conecta (se cargan con /api/materiales)
let mapaC = null;
let mapaCListo = null;
let MERCADOS = [];
let PLANTAS = [];
const marcadoresPlanta = {};
const estadoC = { origen: null, material: "verduras" };
const JSON_POST = { method: "POST", headers: { "Content-Type": "application/json" } };
const VACIO = { type: "FeatureCollection", features: [] };

const nombreMaterial = (clave) => MATERIALES.find((m) => m.clave === clave)?.nombre || clave;
const PARA_MEZCLAR = ["hojas_secas", "poda_arbustos", "cascarilla_arroz", "aserrin", "residuo_tomate", "pasto"];
// Distancia: por carretera (ruta OSRM) si se calculó; si no, estimada desde la línea recta.
const textoDist = (o) =>
  o.distancia_fuente !== "ruta"
    ? `≈ ${fmt(o.distancia_km, 1)} km (estimado)`
    : o.distancia_km < 0.1
      ? "en el mismo mercado"
      : `${fmt(o.distancia_km, 1)} km por carretera · ${fmt(o.minutos)} min`;
const listaKg = (obj) =>
  Object.entries(obj)
    .map(([c, kg]) => `${fmt(kg)} kg de ${nombreMaterial(c).toLowerCase()}`)
    .join(" y ");

// Capacidad libre de hoy en palabras; sin capacidad publicada ni reportada no se muestra "0 kg".
function textoLibre(p) {
  if (p.capacidad_kg_dia == null && !(p.capacidad_libre_kg > 0)) return "capacidad sin publicar";
  return `${fmt(p.capacidad_libre_kg)} kg libres hoy`;
}

function enlacesFuente(fuentes) {
  return fuentes.map((f) => el("li", {}, `${f.dato}. `, el("a", { href: f.url, target: "_blank", rel: "noopener" }, `${f.medio}, ${f.fecha}`)));
}

// Abre el reporte de una planta y pone el foco en el material que le falta. No rellena nada:
// los kg los ingresa quien opera la planta.
function irAReporte(plantaId, clave) {
  const panel = $("#c-reportes");
  const tarjeta = document.querySelector(`.reporte[data-planta="${plantaId}"]`);
  if (!panel || !tarjeta) return;
  panel.open = true;
  tarjeta.scrollIntoView({ behavior: "smooth", block: "center" });
  tarjeta.classList.remove("resaltar");
  void tarjeta.offsetWidth;
  tarjeta.classList.add("resaltar");
  const campo = tarjeta.querySelector(`input[data-clave="${clave}"]`) || tarjeta.querySelector("input[data-clave]");
  setTimeout(() => campo?.focus({ preventScroll: true }), 450);
}

function tarjetaReporte(p) {
  const entradas = {};
  const guardar = async () => {
    const stock = Object.fromEntries(Object.entries(entradas).map(([c, i]) => [c, Number(i.value) || 0]));
    try {
      await api(`/api/conecta/plantas/${p.id}/reporte`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ capacidad_libre_kg: Number(libre.value) || 0, stock }) });
      p.stock = stock;
      p.capacidad_libre_kg = Number(libre.value) || 0;
      estadoReporte();
      buscarPlanta();
    } catch (e) {
      avisar(e.message);
    }
  };
  const libre = el("input", { type: "number", min: "0", step: "any", value: p.capacidad_libre_kg, onchange: guardar, "aria-label": `Capacidad libre de ${p.nombre}` });
  return el(
    "div",
    { class: "reporte", "data-planta": p.id },
    el("div", { class: "reporte-cab" }, el("b", {}, p.nombre), el("span", { class: "chip", id: `rep-${p.id}` }, "")),
    el("p", { class: "fuente" }, `${p.operador}. ${p.metodo}. Recibe: ${p.recibe}.`),
    el("label", { class: "fila-rep" }, el("span", {}, "Capacidad libre hoy (kg)"), libre),
    el("p", { class: "fuente" }, p.capacidad_nota),
    p.mezcla === false
      ? el("p", { class: "fuente" }, "No hace compost: no usa material para mezclar. Solo reporta cuántos kg puede recibir hoy.")
      : [
          el("div", { class: "rep-titulo" }, "Material para mezclar que tiene hoy (kg)"),
          el(
            "div",
            { class: "rep-grilla" },
            PARA_MEZCLAR.map((c) => {
              entradas[c] = el("input", { type: "number", min: "0", step: "any", placeholder: "0", value: p.stock[c] || "", onchange: guardar, "data-clave": c });
              return el("label", {}, el("span", {}, nombreMaterial(c)), entradas[c]);
            }),
          ),
        ],
    el("details", { class: "fuentes" }, el("summary", {}, "Fuentes"), el("ul", {}, enlacesFuente(p.fuentes), el("li", {}, `Ubicación: ${p.ubicacion_fuente}`))),
  );
}

function estadoReporte() {
  let sin = 0;
  for (const p of PLANTAS) {
    const reporto = p.mezcla === false ? p.capacidad_libre_kg > 0 : Object.values(p.stock || {}).some((v) => v > 0);
    if (!reporto) sin++;
    const chip = $(`#rep-${p.id}`);
    if (chip) {
      chip.textContent = reporto ? "Reportó hoy" : "Sin reporte de hoy";
      chip.className = reporto ? "chip ok" : "chip dudosa";
    }
  }
  $("#c-reportes-resumen").textContent = `${PLANTAS.length} plantas reales · ${sin ? `${sin} sin reporte de hoy` : "todas reportaron"}`;
}

function marcadorPlanta(p) {
  const e = el(
    "div",
    { class: "marcador-planta", title: `${p.operador}. ${p.capacidad_nota}` },
    el("span", { class: "icono" }),
    el("span", { class: "texto" }, el("b", {}, p.nombre), el("small", { class: "kg" }, textoLibre(p))),
  );
  marcadoresPlanta[p.id] = e;
  return e;
}

function crearMapaC() {
  mapaC = new maplibregl.Map({
    container: "mapa-c",
    center: [-63.12, -17.72],
    zoom: 9.4,
    maxZoom: 18,
    attributionControl: { compact: true },
    style: {
      version: 8,
      sources: { calles: { type: "raster", tileSize: 256, ...BASES.calles } },
      layers: [{ id: "calles", type: "raster", source: "calles", paint: { "raster-saturation": -0.6, "raster-opacity": 0.85 } }],
    },
  });
  mapaC.on("error", (e) => avisar(`Mapa: ${e.error?.message || e.error}`));
  mapaC.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "top-right");
  mapaC.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
  mapaCListo = new Promise((listo) =>
    mapaC.on("load", () => {
      mapaC.addSource("rutas", { type: "geojson", data: VACIO, attribution: "Rutas: OSRM sobre OpenStreetMap (ODbL)" });
      mapaC.addLayer({
        id: "rutas",
        type: "line",
        source: "rutas",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#2d6a3e", "line-width": ["interpolate", ["linear"], ["get", "kg"], 0, 2.5, 1500, 10], "line-opacity": 0.85 },
      });
      mapaC.addSource("mercados", { type: "geojson", data: { type: "FeatureCollection", features: MERCADOS }, attribution: "Mercados © OpenStreetMap (ODbL)" });
      mapaC.addLayer({ id: "mercados", type: "circle", source: "mercados", paint: { "circle-radius": 5, "circle-color": "#5f6b64", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
      mapaC.addLayer({
        id: "origen",
        type: "circle",
        source: "mercados",
        filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": 10, "circle-color": "#2d6a3e", "circle-stroke-color": "#fff", "circle-stroke-width": 3 },
      });
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: "tip" });
      mapaC.on("mousemove", "mercados", (e) => {
        mapaC.getCanvas().style.cursor = "pointer";
        tip.setLngLat(e.features[0].geometry.coordinates).setText(`${e.features[0].properties.nombre} · clic para elegir`).addTo(mapaC);
      });
      mapaC.on("mouseleave", "mercados", () => {
        mapaC.getCanvas().style.cursor = "";
        tip.remove();
      });
      mapaC.on("click", "mercados", (e) => {
        tip.remove();
        elegirOrigen(e.features[0].properties.id);
      });
      for (const p of PLANTAS) new maplibregl.Marker({ element: marcadorPlanta(p), anchor: "left", offset: [-9, 0] }).setLngLat([p.lon, p.lat]).addTo(mapaC);
      listo();
    }),
  );
}

function elegirOrigen(id) {
  estadoC.origen = MERCADOS.find((f) => f.properties.id === id);
  $("#c-origen").value = id;
  buscarPlanta();
}

async function buscarPlanta() {
  const kg = Number($("#c-kg").value);
  if (!(kg > 0)) return avisar("Escribe cuántos kg hay.");
  const [lon, lat] = estadoC.origen.geometry.coordinates;
  try {
    const r = await api("/api/conecta/asignar", {
      ...JSON_POST,
      body: JSON.stringify({ material: estadoC.material, kg, lat, lon, origen: estadoC.origen.properties.nombre, origen_id: estadoC.origen.properties.id }),
    });
    pintarResultadoC(r);
    pintarMapaC(r);
  } catch (e) {
    $("#c-resultado .tatu-busca")?.remove();
    avisar(e.message);
  }
}

function pasoPlan(o, i, r) {
  const mezcla = Object.entries(o.mezcla_kg)
    .filter(([c]) => c !== r.lote.material)
    .map(([c, kg]) => `${fmt(kg)} kg de ${nombreMaterial(c).toLowerCase()}`);
  return el(
    "li",
    { class: "paso" },
    el(
      "div",
      { class: "paso-cab" },
      el("span", { class: "num" }, i + 1),
      el("div", { class: "paso-nombre" }, el("b", {}, o.nombre), el("small", {}, textoDist(o))),
      el("b", { class: "paso-kg" }, `${fmt(o.acepta_kg)} kg`),
    ),
    o.cn == null
      ? el("p", {}, "No hace compost: recibe el residuo sin mezcla.")
      : el("p", {}, mezcla.length ? `La planta lo mezcla con ${mezcla.join(" y ")}. ` : "", `Queda en C/N ${fmt(o.cn, 1)} y humedad ${fmt(o.humedad_pct)} %.`),
    o.acepta_todo ? null : el("p", { class: "porque" }, `No recibe más porque: ${o.explicacion.split(". ").slice(1).join(". ") || o.explicacion}`),
  );
}

function pintarResultadoC(r) {
  const base = r.linea_base;
  const partes = [
    el(
      "div",
      { class: "c-cifra" },
      el("div", { class: "cifra" }, fmt(r.aceptado_kg), " ", el("small", {}, `de ${fmt(r.lote.kg)} kg van a compost hoy`)),
      r.sobrante_kg > 0.5
        ? el("span", { class: "estado no" }, `${fmt(r.sobrante_kg)} kg sin planta hoy`)
        : el("span", { class: "estado ok" }, "Todo el lote tiene planta"),
    ),
  ];
  if (base && r.mejora_kg > 0.5) {
    partes.push(
      el(
        "div",
        { class: "mejora" },
        el("b", {}, `+${fmt(r.mejora_kg)} kg`),
        ` frente a llevar todo a la planta más cercana (${base.nombre}): hoy solo puede aceptar ${fmt(base.acepta_kg)} kg y el resto iría al botadero.`,
      ),
    );
  }
  if (r.plan.length) {
    partes.push(
      el("h3", { class: "c-subtitulo" }, r.plan.length > 1 ? `Plan de entrega: ${r.plan.length} plantas · ${fmt(r.km_totales, 1)} km` : `Plan de entrega · ${fmt(r.km_totales, 1)} km`),
      el("ol", { class: "plan" }, r.plan.map((o, i) => pasoPlan(o, i, r))),
      el("button", { class: "principal", type: "button", onclick: (e) => confirmarEntregas(r, e.currentTarget) }, r.plan.length > 1 ? "Confirmar las entregas" : "Confirmar la entrega"),
    );
  } else {
    partes.push(el("p", { class: "aviso" }, "Ninguna planta puede recibir este residuo hoy con lo que reportó. Esto es lo que le faltaría a cada una:"));
    partes.push(
      el(
        "ul",
        { class: "faltantes" },
        r.opciones.map((o) =>
          el(
            "li",
            {},
            el("b", {}, o.nombre),
            el("small", {}, ` · ${textoDist(o)}`),
            el(
              "p",
              {},
              Object.keys(o.necesitaria_kg).length
                ? `Con ${listaKg(o.necesitaria_kg)} aceptaría ${fmt(o.aceptaria_kg)} kg. Si la planta los tiene, que los reporte.`
                : o.explicacion,
            ),
            Object.keys(o.necesitaria_kg).length
              ? el(
                  "button",
                  { type: "button", class: "btn-reportar", onclick: () => irAReporte(o.planta_id, Object.keys(o.necesitaria_kg)[0]) },
                  "Registrar lo que tiene esta planta →",
                )
              : null,
          ),
        ),
      ),
    );
  }
  partes.push(
    el(
      "details",
      { class: "otras" },
      el("summary", {}, "¿Qué puede recibir cada planta?"),
      r.un_solo_viaje && r.plan.length > 1
        ? el("p", { class: "ayuda" }, `Si prefieres un solo viaje: ${r.un_solo_viaje.nombre} recibe todo, a ${textoDist(r.un_solo_viaje)}.`)
        : null,
      el(
        "ul",
        {},
        r.opciones.map((o) =>
          el(
            "li",
            {},
            el("div", {}, el("b", {}, o.nombre), el("small", {}, ` · ${textoDist(o)}`)),
            el("p", {}, o.explicacion),
            Object.keys(o.necesitaria_kg).length ? el("p", {}, `Con ${listaKg(o.necesitaria_kg)} más, aceptaría ${fmt(o.aceptaria_kg)} kg.`) : null,
          ),
        ),
      ),
    ),
  );
  $("#c-resultado").replaceChildren(...partes);
  document.dispatchEvent(new CustomEvent("minka:conecta", { detail: r }));
}

function pintarMapaC(r) {
  const origen = estadoC.origen.geometry.coordinates;
  const plantas = Object.fromEntries(PLANTAS.map((p) => [p.id, p]));
  mapaC.getSource("rutas").setData({
    type: "FeatureCollection",
    features: r.plan.map((o) => ({
      type: "Feature",
      properties: { kg: o.acepta_kg, estimada: o.distancia_fuente !== "ruta" },
      geometry: { type: "LineString", coordinates: o.ruta || [origen, [plantas[o.planta_id].lon, plantas[o.planta_id].lat]] },
    })),
  });
  mapaC.setFilter("origen", ["==", ["get", "id"], estadoC.origen.properties.id]);
  const enPlan = Object.fromEntries(r.plan.map((o) => [o.planta_id, o]));
  const opcion = Object.fromEntries(r.opciones.map((o) => [o.planta_id, o]));
  for (const [id, e] of Object.entries(marcadoresPlanta)) {
    const o = enPlan[id];
    e.classList.toggle("en-plan", Boolean(o));
    e.classList.toggle("no-puede", !o && opcion[id]?.acepta_kg === 0);
    const pl = PLANTAS.find((p) => p.id === id);
    $(".kg", e).textContent = o ? `recibe ${fmt(o.acepta_kg)} kg` : opcion[id]?.acepta_kg === 0 ? `no puede hoy · ${pl ? textoLibre(pl).replace(" hoy", "") : ""}` : "no hace falta";
  }
  const destinos = r.plan.length ? r.plan : r.opciones;
  const puntos = [origen, ...destinos.flatMap((o) => o.ruta || [[plantas[o.planta_id].lon, plantas[o.planta_id].lat]])];
  if (puntos.length > 1) {
    const lons = puntos.map((p) => p[0]);
    const lats = puntos.map((p) => p[1]);
    mapaC.fitBounds(
      [
        [Math.min(...lons), Math.min(...lats)],
        [Math.max(...lons), Math.max(...lats)],
      ],
      {
        // En pantallas angostas el margen de escritorio (320 px para las etiquetas) dejaba el mapa sin área.
        padding: mapaC.getContainer().clientWidth < 700 ? { top: 70, bottom: 40, left: 30, right: 30 } : { top: 80, bottom: 80, left: 60, right: 320 },
        maxZoom: 12,
        duration: 900,
      },
    );
  }
}

async function confirmarEntregas(r, boton) {
  boton.disabled = true;
  try {
    for (const o of r.plan) {
      await api("/api/conecta/entregas", {
        ...JSON_POST,
        body: JSON.stringify({
          origen: r.lote.origen,
          material: r.lote.material,
          kg: o.acepta_kg,
          planta_id: o.planta_id,
          planta: o.nombre,
          distancia_km: o.distancia_km,
          mezcla_kg: o.mezcla_kg,
        }),
      });
    }
    boton.textContent = r.plan.length > 1 ? "Entregas registradas ✓" : "Entrega registrada ✓";
    await recargarReportes();
  } catch (e) {
    boton.disabled = false;
    avisar(e.message);
  }
  pintarEntregas();
}

// Tras confirmar, la capacidad y el material comprometidos ya no están libres: se muestran actualizados.
async function recargarReportes() {
  PLANTAS = (await api("/api/conecta/plantas")).plantas;
  $("#c-reportes-lista").replaceChildren(...PLANTAS.map(tarjetaReporte));
  estadoReporte();
}

// La planta confirma con lo que pesó al recibir (como máximo lo enviado).
async function recibir(e, campo) {
  const kg = Number(campo?.value);
  if (!(kg >= 0) || kg > e.kg) return avisar(`Escribe los kg que pesó la planta, entre 0 y ${fmt(e.kg)}.`);
  try {
    await api(`/api/conecta/entregas/${e.id}/recibir`, { ...JSON_POST, body: JSON.stringify({ kg_recibidos: kg }) });
    pintarEntregas();
  } catch (err) {
    avisar(err.message);
  }
}

function filaEntrega(e) {
  const detalle = el("div", {}, el("b", {}, `${fmt(e.kg)} kg de ${nombreMaterial(e.material).toLowerCase()}`), el("small", {}, `${e.origen} → ${e.planta}`));
  if (e.estado === "recibida") return el("li", {}, detalle, el("span", { class: "estado ok" }, `Recibida · ${fmt(e.kg_recibidos)} kg`));
  const campo = el("input", { type: "number", min: "0", max: String(e.kg), step: "any", value: String(e.kg), "aria-label": "Kg pesados al recibir" });
  return el(
    "li",
    {},
    detalle,
    el(
      "div",
      { class: "recibir" },
      el("label", {}, el("span", {}, "kg pesados"), campo),
      el("button", { class: "secundario", type: "button", onclick: () => recibir(e, campo) }, "Confirmar recepción"),
    ),
  );
}

async function pintarEntregas() {
  const lista = await api("/api/conecta/entregas");
  const caja = $("#c-entregas");
  if (!lista.length) return caja.replaceChildren();
  const recibidos = lista.filter((e) => e.estado === "recibida").reduce((t, e) => t + e.kg_recibidos, 0);
  const enCamino = lista.filter((e) => e.estado === "pendiente").reduce((t, e) => t + e.kg, 0);
  caja.replaceChildren(
    el("h3", {}, "Registro de entregas"),
    el("div", { class: "kpis dos" }, kpi(`${fmt(recibidos)} kg`, "recibidos y confirmados por la planta"), kpi(`${fmt(enCamino)} kg`, "en camino, sin confirmar")),
    el("p", { class: "fuente" }, "Solo cuenta como desviado lo que la planta confirma con su pesaje al recibir."),
    el("ul", { class: "entregas" }, lista.slice().reverse().map(filaEntrega)),
  );
}

let inicioConecta = null;
function iniciarConecta() {
  if (mapaC) mapaC.resize();
  inicioConecta ??= cargarConecta();
  return inicioConecta;
}

async function cargarConecta() {
  const [mercados, plantas, materiales] = await Promise.all([api("/api/conecta/mercados"), api("/api/conecta/plantas"), api("/api/materiales")]);
  MERCADOS = mercados.features;
  PLANTAS = plantas.plantas;
  if (!MATERIALES.length) MATERIALES = materiales;
  $("#c-fuente").textContent = `${plantas.nota} Mercados: OpenStreetMap (ODbL). Perfiles de los materiales: Cornell, Tabla A.1. Rangos: guía del MMAyA. Distancia y minutos por carretera: ruteador OSRM sobre los caminos de OpenStreetMap, calculados una vez y guardados (sin tráfico). Si faltara una ruta, la distancia se estima desde la línea recta y se marca como estimada.`;
  $("#c-reportes-lista").replaceChildren(...PLANTAS.map(tarjetaReporte));
  estadoReporte();

  const sel = $("#c-origen");
  sel.replaceChildren(...MERCADOS.map((f) => el("option", { value: f.properties.id }, f.properties.nombre)));
  const inicial = MERCADOS.find((f) => /antiguo abasto/i.test(f.properties.nombre)) || MERCADOS[0];
  estadoC.origen = inicial;
  sel.value = inicial.properties.id;
  sel.addEventListener("change", () => elegirOrigen(sel.value));

  $("#c-material").replaceChildren(
    ...materiales.map((m) =>
      el(
        "label",
        { class: "chip-op" },
        el("input", {
          type: "radio",
          name: "c-material",
          value: m.clave,
          ...(m.clave === estadoC.material ? { checked: "" } : {}),
          onchange: () => {
            estadoC.material = m.clave;
            buscarPlanta();
          },
        }),
        el("span", {}, m.nombre),
      ),
    ),
  );
  $("#c-rapidos").replaceChildren(
    ...[100, 500, 1000, 3000].map((v) =>
      el(
        "button",
        {
          type: "button",
          class: "rapido",
          onclick: () => {
            $("#c-kg").value = v;
            buscarPlanta();
          },
        },
        `${fmt(v)} kg`,
      ),
    ),
  );
  $("#form-conecta").addEventListener("submit", (e) => {
    e.preventDefault();
    buscarPlanta();
  });
  iniciarVision();
  crearMapaC();
  await mapaCListo;
  await buscarPlanta();
  pintarEntregas();
}

/* ==================== 5. AGRICULTURA (BIO TERRA) ==================== */
async function iniciarAgricultura() {
  const zonasData = await api("/api/territorio/agricultura/zonas");
  $("#agr-criterio-txt").textContent = zonasData.criterio_multicriterio;
  const sel = $("#agr-zona");
  sel.replaceChildren(...zonasData.zonas.map((z) => el("option", { value: z.id }, z.municipio)));

  $("#agr-zonas-body").replaceChildren(
    ...zonasData.zonas.map((z) =>
      el(
        "tr",
        {},
        el("td", {}, z.municipio),
        el("td", {}, `${fmt(z.distancia_recta_km, 1)} km`),
        el("td", {}, `${fmt(z.ha_agricolas_cuadrante, 0)} ha (${fmt(z.porcentaje_agricola, 1)} %)`),
        el("td", {}, z.soc_0_5cm_g_kg != null ? `${fmt(z.soc_0_5cm_g_kg, 1)} (${fmt(z.soc_0_5cm_ic[0], 1)}–${fmt(z.soc_0_5cm_ic[1], 1)})` : "Sin dato (urbano)"),
        el("td", {}, z.ph_0_5cm != null ? fmt(z.ph_0_5cm, 1) : "—"),
        el("td", {}, el("b", {}, fmt(z.puntaje_multicriterio, 1)))
      )
    )
  );

  $("#form-agricultura").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/territorio/agricultura/dosis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cultivo: $("#agr-cultivo").value,
          superficie_m2: Number($("#agr-superficie").value) || 1000,
          compost_disponible_kg: Number($("#agr-compost-kg").value) || 0,
          zona_id: $("#agr-zona").value,
        }),
      });
      $("#agr-resultado").classList.remove("oculto");
      const rangoTxt = res.kg_min == null ? "Abstención (especificar cultivo)" : res.kg_min === res.kg_max ? `${fmt(res.kg_min, 0)} kg requeridos` : `${fmt(res.kg_min, 0)} – ${fmt(res.kg_max, 0)} kg`;
      $("#agr-res-cuerpo").replaceChildren(
        el("div", { class: "cifra" }, rangoTxt),
        res.superficie_cubierta_lote_m2 != null ? el("p", {}, el("b", {}, `Tu lote cubre orientativamente ${fmt(res.superficie_cubierta_lote_m2, 0)} m²`), ` (${fmt(res.cobertura_demanda_pct, 1)} % de la parcela indicada).`) : null,
        el("p", { class: "ayuda", style: "margin-top:.5rem" }, res.nota),
        el("p", { class: "fuente" }, `Fuente: ${res.fuente}${res.pagina ? ` (pág. ${res.pagina})` : ""}`)
      );
    } catch (err) {
      avisar(err.message);
    }
  });

  $("#btn-agr-a-impacto").addEventListener("click", () => {
    const zTxt = $("#agr-zona").selectedOptions[0]?.textContent || "Santa Cruz";
    const cTxt = $("#agr-cultivo").value;
    $("#imp-destino").value = `${cTxt} · ${zTxt}`;
    irAPestana("impacto");
  });
}

/* ==================== 6. IMPACTO (BIO IMPACT) ==================== */
async function actualizarEscenarioImpacto() {
  const mez = ESTADO.ultimaMezcla;
  const rf = ESTADO.lab.sim?.resultado_final;
  if (!mez) return;
  const entTotal = mez.entrada.disponibles.filter((d) => d.entrante).reduce((s, d) => s + d.kg, 0);
  const optAcept = mez.respuesta.optimizada.aceptado_kg;
  const baseAcept = mez.respuesta.receta_fija?.cumple ? mez.respuesta.receta_fija.aceptado_kg : 0;
  const secos = Math.max(0, mez.respuesta.optimizada.total_kg - optAcept);
  try {
    const esc = await api("/api/impacto/escenario", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        residuo_disponible_kg: entTotal,
        aceptado_optimizado_kg: optAcept,
        aceptado_base_kg: baseAcept,
        secos_usados_kg: secos,
        agua_perdida_kg: rf?.agua_perdida_kg ?? 0,
        materia_degradada_kg: rf?.materia_organica_degradada_kg ?? 0,
        compost_final_kg: rf?.masa_final_kg ?? null,
      }),
    });
    $("#imp-escenario-kpis").replaceChildren(
      el("article", { class: "kpi-mini" }, el("span", { class: "kpi-tit" }, "Línea base aceptada"), el("strong", {}, `${fmt(esc.linea_base_kg_dia)} kg/día`), el("small", {}, `Rechaza ${fmt(esc.rechazado_base_kg_dia)} kg`)),
      el("article", { class: "kpi-mini" }, el("span", { class: "kpi-tit" }, "Minka acepta hoy"), el("strong", { style: "color:var(--verde)" }, `${fmt(esc.minka_aceptado_kg_dia)} kg/día`), el("small", {}, `Rechaza ${fmt(esc.rechazado_minka_kg_dia)} kg`)),
      el("article", { class: "kpi-mini" }, el("span", { class: "kpi-tit" }, "Desvío adicional"), el("strong", { style: "color:var(--verde)" }, `+${fmt(esc.desvio_adicional_kg_dia)} kg/día`), el("small", {}, esc.reduccion_disposicion_pct != null ? `-${fmt(esc.reduccion_disposicion_pct, 1)} % al botadero` : "")),
      el("article", { class: "kpi-mini" }, el("span", { class: "kpi-tit" }, "Proyección anual (supuesto)"), el("strong", {}, `${fmt(esc.desvio_adicional_proyectado_t_anio, 1)} t/año`), el("small", {}, "Requiere pesaje real"))
    );
    const bm = esc.balance_masa_pila;
    $("#imp-flujo-masa").replaceChildren(
      el("div", { class: "nodo-flujo dest" }, el("span", {}, "1. Residuo orgánico aceptado"), el("strong", {}, `${fmt(bm.residuo_entrante_kg)} kg`)),
      el("div", { class: "nodo-flujo" }, el("span", {}, "2. Secos estructurantes locales"), el("strong", {}, `+${fmt(bm.secos_locales_kg)} kg`)),
      el("div", { class: "nodo-flujo" }, el("span", {}, "3. Pérdida vapor agua + CO₂ (separado)"), el("strong", {}, `-${fmt(bm.agua_evaporada_kg + bm.materia_organica_co2_kg)} kg`)),
      el("div", { class: "nodo-flujo dest" }, el("span", {}, "4. Compost estimado final"), el("strong", {}, bm.compost_estimado_kg != null ? `${fmt(bm.compost_estimado_kg)} kg` : "—"))
    );
  } catch (e) {
    avisar(e.message);
  }
}

const ESTADO_LOTE = {
  verificado_comparable: "Verificado, con línea base",
  verificado_sin_base: "Verificado, sin línea base",
  recibido_sin_verificar: "Recibido, sin verificar",
  solo_estimado: "Solo estimado",
  solo_base: "Solo línea base",
  sin_datos: "Sin datos",
};

function pintarTablaImpacto() {
  const filas = Object.values(ESTADO.impacto.lotes);
  const kg = (v) => (v != null ? `${fmt(v)} kg` : "—");
  $("#imp-resumen-kpis").textContent = `${filas.length} lotes registrados`;
  $("#imp-tabla-body").replaceChildren(
    ...filas.map((r) =>
      el(
        "tr",
        {},
        el("td", {}, el("b", {}, r.lote_id)),
        el("td", {}, r.destino || "—"),
        el("td", {}, kg(r.estimado_kg)),
        el("td", {}, kg(r.recibido_kg)),
        el("td", {}, kg(r.verificado_kg)),
        el("td", {}, kg(r.base_kg)),
        el("td", {}, r.adicional_kg != null ? el("b", {}, `${r.adicional_kg >= 0 ? "+" : ""}${fmt(r.adicional_kg)} kg`) : "—"),
        el("td", {}, ESTADO_LOTE[r.estado] || r.estado),
        el("td", {}, el("button", {
          type: "button",
          class: "quitar",
          onclick: () => {
            delete ESTADO.impacto.lotes[r.lote_id];
            localStorage.setItem("minka_impacto_lotes_v1", JSON.stringify(ESTADO.impacto.lotes));
            pintarTablaImpacto();
          },
        }, "×"))
      )
    )
  );
}

async function iniciarImpacto() {
  try {
    const raw = localStorage.getItem("minka_impacto_lotes_v1");
    ESTADO.impacto.lotes = raw ? JSON.parse(raw) : {};
  } catch {
    ESTADO.impacto.lotes = {};
  }
  pintarTablaImpacto();
  await actualizarEscenarioImpacto();

  $("#form-impacto").addEventListener("submit", async (e) => {
    e.preventDefault();
    const numONull = (sel) => ($(sel).value.trim() === "" ? null : Number($(sel).value));
    const lote_id = $("#imp-lote-id").value.trim();
    const destino = $("#imp-destino").value.trim();
    if (!lote_id || !destino) return avisar("Completa ID de lote y destino.");
    try {
      const res = await api("/api/impacto/lote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          estimado_kg: numONull("#imp-est"),
          recibido_kg: numONull("#imp-rec"),
          verificado_kg: numONull("#imp-ver"),
          base_kg: numONull("#imp-base"),
          destino,
        }),
      });
      ESTADO.impacto.lotes[lote_id] = { lote_id, ...res };
      localStorage.setItem("minka_impacto_lotes_v1", JSON.stringify(ESTADO.impacto.lotes));
      pintarTablaImpacto();
      avisar(`Lote ${lote_id} guardado (${res.estado})`, true);
    } catch (err) {
      avisar(err.message);
    }
  });
}

/* ==================== ARRANQUE UNIFICADO ==================== */
const [vistaPedida, sitioInicial] = location.hash.slice(1).split("/");
const vistaInicial = VISTAS.includes(vistaPedida) ? vistaPedida : "mezcla";
irAPestana(vistaInicial);
if (vistaInicial === "territorio" && sitioInicial) iniciarTerritorio().then(() => abrirSitio(sitioInicial));
(async () => {
  await iniciarMezcla();
  const r = await Promise.allSettled([iniciarLab(), iniciarDoctor(), iniciarAgricultura(), iniciarImpacto()]);
  r.filter((x) => x.status === "rejected").forEach((x) => avisar(x.reason?.message || x.reason));
  if (vistaInicial === "lab" || vistaInicial === "impacto") irAPestana(vistaInicial);
})();
