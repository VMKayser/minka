"""Las pruebas escriben en archivos temporales, nunca en data/ del repo."""

import os
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="minka-pruebas-"))
os.environ.setdefault("MINKA_REGISTRO_CONECTA", str(_TMP / "registro.json"))
os.environ.setdefault("MINKA_POLIGONOS_EQUIPO", str(_TMP / "poligonos_equipo.geojson"))
