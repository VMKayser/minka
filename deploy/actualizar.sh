#!/usr/bin/env bash
# Actualiza Minka a otra versión y reinicia el servicio. Los reportes de Conecta se conservan.
# Uso: sudo bash /opt/minka/deploy/actualizar.sh [rama-o-etiqueta]   (por defecto main)
set -euo pipefail
REF="${1:-main}"
DIR=/opt/minka
[ "$(id -u)" -eq 0 ] || { echo "Corre este script con sudo."; exit 1; }

git -C "$DIR" fetch -q --tags origin
git -C "$DIR" checkout -q --detach "origin/$REF" 2>/dev/null || git -C "$DIR" checkout -q --detach "$REF"
if "$DIR/.venv/bin/python" -c "import torch" 2>/dev/null; then
  "$DIR/.venv/bin/pip" install -q -r "$DIR/backend/requirements-vision.txt"
else
  "$DIR/.venv/bin/pip" install -q -r "$DIR/backend/requirements.txt"
fi
systemctl restart minka
for _ in $(seq 1 30); do
  curl -fsS http://127.0.0.1:8000/api/salud >/dev/null 2>&1 && break
  sleep 2
done
curl -fsS http://127.0.0.1:8000/api/salud >/dev/null
echo "Minka $(git -C "$DIR" describe --tags --always) en marcha."
