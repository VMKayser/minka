"""Base de conocimiento documental para BIO DOCTOR basada en la guía oficial MMAyA (2010)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
CONOCIMIENTO_PATH = RAIZ / "data" / "processed" / "conocimiento_mmaya.json"

FUENTE_GUIA_MMAYA = "Guía para el Aprovechamiento de Residuos Sólidos Orgánicos (MMAyA, 2010)"
URL_GUIA_MMAYA = "https://www.anesapa.org/data/files/GuiaResiduosSolidosOrganicos.pdf"
CORNELL_CONTROLS = "Cornell Waste Management Institute (CWMI)"


@dataclass(frozen=True)
class CasoGuiaDoctor:
    """Caso estructurado con citas verificadas para recuperación RAG y diagnóstico."""

    identificador: str
    grupo_sintoma: str
    pagina: int
    fuente: str
    url: str
    frases_referencia: tuple[str, ...]
    hipotesis: str
    verificar_primero: str
    accion: str
    contraindicacion: str
    control: str
    pasaje_citado: str


CASOS_DOCTOR: tuple[CasoGuiaDoctor, ...] = (
    CasoGuiaDoctor(
        identificador="olor_putrefaccion",
        grupo_sintoma="olor",
        pagina=38,
        fuente=FUENTE_GUIA_MMAYA,
        url=URL_GUIA_MMAYA,
        frases_referencia=(
            "mal_olor olor fetido hedor apesta pudricion podredumbre",
            "falta_aireacion oxigeno anaerobio anaerobica mal_olor",
            "olor fuerte desagradable lixiviado compactada",
        ),
        hipotesis=(
            "Posible condición anaeróbica por falta de oxígeno y/o exceso de humedad en la pila "
            "(MMAyA, pp. 20, 38)."
        ),
        verificar_primero="Humedad con prueba de puño, aireación interna y compactación del núcleo.",
        accion=(
            "Incorporar y mezclar material seco estructurante (cascarilla de arroz, hojas secas o "
            "poda picada de 10-50 mm) y voltear la pila para restablecer el intercambio de oxígeno."
        ),
        contraindicacion="No regar ni sellar la superficie con plástico mientras persista el mal olor.",
        control=(
            "Confirmar reducción progresiva del olor tras el volteo, verificar humedad 40-60 % sin "
            "escurrimiento y registrar temperatura en las siguientes 24-48 h."
        ),
        pasaje_citado=(
            "MMAyA (p. 38, Sección 5.9): 'La mezcla desprende malos olores -> Falta de oxígeno, "
            "exceso de humedad, exceso de residuos húmedos (nitrógeno) -> Añadir restos secos y remover'."
        ),
    ),
    CasoGuiaDoctor(
        identificador="olor_amoniaco",
        grupo_sintoma="amoniaco",
        pagina=19,
        fuente=FUENTE_GUIA_MMAYA,
        url=URL_GUIA_MMAYA,
        frases_referencia=(
            "amoniaco olor amoniaco orina picante exceso nitrogeno",
            "cn bajo mucho pasto mucha verdura tomate exceso nitrogeno",
        ),
        hipotesis=(
            "Posible exceso de nitrógeno (relación C/N inicial por debajo de 20:1) con volatilización "
            "de gases amoniacales (MMAyA, p. 19)."
        ),
        verificar_primero="Relación C/N de la mezcla original, humedad y temperatura del núcleo.",
        accion=(
            "Equilibrar añadiendo material seco rico en carbono (cascarilla de arroz, hojas secas, "
            "aserrín en dosis controlada o paja) y voltear para homogenizar."
        ),
        contraindicacion="No incorporar más estiércol ni residuos verdes ricos en N hasta reequilibrar C/N.",
        control="Recalcular C/N en Minka Mezcla hacia 20-30:1 y monitorear desaparición del olor picante.",
        pasaje_citado=(
            "MMAyA (p. 19, Sección 2.4.1): 'La relación C/N óptima oscila entre 20:1 y 30:1... "
            "relaciones C/N por debajo de 20:1 derivará en la generación de gases amoniacales, por el "
            "exceso de nitrógeno'."
        ),
    ),
    CasoGuiaDoctor(
        identificador="exceso_humedad",
        grupo_sintoma="exceso_humedad",
        pagina=38,
        fuente=FUENTE_GUIA_MMAYA,
        url=URL_GUIA_MMAYA,
        frases_referencia=(
            "exceso_humedad muy_humeda mucha_humedad empapada encharcada mojada",
            "lluvia riego lixiviado escurre agua lodo charco",
        ),
        hipotesis=(
            "Exceso de humedad (>60 %), asociado a exceso de residuos frescos húmedos, lluvia sin "
            "cobertura o riego excesivo (MMAyA, pp. 20, 38)."
        ),
        verificar_primero="Prueba de puño (escurrimiento), drenaje de base y cobertura ante lluvias.",
        accion=(
            "Suspender el riego, proteger la pila de la lluvia, incorporar material seco absorbente y "
            "voltear para evaporar agua y reabrir poros."
        ),
        contraindicacion="No embolsar ni compactar con humedad superior al 60 % (empacado máx. 35 %, p. 21).",
        control="Confirmar que al apretar un puñado no escurra agua libre y medir recuperación térmica.",
        pasaje_citado=(
            "MMAyA (p. 38, Sección 5.9): 'La mezcla está muy húmeda -> Hay exceso de restos húmedos; "
            "se ha mojado por la lluvia o se ha regado demasiado -> Añadir restos secos y mezclar'."
        ),
    ),
    CasoGuiaDoctor(
        identificador="fria_y_seca",
        grupo_sintoma="fria_y_seca",
        pagina=38,
        fuente=FUENTE_GUIA_MMAYA,
        url=URL_GUIA_MMAYA,
        frases_referencia=(
            "fria seca fria_seca sequedad falta_humedad polvosa",
            "baja_temperatura no_calienta detenida lenta temperatura baja",
            "poco material falta agua hidratar regar",
        ),
        hipotesis=(
            "Pila fría y/o seca por humedad insuficiente (<35 %), poco volumen de pila o volteos "
            "demasiado frecuentes; requiere contrastar con edad de la pila (MMAyA, pp. 20, 38)."
        ),
        verificar_primero="Edad del lote en días, humedad por prueba de puño y frecuencia de volteos.",
        accion=(
            "Si está en fase activa y seca, humedecer de forma homogénea durante el volteo o añadir "
            "residuos frescos verdes; reducir frecuencia de volteos si disipa demasiado calor."
        ),
        contraindicacion=(
            "No inundar de golpe sin mezclar; si ya completó ciclo y está madura, no rehumedecer de más."
        ),
        control="Registrar humedad posterior, altura mínima de pila (~1,2-1,5 m) y ascenso de temperatura.",
        pasaje_citado=(
            "MMAyA (p. 38, Sección 5.9): 'La mezcla está fría y seca -> Poco material, exceso de "
            "restos secos o volteo muy a menudo -> Añadir más residuos orgánicos, restos verdes o regar; "
            "reducir frecuencia de volteo'."
        ),
    ),
    CasoGuiaDoctor(
        identificador="temperatura_excesiva",
        grupo_sintoma="caliente",
        pagina=20,
        fuente=FUENTE_GUIA_MMAYA,
        url=URL_GUIA_MMAYA,
        frases_referencia=(
            "sobrecalentada temperatura alta muy_caliente arriba 65 70 grados",
            "exceso calor vapor intenso reseca nucleo",
        ),
        hipotesis=(
            "Temperatura del núcleo por encima del rango termófilo óptimo (40-60 °C / >65 °C), con "
            "riesgo de inhibir microorganismos benéficos y resecar la pila (MMAyA, p. 20)."
        ),
        verificar_primero="Temperatura en varios puntos del núcleo y humedad restante.",
        accion=(
            "Voltear la pila para disipar exceso de calor, renovar aire fresco e hidratar levemente si "
            "la humedad cayó por debajo de 45 %."
        ),
        contraindicacion="No tapar herméticamente ni dejar sin monitoreo si supera 65-70 °C.",
        control="Verificar descenso a 50-60 °C después del volteo y evitar pérdida excesiva de humedad.",
        pasaje_citado=(
            "MMAyA (p. 20, Sección 2.4.5): 'De acuerdo a este parámetro el proceso se divide en cuatro "
            "etapas: mesofílica (<40 °C), termofílica (40 a 60 °C)... Al voltear la pila se facilita la "
            "entrada de aire'."
        ),
    ),
    CasoGuiaDoctor(
        identificador="moscas_superficie",
        grupo_sintoma="moscas",
        pagina=38,
        fuente=FUENTE_GUIA_MMAYA,
        url=URL_GUIA_MMAYA,
        frases_referencia=(
            "moscas mosquitos larvas gusanos insectos vectores",
            "restos_superficie residuos_expuestos destapada descubierta restos_frescos",
        ),
        hipotesis=(
            "Presencia de restos orgánicos frescos expuestos en la superficie o exceso de restos "
            "húmedos mal incorporados, atrayendo moscas (MMAyA, p. 38)."
        ),
        verificar_primero="Inspección visual de la cobertura superior y bordes de la pila.",
        accion=(
            "Voltear o enterrar los restos frescos hacia el núcleo y cubrir inmediatamente la superficie "
            "con una capa de material seco, hojas o compost maduro."
        ),
        contraindicacion="No aplicar insecticidas químicos incompatibles sobre el compost en proceso.",
        control="Comprobar tras cada carga que la capa superior quede cubierta y sin vectores.",
        pasaje_citado=(
            "MMAyA (p. 38, Sección 5.9): 'Presencia de moscas pequeñas de la fruta -> Existen restos "
            "frescos en superficie o exceso de restos húmedos -> Voltear para que no queden en superficie'."
        ),
    ),
    CasoGuiaDoctor(
        identificador="compactacion_y_tamano",
        grupo_sintoma="compactacion",
        pagina=19,
        fuente=FUENTE_GUIA_MMAYA,
        url=URL_GUIA_MMAYA,
        frases_referencia=(
            "compactada apelmazada densa sin estructura aserrin fino polvo",
            "piezas grandes trozos grandes lenta descomposicion sin picar",
        ),
        hipotesis=(
            "Tamaño de partícula inadecuado o compactación: partículas <3-10 mm impiden el flujo de "
            "O₂ y partículas >50 mm retardan la degradación (MMAyA, p. 19)."
        ),
        verificar_primero="Granulometría de la mezcla (rango óptimo 10-50 mm) y fracción de estructurante.",
        accion=(
            "Si está compactada, voltear añadiendo estructurante grueso (poda picada o cascarilla); "
            "si hay ramas o cáscaras enteras >50 mm, picar o chipear antes de reincorporar."
        ),
        contraindicacion="Evitar moliendas <3 mm en exceso porque sellan el intercambio gaseoso.",
        control="Comprobar esponjosidad y penetración fácil de sonda o varilla en el núcleo.",
        pasaje_citado=(
            "MMAyA (p. 19, Sección 2.4.2): 'El tamaño óptimo de los residuos varía entre 50 y 10 mm... "
            "diámetros inferiores a 3 mm tienden a compactarse... disminuyendo el intercambio gaseoso'."
        ),
    ),
)


PASOS_CONTROL_MMAYA: tuple[dict[str, str], ...] = (
    {
        "paso": "1. Recepción y separación",
        "pagina": "pp. 19-20",
        "descripcion": (
            "Recibir los residuos en playa de descarga, extender el material y retirar plásticos, "
            "vidrios, metales u otros impropios antes del pesaje."
        ),
    },
    {
        "paso": "2. Homogeneización, pesaje y mezcla",
        "pagina": "pp. 19-20, 52",
        "descripcion": (
            "Picar restos gruesos entre 10 y 50 mm, pesar en báscula y combinar húmedos con "
            "estructurantes secos según Minka Mezcla (C/N 20-30, humedad 40-60 %)."
        ),
    },
    {
        "paso": "3. Seguimiento térmico, humedad y volteos",
        "pagina": "pp. 20, 38",
        "descripcion": (
            "Medir temperatura en núcleo (buscar fase termófila 40-60 °C), realizar prueba de puño "
            "sin escurrimiento y voltear para airear o atender alertas de olor, sequedad o moscas."
        ),
    },
    {
        "paso": "4. Maduración, cribado y verificación",
        "pagina": "pp. 21-22",
        "descripcion": (
            "Verificar temperatura estable cercana al ambiente tras volteo, color oscuro, olor a "
            "tierra húmeda y humedad ≤35 % antes de embolsar; para certificar madurez usar análisis "
            "químico (C/N <20, pH 7-8) o test de germinación (>50 %)."
        ),
    },
)


def cargar_fragmentos_mmaya() -> list[dict]:
    """Carga fragmentos indexados de conocimiento_mmaya.json para recuperación RAG."""
    if not CONOCIMIENTO_PATH.exists():
        return []
    data = json.loads(CONOCIMIENTO_PATH.read_text(encoding="utf-8"))
    return list(data.get("fragmentos", []))
