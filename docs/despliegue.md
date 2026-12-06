# Despliegue en un servidor (AWS EC2 u otro Linux)

Minka corre en un solo servidor: FastAPI sirve la API y la web, y Caddy pone HTTPS con un certificado
gratuito de Let's Encrypt que se renueva solo. No hace falta Docker ni base de datos.

## Qué servidor alcanza

| | Sin Visión | Con Visión (foto → tipo de residuo) |
|---|---|---|
| Memoria | ~150 MB | ~1,6 GB al cargar CLIP, ~1,1 GB después |
| Disco | ~1 GB | ~4 GB (PyTorch y pesos de CLIP) |
| Ejemplo | t3.micro (1 GB) | t3.small (2 GB) o m7i-flex.large (8 GB) |

Memoria medida con el servidor local. Sistema: **Ubuntu 24.04** o **Amazon Linux 2023**
(Python 3.11 o más nuevo).

## Antes de instalar (consola de AWS)

1. **Security Group:** abre los puertos **80 y 443** a todos (`0.0.0.0/0`). El 22 (SSH), solo para el equipo.
2. **Elastic IP:** asígnala a la instancia. Sin ella, la IP pública cambia cada vez que la instancia se
   apaga, y con ella la dirección de la web.
3. **Dominio (opcional):** si tienen uno, crea un registro A que apunte a la Elastic IP. Si no, el
   instalador usa `<ip>.sslip.io` (por ejemplo `3-12-34-56.sslip.io`), que apunta a esa IP sin configurar nada.

## Instalar

Por SSH, en el servidor:

```bash
sudo dnf install -y git || sudo apt-get install -y git   # según el sistema
git clone https://github.com/VMKayser/minka.git && cd minka
sudo bash deploy/instalar.sh                    # con <ip>.sslip.io
# o: sudo bash deploy/instalar.sh minka.ejemplo.bo
```

Al terminar, el instalador muestra la dirección (`https://...`). La primera vez tarda varios minutos,
sobre todo por PyTorch y los pesos de CLIP. Es seguro volver a correrlo si se corta.

Opciones:

- `sudo MINKA_REF=v0.7.7 bash deploy/instalar.sh` instala una versión fija (rama o etiqueta) en vez de `main`.
- `sudo MINKA_VISION=0 bash deploy/instalar.sh` instala sin Visión: el botón de la foto avisa que no está
  instalada y el resto funciona igual.

## Qué deja instalado

| Pieza | Dónde |
|---|---|
| Código (solo lectura para el servicio) | `/opt/minka`, con su entorno de Python en `/opt/minka/.venv` |
| Datos que cambian: reportes y entregas de Conecta, pesos de CLIP | `/var/lib/minka` |
| Servicio de Minka (un proceso, se reinicia solo) | `systemctl status minka` |
| HTTPS | `systemctl status caddy`, configuración en `/etc/caddy/Caddyfile` |

En la versión pública los **contornos de referencia son de solo lectura** (`MINKA_SOLO_LECTURA=1`): nadie de
afuera puede cambiar la referencia con la que se evalúa la IA. El equipo dibuja en su copia local y los
sube por un pull request.

Lo que no se instala: las imágenes Sentinel-2 del modo Dibujar (`data/raw/s2`, 266 MB), que solo usa el equipo.

## Actualizar y revisar

```bash
sudo bash /opt/minka/deploy/actualizar.sh          # a la última versión de main
sudo bash /opt/minka/deploy/actualizar.sh v0.7.7   # a una versión fija
journalctl -u minka -n 50                          # últimos mensajes de Minka
journalctl -u caddy -n 50                          # problemas con el certificado
```

Los reportes de Conecta se conservan al actualizar. Las entregas y lotes de Impacto que alguien registre
en la demo pública quedan en `/var/lib/minka/registro_conecta.json`; para empezar de cero, borra ese
archivo y corre `sudo systemctl restart minka`.

## Si algo falla

- **La página no abre:** revisa que los puertos 80 y 443 estén abiertos en el Security Group y que
  `systemctl status caddy` diga *active*. Caddy necesita el puerto 80 para pedir el certificado.
- **"Visión no está instalada":** se instaló con `MINKA_VISION=0`, o falló la descarga de PyTorch. Vuelve a
  correr el instalador; es seguro correrlo más de una vez.
- **Mapas en blanco:** la web carga MapLibre desde unpkg.com y los mapas base de OpenStreetMap y Esri desde
  internet, en el navegador de quien la abre.
