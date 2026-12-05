"use strict";

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
const fmt = (n, d = 0) => Number(n).toLocaleString("es-BO", { maximumFractionDigits: d, minimumFractionDigits: d });

function el(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "style") e.style.cssText = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const h of hijos.flat()) if (h != null) e.append(h instanceof Node ? h : document.createTextNode(String(h)));
  return e;
}

function avisar(mensaje) {
  let caja = $("#avisos");
  if (!caja) document.body.append((caja = el("div", { id: "avisos" })));
  const aviso = el("div", { class: "aviso-error" }, String(mensaje));
  caja.append(aviso);
  setTimeout(() => aviso.remove(), 12000);
}
window.addEventListener("error", (e) => avisar(e.message));
window.addEventListener("unhandledrejection", (e) => avisar(e.reason?.message || e.reason));

async function api(ruta, opciones) {
  const r = await fetch(ruta, opciones);
  if (!r.ok) throw new Error(`${ruta}: ${r.status} ${await r.text()}`);
  return r.json();
}

/* ---------- Pestañas ---------- */
$$(".pestanas button").forEach((b) =>
  b.addEventListener("click", () => {
    $$(".pestanas button").forEach((x) => x.classList.toggle("activa", x === b));
    $$(".vista").forEach((v) => v.classList.toggle("activa", v.id === `vista-${b.dataset.vista}`));
    if (b.dataset.vista !== "territorio" && typeof detenerReproduccion === "function") detenerReproduccion();
    if (b.dataset.vista === "territorio") iniciarTerritorio();
    if (b.dataset.vista === "conecta") iniciarConecta();
    if (!location.hash.startsWith(`#${b.dataset.vista}`)) history.replaceState(null, "", `#${b.dataset.vista}`);
  }),
);

/* ---------- Mezcla ---------- */
let MATERIALES = [];
let RECETA = null;

function filaMaterial({ clave, kg, entrante }) {
  const select = el("select", { class: "mat" }, MATERIALES.map((m) => el("option", { value: m.clave }, m.nombre)));
  select.value = clave;
  const tr = el(
    "tr",
    {},
    el("td", {}, select),
    el("td", {}, el("input", { type: "number", class: "kg", min: "0", step: "50", value: kg })),
    el("td", {}, el("input", { type: "checkbox", class: "ent", ...(entrante ? { checked: "" } : {}) })),
    el("td", {}, el("button", { type: "button", class: "quitar", title: "Quitar", onclick: () => tr.remove() }, "×")),
  );
  return tr;
}

function leerFormulario() {
  const disponibles = $$("#filas tr").map((tr) => ({
    clave: $(".mat", tr).value,
    kg: Number($(".kg", tr).value) || 0,
    entrante: $(".ent", tr).checked,
  }));
  const rangos = Object.fromEntries(["cn_min", "cn_max", "humedad_min", "humedad_max"].map((k) => [k, Number($(`#${k}`).value)]));
  return { disponibles, capacidad_kg: Number($("#capacidad").value), rangos, receta: RECETA };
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
      valor == null ? null : el("div", { class: "marca-m", style: `left:${pct(valor)}` }),
    ),
  );
}

function pintarResultado(contenedor, r, rangos, entrantes) {
  contenedor.replaceChildren();
  if (!r) {
    contenedor.append(el("p", { class: "ayuda" }, "No aplica: la receta fija necesita sus tres materiales en la lista."));
    return;
  }
  const valido = r.cumple || r.aceptado_kg === 0;
  const max = Math.max(...Object.values(r.kg), 1);
  const nombre = Object.fromEntries(MATERIALES.map((m) => [m.clave, m.nombre]));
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
            el("span", {}, nombre[clave] || clave),
            el("div", { class: `bar ${entrantes.has(clave) ? "entrante" : ""}`, style: `width:${(kg / max) * 100}%` }),
            el("span", { class: "kg" }, `${fmt(kg)} kg`),
          ),
        ),
    ),
    r.limitantes?.length ? el("ul", { class: "limitantes" }, r.limitantes.map((t) => el("li", {}, t))) : "",
  );
}

async function calcular(ev) {
  ev?.preventDefault();
  const datos = leerFormulario();
  try {
    const res = await api("/api/mezcla", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });
    const entrantes = new Set(datos.disponibles.filter((d) => d.entrante).map((d) => d.clave));
    pintarResultado($("#tarjeta-fija .contenido"), res.receta_fija, res.rangos, entrantes);
    pintarResultado($("#tarjeta-opt .contenido"), res.optimizada, res.rangos, entrantes);
    const caja = $("#mejora");
    if (res.mejora_kg == null || !res.receta_fija?.cumple || res.receta_fija.aceptado_kg <= 0) {
      caja.replaceChildren("Sin comparación. Hace falta una receta fija válida con cantidad positiva.");
      caja.classList.remove("oculto");
    } else if (res.mejora_kg > 0.5) {
      caja.replaceChildren(
        el("b", {}, `+${fmt(res.mejora_kg)} kg`),
        " más que la receta fija con los mismos materiales, sin salir de los rangos de la guía.",
      );
      caja.classList.remove("oculto");
    } else caja.classList.add("oculto");
  } catch (e) {
    avisar(e.message);
  }
}

async function iniciarMezcla() {
  MATERIALES = await api("/api/materiales");
  const demo = await api("/api/mezcla/demo");
  RECETA = demo.receta;
  $("#capacidad").value = demo.capacidad_kg;
  $("#filas").replaceChildren(...demo.disponibles.map(filaMaterial));
  $("#agregar").addEventListener("click", () => $("#filas").append(filaMaterial({ clave: MATERIALES[0].clave, kg: 0, entrante: false })));
  $("#form-mezcla").addEventListener("submit", calcular);
  calcular();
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
  caja.replaceChildren(
    el(
      "summary",
      {},
      el("span", { class: "titulo" }, "¿Qué tan confiable es la IA?"),
      el("span", { class: "resumen-eval" }, `Coincidencia ${fmt(r.iou_mediana_rf, 2)} con IA · ${fmt(r.iou_mediana_umbral, 2)} sin IA`),
    ),
    el(
      "table",
      { class: "tabla-eval" },
      el("thead", {}, el("tr", {}, el("th", {}, ""), el("th", {}, "Sin IA (umbral)"), el("th", {}, "Con IA (RF)"))),
      el(
        "tbody",
        {},
        el("tr", {}, el("td", {}, "Coincidencia (IoU)"), el("td", {}, fmt(r.iou_mediana_umbral, 2)), el("td", { class: "mejor" }, fmt(r.iou_mediana_rf, 2))),
        el("tr", {}, el("td", {}, "Error de área"), el("td", {}, `${fmt(r.error_area_mediano_pct_umbral)} %`), el("td", { class: "mejor" }, `${fmt(r.error_area_mediano_pct_rf)} %`)),
      ),
    ),
    el("p", { class: "ayuda" }, "Coincidencia: cuánto se superpone el contorno calculado con el que dibujaron personas (1 = idéntico). Cada sitio se mide con un modelo que no lo vio al entrenar."),
    el("p", { class: "ayuda nota" }, `${r.n_sitios} sitios con referencia; la IA gana en ${r.sitios_donde_gana_rf}. ${r.nota}`),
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
        el("tr", {}, el("td", {}, "Dibujado por personas"), el("td", {}, `${fmt(ev.area_ref_ha, 1)} ha`), el("td", {}, "—")),
        el("tr", {}, el("td", {}, "Con IA (RF)"), el("td", {}, `${fmt(ev.area_rf_ha, 1)} ha`), el("td", { class: ev.iou_rf >= ev.iou_umbral ? "mejor" : "" }, fmt(ev.iou_rf, 2))),
        el("tr", {}, el("td", {}, "Sin IA (umbral)"), el("td", {}, `${fmt(ev.area_umbral_ha, 1)} ha`), el("td", { class: ev.iou_umbral > ev.iou_rf ? "mejor" : "" }, fmt(ev.iou_umbral, 2))),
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
      "Ver los tres contornos en el mapa",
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
  for (const [k, nombre] of [["umbral", "umbral"], ["rf-relleno", "rf"], ["rf", "rf"], ["ref", "referencia"]]) {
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
  const texto = comparar ? "personas (naranja) · IA (morado) · sin IA (punteado)" : "contorno estimado por IA";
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

function enlacesFuente(fuentes) {
  return fuentes.map((f) => el("li", {}, `${f.dato}. `, el("a", { href: f.url, target: "_blank", rel: "noopener" }, `${f.medio}, ${f.fecha}`)));
}

function tarjetaReporte(p) {
  const entradas = {};
  const guardar = async () => {
    const stock = Object.fromEntries(Object.entries(entradas).map(([c, i]) => [c, Number(i.value) || 0]));
    try {
      await api(`/api/conecta/plantas/${p.id}/reporte`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ capacidad_libre_kg: Number(libre.value) || 0, stock }) });
      p.stock = stock;
      estadoReporte();
      buscarPlanta();
    } catch (e) {
      avisar(e.message);
    }
  };
  const libre = el("input", { type: "number", min: "0", step: "100", value: p.capacidad_libre_kg, onchange: guardar, "aria-label": `Capacidad libre de ${p.nombre}` });
  return el(
    "div",
    { class: "reporte" },
    el("div", { class: "reporte-cab" }, el("b", {}, p.nombre), el("span", { class: "chip", id: `rep-${p.id}` }, "")),
    el("p", { class: "fuente" }, `${p.operador}. ${p.metodo}. Recibe: ${p.recibe}.`),
    el("label", { class: "fila-rep" }, el("span", {}, "Capacidad libre hoy (kg)"), libre),
    el("p", { class: "fuente" }, p.capacidad_nota),
    el("div", { class: "rep-titulo" }, "Material para mezclar que tiene hoy (kg)"),
    el(
      "div",
      { class: "rep-grilla" },
      PARA_MEZCLAR.map((c) => {
        entradas[c] = el("input", { type: "number", min: "0", step: "50", placeholder: "0", value: p.stock[c] || "", onchange: guardar });
        return el("label", {}, el("span", {}, nombreMaterial(c)), entradas[c]);
      }),
    ),
    el("details", { class: "fuentes" }, el("summary", {}, "Fuentes"), el("ul", {}, enlacesFuente(p.fuentes), el("li", {}, `Ubicación: ${p.ubicacion_fuente}`))),
  );
}

function estadoReporte() {
  let sin = 0;
  for (const p of PLANTAS) {
    const reporto = Object.values(p.stock || {}).some((v) => v > 0);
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
    el("span", { class: "texto" }, el("b", {}, p.nombre), el("small", { class: "kg" }, `${fmt(p.capacidad_libre_kg)} kg libres hoy`)),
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
        paint: { "line-color": "#2f6b45", "line-width": ["interpolate", ["linear"], ["get", "kg"], 0, 2.5, 1500, 10], "line-opacity": 0.85 },
      });
      mapaC.addSource("mercados", { type: "geojson", data: { type: "FeatureCollection", features: MERCADOS }, attribution: "Mercados © OpenStreetMap (ODbL)" });
      mapaC.addLayer({ id: "mercados", type: "circle", source: "mercados", paint: { "circle-radius": 5, "circle-color": "#5f6b64", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
      mapaC.addLayer({
        id: "origen",
        type: "circle",
        source: "mercados",
        filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": 10, "circle-color": "#2f6b45", "circle-stroke-color": "#fff", "circle-stroke-width": 3 },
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
    el("p", {}, mezcla.length ? `La planta lo mezcla con ${mezcla.join(" y ")}. ` : "", `Queda en C/N ${fmt(o.cn, 1)} y humedad ${fmt(o.humedad_pct)} %.`),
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
                ? `Con ${listaKg(o.necesitaria_kg)} aceptaría ${fmt(o.aceptaria_kg)} kg. Si la planta los tiene, que los reporte abajo.`
                : o.explicacion,
            ),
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
    const libre = PLANTAS.find((p) => p.id === id)?.capacidad_libre_kg;
    $(".kg", e).textContent = o ? `recibe ${fmt(o.acepta_kg)} kg` : opcion[id]?.acepta_kg === 0 ? `no puede hoy · ${fmt(libre)} kg libres` : "no hace falta";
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
      { padding: { top: 80, bottom: 80, left: 60, right: 320 }, maxZoom: 12, duration: 900 },
    );
  }
}

async function confirmarEntregas(r, boton) {
  boton.disabled = true;
  for (const o of r.plan) {
    await api("/api/conecta/entregas", {
      ...JSON_POST,
      body: JSON.stringify({ origen: r.lote.origen, material: r.lote.material, kg: o.acepta_kg, planta_id: o.planta_id, planta: o.nombre, distancia_km: o.distancia_km }),
    });
  }
  boton.textContent = "Entregas registradas ✓";
  pintarEntregas();
}

async function recibir(e) {
  await api(`/api/conecta/entregas/${e.id}/recibir`, { ...JSON_POST, body: JSON.stringify({ kg_recibidos: e.kg }) });
  pintarEntregas();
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
    el("p", { class: "fuente" }, "Solo cuenta como desviado lo que la planta confirma. Esto alimenta el certificado del generador y Minka Impacto."),
    el(
      "ul",
      { class: "entregas" },
      lista
        .slice()
        .reverse()
        .map((e) =>
          el(
            "li",
            {},
            el("div", {}, el("b", {}, `${fmt(e.kg)} kg de ${nombreMaterial(e.material).toLowerCase()}`), el("small", {}, `${e.origen} → ${e.planta}`)),
            e.estado === "recibida"
              ? el("span", { class: "estado ok" }, "Recibida")
              : el("button", { class: "secundario", type: "button", onclick: () => recibir(e) }, "Marcar recibida"),
          ),
        ),
    ),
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

iniciarMezcla();
const [vistaPedida, sitioInicial] = location.hash.slice(1).split("/");
const vistaInicial = ["territorio", "conecta", "mezcla"].includes(vistaPedida) ? vistaPedida : "territorio";
$(`.pestanas button[data-vista="${vistaInicial}"]`).click();
if (vistaInicial === "territorio" && sitioInicial) iniciarTerritorio().then(() => abrirSitio(sitioInicial));
