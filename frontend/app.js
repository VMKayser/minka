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
    if (b.dataset.vista === "territorio") iniciarTerritorio();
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
    el("div", { class: "cifra" }, fmt(r.aceptado_kg), " ", el("small", {}, "kg aceptados")),
    el("span", { class: `estado ${r.cumple ? "ok" : "no"}` }, r.cumple ? "Cumple los rangos" : valido ? "Sin mezcla válida" : "Fuera de rango: la pila fallaría"),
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
    if (res.mejora_kg > 0.5) {
      caja.replaceChildren(
        el("b", {}, `+${fmt(res.mejora_kg)} kg`),
        res.mejora_pct != null ? ` (+${fmt(res.mejora_pct)} %)` : "",
        " más de residuo aceptado hoy, sin salir de los rangos de la guía.",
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
const BASES = {
  satelite: {
    tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
    attribution: "Imagen © Esri, Maxar, Earthstar Geographics",
    maxzoom: 19,
  },
  calles: {
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    attribution: "© OpenStreetMap contributors",
    maxzoom: 19,
  },
};
let mapa = null;
let SITIOS = [];
let EVALUACION = null;
let CRECIMIENTO = { sitios: {} };
let filtro = "todos";

const urlEditor = (lat, lon) =>
  `https://www.openstreetmap.org/edit?editor=id#background=EsriWorldImagery&map=17.00/${lat.toFixed(5)}/${lon.toFixed(5)}`;

function serieSvg(serie) {
  const anios = Object.keys(serie).map(Number).sort();
  if (anios.length < 2) return null;
  const vals = anios.map((a) => serie[a]);
  const max = Math.max(...vals, 0.5);
  const W = 220, H = 64, px = (i) => 18 + (i / (anios.length - 1)) * (W - 36), py = (v) => H - 16 - (v / max) * (H - 28);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "serie");
  const linea = document.createElementNS(ns, "polyline");
  linea.setAttribute("points", vals.map((v, i) => `${px(i)},${py(v)}`).join(" "));
  svg.append(linea);
  vals.forEach((v, i) => {
    const c = document.createElementNS(ns, "circle");
    c.setAttribute("cx", px(i));
    c.setAttribute("cy", py(v));
    c.setAttribute("r", 2.8);
    const t = document.createElementNS(ns, "text");
    t.setAttribute("x", px(i));
    t.setAttribute("y", H - 3);
    t.textContent = String(anios[i]).slice(2);
    const tv = document.createElementNS(ns, "text");
    tv.setAttribute("x", px(i));
    tv.setAttribute("y", py(v) - 5);
    tv.textContent = fmt(v, 1);
    svg.append(c, t, tv);
  });
  return svg;
}

function popupSitio(p, lat, lon) {
  const ev = EVALUACION?.por_sitio?.find((f) => f.sitio_id === p.id);
  const cre = CRECIMIENTO.sitios[p.id];
  return el(
    "div",
    { class: "popup" },
    el("h4", {}, p.municipio),
    el("p", {}, `Tipo ${p.tipo} · ${fmt(p.poblacion)} habitantes`),
    ev
      ? el(
          "div",
          { class: "eval-sitio" },
          el("div", {}, `Referencia: ${fmt(ev.area_ref_ha, 1)} ha`),
          el("div", {}, `IA (RF): ${fmt(ev.area_rf_ha, 1)} ha · IoU ${fmt(ev.iou_rf, 2)}`),
          el("div", {}, `Umbral sin IA: ${fmt(ev.area_umbral_ha, 1)} ha · IoU ${fmt(ev.iou_umbral, 2)}`),
        )
      : null,
    cre ? el("div", { class: "serie-caja" }, el("div", { class: "serie-titulo" }, "Área estimada por IA (ha), época seca"), serieSvg(cre.area_ha_por_anio)) : null,
    p.coordenada_dudosa ? el("p", { class: "aviso" }, "⚠ Coordenada por revisar: casi igual a la de otro sitio.") : null,
    p.osm ? el("p", {}, "Ya tiene contorno en OpenStreetMap.") : el("p", {}, "Sin contorno todavía."),
    el("a", { class: "boton", href: urlEditor(lat, lon), target: "_blank", rel: "noopener" }, "Dibujar en OpenStreetMap ↗"),
  );
}

function abrirSitio(f) {
  const [lon, lat] = f.geometry.coordinates;
  mapa.flyTo({ center: [lon, lat], zoom: 15.5, speed: 1.6 });
  new maplibregl.Popup({ offset: 10 }).setLngLat([lon, lat]).setDOMContent(popupSitio(f.properties, lat, lon)).addTo(mapa);
}

function pintarLista() {
  const visibles = SITIOS.filter((f) => filtro === "todos" || f.properties.tipo === filtro || (filtro === "revisar" && f.properties.coordenada_dudosa));
  const conOsm = SITIOS.filter((f) => f.properties.osm).length;
  $("#resumen").textContent = `${visibles.length} sitios · ${conOsm} con contorno en OSM · ${SITIOS.length - conOsm} por dibujar`;
  $("#sitios").replaceChildren(
    ...visibles.map((f) => {
      const p = f.properties;
      return el(
        "li",
        { onclick: () => abrirSitio(f) },
        el("div", {}, el("div", {}, p.municipio), el("div", { class: "meta" }, `${fmt(p.poblacion)} hab.`)),
        el(
          "div",
          {},
          p.coordenada_dudosa ? el("span", { class: "chip dudosa" }, "revisar") : null,
          p.osm ? el("span", { class: "chip osm" }, "OSM") : null,
          " ",
          el("span", { class: "chip" }, `Tipo ${p.tipo}`),
        ),
      );
    }),
  );
  if (mapa?.getLayer("sitios")) {
    const f = filtro === "todos" ? null : filtro === "revisar" ? ["==", ["get", "coordenada_dudosa"], true] : ["==", ["get", "tipo"], filtro];
    mapa.setFilter("sitios", f);
  }
}

function cercaDePoligono(lon, lat, poligonos) {
  // Un sitio "tiene contorno" si algún polígono OSM está a menos de ~3 km.
  return poligonos.some((p) =>
    p.geometry.coordinates[0].some(([x, y]) => Math.hypot((x - lon) * Math.cos((lat * Math.PI) / 180), y - lat) < 0.027),
  );
}

async function iniciarTerritorio() {
  if (mapa) {
    mapa.resize();
    return;
  }
  const [sitios, referencia, contornos, evaluacion, crecimiento] = await Promise.all([
    api("/api/territorio/sitios"),
    api("/api/territorio/referencia"),
    api("/api/territorio/contornos"),
    api("/api/territorio/evaluacion"),
    api("/api/territorio/crecimiento"),
  ]);
  EVALUACION = evaluacion.resumen ? evaluacion : null;
  CRECIMIENTO = crecimiento;
  pintarEvaluacion();
  for (const f of sitios.features) {
    const [lon, lat] = f.geometry.coordinates;
    f.properties.osm = cercaDePoligono(lon, lat, referencia.features);
  }
  const orden = { A: 0, B: 1, C: 2, R: 3 };
  SITIOS = sitios.features.sort((a, b) => orden[a.properties.tipo] - orden[b.properties.tipo] || b.properties.poblacion - a.properties.poblacion);

  $("#filtros").replaceChildren(
    ...[
      ["todos", "Todos"],
      ["A", "Tipo A"],
      ["B", "Tipo B"],
      ["C", "Tipo C"],
      ["R", "Tipo R"],
      ["revisar", "Por revisar"],
    ].map(([v, t]) =>
      el(
        "button",
        {
          class: v === filtro ? "activa" : "",
          onclick: (e) => {
            filtro = v;
            $$("#filtros button").forEach((b) => b.classList.toggle("activa", b === e.currentTarget));
            pintarLista();
          },
        },
        t,
      ),
    ),
  );

  mapa = new maplibregl.Map({
    container: "mapa",
    center: [-62.6, -17.4],
    zoom: 6.3,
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
  mapa.addControl(new maplibregl.NavigationControl(), "top-right");
  mapa.addControl(new maplibregl.ScaleControl({ unit: "metric" }));

  mapa.on("load", () => {
    mapa.addSource("referencia", { type: "geojson", data: referencia, attribution: "Contornos © OpenStreetMap (ODbL)" });
    mapa.addLayer({ id: "ref-relleno", type: "fill", source: "referencia", paint: { "fill-color": "#ff8c00", "fill-opacity": 0.35 } });
    mapa.addLayer({ id: "ref-borde", type: "line", source: "referencia", paint: { "line-color": "#ff8c00", "line-width": 2 } });

    mapa.addSource("contornos", { type: "geojson", data: contornos });
    const capa = (v) => ["==", ["get", "capa"], v];
    mapa.addLayer({ id: "c-estimado", type: "line", source: "contornos", filter: capa("estimado"), paint: { "line-color": "#c9a6ff", "line-width": 1.8, "line-dasharray": [2, 1.5] } });
    mapa.addLayer({ id: "c-umbral", type: "line", source: "contornos", filter: capa("umbral"), paint: { "line-color": "#f2f2f2", "line-width": 1.6, "line-dasharray": [1, 1.2] } });
    mapa.addLayer({ id: "c-rf-relleno", type: "fill", source: "contornos", filter: capa("rf"), paint: { "fill-color": "#9b59ff", "fill-opacity": 0.25 } });
    mapa.addLayer({ id: "c-rf", type: "line", source: "contornos", filter: capa("rf"), paint: { "line-color": "#9b59ff", "line-width": 2.2 } });
    mapa.addLayer({ id: "c-ref", type: "line", source: "contornos", filter: capa("referencia"), paint: { "line-color": "#ff8c00", "line-width": 2.4 } });

    mapa.addSource("sitios", { type: "geojson", data: { type: "FeatureCollection", features: SITIOS } });
    mapa.addLayer({
      id: "sitios",
      type: "circle",
      source: "sitios",
      paint: {
        "circle-radius": ["match", ["get", "tipo"], "A", 9, "B", 7, "C", 5.5, 4.5],
        "circle-color": ["match", ["get", "tipo"], "A", "#4b1d6b", "B", "#7a4fa3", "C", "#ab8fd0", "#d9cdee"],
        "circle-stroke-color": ["case", ["==", ["get", "coordenada_dudosa"], true], "#b4541a", "#ffffff"],
        "circle-stroke-width": ["case", ["==", ["get", "coordenada_dudosa"], true], 3, 2],
      },
    });
    mapa.on("click", "sitios", (e) => abrirSitio(e.features[0]));
    mapa.on("mouseenter", "sitios", () => (mapa.getCanvas().style.cursor = "pointer"));
    mapa.on("mouseleave", "sitios", () => (mapa.getCanvas().style.cursor = ""));
    pintarLista();
    mapa.resize();
  });

  $$(".capas button").forEach((b) =>
    b.addEventListener("click", () => {
      $$(".capas button").forEach((x) => x.classList.toggle("activa", x === b));
      for (const id of Object.keys(BASES)) mapa.setLayoutProperty(id, "visibility", id === b.dataset.base ? "visible" : "none");
    }),
  );
  pintarLista();
}

function pintarEvaluacion() {
  const caja = $("#evaluacion");
  if (!EVALUACION) {
    caja.replaceChildren(el("p", { class: "ayuda" }, "Todavía no hay evaluación: correr scripts/evaluar_territorio.py."));
    return;
  }
  const r = EVALUACION.resumen;
  caja.replaceChildren(
    el("h3", {}, "IA frente a umbral sin IA"),
    el(
      "table",
      { class: "tabla-eval" },
      el("thead", {}, el("tr", {}, el("th", {}, ""), el("th", {}, "Umbral"), el("th", {}, "IA (RF)"))),
      el(
        "tbody",
        {},
        el("tr", {}, el("td", {}, "IoU mediana"), el("td", {}, fmt(r.iou_mediana_umbral, 2)), el("td", { class: "mejor" }, fmt(r.iou_mediana_rf, 2))),
        el(
          "tr",
          {},
          el("td", {}, "Error de área"),
          el("td", {}, `${fmt(r.error_area_mediano_pct_umbral)} %`),
          el("td", { class: "mejor" }, `${fmt(r.error_area_mediano_pct_rf)} %`),
        ),
      ),
    ),
    el("p", { class: "ayuda" }, `${r.n_sitios} sitios con contorno de referencia, dejando uno fuera cada vez. La IA gana en ${r.sitios_donde_gana_rf}. ${r.nota}`),
  );
}

iniciarMezcla();
if (location.hash === "#territorio") $('.pestanas button[data-vista="territorio"]').click();
