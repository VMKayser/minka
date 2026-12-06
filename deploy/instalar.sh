#!/usr/bin/env bash
# Instala Minka en un servidor Linux con HTTPS automático (Caddy + Let's Encrypt).
# Probado con Ubuntu 24.04 y Amazon Linux 2023. Necesita Python 3.11 o más nuevo.
#
# Uso, en el servidor:
#   git clone https://github.com/VMKayser/minka.git && cd minka
#   sudo bash deploy/instalar.sh                 # usa <ip-pública>.sslip.io
#   sudo bash deploy/instalar.sh minka.ejemplo.bo  # con dominio propio (su DNS debe apuntar al servidor)
#
# Variables opcionales:
#   MINKA_REF=v0.7.5   versión (rama o etiqueta) que se instala; por defecto main
#   MINKA_VISION=0     sin Visión (ahorra ~1 GB de disco y ~1,5 GB de memoria)
#
# Antes: en el Security Group de AWS abre los puertos 80 y 443 a todos (el 22 solo para el equipo).
set -euo pipefail

REPO_URL="${MINKA_REPO_URL:-https://github.com/VMKayser/minka.git}"
REF="${MINKA_REF:-main}"
VISION="${MINKA_VISION:-1}"
DIR=/opt/minka
DATOS=/var/lib/minka
USUARIO=minka

[ "$(id -u)" -eq 0 ] || { echo "Corre este script con sudo."; exit 1; }
paso() { printf '\n== %s\n' "$*"; }

paso "Paquetes del sistema"
if command -v apt-get >/dev/null; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q git curl python3 python3-venv
  PY=python3
elif command -v dnf >/dev/null; then
  dnf install -y -q git python3.12 || dnf install -y -q git python3.11
  PY="$(command -v python3.12 || command -v python3.11)"
else
  echo "Sistema no soportado: usa Ubuntu, Debian o Amazon Linux 2023."
  exit 1
fi
"$PY" -c 'import sys; sys.exit(sys.version_info < (3, 11))' || {
  echo "Minka necesita Python 3.11 o más nuevo ($("$PY" --version) instalado). Usa Ubuntu 24.04 o Amazon Linux 2023."
  exit 1
}

paso "Código de Minka ($REF) en $DIR"
id -u "$USUARIO" >/dev/null 2>&1 || useradd --system --home-dir "$DATOS" --shell /usr/sbin/nologin "$USUARIO"
mkdir -p "$DATOS"
if [ ! -d "$DIR/.git" ]; then
  git clone -q "$REPO_URL" "$DIR"
fi
git -C "$DIR" fetch -q --tags origin
git -C "$DIR" checkout -q --detach "origin/$REF" 2>/dev/null || git -C "$DIR" checkout -q --detach "$REF"
echo "Versión: $(git -C "$DIR" describe --tags --always)"
# Archivos de servicio: los de esta copia del script si están; si no, los de la versión instalada.
ORIGEN="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd || true)"
[ -f "$ORIGEN/minka.service" ] || ORIGEN="$DIR/deploy"
[ -f "$ORIGEN/minka.service" ] || { echo "Faltan los archivos de deploy/: usa una versión desde v0.7.7."; exit 1; }

paso "Entorno de Python"
[ -x "$DIR/.venv/bin/python" ] || "$PY" -m venv "$DIR/.venv"
"$DIR/.venv/bin/pip" install -q --upgrade pip
if [ "$VISION" = 1 ]; then
  "$DIR/.venv/bin/pip" install -q -r "$DIR/backend/requirements-vision.txt"
else
  "$DIR/.venv/bin/pip" install -q -r "$DIR/backend/requirements.txt"
fi
chown -R "$USUARIO": "$DATOS"

if [ "$VISION" = 1 ]; then
  paso "Pesos de Visión (CLIP, ~600 MB, solo la primera vez)"
  sudo -u "$USUARIO" env HF_HOME="$DATOS/hf" PYTHONPATH="$DIR/backend" \
    "$DIR/.venv/bin/python" -c "from minka import vision; vision._clip(); print('CLIP listo')"
fi

paso "Servicio de Minka"
sed "s/@HF_HUB_OFFLINE@/$VISION/" "$ORIGEN/minka.service" > /etc/systemd/system/minka.service
systemctl daemon-reload
systemctl enable -q --now minka
systemctl restart minka

paso "Caddy (HTTPS automático)"
if ! command -v caddy >/dev/null; then
  case "$(uname -m)" in
    x86_64) ARQ=amd64 ;;
    aarch64) ARQ=arm64 ;;
    *) echo "Arquitectura no soportada: $(uname -m)"; exit 1 ;;
  esac
  curl -fsSL -o /usr/local/bin/caddy "https://caddyserver.com/api/download?os=linux&arch=$ARQ"
  chmod +x /usr/local/bin/caddy
fi
id -u caddy >/dev/null 2>&1 || useradd --system --home-dir /var/lib/caddy --shell /usr/sbin/nologin caddy
mkdir -p /etc/caddy /var/lib/caddy
chown caddy: /var/lib/caddy
DOMINIO="${1:-}"
if [ -z "$DOMINIO" ]; then
  IP="$(curl -fsS --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')"
  DOMINIO="${IP//./-}.sslip.io"
fi
sed "s/@DOMINIO@/$DOMINIO/" "$ORIGEN/Caddyfile" > /etc/caddy/Caddyfile
cp "$ORIGEN/caddy.service" /etc/systemd/system/caddy.service
systemctl daemon-reload
systemctl enable -q --now caddy
systemctl restart caddy

paso "Comprobación"
for _ in $(seq 1 30); do
  curl -fsS http://127.0.0.1:8000/api/salud >/dev/null 2>&1 && break
  sleep 2
done
curl -fsS http://127.0.0.1:8000/api/salud >/dev/null && echo "Minka responde en el servidor."
echo
echo "Listo: https://$DOMINIO"
echo "El certificado tarda unos segundos la primera vez. Si no abre, revisa que los puertos 80 y 443 estén abiertos."
echo "Para actualizar más adelante: sudo bash $DIR/deploy/actualizar.sh [rama-o-etiqueta]"
