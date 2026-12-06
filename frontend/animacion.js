"use strict";

/* Animaciones de la identidad Tatú. Solo presentación: no cambia datos ni cálculos.
 * Se carga después de app.js. Respeta "reducir movimiento" del sistema. */
(() => {
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Los mapas ocupan la ventana menos el encabezado real (con un valor fijo, la página se pasaba
   * 16 px de la ventana y al tocar un botadero se desplazaba y cortaba el encabezado). */
  const cabecera = document.querySelector("header.barra");
  if (cabecera) {
    const fijarAlto = () => document.documentElement.style.setProperty("--alto-cabecera", `${cabecera.offsetHeight}px`);
    fijarAlto();
    new ResizeObserver(fijarAlto).observe(cabecera);
  }

  /* Pestañas: indicador que se desliza hasta la activa (soporta 1 o 2 filas en tablet/laptop) */
  const nav = document.querySelector(".pestanas");
  if (nav) {
    const indicador = document.createElement("span");
    indicador.className = "indicador";
    nav.prepend(indicador);
    nav.classList.add("con-indicador");
    const mover = () => {
      const b = nav.querySelector("button.activa");
      if (!b) return;
      indicador.style.width = `${b.offsetWidth}px`;
      indicador.style.height = `${b.offsetHeight}px`;
      indicador.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
      indicador.style.opacity = "1";
      if (nav.scrollWidth > nav.clientWidth + 4 && b.scrollIntoView) {
        b.scrollIntoView({ behavior: quieto ? "auto" : "smooth", inline: "center", block: "nearest" });
      }
    };
    new MutationObserver(mover).observe(nav, { attributes: true, subtree: true, attributeFilter: ["class"] });
    new ResizeObserver(mover).observe(nav);
    addEventListener("resize", mover);
    document.fonts?.ready.then(mover);
    mover();
  }

  /* Tatú guía: camina por la franja de la barra hasta debajo de la pestaña abierta */
  const barra = document.querySelector(".barra");
  if (nav && barra) {
    const guia = document.createElement("div");
    guia.className = "tatu-guia";
    guia.setAttribute("aria-hidden", "true");
    guia.innerHTML = '<img src="/static/tatu.svg" alt="">';
    barra.append(guia);
    const img = guia.firstChild;
    let x = null;
    let parar = 0;
    const llevar = () => {
      const b = nav.querySelector("button.activa");
      if (!b) return;
      const rBarra = barra.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const maxX = Math.max(8, barra.clientWidth - 48);
      const destino = Math.max(8, Math.min(maxX, rb.left + rb.width / 2 - rBarra.left - 20));
      if (x === null || quieto) {
        guia.style.transitionDuration = "0s";
      } else if (Math.abs(destino - x) > 2) {
        const seg = Math.min(1.6, Math.max(0.5, Math.abs(destino - x) / 420));
        guia.style.transitionDuration = `${seg}s`;
        guia.classList.toggle("izquierda", destino < x);
        img.src = "/static/tatu-camina.svg";
        clearTimeout(parar);
        parar = setTimeout(() => {
          img.src = "/static/tatu.svg";
        }, seg * 1000);
      }
      x = destino;
      guia.style.transform = `translateX(${destino}px)`;
    };
    new MutationObserver(llevar).observe(nav, { attributes: true, subtree: true, attributeFilter: ["class"] });
    new ResizeObserver(() => {
      x = null;
      llevar();
    }).observe(barra);
    addEventListener("resize", () => {
      x = null;
      llevar();
    });
    document.fonts?.ready.then(() => {
      x = null;
      llevar();
    });
    llevar();
  }

  /* Cifras que cuentan hacia arriba al aparecer (solo resultados, no el Lab ni la línea de tiempo) */
  const ZONAS = "#vista-mezcla, #vista-conecta, #vista-impacto, #vista-territorio .kpi";
  const SELECTOR = ".cifra, .mejora b, .kpi b, .kpi-mini strong";
  const formato = (n, d) => n.toLocaleString("es-BO", { minimumFractionDigits: d, maximumFractionDigits: d });
  function contar(elemento) {
    if (quieto || elemento.dataset.contado || (elemento.id || "").startsWith("d-")) return;
    if (!elemento.closest(ZONAS)) return;
    const nodo = [...elemento.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.trim());
    const m = nodo?.nodeValue.match(/^(\s*[+−-]?)(\d{1,3}(?:\.\d{3})*|\d+)(,\d+)?(.*)$/s);
    if (!m) return;
    const decimales = m[3] ? m[3].length - 1 : 0;
    const final = Number(m[2].replace(/\./g, "") + (m[3] ? `.${m[3].slice(1)}` : ""));
    if (!Number.isFinite(final) || final === 0) return;
    elemento.dataset.contado = "1";
    const inicio = performance.now();
    const dur = 750;
    const paso = (t) => {
      const k = Math.min(1, (t - inicio) / dur);
      const v = final * (1 - (1 - k) ** 3);
      nodo.nodeValue = m[1] + formato(k < 1 ? v : final, decimales) + m[4];
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }
  new MutationObserver((cambios) => {
    for (const c of cambios)
      for (const n of c.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches(SELECTOR)) contar(n);
        n.querySelectorAll(SELECTOR).forEach(contar);
      }
  }).observe(document.body, { childList: true, subtree: true });

  /* Conecta: Tatú camina mientras busca planta (el resultado lo reemplaza) */
  document.addEventListener(
    "submit",
    (e) => {
      if (e.target.id !== "form-conecta") return;
      const caja = document.getElementById("c-resultado");
      if (!caja || !(Number(document.getElementById("c-kg")?.value) > 0)) return;
      const espera = document.createElement("div");
      espera.className = "tatu-busca";
      espera.innerHTML = '<div class="pista"><img src="/static/tatu-camina.svg" alt=""></div><span>Tatú está buscando planta…</span>';
      caja.replaceChildren(espera);
    },
    true,
  );

  /* Conecta: la entrega propuesta "fluye" por la ruta tres vueltas para mostrar el sentido y se queda
   * quieta. Antes repintaba el mapa 14 veces por segundo sin parar mientras la pestaña estaba abierta. */
  if (quieto) return;
  const PASOS = [
    [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
    [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
  ];
  const VUELTAS = 3;
  const MS_PASO = 70;
  let cuadro = 0;
  const conectaVisible = () => !document.hidden && document.getElementById("vista-conecta")?.classList.contains("activa");
  function fluir() {
    if (typeof mapaC === "undefined" || !mapaC?.getLayer?.("rutas")) return;
    if (!mapaC.getLayer("rutas-flujo")) {
      mapaC.addLayer({
        id: "rutas-flujo",
        type: "line",
        source: "rutas",
        layout: { "line-cap": "butt", "line-join": "round" },
        paint: { "line-color": "#faf4ea", "line-width": 2.2, "line-opacity": 0.9, "line-dasharray": PASOS[0] },
      });
    }
    cancelAnimationFrame(cuadro);
    let inicio = null;
    let ultimo = -1;
    const total = VUELTAS * PASOS.length;
    const avanzar = (t) => {
      if (!conectaVisible()) return;
      inicio ??= t;
      const n = Math.min(total, Math.floor((t - inicio) / MS_PASO));
      if (n !== ultimo) {
        ultimo = n;
        mapaC.setPaintProperty("rutas-flujo", "line-dasharray", PASOS[n % PASOS.length]);
      }
      if (n < total) cuadro = requestAnimationFrame(avanzar);
    };
    cuadro = requestAnimationFrame(avanzar);
  }
  // El mapa se pinta después del resultado: espera un momento para que la ruta ya esté cargada.
  document.addEventListener("minka:conecta", () => setTimeout(fluir, 350));
  const vistaC = document.getElementById("vista-conecta");
  if (vistaC) {
    new MutationObserver(() => {
      if (vistaC.classList.contains("activa")) setTimeout(fluir, 350);
    }).observe(vistaC, { attributes: true, attributeFilter: ["class"] });
  }
})();
