/* Minka Territorio · modo Dibujar. Una persona dibuja a mano el contorno de referencia del botadero.
   Mientras se dibuja se ocultan el contorno y el área de la IA, para que la referencia no copie a la IA.
   Usa los helpers de app.js ($, el, api, fmt, avisar, mapa, estado, POR_ID, actualizarMapa, pintarDetalle). */

const ANIOS_S2 = [2018, 2020, 2022, 2024, 2026];
const DIBUJO = {
  activo: false,
  puntos: [],
  anio: 2024,
  fondo: "Esri World Imagery",
  fechaEsri: null,
  seguro: false,
  modoVista: "swir",
  superponerMapa: false,
  opacidad: 0.65,
  anioMapa: 2024,
  timerMapa: null,
  espectral: null,
};
let EQUIPO = { type: "FeatureCollection", features: [] };
let PRIORIDADES = null;
const OMITIDOS = new Set();
const CAPAS_IA = ["c-estimado", "c-umbral", "c-vanguardia", "c-rf-relleno", "c-rf"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const equipoDe = (id) => EQUIPO.features.find((f) => f.properties.sitio_id === id);

function mesPrincipal(fechas) {
  if (!fechas?.length) return "";
  const m = Number(fechas[0].slice(5, 7));
  return MESES[m - 1] || "";
}

function siguientePrioritario(actualId = null) {
  if (!PRIORIDADES?.sitios?.length) return null;
  return (
    PRIORIDADES.sitios.find((x) => !x.listo && !OMITIDOS.has(x.sitio_id) && x.sitio_id !== actualId) ||
    PRIORIDADES.sitios.find((x) => !x.listo && x.sitio_id !== actualId) ||
    null
  );
}

async function irADibujarSitio(sitioId) {
  if (!sitioId || !POR_ID[sitioId]) return;
  await abrirSitio(sitioId, { volar: true });
  iniciarDibujo();
}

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
    const [eq, pri] = await Promise.all([api("/api/territorio/equipo"), api("/api/territorio/equipo/prioridades")]);
    EQUIPO = eq;
    PRIORIDADES = pri;
  } catch {
    return;
  }
  mapa.getSource("equipo")?.setData(EQUIPO);
  if (estado.sitio && !DIBUJO.activo) pintarDetalle();
  else if (DIBUJO.activo) pintarPanelDibujo();
}

function detenerAnimacionMapa() {
  if (DIBUJO.timerMapa) {
    clearInterval(DIBUJO.timerMapa);
    DIBUJO.timerMapa = null;
  }
}

function aplicarSuperposicionDibujo() {
  if (!mapa?.getLayer("s2")) return;
  const id = estado.sitio;
  const c = id && CRECIMIENTO.sitios[id];
  if (DIBUJO.activo && DIBUJO.superponerMapa && c?.esquinas) {
    const url = `/api/territorio/equipo/${id}/vista/${DIBUJO.anioMapa}.jpg?modo=${DIBUJO.modoVista}&completo=1`;
    mapa.getSource("s2").updateImage({ url, coordinates: c.esquinas });
    mapa.setLayoutProperty("s2", "visibility", "visible");
    mapa.setPaintProperty("s2", "raster-opacity", DIBUJO.opacidad);
  } else {
    mapa.setPaintProperty("s2", "raster-opacity", 1);
    if (DIBUJO.activo && DIBUJO.fondo !== "Sentinel-2") mapa.setLayoutProperty("s2", "visibility", "none");
  }
  pintarBarraMapaDibujo();
}

function pintarBarraMapaDibujo() {
  const cont = $("#mapa")?.closest(".mapa-contenedor");
  if (!cont) return;
  let barra = $("#barra-swir-mapa");
  if (!DIBUJO.activo) {
    barra?.remove();
    return;
  }
  if (!barra) {
    barra = el("div", { id: "barra-swir-mapa", class: "barra-swir-mapa", role: "region", "aria-label": "Vista satelital por año sobre el mapa" });
    cont.append(barra);
  }
  const anios = DIBUJO.espectral?.disponible ? DIBUJO.espectral.anios.map((a) => a.anio) : ANIOS_S2;
  const slider = el("input", {
    id: "dib-opacidad",
    type: "range",
    min: "10",
    max: "100",
    step: "5",
    value: String(Math.round(DIBUJO.opacidad * 100)),
    oninput: (e) => {
      DIBUJO.opacidad = Number(e.target.value) / 100;
      DIBUJO.superponerMapa = true;
      const pct = $("#dib-opacidad-pct");
      if (pct) pct.textContent = `${Math.round(DIBUJO.opacidad * 100)} %`;
      if (mapa?.getLayer("s2")) {
        const id = estado.sitio;
        const c = id && CRECIMIENTO.sitios[id];
        if (c?.esquinas && mapa.getLayoutProperty("s2", "visibility") !== "visible") {
          aplicarSuperposicionDibujo();
        } else {
          mapa.setPaintProperty("s2", "raster-opacity", DIBUJO.opacidad);
        }
      }
    },
  });
  barra.replaceChildren(
    el(
      "button",
      {
        type: "button",
        class: `swir-toggle${DIBUJO.superponerMapa ? " activa" : ""}`,
        "aria-pressed": String(DIBUJO.superponerMapa),
        onclick: () => {
          DIBUJO.superponerMapa = !DIBUJO.superponerMapa;
          if (!DIBUJO.superponerMapa) detenerAnimacionMapa();
          aplicarSuperposicionDibujo();
          pintarPanelDibujo();
        },
      },
      DIBUJO.superponerMapa ? `● ${DIBUJO.modoVista === "swir" ? "SWIR" : "RGB"} en mapa` : "Ver SWIR en mapa",
    ),
    el(
      "div",
      { class: "swir-anios" },
      ...anios.map((a) =>
        el(
          "button",
          {
            type: "button",
            class: DIBUJO.superponerMapa && DIBUJO.anioMapa === a ? "activa" : "",
            "aria-pressed": String(DIBUJO.superponerMapa && DIBUJO.anioMapa === a),
            onclick: () => {
              detenerAnimacionMapa();
              DIBUJO.superponerMapa = true;
              DIBUJO.anioMapa = a;
              aplicarSuperposicionDibujo();
              pintarPanelDibujo();
            },
          },
          String(a),
        ),
      ),
    ),
    el(
      "button",
      {
        type: "button",
        class: "swir-play",
        "aria-label": DIBUJO.timerMapa ? "Pausar años en el mapa" : "Reproducir años en el mapa",
        "aria-pressed": String(Boolean(DIBUJO.timerMapa)),
        onclick: () => {
          if (DIBUJO.timerMapa) {
            detenerAnimacionMapa();
            pintarBarraMapaDibujo();
            return;
          }
          DIBUJO.superponerMapa = true;
          aplicarSuperposicionDibujo();
          DIBUJO.timerMapa = setInterval(() => {
            const lista = DIBUJO.espectral?.disponible ? DIBUJO.espectral.anios.map((x) => x.anio) : ANIOS_S2;
            const idx = lista.indexOf(DIBUJO.anioMapa);
            DIBUJO.anioMapa = lista[(idx + 1) % lista.length];
            aplicarSuperposicionDibujo();
          }, 1100);
          pintarBarraMapaDibujo();
        },
      },
      DIBUJO.timerMapa ? "❚❚" : "▶",
    ),
    el(
      "div",
      { class: "swir-op" },
      el("label", { for: "dib-opacidad" }, "Opacidad"),
      slider,
      el("span", { id: "dib-opacidad-pct" }, `${Math.round(DIBUJO.opacidad * 100)} %`),
    ),
    ...(DIBUJO.superponerMapa ? [el("span", { class: "swir-credito" }, "Sentinel-2 © Copernicus (ESA), modificado")] : []),
  );
}

function ocultarIA() {
  for (const c of CAPAS_IA) if (mapa.getLayer(c)) mapa.setLayoutProperty(c, "visibility", "none");
  $("#sello-anio")?.classList.add("oculto");
  aplicarSuperposicionDibujo();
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
  const sitioActual = estado.sitio;
  detenerReproduccion();
  detenerAnimacionMapa();
  Object.assign(DIBUJO, {
    activo: true,
    puntos: [],
    seguro: false,
    fondo: "Esri World Imagery",
    fechaEsri: null,
    espectral: null,
    superponerMapa: false,
  });
  const previo = equipoDe(sitioActual);
  DIBUJO.anio = previo?.properties.anio_imagen ?? 2024;
  DIBUJO.anioMapa = DIBUJO.anio;
  estado.capas.imagen = false;
  estado.comparar = false;
  actualizarMapa();
  ocultarIA();
  mapa.doubleClickZoom.disable();
  mapa.getCanvas().classList.add("dibujando");
  if (mapa.getZoom() < 15.5) mapa.flyTo({ center: f.geometry.coordinates, zoom: 16, speed: 1.6 });
  pintarPanelDibujo();
  const [lon, lat] = f.geometry.coordinates;
  const [fe, esp] = await Promise.all([
    fechaEsri(lon, lat),
    api(`/api/territorio/equipo/${sitioActual}/espectral`).catch(() => null),
  ]);
  if (!DIBUJO.activo || estado.sitio !== sitioActual) return;
  DIBUJO.fechaEsri = fe;
  DIBUJO.espectral = esp;
  if (fe && !previo) {
    DIBUJO.anio = anioMasCercano(fe.iso);
    DIBUJO.anioMapa = DIBUJO.anio;
  }
  pintarPanelDibujo();
  pintarBarraMapaDibujo();
}

function salirDibujo() {
  detenerAnimacionMapa();
  DIBUJO.activo = false;
  DIBUJO.superponerMapa = false;
  DIBUJO.puntos = [];
  $("#barra-swir-mapa")?.remove();
  if (mapa?.getLayer("s2")) mapa.setPaintProperty("s2", "raster-opacity", 1);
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
  DIBUJO.superponerMapa = false;
  detenerAnimacionMapa();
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

function graficoEspectral(anios) {
  const validos = anios.filter((a) => a.ndvi != null && a.bsi != null);
  if (validos.length < 2) return null;
  const vals = validos.flatMap((a) => [a.ndvi, a.bsi]);
  const lo = Math.min(-0.2, ...vals) - 0.05;
  const hi = Math.max(0.5, ...vals) + 0.05;
  const W = 320,
    H = 116,
    m = { l: 24, r: 18, t: 14, b: 30 };
  const x = (i) => m.l + (i / (validos.length - 1)) * (W - m.l - m.r);
  const y = (v) => H - m.b - ((v - lo) / Math.max(hi - lo, 0.1)) * (H - m.t - m.b);
  const pts = (clave) => validos.map((a, i) => `${x(i)},${y(a[clave])}`).join(" ");
  const resumen = validos.map((a) => `${a.anio}: NDVI ${fmt(a.ndvi, 2)}, BSI ${fmt(a.bsi, 2)}`).join("; ");
  const svg = s(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, class: "grafico-esp", role: "img", "aria-label": `Evolución espectral en el centro del sitio. ${resumen}` },
    s("title", {}, `Evolución espectral 2018–2026: ${resumen}`),
  );
  if (lo < 0 && hi > 0) svg.append(s("line", { class: "cero", x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }));
  svg.append(
    s("line", { class: "base", x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }),
    s("polyline", { class: "trazo-ndvi", points: pts("ndvi") }),
    s("polyline", { class: "trazo-bsi", points: pts("bsi") }),
  );
  validos.forEach((a, i) => {
    const mes = mesPrincipal(a.fechas);
    svg.append(
      s("circle", { class: "pt-ndvi", cx: x(i), cy: y(a.ndvi), r: a.anio === DIBUJO.anio ? 4.5 : 3 }),
      s("circle", { class: "pt-bsi", cx: x(i), cy: y(a.bsi), r: a.anio === DIBUJO.anio ? 4.5 : 3 }),
      s("text", { class: "eje", x: x(i), y: H - 15 }, String(a.anio)),
      mes ? s("text", { class: "mes", x: x(i), y: H - 4 }, mes) : null,
    );
  });
  const ini = validos[0],
    fin = validos.at(-1);
  return el(
    "figure",
    { class: "esp-caja" },
    svg,
    el(
      "figcaption",
      { class: "esp-leyenda" },
      el("span", {}, el("i", { class: "m-ndvi", "aria-hidden": "true" }), `Vegetación (NDVI): ${fmt(ini.ndvi, 2)} → ${fmt(fin.ndvi, 2)}`),
      el("span", {}, el("i", { class: "m-bsi", "aria-hidden": "true" }), `Suelo expuesto (BSI): ${fmt(ini.bsi, 2)} → ${fmt(fin.bsi, 2)}`),
    ),
  );
}

function bloqueComparadorAnios(p) {
  const esp = DIBUJO.espectral;
  const porAnio = Object.fromEntries((esp?.anios || []).map((a) => [a.anio, a]));
  const aniosVisibles = esp?.disponible ? esp.anios.map((a) => a.anio) : ANIOS_S2;
  const notaModo =
    DIBUJO.modoVista === "swir"
      ? "Zoom 1,2 × 1,2 km en falso color SWIR (B12·B08·B04). Verde = vegetación · Magenta/blanco = suelo removido o residuos · Cruz = coordenada del inventario."
      : "Zoom 1,2 × 1,2 km en color natural Sentinel-2 (10 m/px). Cruz = coordenada del inventario.";
  return el(
    "div",
    { class: "comparador-anios" },
    el(
      "div",
      { class: "comp-cab" },
      el("b", {}, "Evolución 2018–2026 (Sentinel-2, sin IA)"),
      el(
        "div",
        { class: "segmentos" },
        ...[
          ["swir", "Falso color SWIR"],
          ["rgb", "Color natural"],
        ].map(([m, t]) =>
          el(
            "button",
            {
              type: "button",
              class: DIBUJO.modoVista === m ? "activa" : "",
              "aria-pressed": String(DIBUJO.modoVista === m),
              onclick: () => {
                DIBUJO.modoVista = m;
                if (DIBUJO.superponerMapa) aplicarSuperposicionDibujo();
                pintarPanelDibujo();
              },
            },
            t,
          ),
        ),
      ),
    ),
    esp && !esp.disponible
      ? el("p", { class: "fuente" }, "Sin compuestos locales en data/raw/s2/ para este sitio.")
      : [
          el(
            "div",
            { class: "tira-anios" },
            ...aniosVisibles.map((anio) => {
              const mes = mesPrincipal(porAnio[anio]?.fechas);
              const img = el("img", {
                src: `/api/territorio/equipo/${estado.sitio}/vista/${anio}.jpg?modo=${DIBUJO.modoVista}`,
                width: "120",
                height: "120",
                loading: "lazy",
                alt: `Sentinel-2 ${DIBUJO.modoVista === "swir" ? "falso color SWIR" : "color natural"} de ${p.municipio} en ${anio}`,
              });
              img.addEventListener("error", () => img.closest("button")?.classList.add("oculto"));
              return el(
                "button",
                {
                  type: "button",
                  class: `mini-anio${DIBUJO.superponerMapa && DIBUJO.anioMapa === anio ? " activa" : ""}`,
                  "aria-pressed": String(DIBUJO.superponerMapa && DIBUJO.anioMapa === anio),
                  onclick: () => {
                    detenerAnimacionMapa();
                    DIBUJO.superponerMapa = true;
                    DIBUJO.anioMapa = anio;
                    aplicarSuperposicionDibujo();
                    pintarPanelDibujo();
                  },
                },
                img,
                el("span", {}, `${anio}${mes ? ` · ${mes}` : ""}`),
              );
            }),
          ),
          el("p", { class: "fuente" }, notaModo),
          esp?.disponible ? graficoEspectral(esp.anios) : null,
        ],
  );
}

function bloquePrioridades({ compacto = false } = {}) {
  if (!PRIORIDADES) return null;
  const sig = siguientePrioritario(estado.sitio);
  const metaTexto =
    PRIORIDADES.faltan_wilcoxon > 0
      ? `Faltan ${PRIORIDADES.faltan_wilcoxon} para activar Wilcoxon (n ≥ ${PRIORIDADES.meta_wilcoxon})`
      : PRIORIDADES.faltan_objetivo > 0
        ? `Wilcoxon activo · faltan ${PRIORIDADES.faltan_objetivo} para la meta de ${PRIORIDADES.meta_objetivo}`
        : `Meta cumplida (${PRIORIDADES.total_listos} referencias)`;
  if (compacto) {
    return sig
      ? el(
          "button",
          { type: "button", class: "secundario btn-siguiente", onclick: () => irADibujarSitio(sig.sitio_id) },
          `Siguiente prioritario: ${sig.municipio} (Tipo ${sig.tipo}) →`,
        )
      : null;
  }
  return el(
    "div",
    { class: "prioridad-caja" },
    el(
      "div",
      { class: "pri-cab" },
      el("b", {}, `Referencias: ${PRIORIDADES.total_listos} / ${PRIORIDADES.meta_objetivo}`),
      el("span", { class: PRIORIDADES.faltan_wilcoxon === 0 ? "chip ok" : "chip" }, metaTexto),
    ),
    el("progress", {
      class: "pri-barra",
      value: String(Math.min(PRIORIDADES.total_listos, PRIORIDADES.meta_objetivo)),
      max: String(PRIORIDADES.meta_objetivo),
      "aria-label": `Progreso de referencias: ${PRIORIDADES.total_listos} de ${PRIORIDADES.meta_objetivo}`,
    }),
    el(
      "div",
      { class: "pri-acciones" },
      sig
        ? el(
            "button",
            { type: "button", class: "secundario", onclick: () => irADibujarSitio(sig.sitio_id) },
            `Siguiente: ${sig.municipio} (Tipo ${sig.tipo}) →`,
          )
        : null,
      sig
        ? el(
            "button",
            {
              type: "button",
              class: "secundario",
              onclick: () => {
                OMITIDOS.add(estado.sitio);
                irADibujarSitio(siguientePrioritario(estado.sitio)?.sitio_id);
              },
            },
            "Omitir (dudoso)",
          )
        : null,
    ),
    el(
      "details",
      { class: "cola-dib" },
      el("summary", {}, "Lista priorizada (4 Tipo A + Tipo B)"),
      el(
        "ul",
        { class: "cola-lista", role: "list" },
        ...PRIORIDADES.sitios.slice(0, 14).map((s) =>
          el(
            "li",
            {},
            el(
              "button",
              {
                type: "button",
                class: `cola-item${s.sitio_id === estado.sitio ? " actual" : ""}`,
                onclick: () => irADibujarSitio(s.sitio_id),
              },
              el("span", {}, `${s.municipio}`),
              el(
                "span",
                { class: s.evaluable ? "chip ok" : s.listo ? "chip dudosa" : "chip" },
                s.tiene_equipo
                  ? s.evaluable
                    ? `${fmt(s.area_equipo_ha, 1)} ha ✓`
                    : `${fmt(s.area_equipo_ha, 2)} ha · muy chico para evaluar`
                  : s.tiene_osm
                    ? "OSM ✓"
                    : `Tipo ${s.tipo}`,
              ),
            ),
          ),
        ),
      ),
    ),
  );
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
    ...[
      el("button", { class: "volver", type: "button", onclick: salirDibujo }, "← Volver sin guardar"),
      el("div", { class: "d-titulo" }, el("h2", {}, `Dibujar · ${p.municipio}`), el("span", { class: "chip" }, `Tipo ${p.tipo} · a mano`)),
      bloquePrioridades(),
      bloqueComparadorAnios(p),
      el("p", { class: "ayuda" }, "Haz clic en el mapa sobre el borde del botadero, punto por punto, dando la vuelta completa. Acércate con la rueda del ratón. Atajos: Retroceso deshace un punto, Esc sale."),
      el(
        "details",
        { class: "senales" },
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
        el("p", { class: "fuente" }, "Dibuja el borde de los residuos y el suelo removido, sin los caminos de acceso."),
      ),
      el("div", { class: "dib-fila" }, el("span", {}, "Fondo del mapa"), el(
        "div",
        { class: "segmentos" },
        ...[["Esri World Imagery", "Detalle (Esri)"], ["Sentinel-2", "Sentinel-2 del año"]].map(([v, t]) =>
          el("button", { type: "button", class: DIBUJO.fondo === v ? "activa" : "", "aria-pressed": String(DIBUJO.fondo === v), onclick: () => elegirFondo(v) }, t),
        ),
      )),
      el("div", { class: "dib-fila" }, el("span", {}, "Año de referencia Sentinel-2"), el(
        "div",
        { class: "segmentos" },
        ...ANIOS_S2.map((a) => el("button", { type: "button", class: DIBUJO.anio === a ? "activa" : "", "aria-pressed": String(DIBUJO.anio === a), onclick: () => elegirAnioDibujo(a) }, String(a))),
      )),
      el("p", { class: "fuente" }, textoFondo, " La evaluación compara tu contorno con la imagen Sentinel-2 de ese año."),
      el("div", { class: "dib-estado", id: "dib-estado" }),
      el("div", { class: "dib-botones" }, el("button", { type: "button", class: "secundario", onclick: deshacerPunto }, "Deshacer punto"), el("button", { type: "button", class: "secundario", onclick: () => { DIBUJO.puntos = []; pintarDibujo(); } }, "Borrar todo")),
      el("label", { class: "dib-seguro", for: "dib-seguro" }, seguro, el("span", {}, "Estoy seguro de que esto es el botadero. ", el("b", {}, "Si dudas, no lo guardes:"), " un sitio sin contorno no daña la evaluación; uno mal dibujado sí.")),
      el("button", { type: "button", class: "principal", id: "dib-guardar", disabled: true, onclick: (e) => guardarDibujo(e.currentTarget) }, "Guardar contorno"),
      el("p", { class: "fuente" }, "Mientras dibujas se oculta lo que estimó la IA, para que tu contorno sea independiente. Fondo: Esri World Imagery o Sentinel-2 (© Copernicus)."),
    ].filter(Boolean),
  );
  pintarDibujo();
}

function bloqueEquipo() {
  const f = equipoDe(estado.sitio);
  const soloLectura = Boolean(PRIORIDADES?.solo_lectura);
  const accion = soloLectura
    ? el("p", { class: "fuente" }, "Versión pública de solo lectura: los contornos de referencia los dibuja el equipo en su copia local.")
    : el("button", { type: "button", class: "boton-principal", onclick: iniciarDibujo }, f ? "Volver a dibujar el contorno" : "✏️ Dibujar el contorno aquí");
  const sig = bloquePrioridades({ compacto: true });
  if (!f) return [accion, sig, el("p", { class: "fuente" }, "Dibujar a mano el borde visible del botadero permite medir la IA en este sitio.")].filter(Boolean);
  const q = f.properties;
  return [
    el(
      "div",
      { class: "equipo-ok" },
      el("b", {}, `Contorno del equipo: ${fmt(q.area_ha, 2)} ha`),
      el("span", {}, ` · imagen ${q.anio_imagen} · ${q.fondo === "Sentinel-2" ? "sobre Sentinel-2" : "sobre Esri"}`),
      soloLectura ? null : el("button", { type: "button", class: "enlace", onclick: borrarEquipo }, "Borrar"),
    ),
    sig,
    accion,
  ].filter(Boolean);
}
