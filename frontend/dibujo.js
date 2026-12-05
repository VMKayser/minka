/* Minka Territorio · modo Dibujar. Una persona dibuja a mano el contorno de referencia del botadero.
   Mientras se dibuja se ocultan el contorno y el área de la IA, para que la referencia no copie a la IA.
   Usa los helpers de app.js ($, el, api, fmt, avisar, mapa, estado, POR_ID, actualizarMapa, pintarDetalle). */

const ANIOS_S2 = [2018, 2020, 2022, 2024, 2026];
const DIBUJO = { activo: false, puntos: [], anio: 2024, fondo: "Esri World Imagery", fechaEsri: null, seguro: false };
let EQUIPO = { type: "FeatureCollection", features: [] };
const CAPAS_IA = ["c-estimado", "c-umbral", "c-rf-relleno", "c-rf"];

const equipoDe = (id) => EQUIPO.features.find((f) => f.properties.sitio_id === id);

function areaAproxHa(puntos) {
  // Fórmula del área en un plano local: basta para mostrar mientras se dibuja; el servidor calcula la geodésica.
  if (puntos.length < 3) return 0;
  const lat0 = puntos.reduce((a, p) => a + p[1], 0) / puntos.length;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110574;
  let s = 0;
  puntos.forEach(([x1, y1], i) => {
    const [x2, y2] = puntos[(i + 1) % puntos.length];
    s += x1 * kx * (y2 * ky) - x2 * kx * (y1 * ky);
  });
  return Math.abs(s) / 2 / 1e4;
}

function geojsonDibujo() {
  const p = DIBUJO.puntos;
  const f = p.map((c) => ({ type: "Feature", properties: { tipo: "punto" }, geometry: { type: "Point", coordinates: c } }));
  if (p.length >= 2) f.push({ type: "Feature", properties: { tipo: "linea" }, geometry: { type: "LineString", coordinates: p.length >= 3 ? [...p, p[0]] : p } });
  if (p.length >= 3) f.push({ type: "Feature", properties: { tipo: "area" }, geometry: { type: "Polygon", coordinates: [[...p, p[0]]] } });
  return { type: "FeatureCollection", features: f };
}

function prepararCapasDibujo() {
  mapa.addSource("equipo", { type: "geojson", data: EQUIPO });
  mapa.addLayer({ id: "equipo-relleno", type: "fill", source: "equipo", paint: { "fill-color": "#ff8c00", "fill-opacity": 0.2 } });
  mapa.addLayer({ id: "equipo-borde", type: "line", source: "equipo", paint: { "line-color": "#ffb04d", "line-width": 2.6 } });
  mapa.addSource("dibujo", { type: "geojson", data: geojsonDibujo() });
  const tipo = (t) => ["==", ["get", "tipo"], t];
  mapa.addLayer({ id: "dibujo-area", type: "fill", source: "dibujo", filter: tipo("area"), paint: { "fill-color": "#ffd166", "fill-opacity": 0.22 } });
  mapa.addLayer({ id: "dibujo-linea", type: "line", source: "dibujo", filter: tipo("linea"), paint: { "line-color": "#ffd166", "line-width": 2.5 } });
  mapa.addLayer({ id: "dibujo-puntos", type: "circle", source: "dibujo", filter: tipo("punto"), paint: { "circle-radius": 5, "circle-color": "#ffd166", "circle-stroke-color": "#1b1b1b", "circle-stroke-width": 1.5 } });
  mapa.on("click", (e) => {
    if (!DIBUJO.activo) return;
    DIBUJO.puntos.push([+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)]);
    pintarDibujo();
  });
  document.addEventListener("keydown", (e) => {
    if (!DIBUJO.activo || e.target.matches("input, textarea")) return;
    if (e.key === "Escape") salirDibujo();
    if (e.key === "Backspace" || (e.key === "z" && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      deshacerPunto();
    }
  });
  cargarEquipo();
}

async function cargarEquipo() {
  try {
    EQUIPO = await api("/api/territorio/equipo");
  } catch {
    return;
  }
  mapa.getSource("equipo")?.setData(EQUIPO);
  if (estado.sitio && !DIBUJO.activo) pintarDetalle();
}

function ocultarIA() {
  for (const c of CAPAS_IA) if (mapa.getLayer(c)) mapa.setLayoutProperty(c, "visibility", "none");
  $("#sello-anio")?.classList.add("oculto");
}

async function fechaEsri(lon, lat) {
  // Fecha de la foto de alta resolución de Esri World Imagery en ese punto (servicio público de metadatos).
  const url = `https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/0/query?geometry=${lon},${lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=SRC_DATE,SRC_RES,MaxMapLevel&returnGeometry=false&f=json`;
  try {
    const r = await fetch(url);
    const d = await r.json();
    const f = (d.features || []).map((x) => x.attributes).filter((a) => a.SRC_DATE && a.SRC_RES < 2);
    if (!f.length) return null;
    const s = String(f[0].SRC_DATE);
    return { iso: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`, res: f[0].SRC_RES };
  } catch {
    return null;
  }
}

function anioMasCercano(iso) {
  // Las imágenes Sentinel-2 de Minka son de la época seca (junio a octubre) de cada año par.
  const t = Number(iso.slice(0, 4)) + (Number(iso.slice(5, 7)) - 1) / 12;
  return ANIOS_S2.reduce((mejor, a) => (Math.abs(a + 0.6 - t) <= Math.abs(mejor + 0.6 - t) ? a : mejor), ANIOS_S2[0]);
}

async function iniciarDibujo() {
  const f = POR_ID[estado.sitio];
  if (!f) return;
  detenerReproduccion();
  Object.assign(DIBUJO, { activo: true, puntos: [], seguro: false, fondo: "Esri World Imagery", fechaEsri: null });
  const previo = equipoDe(estado.sitio);
  DIBUJO.anio = previo?.properties.anio_imagen ?? 2024;
  estado.capas.imagen = false;
  estado.comparar = false;
  actualizarMapa();
  ocultarIA();
  mapa.doubleClickZoom.disable();
  mapa.getCanvas().classList.add("dibujando");
  if (mapa.getZoom() < 15.5) mapa.flyTo({ center: f.geometry.coordinates, zoom: 16, speed: 1.6 });
  pintarPanelDibujo();
  const [lon, lat] = f.geometry.coordinates;
  DIBUJO.fechaEsri = await fechaEsri(lon, lat);
  if (DIBUJO.fechaEsri && !previo) DIBUJO.anio = anioMasCercano(DIBUJO.fechaEsri.iso);
  if (DIBUJO.activo) pintarPanelDibujo();
}

function salirDibujo() {
  DIBUJO.activo = false;
  DIBUJO.puntos = [];
  mapa.getSource("dibujo")?.setData(geojsonDibujo());
  mapa.doubleClickZoom.enable();
  mapa.getCanvas().classList.remove("dibujando");
  estado.capas.imagen = true;
  if (estado.sitio) {
    pintarDetalle();
    actualizarMapa();
  }
}

function deshacerPunto() {
  DIBUJO.puntos.pop();
  pintarDibujo();
}

function elegirFondo(fondo) {
  DIBUJO.fondo = fondo;
  estado.capas.imagen = fondo === "Sentinel-2";
  estado.anio = DIBUJO.anio;
  actualizarMapa();
  ocultarIA();
  pintarPanelDibujo();
}

function elegirAnioDibujo(anio) {
  DIBUJO.anio = anio;
  estado.anio = anio;
  actualizarMapa();
  ocultarIA();
  pintarPanelDibujo();
}

function pintarDibujo() {
  mapa.getSource("dibujo")?.setData(geojsonDibujo());
  const n = DIBUJO.puntos.length;
  const caja = $("#dib-estado");
  if (caja) caja.replaceChildren(el("b", {}, n >= 3 ? `≈ ${fmt(areaAproxHa(DIBUJO.puntos), 2)} ha` : "—"), ` · ${n} ${n === 1 ? "punto" : "puntos"}`);
  const boton = $("#dib-guardar");
  if (boton) boton.disabled = n < 3 || !DIBUJO.seguro;
}

async function guardarDibujo(boton) {
  boton.disabled = true;
  try {
    const cuerpo = {
      anio_imagen: DIBUJO.anio,
      fondo: DIBUJO.fondo,
      coordenadas: DIBUJO.puntos,
      fecha_fondo: DIBUJO.fondo === "Esri World Imagery" ? DIBUJO.fechaEsri?.iso ?? null : null,
    };
    const r = await api(`/api/territorio/equipo/${estado.sitio}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    avisar(`Contorno guardado: ${fmt(r.properties.area_ha, 2)} ha. Se usará como referencia al correr de nuevo la evaluación.`);
    salirDibujo();
    await cargarEquipo();
  } catch (e) {
    avisar(e.message);
    boton.disabled = false;
  }
}

async function borrarEquipo() {
  if (!confirm("¿Borrar el contorno que dibujó el equipo en este sitio?")) return;
  try {
    await api(`/api/territorio/equipo/${estado.sitio}`, { method: "DELETE" });
    await cargarEquipo();
  } catch (e) {
    avisar(e.message);
  }
}

function pintarPanelDibujo() {
  const p = POR_ID[estado.sitio].properties;
  const fe = DIBUJO.fechaEsri;
  const textoFondo =
    DIBUJO.fondo === "Esri World Imagery"
      ? fe
        ? `Foto Esri del ${new Date(`${fe.iso}T12:00:00`).toLocaleDateString("es-BO", { day: "numeric", month: "long", year: "numeric" })}, ${fmt(fe.res, 2)} m por píxel. Por eso se propone Sentinel-2 ${anioMasCercano(fe.iso)}.`
        : "No se pudo leer la fecha de la foto Esri. Si no la sabes, deja 2024."
      : `Ves la imagen Sentinel-2 de ${DIBUJO.anio} (10 m por píxel), la misma que mira la IA.`;
  const seguro = el("input", {
    type: "checkbox",
    id: "dib-seguro",
    onchange: (e) => {
      DIBUJO.seguro = e.target.checked;
      pintarDibujo();
    },
  });
  seguro.checked = DIBUJO.seguro;
  $("#t-detalle").replaceChildren(
    el("button", { class: "volver", type: "button", onclick: salirDibujo }, "← Volver sin guardar"),
    el("div", { class: "d-titulo" }, el("h2", {}, `Dibujar · ${p.municipio}`), el("span", { class: "chip" }, "a mano")),
    el("p", { class: "ayuda" }, "Haz clic en el mapa sobre el borde del botadero, punto por punto, dando la vuelta completa. Acércate con la rueda del ratón. Atajos: Retroceso deshace un punto, Esc sale."),
    el(
      "details",
      { class: "senales", open: true },
      el("summary", {}, "Cómo reconocer el botadero"),
      el(
        "ul",
        {},
        el("li", {}, el("b", {}, "Suelo removido"), " gris o café claro, de forma irregular."),
        el("li", {}, el("b", {}, "Puntitos de colores"), " (plástico) y manchas oscuras (quemas o líquido)."),
        el("li", {}, el("b", {}, "Un camino de tierra que termina ahí"), " y huellas de camiones."),
        el("li", {}, el("b", {}, "Montículos"), " con sombra a un lado."),
        el("li", { class: "no" }, el("b", {}, "No es: "), "chacra con surcos parejos, cantera limpia, laguna lisa y oscura."),
      ),
      el("p", { class: "fuente" }, "Mira también las imágenes por año: el botadero es la mancha que aparece y crece. Dibuja el borde de los residuos y el suelo removido, sin los caminos de acceso."),
    ),
    el("div", { class: "dib-fila" }, el("span", {}, "Fondo"), el(
      "div",
      { class: "segmentos" },
      ...[["Esri World Imagery", "Detalle (Esri)"], ["Sentinel-2", "Sentinel-2 del año"]].map(([v, t]) =>
        el("button", { type: "button", class: DIBUJO.fondo === v ? "activa" : "", onclick: () => elegirFondo(v) }, t),
      ),
    )),
    el("div", { class: "dib-fila" }, el("span", {}, "Año de la imagen"), el(
      "div",
      { class: "segmentos" },
      ...ANIOS_S2.map((a) => el("button", { type: "button", class: DIBUJO.anio === a ? "activa" : "", onclick: () => elegirAnioDibujo(a) }, String(a))),
    )),
    el("p", { class: "fuente" }, textoFondo, " La evaluación compara tu contorno con la imagen Sentinel-2 de ese año."),
    el("div", { class: "dib-estado", id: "dib-estado" }),
    el("div", { class: "dib-botones" }, el("button", { type: "button", class: "secundario", onclick: deshacerPunto }, "Deshacer punto"), el("button", { type: "button", class: "secundario", onclick: () => { DIBUJO.puntos = []; pintarDibujo(); } }, "Borrar todo")),
    el("label", { class: "dib-seguro" }, seguro, el("span", {}, "Estoy seguro de que esto es el botadero. ", el("b", {}, "Si dudas, no lo guardes:"), " un sitio sin contorno no daña la evaluación; uno mal dibujado sí.")),
    el("button", { type: "button", class: "principal", id: "dib-guardar", disabled: true, onclick: (e) => guardarDibujo(e.currentTarget) }, "Guardar contorno"),
    el("p", { class: "fuente" }, "Mientras dibujas se oculta lo que estimó la IA, para que tu contorno sea independiente. Fondo: Esri World Imagery o Sentinel-2 (© Copernicus)."),
  );
  pintarDibujo();
}

function bloqueEquipo() {
  const f = equipoDe(estado.sitio);
  const accion = el("button", { type: "button", class: "boton-principal", onclick: iniciarDibujo }, f ? "Volver a dibujar el contorno" : "✏️ Dibujar el contorno aquí");
  if (!f) return [accion, el("p", { class: "fuente" }, "Dibujar a mano el borde visible del botadero permite medir la IA en este sitio.")];
  const q = f.properties;
  return [
    el(
      "div",
      { class: "equipo-ok" },
      el("b", {}, `Contorno del equipo: ${fmt(q.area_ha, 2)} ha`),
      el("span", {}, ` · imagen ${q.anio_imagen} · ${q.fondo === "Sentinel-2" ? "sobre Sentinel-2" : "sobre Esri"}`),
      el("button", { type: "button", class: "enlace", onclick: borrarEquipo }, "Borrar"),
    ),
    accion,
  ];
}
