"""Dibuja las 7 poses de Tatú, la mascota de Minka (frontend/tatu*.svg), a partir de las mismas piezas.

Anatomía de armadillo: escudo escapular y pélvico con escamas, 6 bandas móviles (las 6 capas de la pila del Lab),
faldón festoneado, cabeza con escudo, oreja alta, hocico largo, dedos y cola anillada. Trazo
uniforme (3 px silueta, 1,6 px detalle) y luz desde arriba a la izquierda.

Movimiento con propósito: en reposo Tatú está quieto (solo parpadea una vez al aparecer). Las
reacciones se reproducen una o dos veces y terminan; solo la pose de caminar repite, y la web la
muestra mientras Tatú se desplaza.

Uso: python scripts/dibujar_tatu.py   (escribe en frontend/; se puede pasar otra carpeta)
"""

import sys
from pathlib import Path

destino = (
    sys.argv[1]
    if len(sys.argv) > 1
    else str(Path(__file__).resolve().parents[1] / "frontend")
)

T = "#3b2a1e"  # trazo
C = {
    "caparazon": "#b47c46",
    "banda_osc": "#8e5a30",
    "banda_cla": "#c9965f",
    "escama": "#8a5a32",
    "faldon": "#7c4c27",
    "piel": "#efc49c",
    "piel_sombra": "#d9a676",
    "rosa": "#e996b0",
    "ojo": "#22160e",
    "hoja1": "#5aa35e",
    "hoja2": "#7cbf6e",
    "tallo": "#2f6b3a",
}

ANIM_BASE = """
    .ojo { transform-box: fill-box; transform-origin: center; animation: parpadeo .32s ease-in-out .9s 1 both; }
    @keyframes parpadeo { 0%, 100% { transform: scaleY(1); } 50% { transform: scaleY(.1); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
"""
QUIETO = ""
CAMINA = """
    .cuerpo { animation: rebote .46s ease-in-out infinite; }
    .pata { transform-box: fill-box; transform-origin: 50% 8%; }
    .pa { animation: paso .46s ease-in-out infinite; }
    .pb { animation: paso .46s ease-in-out infinite reverse; }
    .cola { transform-box: fill-box; transform-origin: 100% 20%; animation: cola .46s ease-in-out infinite; }
    @keyframes rebote { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-2.5px); } }
    @keyframes paso { 0%, 100% { transform: rotate(14deg); } 50% { transform: rotate(-14deg); } }
    @keyframes cola { 0%, 100% { transform: rotate(0); } 50% { transform: rotate(-6deg); } }
"""
SALTA = """
    .todo { transform-box: view-box; transform-origin: 122px 150px; animation: salto .9s cubic-bezier(.3, 0, .4, 1) .05s 2 both; }
    .sombra { transform-box: fill-box; transform-origin: center; animation: sombra .9s cubic-bezier(.3, 0, .4, 1) .05s 2 both; }
    .hojita { transform-box: fill-box; transform-origin: center; opacity: 0; animation: hojita 1.4s ease-out .15s 1 both; }
    .hojita.h2 { animation-delay: .3s; } .hojita.h3 { animation-delay: .45s; }
    @keyframes salto { 0%, 100% { transform: translateY(0) scale(1, 1); } 12% { transform: translateY(0) scale(1.04, .95); } 45% { transform: translateY(-15px) scale(.98, 1.03); } 80% { transform: translateY(0) scale(1.03, .97); } }
    @keyframes sombra { 0%, 100% { transform: scale(1); opacity: .13; } 45% { transform: scale(.72); opacity: .07; } }
    @keyframes hojita { 0% { opacity: 0; transform: translateY(8px) scale(.4) rotate(-20deg); } 35% { opacity: 1; } 100% { opacity: 1; transform: translateY(-4px) scale(1) rotate(8deg); } }
"""
TIEMBLA = """
    .cuerpo { animation: tiembla .5s ease-in-out .2s 1 both; }
    .gota { animation: gota 1.6s ease-in .3s 1 both; }
    @keyframes tiembla { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-1.8px); } 40% { transform: translateX(1.8px); } 60% { transform: translateX(-1.2px); } 80% { transform: translateX(.8px); } }
    @keyframes gota { 0% { transform: translateY(-4px); opacity: 0; } 20% { opacity: 1; } 75% { transform: translateY(6px); opacity: 1; } 100% { transform: translateY(9px); opacity: .85; } }
"""
EMPUJA = """
    .cuerpo, .carga { animation: rebote .55s ease-in-out .1s 3 both; }
    .pata { transform-box: fill-box; transform-origin: 50% 8%; }
    .pa { animation: paso .55s ease-in-out .1s 3 both; }
    .pb { animation: paso .55s ease-in-out .1s 3 reverse both; }
    .rueda { transform-box: fill-box; transform-origin: center; animation: gira 1.65s linear .1s 1 both; }
    @keyframes rebote { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
    @keyframes paso { 0%, 100% { transform: rotate(9deg); } 50% { transform: rotate(-9deg); } }
    @keyframes gira { to { transform: rotate(360deg); } }
"""
PALEA = """
    .pala { transform-box: fill-box; transform-origin: 80% 100%; animation: palea 1.1s ease-in-out .2s 2 both; }
    .vapor path { opacity: 0; animation: vapor 2.4s ease-out .3s 1 both; }
    .vapor path:nth-child(2) { animation-delay: .7s; } .vapor path:nth-child(3) { animation-delay: 1.1s; }
    @keyframes palea { 0%, 100% { transform: rotate(0); } 50% { transform: rotate(-9deg); } }
    @keyframes vapor { 0% { transform: translateY(6px); opacity: 0; } 35% { opacity: .6; } 100% { transform: translateY(-16px); opacity: 0; } }
"""
LUPA = """
    .lupa { transform-box: view-box; transform-origin: 228px 138px; animation: busca 1.5s ease-in-out .2s 2 both; }
    @keyframes busca { 0%, 100% { transform: rotate(0) translate(0, 0); } 50% { transform: rotate(-5deg) translate(-2px, -1px); } }
"""

DOMO = "M40 122 C40 74 76 47 114 47 C154 47 190 74 190 122 Z"

OJO = (
    '<g class="ojo" stroke="none"><ellipse cx="206" cy="105" rx="3.7" ry="4.3" fill="{ojo}"/>'
    '<circle cx="207.4" cy="103.3" r="1.35" fill="#fff"/></g>'
).format(**C)
OJO_FELIZ = '<path d="M201 106 Q206 99.5 211 106" fill="none" stroke-width="2.6"/>'
OJO_PREOCUPADO = (
    '<g class="ojo" stroke="none"><ellipse cx="206" cy="106" rx="3.4" ry="3.9" fill="{ojo}"/>'
    '<circle cx="207.2" cy="104.6" r="1.2" fill="#fff"/></g>'
    '<path d="M199 97.5 Q205 96 211 99.5" fill="none" stroke-width="2.2"/>'
).format(**C)
BOCA = '<path d="M221 125.5 Q224.5 128.2 228.5 126.4" fill="none" stroke-width="1.9"/>'
BOCA_FELIZ = '<path d="M218.5 123.8 Q224 132.5 230.8 124.6 Z" fill="#c2456f" stroke-width="1.9"/>'
BOCA_PREOCUPADO = (
    '<path d="M221 127.6 Q224.5 124.6 228.5 127.2" fill="none" stroke-width="1.9"/>'
)


def escamas(x0, x1, y0, y1, paso_x=9.5, paso_y=11):
    """Escamas en filas desplazadas: arcos cortos que dan textura de escudo."""
    partes = []
    fila = 0
    y = y0
    while y <= y1:
        x = x0 + (paso_x / 2 if fila % 2 else 0)
        while x <= x1:
            partes.append(
                f"M{x:.1f} {y:.1f} q{paso_x * 0.42:.1f} {paso_y * 0.42:.1f} {paso_x * 0.84:.1f} 0"
            )
            x += paso_x
        y += paso_y
        fila += 1
    return " ".join(partes)


def bandas():
    """Seis bandas móviles entre los escudos, cerradas para alternar el color."""
    bordes = [
        86 + 10.5 * i for i in range(7)
    ]  # 6 bandas: las 6 capas de la pila del Lab
    curva = lambda b: f"Q{b - (b - 117) * 0.10:.1f} 84 {b:.1f} 126"
    out = []
    for i in range(len(bordes) - 1):
        a, b = bordes[i], bordes[i + 1]
        color = C["banda_osc"] if i % 2 == 0 else C["banda_cla"]
        out.append(
            f'<path d="M{a:.1f} 40 L{b:.1f} 40 L{b:.1f} 42 {curva(b)} L{a:.1f} 126 '
            f'Q{a - (a - 117) * 0.10:.1f} 84 {a:.1f} 42 Z" fill="{color}"/>'
        )
    lineas = " ".join(f"M{b:.1f} 44 {curva(b)}" for b in bordes)
    return "".join(out), lineas


def faldon():
    """Borde inferior festoneado del caparazón: 12 ondas de 12,5 px entre x = 40 y x = 190."""
    d = "M40 113 L190 113 L190 120"
    for i in range(12):
        xa = 190 - i * 12.5
        d += f" Q{xa - 6.25:.2f} 129 {xa - 12.5:.2f} 120"
    return d + " Z"


BANDAS_RELLENO, BANDAS_LINEAS = bandas()


def tatu(ojo=OJO, boca=BOCA, delante="", detras_cabeza=""):
    return f"""
    <g class="pata pb lejana"><path d="M58 112 V139 Q58 145 64 145 H70 Q75 145 75 139 V112 Z" fill="{C["piel_sombra"]}"/></g>
    <g class="pata pa lejana"><path d="M152 112 V139 Q152 145 158 145 H164 Q169 145 169 139 V112 Z" fill="{C["piel_sombra"]}"/></g>
    <g class="cuerpo">
      <g class="cola">
        <path d="M46 104 C30 110 15 124 5 143 C19 139 34 129 49 118 Z" fill="{C["piel"]}"/>
        <path d="M37 112 L41 121 M28 119 L32 127.5 M19 127.5 L23 134" fill="none" stroke-width="1.6"/>
      </g>
      <g class="pata pa"><path d="M76 114 V141 Q76 147 82.5 147 H88.5 Q94.5 147 94.5 141 V114 Z" fill="{C["piel"]}"/>
        <path d="M83 147 v-4.5 M88 147 v-4.5" fill="none" stroke-width="1.5"/></g>
      <g class="pata pb"><path d="M166 114 V141 Q166 147 172.5 147 H178.5 Q184.5 147 184.5 141 V114 Z" fill="{C["piel"]}"/>
        <path d="M173.5 147 v-4.5 M178.5 147 v-4.5" fill="none" stroke-width="1.5"/></g>
      <path d="{faldon()}" fill="{C["faldon"]}"/>
      <g clip-path="url(#domo)" stroke="none">
        <rect x="30" y="40" width="170" height="90" fill="{C["caparazon"]}"/>
        {BANDAS_RELLENO}
        <path d="M30 104 C70 112 160 112 200 104 V130 H30 Z" fill="#4a2c14" opacity=".2"/>
        <path d="M56 94 C61 70 84 56 110 53" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".22"/>
      </g>
      <g clip-path="url(#domo)" fill="none" stroke="{C["escama"]}" stroke-width="1.4" opacity=".9">
        <path d="{escamas(42, 84, 60, 112)}"/>
        <path d="{escamas(150, 192, 60, 112)}"/>
      </g>
      <path d="{BANDAS_LINEAS}" fill="none" stroke-width="1.6" clip-path="url(#domo)"/>
      <path d="{DOMO}" fill="none" stroke-width="3"/>
      <g class="brote">
        <path d="M114 47 C114 39 116 33 120 27" fill="none" stroke="{C["tallo"]}" stroke-width="2.8"/>
        <path d="M116.5 38 C106 28 95 29 92 34 C98 43 109.5 44 116.5 38 Z" fill="{C["hoja1"]}" stroke="{C["tallo"]}" stroke-width="2.4"/>
        <path d="M95.5 34.2 C102 35.5 109 37 115 38" fill="none" stroke="{C["tallo"]}" stroke-width="1.3" opacity=".75"/>
        <path d="M118.5 30.5 C124 17.5 137.5 14.5 143.5 18.5 C139.5 30.5 128 34.5 118.5 30.5 Z" fill="{C["hoja2"]}" stroke="{C["tallo"]}" stroke-width="2.4"/>
        <path d="M140 19.8 C133 23 125 27 119.5 30" fill="none" stroke="{C["tallo"]}" stroke-width="1.3" opacity=".75"/>
      </g>
      {detras_cabeza}
      <g class="cabeza">
        <path d="M191 93 C184 79 185 66 191.5 63.5 C198.5 63.5 201 77 198.5 93 Z" fill="{C["piel"]}" stroke-width="2.6"/>
        <path d="M192.8 88 C189.6 79 190.4 71.5 193 70.5 C196 71.5 196.4 80 195.6 88 Z" fill="{C["rosa"]}" stroke="none"/>
        <path d="M177 106 C179 91 196 83 210 91 L236.5 115 C241.5 120 240 127.5 233 128.5 L205 130 C189 131 176 122 177 106 Z" fill="{C["piel"]}" stroke-width="3"/>
        <path d="M184 95.5 C192 88 205 88.5 212 94.5 L219.5 101.5 C208 98.6 196 98.6 186.5 101 Z" fill="{C["banda_cla"]}" stroke-width="2"/>
        <path d="M191 95.6 q2.5 2.4 5 0 M198 94.6 q2.5 2.4 5 0 M205 96 q2.4 2.3 4.8 0" fill="none" stroke="{C["escama"]}" stroke-width="1.2"/>
        <path d="M181 118 C189 125 201 127.5 214 127" fill="none" stroke="{C["piel_sombra"]}" stroke-width="2.4" stroke-linecap="round"/>
        {ojo}
        <ellipse cx="213.5" cy="117.5" rx="5" ry="2.8" fill="{C["rosa"]}" opacity=".55" stroke="none"/>
        <ellipse cx="235.6" cy="120.6" rx="2.9" ry="2.6" fill="{T}" stroke="none"/>
        {boca}
      </g>
      {delante}
    </g>"""


def svg(titulo, estilo, cuerpo, ancho=244, x0=0, antes="", despues="", sombra=92):
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} 0 {ancho} 168" role="img" aria-label="{titulo}">
  <style>{ANIM_BASE}{estilo}  </style>
  <defs><clipPath id="domo"><path d="{DOMO}"/></clipPath></defs>
  <ellipse class="sombra" cx="122" cy="150" rx="{sombra}" ry="6.5" fill="{T}" opacity=".13"/>
  <g stroke="{T}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    {antes}
    <g class="todo">{cuerpo}
    </g>
    {despues}
  </g>
</svg>
"""


LUPA_SVG = f"""
      <g class="lupa">
        <path d="M216.5 116.5 L233 137" stroke-width="7.5"/>
        <path d="M216.5 116.5 L233 137" stroke="#8a5a2b" stroke-width="3.6"/>
        <circle cx="206" cy="105" r="14.5" fill="#e3f1f2" fill-opacity=".6" stroke-width="3.6"/>
        <ellipse cx="206" cy="105" rx="7.2" ry="8.2" fill="{C["ojo"]}" stroke="none"/>
        <circle cx="209" cy="101.4" r="2.6" fill="#fff" stroke="none"/>
        <path d="M197.5 97.5 Q200.5 93.8 205 93" fill="none" stroke="#fff" stroke-width="2" opacity=".9"/>
      </g>"""

CARRETILLA = f"""
    <g class="carretilla">
      <path d="M183 140 L262 125" stroke-width="5.6"/>
      <path d="M183 140 L262 125" stroke="#8a5a2b" stroke-width="2.4"/>
      <g class="carga" stroke-width="2.2">
        <circle cx="272" cy="90" r="9.5" fill="{C["hoja1"]}"/><circle cx="289" cy="85.5" r="10.5" fill="{C["hoja2"]}"/>
        <circle cx="306" cy="90" r="9.5" fill="#e9b949"/><circle cx="280" cy="97.5" r="7.5" fill="#b84a24"/>
        <circle cx="298" cy="98" r="7.5" fill="#9c6a3c"/>
        <path d="M289 75 C289 67 292.5 63 298 60.5 M291.5 67 C297 62.5 303 62.5 305 65" fill="none" stroke="{C["tallo"]}"/>
      </g>
      <path d="M254 98 H332 L316 132 H268 Z" fill="#2d6a3e"/>
      <path d="M260 106.5 H326" fill="none" stroke="#1d4a2a" stroke-width="1.8"/>
      <path d="M272 132 L267 149" fill="none"/>
      <g class="rueda"><circle cx="306" cy="140.5" r="9.5" fill="#e9b949"/><path d="M306 131 V150 M296.5 140.5 H315.5" fill="none" stroke-width="1.8"/></g>
    </g>"""

PILA = f"""
    <g>
      <path d="M-68 148 C-63 108 -38 84 -14 84 C10 84 34 106 40 148 Z" fill="#7d4f2a"/>
      <path d="M-60 129 C-43 121 -26 125 -9 120 C7 116 22 120 35 126" fill="none" stroke="#c99662" stroke-width="2.4"/>
      <path d="M-50 109 C-37 103 -24 106 -12 102 C1 99 13 102 24 107" fill="none" stroke="{C["hoja1"]}" stroke-width="2.4"/>
      <circle cx="-38" cy="139" r="2.8" fill="#e9b949" stroke="none"/><circle cx="4" cy="136" r="2.8" fill="{C["hoja2"]}" stroke="none"/>
      <circle cx="-22" cy="96" r="2.4" fill="#b84a24" stroke="none"/><circle cx="18" cy="141" r="2.4" fill="#e9b949" stroke="none"/>
      <g class="vapor" fill="none" stroke="#b98552" stroke-width="2.2">
        <path d="M-32 78 C-38 70 -26 64 -32 56"/><path d="M-14 74 C-20 66 -8 60 -14 52"/><path d="M4 78 C-2 70 10 64 4 56"/>
      </g>
    </g>
    <g class="pala">
      <path d="M-4 78 L20 24" stroke-width="6.2"/>
      <path d="M-4 78 L20 24" stroke="#c99662" stroke-width="2.6"/>
      <path d="M11 20 L29 28" stroke-width="6.5"/>
      <path d="M-14 72 H6 L4 90 H-12 Z" fill="#a3adb0"/>
    </g>"""

HOJITAS = f"""
    <g stroke-width="2">
      <path class="hojita" d="M30 40 C22 30 14 32 12 36 C18 44 26 44 30 40 Z" fill="{C["hoja2"]}"/>
      <path class="hojita h2" d="M208 40 C216 28 226 28 228 32 C224 42 214 44 208 40 Z" fill="{C["hoja1"]}"/>
      <path class="hojita h3" d="M160 20 C166 12 174 12 176 16 C172 24 164 24 160 20 Z" fill="#e9b949"/>
      <path class="hojita h2" d="M62 18 C56 10 48 11 47 15 C52 22 59 22 62 18 Z" fill="#f08bb4"/>
    </g>"""

GOTA = '<path class="gota" d="M176 70 C172 78 170.5 82 174 85 C178 87 181 83 179 78 Z" fill="#9fd3e8" stroke-width="1.8"/>'

poses = {
    "tatu": svg("Tatú, el armadillo de Minka", QUIETO, tatu()),
    "tatu-camina": svg("Tatú caminando", CAMINA, tatu()),
    "tatu-lupa": svg("Tatú mira con una lupa", LUPA, tatu(delante=LUPA_SVG)),
    "tatu-carretilla": svg(
        "Tatú empuja una carretilla con residuo orgánico",
        EMPUJA,
        tatu(),
        ancho=340,
        despues=CARRETILLA,
    ),
    "tatu-pala": svg(
        "Tatú junto a su pila de compost con una pala",
        PALEA,
        tatu(),
        ancho=318,
        x0=-74,
        antes=PILA,
    ),
    "tatu-feliz": svg(
        "Tatú celebra", SALTA, tatu(ojo=OJO_FELIZ, boca=BOCA_FELIZ), despues=HOJITAS
    ),
    "tatu-preocupado": svg(
        "Tatú preocupado",
        TIEMBLA,
        tatu(ojo=OJO_PREOCUPADO, boca=BOCA_PREOCUPADO, detras_cabeza=GOTA),
    ),
}
for nombre, contenido in poses.items():
    Path(destino, f"{nombre}.svg").write_text(contenido, encoding="utf-8")
print("listo:", ", ".join(poses))
