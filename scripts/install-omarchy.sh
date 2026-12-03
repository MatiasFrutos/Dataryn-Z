#!/usr/bin/env bash
# Compila e instala Dataryn en Omarchy (Arch Linux + Hyprland).
#
#   ./scripts/install-omarchy.sh             instala dependencias, compila e instala para tu usuario (~/.local)
#   ./scripts/install-omarchy.sh --system    instala en /usr/local (pide sudo)
#   ./scripts/install-omarchy.sh --no-deps   no toca pacman (ya tienes las dependencias)
#   ./scripts/install-omarchy.sh --uninstall desinstala
#
# Después aparece «Dataryn» en el lanzador de Omarchy (Super + Espacio) y se puede abrir con `dataryn`.
set -euo pipefail

APP=dataryn
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PREFIX="$HOME/.local"; SUDO=""; DEPS=1; UNINSTALL=0
for a in "$@"; do
  case "$a" in
    --system) PREFIX=/usr/local; SUDO=sudo ;;
    --no-deps) DEPS=0 ;;
    --uninstall) UNINSTALL=1 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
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
  say "Listo. Tus conexiones y ajustes (datos de WebKit en ~/.local/share/app.dataryn) no se borran."
  exit 0
fi

# ---------- dependencias ----------
if [ "$DEPS" = 1 ]; then
  command -v pacman >/dev/null || die "No encuentro pacman. Este script es para Omarchy/Arch; usa --no-deps si ya tienes las dependencias."
  say "Instalando dependencias del sistema (pacman)"
  PKGS=(base-devel git curl wget file openssl pkgconf webkit2gtk-4.1 gtk3 libayatana-appindicator librsvg nodejs npm postgresql-libs gnome-keyring libsecret)
  sudo pacman -S --needed --noconfirm "${PKGS[@]}"
  if ! command -v cargo >/dev/null; then
    say "Instalando Rust (rustup)"
    sudo pacman -S --needed --noconfirm rustup
    rustup default stable
  fi
fi
command -v cargo >/dev/null || die "Falta Rust (cargo). Instala rustup y ejecuta: rustup default stable"
command -v npm >/dev/null || die "Falta Node.js/npm"
pkg-config --exists webkit2gtk-4.1 || die "Falta webkit2gtk-4.1 (sudo pacman -S webkit2gtk-4.1)"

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
say "Dataryn instalado ($SIZE). Ábrelo desde el lanzador (Super + Espacio → Dataryn) o con: dataryn"
command -v pg_dump >/dev/null || say "Aviso: pg_dump no está en el PATH; las copias de seguridad lo necesitan (paquete postgresql-libs)."
