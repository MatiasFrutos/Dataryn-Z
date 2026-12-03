#!/usr/bin/env bash
# Compila e instala Dataryn en Linux (Arch/Omarchy/Manjaro, Debian/Ubuntu/Mint/Pop!_OS, Fedora).
#
#   ./scripts/install.sh              instala dependencias, compila e instala para tu usuario (~/.local)
#   ./scripts/install.sh --system     instala en /usr/local (pide sudo)
#   ./scripts/install.sh --no-deps    no instala paquetes del sistema (ya tienes las dependencias)
#   ./scripts/install.sh --uninstall  desinstala
#
# Después aparece «Dataryn» en el menú de aplicaciones y se puede abrir con el comando `dataryn`.
set -euo pipefail

APP=dataryn
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PREFIX="$HOME/.local"; SUDO=""; DEPS=1; UNINSTALL=0
for a in "$@"; do
  case "$a" in
    --system) PREFIX=/usr/local; SUDO=sudo ;;
    --no-deps) DEPS=0 ;;
    --uninstall) UNINSTALL=1 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "Opción desconocida: $a" >&2; exit 1 ;;
  esac
done
BIN="$PREFIX/bin/$APP"
DESKTOP="$PREFIX/share/applications/$APP.desktop"
ICONS="$PREFIX/share/icons/hicolor"

say() { printf '\033[1;38;5;173m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }

refresh_caches() {
  command -v update-desktop-database >/dev/null && $SUDO update-desktop-database -q "$PREFIX/share/applications" 2>/dev/null || true
  command -v gtk-update-icon-cache >/dev/null && $SUDO gtk-update-icon-cache -q -t "$ICONS" 2>/dev/null || true
}

if [ "$UNINSTALL" = 1 ]; then
  say "Desinstalando de $PREFIX"
  $SUDO rm -f "$BIN" "$DESKTOP" "$ICONS/32x32/apps/$APP.png" "$ICONS/128x128/apps/$APP.png" "$ICONS/512x512/apps/$APP.png"
  refresh_caches
  say "Listo. Tus conexiones y ajustes (~/.local/share/app.dataryn) no se borran."
  exit 0
fi

# ---------- dependencias ----------
install_rustup() {
  say "Instalando Rust con rustup (https://rustup.rs)"
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  # shellcheck disable=SC1091
  . "$HOME/.cargo/env"
}

if [ "$DEPS" = 1 ]; then
  if command -v pacman >/dev/null; then
    say "Arch / Omarchy: instalando dependencias con pacman"
    sudo pacman -S --needed --noconfirm base-devel git curl wget file openssl pkgconf webkit2gtk-4.1 gtk3 \
      libayatana-appindicator librsvg nodejs npm postgresql-libs gnome-keyring libsecret
    if ! command -v cargo >/dev/null; then sudo pacman -S --needed --noconfirm rustup; rustup default stable; fi
  elif command -v apt-get >/dev/null; then
    say "Debian / Ubuntu: instalando dependencias con apt"
    sudo apt-get update
    sudo apt-get install -y build-essential git curl wget file libssl-dev pkg-config libwebkit2gtk-4.1-dev \
      libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev libsecret-1-dev nodejs npm postgresql-client
    command -v cargo >/dev/null || install_rustup
  elif command -v dnf >/dev/null; then
    say "Fedora: instalando dependencias con dnf"
    sudo dnf install -y gcc gcc-c++ make git curl wget file openssl-devel pkgconf-pkg-config webkit2gtk4.1-devel \
      gtk3-devel libappindicator-gtk3-devel librsvg2-devel dbus-devel libsecret-devel nodejs npm postgresql
    command -v cargo >/dev/null || install_rustup
  else
    die "Distribución no reconocida. Instala las dependencias a mano (ver README) y ejecuta con --no-deps."
  fi
fi
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
command -v cargo >/dev/null || die "Falta Rust (cargo). Instálalo desde https://rustup.rs"
command -v npm >/dev/null || die "Falta Node.js/npm"
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$NODE_MAJOR" -ge 18 ] || die "Se necesita Node.js 18 o superior (tienes $(node -v 2>/dev/null || echo ninguno)). Instálalo desde https://nodejs.org o con nvm."
pkg-config --exists webkit2gtk-4.1 || die "Falta webkit2gtk-4.1 (paquete de desarrollo de WebKitGTK 4.1)"

# ---------- compilación ----------
cd "$ROOT"
say "Instalando la CLI de Tauri (npm)"
npm install --no-audit --no-fund --loglevel=error
say "Compilando Dataryn en modo release (la primera vez tarda unos minutos)"
npx --no-install tauri build --no-bundle
OUT="$ROOT/src-tauri/target/release/$APP"
[ -x "$OUT" ] || die "No se generó el binario $OUT"

# ---------- instalación ----------
say "Instalando en $PREFIX"
$SUDO install -Dm755 "$OUT" "$BIN"
$SUDO install -Dm644 "$ROOT/src-tauri/icons/32x32.png" "$ICONS/32x32/apps/$APP.png"
$SUDO install -Dm644 "$ROOT/src-tauri/icons/128x128.png" "$ICONS/128x128/apps/$APP.png"
$SUDO install -Dm644 "$ROOT/src-tauri/icons/icon.png" "$ICONS/512x512/apps/$APP.png"

# Con GPU NVIDIA, WebKitGTK puede mostrar la ventana en blanco en Wayland: se desactiva el renderizador DMA-BUF.
EXEC="$BIN"
if lsmod 2>/dev/null | grep -q '^nvidia' || [ -e /proc/driver/nvidia/version ]; then
  EXEC="env WEBKIT_DISABLE_DMABUF_RENDERER=1 $BIN"
  say "GPU NVIDIA detectada: se lanza con WEBKIT_DISABLE_DMABUF_RENDERER=1"
fi

TMP="$(mktemp)"
cat > "$TMP" <<EOF
[Desktop Entry]
Type=Application
Name=Dataryn
GenericName=Cliente de bases de datos
Comment=PostgreSQL y SQLite: consultas, administración e IA
Exec=$EXEC
Icon=$APP
Terminal=false
Categories=Development;Database;
Keywords=postgres;postgresql;sqlite;sql;pgadmin;database;
StartupWMClass=dataryn
EOF
$SUDO install -Dm644 "$TMP" "$DESKTOP"; rm -f "$TMP"
refresh_caches

case ":$PATH:" in *":$PREFIX/bin:"*) ;; *) say "Añade $PREFIX/bin a tu PATH para usar el comando 'dataryn' en la terminal." ;; esac
SIZE=$(du -h "$BIN" | cut -f1)
say "Dataryn instalado ($SIZE). Ábrelo desde el menú de aplicaciones o con: dataryn"
command -v pg_dump >/dev/null || say "Aviso: pg_dump no está en el PATH; las copias de seguridad lo necesitan (cliente de PostgreSQL)."
