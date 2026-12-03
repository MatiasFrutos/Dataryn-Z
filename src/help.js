/* Manual integrado (por página, F1) y descargas a Excel desde cualquier lista o resultado. */

const MANUAL = {
  home: ['Inicio', `
<p>Resumen de la base conectada: KPIs (tablas, filas, tamaño, conexiones), gráficos de las tablas más grandes y avisos de salud del esquema.</p>
<h4>Qué puedes hacer</h4><ul>
<li><b>Nueva consulta / tabla / base de datos</b>: accesos rápidos en la parte superior.</li>
<li><b>Excel de toda la base</b>: descarga un libro .xlsx con una hoja por tabla.</li>
<li><b>Informe PDF</b>: documento con el resumen y los datos.</li>
<li><b>Actualizar</b> recalcula todo; el pie muestra la RAM y CPU que usa Dataryn.</li></ul>`],
  work: ['Consultas y tablas', `
<p>Editor SQL con pestañas y explorador de tablas con rejilla rápida (solo dibuja las filas visibles).</p>
<h4>Editor</h4><ul>
<li><kbd>Ctrl+Enter</kbd> ejecuta (la selección o todo), <kbd>Ctrl+Espacio</kbd> autocompleta (entiende alias), <kbd>Ctrl+/</kbd> comenta.</li>
<li>Parámetros: escribe <code>:nombre</code> y Dataryn te pedirá el valor al ejecutar.</li>
<li><b>Probar (ROLLBACK)</b> ejecuta dentro de una transacción que se revierte.</li>
<li><b>Plan visual</b> muestra el EXPLAIN ANALYZE en árbol; desde ahí puedes pedir a la IA que lo explique o sugiera índices.</li>
<li><b>Más ▾</b>: constructor visual de consultas, comparar esquemas, buscar y reemplazar, auto‑actualizar.</li></ul>
<h4>Resultados</h4><ul>
<li><b>Excel</b> descarga el resultado en .xlsx (en una tabla, la tabla completa); <b>Exportar</b> ofrece CSV, JSON, SQL, PDF, Markdown…</li>
<li>Clic derecho en una celda: ver registro, copiar, filtrar por valor, ir a la fila relacionada (claves foráneas), ver JSON.</li>
<li>Doble clic en una celda de tabla para editarla.</li></ul>
<h4>Tablas</h4><ul>
<li><b>Pegar filas</b> acepta celdas copiadas de Excel (primera fila = nombres de columna).</li>
<li>Clic derecho en una tabla del árbol: scripts SELECT/INSERT/UPDATE/DDL, datos de ejemplo, vaciar, exportar.</li></ul>`],
  schema: ['Diagrama', `
<p>Diagrama entidad‑relación de la base. Arrastra las tablas, usa la rueda para hacer zoom y el fondo para desplazarte.</p>
<ul><li>Clic en una tabla: detalle lateral con columnas y relaciones.</li><li>Botones para ajustar a la pantalla, reordenar y exportar como imagen.</li></ul>`],
  admin: ['Servidor', `
<p>Herramientas de administración estilo pgAdmin. Cada lista se puede filtrar y descargar en <b>Excel</b>.</p><ul>
<li><b>Panel</b>: actividad en vivo. <b>Bases de datos, Roles, Esquemas, Extensiones, Objetos, Tipos</b>: crear, renombrar, eliminar.</li>
<li><b>Actividad</b>: sesiones y bloqueos; cancelar o terminar consultas.</li>
<li><b>Consultas lentas</b> (pg_stat_statements) y <b>Diagnóstico</b>: índices sin uso, filas muertas, tablas sin PK.</li>
<li><b>Migraciones</b>: scripts versionados que se aplican en orden y se pueden revertir.</li>
<li><b>Copias</b>: pg_dump / restauración (requiere las herramientas de PostgreSQL en el PATH).</li></ul>`],
  history: ['Historial', `
<p>Consultas ejecutadas, guardadas y registro de auditoría.</p><ul>
<li><b>Consultas</b>: reabre o guarda consultas; descarga el historial en SQL o Excel.</li>
<li><b>Auditoría</b>: cada escritura con su duración y resultado.</li>
<li><b>Tareas</b>: consultas programadas que se ejecutan cada cierto tiempo mientras Dataryn está abierto.</li></ul>`],
  io: ['Importar / exportar', `
<ul><li><b>Exportar</b>: elige tablas y formato (Excel con una hoja por tabla, CSV, JSON, SQL, PDF o copia SQLite).</li>
<li><b>Importar</b>: arrastra un CSV, TSV, JSON, Excel (.xlsx) o SQL; Dataryn detecta columnas y tipos y te deja revisarlos antes.</li>
<li>También puedes pegar datos directamente.</li></ul>`],
  settings: ['Ajustes', `
<ul><li>Tema, idioma, escala de la interfaz, tamaño del editor, límite de filas.</li><li>Proveedor de IA (Claude, ChatGPT u Ollama) y su token.</li>
<li>Copia y restauración de la configuración (sin contraseñas salvo que lo marques).</li></ul>`],
  ai: ['Asistente', `
<p>Agente que actúa sobre tu base: explora el esquema, ejecuta consultas, crea tablas e índices, exporta y abre pestañas.</p><ul>
<li>Las escrituras piden confirmación; marca <b>Auto</b> para no confirmar las no destructivas (las destructivas siempre preguntan).</li>
<li>Recuerda notas por servidor si se lo pides («recuerda que…»).</li>
<li><kbd>Enter</kbd> envía, <kbd>Shift+Enter</kbd> nueva línea.</li></ul>`],
  keys: ['Atajos', `<ul><li><kbd>Ctrl+K</kbd> paleta de comandos</li><li><kbd>Ctrl+T</kbd> nueva consulta</li><li><kbd>Ctrl+Enter</kbd> ejecutar</li><li><kbd>F1</kbd> este manual</li><li><kbd>Ctrl +</kbd> / <kbd>Ctrl −</kbd> / <kbd>Ctrl 0</kbd> escala de la interfaz</li><li><kbd>Esc</kbd> cerrar diálogos</li></ul>`],
};
function showManual(k) {
  k = MANUAL[k] ? k : (MANUAL[st.page] ? st.page : 'home');
  const d = modal('Manual de Dataryn', `<div class="man"><nav>${Object.entries(MANUAL).map(([id, [t]]) => `<button type="button" data-man="${id}" class="${id === k ? 'on' : ''}">${t}</button>`).join('')}</nav><article id="man-body"><h3>${MANUAL[k][0]}</h3>${MANUAL[k][1]}</article></div>`, null, null, true);
  $('.man nav', d).onclick = e => {
    const b = e.target.closest('[data-man]'); if (!b) return;
    d.querySelectorAll('.man nav button').forEach(x => x.classList.toggle('on', x === b));
    const [t, h] = MANUAL[b.dataset.man]; $('#man-body', d).innerHTML = `<h3>${t}</h3>${h}`;
  };
}

/* Excel desde cualquier tabla HTML de la página (listas de administración, etc.) */
function tableToXLSX(tbl, title) {
  const ths = [...tbl.querySelectorAll('thead th')].filter(th => !th.classList.contains('act')), n = ths.length;
  const rows = [...tbl.querySelectorAll('tbody tr')].map(tr => [...tr.children].slice(0, n).map(td => td.getAttribute('title') ?? td.textContent.trim())).filter(r => r.length === n);
  download(`${slug(title)}-${stamp()}.xlsx`, makeXLSX([{ name: title, cols: ths.map(th => th.textContent.trim()), rows }]), { base64: true });
}
async function quickXLSX(t) {
  if (!t?.result?.columns.length) return toast('No hay resultados para descargar');
  if (t.type === 'table') {
    const r = await sql_(`SELECT * FROM ${fq(t.tbl.t)}`, 1_000_000);
    return download(`${slug(t.tbl.t.name)}-${stamp()}.xlsx`, makeXLSX([{ name: t.tbl.t.name, cols: r.columns, rows: r.rows }]), { base64: true });
  }
  const { cols, rows } = viewData(t); download(`${slug(t.title)}-${stamp()}.xlsx`, makeXLSX([{ name: t.title, cols, rows }]), { base64: true });
}

/* Botón de ayuda en cada cabecera de página + botón Excel en las listas de administración */
let helpRaf = 0;
new MutationObserver(() => { if (!helpRaf) helpRaf = requestAnimationFrame(decoratePage); }).observe(document.getElementById('view'), { childList: true, subtree: true });
function decoratePage() {
  helpRaf = 0; const h = document.querySelector('#view .phead h1');
  if (h && !h.querySelector('.help-btn')) h.insertAdjacentHTML('beforeend', '<button type="button" class="help-btn" data-help title="Manual de esta página (F1)">?</button>');
  document.querySelectorAll('#adm .adm-bar').forEach(b => { if (!b.querySelector('[data-xl]') && b.parentElement.querySelector('table')) b.insertAdjacentHTML('beforeend', '<button class="ghost" data-xl title="Descargar esta lista en Excel">Excel</button>'); });
}

document.addEventListener('click', e => {
  if (e.target.closest('[data-help]') || e.target.closest('#tp-help')) return showManual();
  if (e.target.closest('[data-xl]')) { const tbl = e.target.closest('#adm')?.querySelector('table'); if (tbl) tableToXLSX(tbl, (document.querySelector('#adm-tabs .on')?.textContent || 'lista').trim()); return; }
  if (e.target.id === 'b-xlsx') return void quickXLSX(curTab()).catch(x => toast(String(x)));
  const a = e.target.closest('[data-act]')?.dataset.act;
  if (a === 'home-xlsx') return void exportDB('xlsx', st.tables.map(t => t.schema + '.' + t.name));
  if (a === 'hist-xlsx') return void download(`historial-${stamp()}.xlsx`, makeXLSX([
    { name: 'Historial', cols: ['fecha', 'ms', 'sql'], rows: st.hist.map(h => [h.ts ? new Date(h.ts).toLocaleString() : '', h.ms ?? '', h.sql]) },
    { name: 'Guardadas', cols: ['nombre', 'carpeta', 'sql'], rows: st.snips.map(s => [s.name, s.folder || '', s.sql]) }]), { base64: true });
});
document.addEventListener('keydown', e => { if (e.key === 'F1') { e.preventDefault(); showManual(); } });

/* Escala de la interfaz (Ctrl + / Ctrl - / Ctrl 0) */
function setZoom(z) { z = Math.min(150, Math.max(70, z)); save('zoom', z); document.body.style.zoom = z === 100 ? '' : z / 100; toast(`Escala ${z} %`); }
if (load('zoom', 100) !== 100) document.body.style.zoom = load('zoom', 100) / 100;
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(load('zoom', 100) + 10); }
  else if (e.key === '-') { e.preventDefault(); setZoom(load('zoom', 100) - 10); }
  else if (e.key === '0') { e.preventDefault(); setZoom(100); }
});
