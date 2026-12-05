"""Minka Doctor (BIO DOCTOR): diagnóstico contextualizado con citas a la guía oficial."""

from minka.doctor.conocimiento import FUENTE_GUIA_MMAYA, PASOS_CONTROL_MMAYA, cargar_fragmentos_mmaya
from minka.doctor.diagnostico import diagnosticar_pila, obtener_control_operativo
from minka.doctor.evaluacion import evaluar_doctor_vs_reglas

__all__ = [
    "FUENTE_GUIA_MMAYA",
    "PASOS_CONTROL_MMAYA",
    "cargar_fragmentos_mmaya",
    "diagnosticar_pila",
    "evaluar_doctor_vs_reglas",
    "obtener_control_operativo",
]
