<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" alt="Dataryn">
</p>

<h1 align="center">Dataryn</h1>

<p align="center">
  <b>PostgreSQL Management Studio</b><br>
  Cliente y administrador de PostgreSQL y SQLite: rápido, ligero y con asistente de IA.<br>
  Hecho con Rust + Tauri 2.
</p>

<p align="center">
  <img src="docs/images/inicio.png" alt="Inicio de Dataryn" width="900">
</p>

> **English summary:** Dataryn is a lightweight desktop client and admin tool for PostgreSQL and SQLite, built with Rust and Tauri 2. It covers what pgAdmin does and adds more: an AI assistant (Claude, ChatGPT or Ollama), Excel import/export, a visual query builder, an ER diagram and a psql console. The interface comes in 10 languages, with light and dark themes. It uses about 200 MB of RAM. To build and install on Linux, run `./scripts/install.sh`.

---

## Índice

- [Características](#características)
- [Capturas](#capturas)
- [Instalación rápida](#instalación-rápida)
- [Compilar a mano](#compilar-a-mano)
- [Otros sistemas (Windows y macOS)](#otros-sistemas-windows-y-macos)
- [Primeros pasos](#primeros-pasos)
- [Atajos de teclado](#atajos-de-teclado)
- [Pruebas](#pruebas)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Privacidad](#privacidad)
- [Licencia](#licencia)

## Características

**Trabajo diario**
- PostgreSQL y SQLite, con varios servidores agrupados y etiquetas de entorno (dev, staging, prod).
- Editor SQL con:
  - resaltado y autocompletado con alias;
  - formateo y parámetros `:nombre`;
  - snippets, historial y pestañas persistentes;
  - modo **Probar (ROLLBACK)**.
- **Plan visual**: EXPLAIN ANALYZE en árbol, con «Explicar con IA» y «Sugerir índices».
- Explorador de tablas con rejilla virtualizada:
  - filtros por columna;
  - edición de celdas;
  - navegación por claves foráneas;
  - visor JSON;
  - pegar filas desde Excel.
- **Constructor visual de consultas**: JOIN por claves foráneas, agregados y filtros.
- Gráficos de resultados y **diagrama ER** interactivo, exportable a SVG, PNG o DDL.

**Administración (todo lo de pgAdmin, organizado en áreas)**
- **Monitor**:
  - panel en vivo;
  - actividad, con cancelar o terminar sesiones;
  - bloqueos (quién bloquea a quién);
  - consultas lentas (`pg_stat_statements`);
  - visor del registro del servidor.
- **Objetos**:
  - bases de datos, esquemas, vistas, funciones, secuencias, disparadores e índices;
  - tipos (enum y dominio), particiones y extensiones;
  - datos externos (`postgres_fdw`, con asistente);
  - catálogo y búsqueda de objetos.
- **Seguridad**:
  - roles;
  - asistente GRANT/REVOKE, con privilegios por defecto;
  - políticas RLS;
  - reglas HBA.
- **Mantenimiento**:
  - VACUUM, ANALYZE y REINDEX por tabla;
  - diagnóstico: índices sin uso, filas muertas, tablas sin PK;
  - copias con `pg_dump` y restauración;
  - migraciones versionadas.
- **Replicación**: estado, publicaciones, suscripciones y slots.
- **Sistema**:
  - configuración (`ALTER SYSTEM`) y tablespaces;
  - **consola psql** con meta-comandos (`\dt`, `\d`, `\du`, `\x`, `\l`…).

**Datos**
- Importar y exportar en estos formatos: **Excel (.xlsx)**, CSV, TSV, JSON, NDJSON, Markdown, HTML, SQL, PDF y SQLite.
  - Puedes exportar una tabla o la base completa.
  - La importación infiere los tipos de columna.
- Comparación de esquemas entre bases, con script de sincronización.
- Generador de datos de ejemplo que respeta las claves foráneas.

**Asistente de IA**
- Funciona con Claude, ChatGPT u **Ollama** (local).
- El agente puede:
  - explorar el esquema;
  - ejecutar SQL (pide confirmación antes de escribir);
  - crear tablas, exportar y navegar por la aplicación.

**Experiencia**
- Interfaz minimalista, con tema claro y oscuro.
- Responsive y sin barras horizontales.
- **10 idiomas**: es, en, pt, fr, de, it, ru, zh, ja y ko.
- Paleta de comandos (Ctrl+K), manual integrado (F1) y escala de interfaz.
- Ligero: unos 200 MB de RAM en total con la ventana abierta. El pie de página muestra el consumo real.
- Seguridad:
  - contraseñas en el llavero del sistema;
  - túnel SSH;
  - modo solo lectura por servidor;
  - confirmación al escribir en producción;
  - auditoría local.

## Capturas

| | |
|---|---|
| ![Consultas con gráfico](docs/images/consultas.png) | ![Explorador de tablas](docs/images/tabla.png) |
| **Editor SQL** con resultados y gráfico | **Explorador de tablas** con filtros y edición |
| ![Diagrama ER](docs/images/diagrama.png) | ![Servidor](docs/images/servidor.png) |
| **Diagrama del esquema** interactivo | **Servidor**: panel en vivo y herramientas por áreas |
| ![Consola psql](docs/images/consola-psql.png) | ![Constructor visual](docs/images/constructor.png) |
| **Consola psql** con meta-comandos | **Constructor visual** de consultas |
| ![Asistente de IA](docs/images/asistente.png) | ![Tema oscuro](docs/images/consultas-oscuro.png) |
| **Asistente de IA** con herramientas | **Tema oscuro** |

<p align="center"><img src="docs/images/inicio-oscuro.png" alt="Inicio en tema oscuro" width="900"></p>

## Instalación rápida

Este único comando clona el repositorio, instala las dependencias, compila e instala Dataryn para tu usuario:

```bash
git clone https://github.com/TU_USUARIO/dataryn.git && cd dataryn && ./scripts/install.sh
```

> Sustituye `TU_USUARIO` por la cuenta u organización donde publiques el repositorio.

El script:
1. Detecta tu distribución e instala las dependencias:
   - **Arch / Omarchy / Manjaro**: `pacman`
   - **Debian / Ubuntu / Mint / Pop!_OS**: `apt`
   - **Fedora**: `dnf`
2. Instala Rust con `rustup` si no lo tienes.
3. Compila en modo release.
4. Instala el binario, el icono y la entrada del menú en `~/.local`.

Cuando termina, abre **Dataryn** desde el menú de aplicaciones, o desde la terminal con:

```bash
dataryn
```

Opciones del instalador:

| Opción | Qué hace |
|---|---|
| *(ninguna)* | Dependencias + compilación + instalación en `~/.local` |
| `--system` | Instala en `/usr/local` para todos los usuarios (pide `sudo`) |
| `--no-deps` | No instala paquetes del sistema (ya los tienes) |
| `--uninstall` | Desinstala (tus conexiones y ajustes se conservan) |

En **Omarchy** también está `./scripts/install-omarchy.sh`, que hace lo mismo solo con `pacman`. Al terminar, Dataryn aparece en el lanzador con Super + Espacio.

> **GPU NVIDIA:** WebKitGTK puede mostrar la ventana en blanco en Wayland. Si el instalador detecta NVIDIA, añade `WEBKIT_DISABLE_DMABUF_RENDERER=1` al lanzador. Si lo abres desde la terminal y la ventana sale en blanco, usa:
>
> ```bash
> WEBKIT_DISABLE_DMABUF_RENDERER=1 dataryn
> ```

## Compilar a mano

### 1. Requisitos

- [Rust](https://rustup.rs) (estable)
- [Node.js](https://nodejs.org) 18 o superior, con npm
- Las librerías de sistema de Tauri 2 (WebKitGTK 4.1), según tu distribución:

**Arch / Omarchy**
```bash
sudo pacman -S --needed base-devel webkit2gtk-4.1 gtk3 libayatana-appindicator librsvg openssl nodejs npm postgresql-libs libsecret
```

**Debian / Ubuntu (22.04 o superior)**
```bash
sudo apt install build-essential pkg-config libssl-dev libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev libsecret-1-dev nodejs npm postgresql-client
```

**Fedora**
```bash
sudo dnf install gcc gcc-c++ make pkgconf-pkg-config openssl-devel webkit2gtk4.1-devel gtk3-devel libappindicator-gtk3-devel librsvg2-devel dbus-devel libsecret-devel nodejs npm postgresql
```

`postgresql-client` (o el paquete equivalente) aporta `pg_dump`, `pg_restore` y `psql`, que solo se usan para copias y restauraciones.

### 2. Modo desarrollo

```bash
npm install
```

```bash
npm run dev
```

### 3. Binario de producción

```bash
npx tauri build --no-bundle
```

El binario queda en `src-tauri/target/release/dataryn`.

Para generar paquetes (`.deb`, `.rpm`, `.AppImage`):

```bash
npm run build
```

Los paquetes quedan en `src-tauri/target/release/bundle/`.

## Otros sistemas (Windows y macOS)

Dataryn es una app Tauri 2, así que también compila en Windows y macOS.

1. Instala los [requisitos de Tauri para tu sistema](https://tauri.app/start/prerequisites/).
2. Ejecuta:

```bash
npm install
```

```bash
npm run build
```

Además, el workflow `.github/workflows/release.yml` compila Linux, macOS y Windows cuando subes una etiqueta `v*`:

```bash
git tag v0.1.0
```

```bash
git push origin v0.1.0
```

Deja los instaladores en un *release* en borrador.

## Primeros pasos

1. Pulsa **+** junto a **Servidores**.
2. Elige PostgreSQL (host, puerto, usuario y base) o SQLite (ruta al archivo).
3. Opcional: marca el entorno (dev, staging o prod), activa el modo solo lectura o configura un túnel SSH.
4. Conéctate. **Inicio** muestra los KPIs, las tablas más grandes y avisos de salud del esquema.
5. Para usar el asistente, ve a **Ajustes → Asistente de IA** y elige el proveedor:
   - Claude o ChatGPT: necesitas tu propia clave de API.
   - Ollama: no necesita clave, funciona en local.

Pulsa **F1** en cualquier pantalla para abrir el manual integrado.

## Atajos de teclado

| Atajo | Acción |
|---|---|
| `Ctrl+K` | Paleta de comandos (buscar tablas, páginas y herramientas) |
| `Ctrl+Enter` | Ejecutar la consulta (o la selección) |
| `Ctrl+Espacio` | Autocompletar |
| `Ctrl+/` | Comentar o descomentar línea |
| `F1` | Manual |
| `Ctrl +` / `Ctrl -` / `Ctrl 0` | Escala de la interfaz |

## Pruebas

Las pruebas end-to-end usan la interfaz real en Chromium (Playwright). La conectan a un puente Rust que incluye el mismo `db.rs` y `tools.rs` de la aplicación, sobre un PostgreSQL local en el puerto 5433. El script arranca ese PostgreSQL si no está en marcha.

```bash
npm i -g playwright && npx playwright install chromium
```

```bash
bash tests/run.sh
```

El CI (`.github/workflows/ci.yml`) ejecuta `cargo check`, la verificación de sintaxis del frontend y las pruebas e2e.

## Estructura del proyecto

```
src/                 Interfaz (HTML, CSS y JavaScript sin bundler)
  app.js             Núcleo: conexiones, pestañas, consultas y tablas
  admin*.js          Herramientas de Servidor (Monitor, Objetos, Seguridad…)
  agent.js           Asistente de IA con herramientas
  i18n.js            Traducciones (10 idiomas)
  xlsx.js            Lectura y escritura de Excel sin dependencias
src-tauri/           Backend en Rust (Tauri 2)
  src/db.rs          PostgreSQL (tokio-postgres) y SQLite (rusqlite)
  src/ai.rs          Proveedores de IA
  src/tools.rs       Copias, llavero del sistema, consumo de RAM/CPU
  src/tunnel.rs      Túnel SSH
scripts/             Instaladores (install.sh, install-omarchy.sh)
tests/               Pruebas e2e (Playwright + puente Rust)
docs/images/         Capturas de este README
```

## Privacidad

Dataryn no envía telemetría.

- Las conexiones y los ajustes se guardan en tu equipo.
- Las contraseñas de PostgreSQL van al llavero del sistema (Secret Service o GNOME Keyring) cuando está disponible.
- Si configuras el asistente de IA con Claude o ChatGPT, se envían a ese proveedor solo los mensajes y resultados que tú le pidas analizar. Con Ollama todo queda en local.

Las capturas de este README usan una base de demostración ficticia (`tienda`).

## Licencia

[MIT](LICENSE) © 2026 Zernyx Tech Studio

<p align="center"><sub>Creado por <b>Zernyx Tech Studio</b></sub></p>
