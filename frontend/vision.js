/* Minka Visión (BIO VISION): la IA sugiere el tipo de residuo y la persona confirma.
   Usa los helpers de app.js ($, el, api, fmt, estadoC, buscarPlanta). */
let EVAL_VISION = null;

async function reducirFoto(archivo, lado = 512) {
  const url = URL.createObjectURL(archivo);
  const img = await new Promise((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => mal(new Error("No se pudo abrir la foto"));
    i.src = url;
  });
  const k = Math.min(1, lado / Math.max(img.width, img.height));
  const lienzo = el("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  lienzo.getContext("2d").drawImage(img, 0, 0, lienzo.width, lienzo.height);
  URL.revokeObjectURL(url);
  return lienzo.toDataURL("image/jpeg", 0.85);
}

function textoEvalVision() {
  const e = EVAL_VISION;
  const m = e?.ia_combinada || e?.ia;
  if (!m) return null;
  const a = e.alerta_plastico;
  return el(
    "p",
    { class: "fuente" },
    `En ${e.n_fotos} fotos de prueba (Wikimedia Commons, etiquetadas por personas, no usadas para entrenar) la IA acierta ${fmt(m.acierto * 100)} % y el tipo correcto está entre sus 3 sugerencias el ${fmt(m.top3 * 100)} %. Sin IA (por color): ${fmt(e.sin_ia.acierto * 100)} %.`,
    a ? ` El aviso de plástico marcó ${a.plasticos_detectados} de ${a.plasticos} fotos de plástico y dio ${a.falsas_alarmas} falsas alarmas en ${a.organicos} fotos orgánicas.` : "",
  );
}

function confirmarTipo(s) {
  const titulo = $("#c-vision .vision-titulo");
  if (s.clave === "no_organico") {
    titulo.replaceChildren("No es orgánico ", el("span", { class: "chip dudosa" }, "confirmado por la persona"));
    return;
  }
  estadoC.material = s.clave;
  const radio = $(`#c-material input[value="${s.clave}"]`);
  if (radio) radio.checked = true;
  titulo.replaceChildren(`${s.nombre} `, el("span", { class: "chip ok" }, "confirmado por la persona"));
  buscarPlanta();
}

async function analizarFoto(archivo) {
  const caja = $("#c-vision");
  try {
    const foto = await reducirFoto(archivo);
    caja.replaceChildren(el("div", { class: "vision-caja" }, el("img", { src: foto, alt: "Foto del residuo" }), el("p", { class: "ayuda" }, "Analizando la foto…")));
    const r = await api("/api/vision/sugerir", { ...JSON_POST, body: JSON.stringify({ imagen: foto }) });
    const plastico = r.sugerencias[0].clave === "no_organico";
    caja.replaceChildren(
      el(
        "div",
        { class: "vision-caja" },
        el("img", { src: foto, alt: "Foto del residuo" }),
        el(
          "div",
          {},
          el("div", { class: "vision-titulo" }, "La IA sugiere ", el("span", { class: "chip ia" }, "por confirmar")),
          el(
            "ul",
            { class: "sugerencias" },
            r.sugerencias.map((x) =>
              el(
                "li",
                {},
                el(
                  "button",
                  { type: "button", class: "sugerencia", onclick: () => confirmarTipo(x) },
                  el("span", { class: "nombre" }, x.nombre),
                  el("span", { class: "barra-p" }, el("span", { style: `width:${Math.round(x.probabilidad * 100)}%` })),
                  el("b", {}, `${fmt(x.probabilidad * 100)} %`),
                ),
              ),
            ),
          ),
          plastico
            ? el("p", { class: "aviso" }, "Parece plástico: no es orgánico. Sepáralo antes de entregar.")
            : r.posible_plastico
              ? el("p", { class: "aviso" }, "⚠ Puede haber plástico en la foto. Revísalo y sepáralo antes de entregar.")
              : null,
          plastico ? null : el("p", { class: "fuente" }, "Toca el tipo correcto para confirmarlo. La IA sugiere; la persona decide."),
        ),
      ),
      textoEvalVision() || "",
    );
  } catch (e) {
    caja.replaceChildren(
      el(
        "p",
        { class: "aviso" },
        e.status === 503
          ? "Visión no está instalada en este servidor. Elige el tipo de residuo a mano."
          : `No se pudo analizar la foto: ${e.message}`,
      ),
    );
  }
}

function iniciarVision() {
  $("#c-boton-foto").addEventListener("click", () => $("#c-foto").click());
  $("#c-foto").addEventListener("change", (e) => {
    if (e.target.files[0]) analizarFoto(e.target.files[0]);
    e.target.value = "";
  });
  api("/api/vision/evaluacion")
    .then((d) => (EVAL_VISION = d))
    .catch(() => {});
}
