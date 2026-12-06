"use strict";

/* Tatú en Territorio, Conecta y Mezcla: reacciona a los resultados, da consejos de uso cuando
 * lo tocan y dibuja la pila de la mezcla optimizada. Solo presentación: no calcula nada y nunca
 * da una cifra por su cuenta (las cifras siguen en las tarjetas). Se carga después de app.js. */
(() => {
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const POSE = { territorio: "tatu-lupa", conecta: "tatu-carretilla", mezcla: "tatu-pala" };
  const CONSEJOS = {
    territorio: [
      "Toca un botadero de la lista para ver cómo cambió desde 2018.",
      "Los contornos naranjas los dibujó el equipo a mano; los morados los estima la IA y hay que revisarlos.",
      "El filtro «Por revisar» muestra los sitios donde la estimación de la IA no pasó los controles.",
      "Con «Dibujar» trazas a mano el borde de un botadero, y así medimos qué tan bien le va a la IA.",
    ],
    conecta: [
      "¿No sabes qué residuo es? Sube una foto: yo sugiero el tipo y tú decides.",
      "Cada planta reporta cada día cuánto puede recibir y qué material tiene para mezclar.",
      "Si la planta más cercana no puede, busco la siguiente por carretera.",
    ],
    mezcla: [
      "Marca como entrante el residuo que quieres aceptar; el resto es material para mezclar.",
      "Con «Simular en 3D» ves cómo se calentaría la pila día a día.",
      "Los rangos vienen de la guía del MMAyA; los ves en «Rangos».",
    ],
  };
  const escena = (m) => document.querySelector(`.tatu-escena[data-tatu="${m}"]`);
  const indice = {};
  // Las poses se mueven una o dos veces y terminan. Una dirección nueva en cada reacción hace que el
  // navegador vuelva a reproducir la pose en vez de mostrar la imagen ya terminada.
  let reacciones = 0;

  // Solo textos fijos de este archivo: nunca se interpola un dato de la API en el globo.
  function decir(m, pose, html, celebrar = false) {
    const e = escena(m);
    if (!e) return;
    e.querySelector("img").src = quieto ? `/static/${pose}.svg` : `/static/${pose}.svg?r=${++reacciones}`;
    e.querySelector("p").innerHTML = html;
    e.classList.remove("reacciona");
    void e.offsetWidth;
    e.classList.add("reacciona");
    clearTimeout(e._fin);
    e._fin = setTimeout(() => e.classList.remove("reacciona"), 700);
    if (celebrar && !quieto) confeti(e);
  }

  function confeti(e) {
    const caja = document.createElement("div");
    caja.className = "confeti";
    caja.setAttribute("aria-hidden", "true");
    const COLORES = ["#5aa35e", "#76b96b", "#e9b949", "#f08bb4", "#b84a24", "#2d6a3e"];
    for (let i = 0; i < 16; i++) {
      const h = document.createElement("i");
      h.style.setProperty("--x", `${(Math.random() * 2 - 1) * 110}px`);
      h.style.setProperty("--y", `${-30 - Math.random() * 80}px`);
      h.style.setProperty("--r", `${Math.random() * 600 - 300}deg`);
      h.style.background = COLORES[i % COLORES.length];
      h.style.animationDelay = `${Math.random() * 0.12}s`;
      caja.append(h);
    }
    e.append(caja);
    setTimeout(() => caja.remove(), 1600);
  }

  document.querySelectorAll(".tatu-escena .tatu-boton").forEach((boton) => {
    boton.addEventListener("click", () => {
      const m = boton.closest(".tatu-escena").dataset.tatu;
      const lista = CONSEJOS[m];
      indice[m] = ((indice[m] ?? -1) + 1) % lista.length;
      decir(m, POSE[m], `<b>Consejo:</b> ${lista[indice[m]]}`);
    });
  });

  /* Reacciones a los resultados (eventos que emite app.js al pintar) */
  document.addEventListener("minka:mezcla", (ev) => {
    const res = ev.detail;
    const o = res?.optimizada;
    if (o?.cumple && res.mejora_kg > 0.5) {
      decir("mezcla", "tatu-feliz", "<b>¡Buena mezcla!</b> Acepta más residuo que la receta fija sin salir de los rangos. Abajo ves cómo se arma la pila.", true);
    } else if (o?.cumple) {
      decir("mezcla", "tatu-feliz", "<b>¡Lista!</b> La mezcla queda dentro de los rangos de la guía. Abajo ves cómo se arma la pila.", true);
    } else if (o?.limitantes?.[0]?.startsWith("Ningún material está marcado como entrante")) {
      decir("mezcla", "tatu-pala", "<b>¿Qué residuo llegó hoy?</b> Márcalo como <b>Entrante</b> y busco cuánto puedes aceptar.");
    } else {
      decir("mezcla", "tatu-preocupado", "<b>Mmm…</b> Con estos materiales no llego a los rangos. En la tarjeta te digo qué limita.");
    }
    pintarPila(o);
  });

  document.addEventListener("minka:conecta", (ev) => {
    const r = ev.detail;
    if (r.aceptado_kg > 0.5 && r.sobrante_kg <= 0.5) {
      decir("conecta", "tatu-feliz", "<b>¡Todo el lote tiene planta hoy!</b> Abajo está el plan de entrega.", true);
    } else if (r.aceptado_kg > 0.5) {
      decir("conecta", "tatu-preocupado", "<b>Encontré planta para una parte.</b> Lo que sobra no tiene lugar hoy; abajo ves cuánto.");
    } else {
      decir("conecta", "tatu-preocupado", "<b>Con lo que reportaron hoy, ninguna planta puede recibirlo.</b> Abajo te digo qué material le faltaría a cada una.");
    }
  });

  /* Mezcla: la pila dibujada por capas, proporcionales a los kg de la mezcla optimizada */
  const ORDEN = ["estructurante_seco", "estiercol", "residuo_humedo", "rico_nitrogeno"];
  const COLORES = {
    estructurante_seco: ["#d9a75f", "#b98552", "#ecd09a", "#9c6a3c", "#c9a27a", "#e9b949"],
    estiercol: ["#5b3a1e"],
    residuo_humedo: ["#5aa35e", "#8fc77a"],
    rico_nitrogeno: ["#2d6a3e", "#b84a24", "#76b96b"],
  };
  const SVG = "http://www.w3.org/2000/svg";
  const nodo = (tag, attrs) => {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };

  function pintarPila(o) {
    const tarjeta = document.getElementById("tarjeta-pila");
    const caja = document.getElementById("pila-mezcla");
    if (!tarjeta || !caja) return;
    const porClave = typeof ESTADO !== "undefined" ? ESTADO.matPorClave || {} : {};
    const capas = Object.entries(o?.kg || {})
      .filter(([, kg]) => kg > 0.5)
      .map(([clave, kg]) => ({ clave, kg, cat: porClave[clave]?.categoria, nombre: porClave[clave]?.nombre || clave }))
      .sort((a, b) => (ORDEN.indexOf(a.cat) + 1 || 9) - (ORDEN.indexOf(b.cat) + 1 || 9));
    if (!o?.cumple || !capas.length) {
      tarjeta.classList.add("oculto");
      return;
    }
    const total = capas.reduce((a, c) => a + c.kg, 0);
    const usados = {};
    capas.forEach((c) => {
      const lista = COLORES[c.cat] || ["#9c6a3c"];
      usados[c.cat] = (usados[c.cat] ?? -1) + 1;
      c.color = lista[usados[c.cat] % lista.length];
    });

    const ancho = 340;
    const base = 186;
    const cima = 34;
    const svg = nodo("svg", { viewBox: `0 0 ${ancho} 200`, role: "img", "aria-label": "Pila por capas de la mezcla optimizada" });
    const defs = nodo("defs", {});
    const clip = nodo("clipPath", { id: "pila-forma" });
    const forma = `M8 ${base} C26 78 112 ${cima} 170 ${cima} C228 ${cima} 314 78 332 ${base} Z`;
    clip.append(nodo("path", { d: forma }));
    defs.append(clip);
    svg.append(defs, nodo("ellipse", { cx: 170, cy: base + 6, rx: 168, ry: 7, fill: "#3a2618", opacity: ".14" }));
    const grupo = nodo("g", { "clip-path": "url(#pila-forma)" });
    let y = base;
    capas.forEach((c, i) => {
      const alto = ((base - cima) * c.kg) / total;
      y -= alto;
      const capa = nodo("g", { class: "pila-capa", style: `animation-delay:${quieto ? 0 : 0.12 * i}s` });
      capa.append(nodo("rect", { x: 0, y: y - 0.5, width: ancho, height: alto + 1, fill: c.color }));
      for (let k = 0; k < Math.max(2, Math.round(alto / 9)); k++) {
        const px = 20 + ((k * 73 + i * 41) % (ancho - 40));
        const py = y + 3 + ((k * 29 + i * 17) % Math.max(4, alto - 6));
        capa.append(nodo("circle", { cx: px, cy: py, r: 2.2, fill: "#3a2618", opacity: ".16" }));
      }
      grupo.append(capa);
    });
    svg.append(grupo, nodo("path", { d: forma, fill: "none", stroke: "#3a2618", "stroke-width": 3.5, "stroke-linejoin": "round" }));
    const brote = nodo("g", { class: "pila-brote", stroke: "#2f6b3a", "stroke-width": 2.8, "stroke-linecap": "round", "stroke-linejoin": "round" });
    brote.append(
      nodo("path", { d: `M170 ${cima} C170 ${cima - 9} 171 ${cima - 15} 175 ${cima - 22}`, fill: "none" }),
      nodo("path", { d: `M172 ${cima - 11} C162 ${cima - 21} 151 ${cima - 20} 148 ${cima - 15} C154 ${cima - 6} 165 ${cima - 5} 172 ${cima - 11} Z`, fill: "#5aa35e" }),
      nodo("path", { d: `M174 ${cima - 18} C179 ${cima - 31} 192 ${cima - 34} 198 ${cima - 30} C194 ${cima - 18} 183 ${cima - 14} 174 ${cima - 18} Z`, fill: "#76b96b" }),
    );
    svg.append(brote);

    const leyenda = document.createElement("ul");
    leyenda.className = "pila-leyenda";
    [...capas].reverse().forEach((c) => {
      const li = document.createElement("li");
      const muestra = document.createElement("i");
      muestra.style.background = c.color;
      const nombre = document.createElement("span");
      nombre.textContent = c.nombre;
      const pct = document.createElement("b");
      pct.textContent = `${Math.round((100 * c.kg) / total)} %`;
      li.append(muestra, nombre, pct);
      leyenda.append(li);
    });
    caja.replaceChildren(svg, leyenda);
    tarjeta.classList.remove("oculto");
  }
})();
