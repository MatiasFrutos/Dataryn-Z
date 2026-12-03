/* Herramientas adicionales: menú contextual de resultados, copiar como…, registro, estadísticas de columna,
   guardar resultado como tabla/vista, plantillas SQL, pestañas (renombrar/duplicar), latencia, persistencia de consultas. */
const TPL = {
  'SELECT con filtro': 'SELECT *\nFROM tabla\nWHERE columna = \'valor\'\nORDER BY 1\nLIMIT 100;', 'INSERT': 'INSERT INTO tabla (col1, col2)\nVALUES (\'a\', \'b\');',
  'UPDATE': 'UPDATE tabla\nSET col1 = \'nuevo\'\nWHERE id = 1;', 'DELETE': 'DELETE FROM tabla\nWHERE id = 1;',
  'CREATE TABLE': 'CREATE TABLE nueva (\n  id SERIAL PRIMARY KEY,\n  nombre TEXT NOT NULL,\n  creado TIMESTAMP DEFAULT now()\n);', 'CREATE INDEX': 'CREATE INDEX idx_tabla_col ON tabla (col);',
  'CTE (WITH)': 'WITH base AS (\n  SELECT * FROM tabla\n)\nSELECT * FROM base\nLIMIT 100;', 'JOIN': 'SELECT a.*, b.*\nFROM tabla_a a\nJOIN tabla_b b ON b.a_id = a.id\nLIMIT 100;',
  'Conteo por grupo': 'SELECT columna, COUNT(*) AS total\nFROM tabla\nGROUP BY columna\nORDER BY total DESC;', 'Duplicados': 'SELECT columna, COUNT(*)\nFROM tabla\nGROUP BY columna\nHAVING COUNT(*) > 1;',
};
document.addEventListener('change', e => {
  if (e.target.id === 'b-dry') { const t = curTab(); if (t) t.dry = e.target.checked; }
  if (e.target.id === 'b-tpl' && TPL[e.target.value]) { const ta = $('#sql'), t = curTab(); ta.value = t.sql = (ta.value.trim() ? ta.value.trimEnd() + '\n\n' : '') + TPL[e.target.value]; e.target.value = ''; ta.focus(); }
});

/* ---- copiar como… ---- */
function copyAsMenu(t, ev) {
  if (!t.result?.columns.length) return toast('Nada que copiar');
  const { cols, rows } = viewData(t), tn = t.type === 'table' ? fq(t.tbl.t) : 'tabla';
  const cp = (txt, n) => navigator.clipboard?.writeText(txt).then(() => toast(`${n} copiado`), () => toast('No se pudo copiar'));
  const r = ev.target.getBoundingClientRect();
  setTimeout(() => ctxMenu(r.left, r.bottom + 4, [
    { label: 'TSV (para hojas de cálculo)', fn: () => cp(toCSV(cols, rows, '\t').slice(1), 'TSV') }, { label: 'CSV', fn: () => cp(toCSV(cols, rows), 'CSV') },
    { label: 'JSON', fn: () => cp(toJSON(cols, rows), 'JSON') }, { label: 'Markdown', fn: () => cp(toMD(cols, rows), 'Markdown') },
    { label: 'Sentencias INSERT', fn: () => cp(toSQL(tn, cols, rows), 'SQL') }, { label: 'Lista IN (…) de la primera columna', fn: () => cp('(' + [...new Set(rows.map(x => x[0]))].map(v => v === null ? 'NULL' : isNum(v) ? v : lit(v)).join(', ') + ')', 'Lista') },
  ]), 0);
}

/* ---- registro, estadísticas, guardar como ---- */
function recordDialog(t, i) {
  const { cols, rows } = viewData(t), row = rows[i]; if (!row) return;
  modal(`Registro ${i + 1}`, `<div class="rec">${cols.map((c, j) => `<span class="k" title="${esc(c)}">${esc(c)}</span><span class="v ${row[j] === null ? 'null' : ''}">${row[j] === null ? 'NULL' : esc(row[j])}</span><a data-cp="${j}">copiar</a>`).join('')}</div>`, null, null, true);
  $('#dlg .rec').onclick = e => { const j = e.target.dataset.cp; if (j !== undefined) navigator.clipboard?.writeText(row[+j] ?? '').then(() => toast('Copiado')); };
}
function columnStats(t, j) {
  const { cols, rows } = viewData(t), vals = rows.map(r => r[j]), nn = vals.filter(v => v !== null), num = nn.length && nn.every(isNum), nums = num ? nn.map(Number) : [];
  const freq = new Map(); nn.forEach(v => freq.set(String(v), (freq.get(String(v)) || 0) + 1)); const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const sorted = nn.map(String).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), f = n => (+n.toFixed(4)).toLocaleString();
  const cell = (b, s) => `<div><b>${esc(b)}</b><span>${s}</span></div>`;
  modal(`Estadísticas · ${esc(cols[j])}`, `<div class="cs">${cell(vals.length, 'filas')}${cell(vals.length - nn.length, 'nulos')}${cell(freq.size, 'distintos')}${cell(esc((sorted[0] ?? '—').toString().slice(0, 14)), 'mínimo')}${cell(esc((sorted.at(-1) ?? '—').toString().slice(0, 14)), 'máximo')}${num ? cell(f(nums.reduce((a, b) => a + b, 0)), 'suma') + cell(f(nums.reduce((a, b) => a + b, 0) / nums.length), 'media') : ''}</div>
    <p class="muted">Calculado sobre las ${vals.length} filas cargadas.</p>${barsH(top.map(([l, v]) => ({ l, v })))}`, null, null, true);
}
function saveAsDialog(t) {
  const sql = t.type === 'query' ? (editorSQL() || t.sql).trim().replace(/;+\s*$/, '') : ''; if (!sql) return toast('Escribe y ejecuta una consulta SELECT primero');
  ask('Guardar resultado como…', [{ name: 'k', label: 'Tipo', type: 'select', options: ['Tabla', 'Vista'], value: 'Tabla' }, { name: 'n', label: 'Nombre', required: true }], 'Crear', async o => {
    await sql_(`CREATE ${o.k === 'Vista' ? 'VIEW' : 'TABLE'} ${q(o.n)} AS ${sql}`); toast(`${o.k} «${o.n}» creada`); loadTables();
  });
}

/* ---- menú contextual de la rejilla ---- */
document.addEventListener('contextmenu', async e => {
  const res = e.target.closest('#res'); if (!res) return; const t = curTab(); if (!t?.result?.columns.length) return;
  const { cols, rows } = viewData(t), tb = t.type === 'table';
  const h = e.target.closest('.h[data-c]'), cell = e.target.closest('.c[data-c]'), row = e.target.closest('.r');
  if (!h && !(row && cell)) return; e.preventDefault();
  const j = +(h || cell).dataset.c, i = row ? +row.dataset.i : -1, v = i >= 0 ? rows[i][j] : null, cp = (x, n) => navigator.clipboard?.writeText(String(x ?? '')).then(() => toast(n + ' copiado'), () => toast('No se pudo copiar'));
  const items = [];
  if (h) items.push({ label: 'Ordenar ascendente', fn: () => { if (tb) { t.tbl.sort = { col: cols[j], dir: 'ASC' }; t.tbl.page = 0; loadTable(t); } else { t.sort = { i: j, dir: 'asc' }; showResult(t); } } },
    { label: 'Ordenar descendente', fn: () => { if (tb) { t.tbl.sort = { col: cols[j], dir: 'DESC' }; t.tbl.page = 0; loadTable(t); } else { t.sort = { i: j, dir: 'desc' }; showResult(t); } } }, '-',
    { label: 'Estadísticas de la columna', fn: () => columnStats(t, j) }, { label: 'Copiar nombre', fn: () => cp(cols[j], 'Nombre') }, { label: 'Copiar toda la columna', fn: () => cp(rows.map(r => r[j] ?? '').join('\n'), 'Columna') });
  else {
    items.push({ label: 'Ver registro', fn: () => recordDialog(t, i) }, '-', { label: 'Copiar celda', fn: () => cp(v, 'Valor') },
      { label: 'Copiar fila (JSON)', fn: () => cp(JSON.stringify(Object.fromEntries(cols.map((c, k) => [c, rows[i][k]])), null, 2), 'JSON') },
      { label: 'Copiar fila (INSERT)', fn: () => cp(toSQL(tb ? fq(t.tbl.t) : 'tabla', cols, [rows[i]]), 'SQL') }, '-',
      { label: v === null ? 'Filtrar: es nulo' : 'Filtrar por este valor', fn: () => { if (tb) { Object.assign(t.tbl, { col: cols[j], op: v === null ? 'null' : 'eq', q: v ?? '', page: 0 }); loadTable(t); renderData(t); } else { t.f = String(v ?? ''); $('#f').value = t.f; showResult(t); } } },
      { label: 'Estadísticas de la columna', fn: () => columnStats(t, j) });
    if (tb && canEdit(t)) items.push('-', { label: 'Editar celda', fn: () => editCell(t, i, j, res.querySelector(`.r[data-i="${i}"] .c[data-c="${j}"]`)) },
      { label: 'Eliminar fila', danger: 1, fn: () => { t.sel = new Set([i]); deleteSelected(t); } });
  }
  if (!h && row) { const rel = await relatedItems(t, i, j).catch(() => []); if (rel.length) items.push('-', ...rel); if (looksJSON(v)) items.push({ label: 'Ver como JSON', fn: () => jsonDialog(v) }); }
  ctxMenu(e.clientX, e.clientY, items);
});
document.addEventListener('click', e => {
  if (e.target.id === 'b-saveas') saveAsDialog(curTab());
});

/* ---- pestañas: menú contextual / renombrar ---- */
$('#tabs').addEventListener('contextmenu', e => {
  const el = e.target.closest('.tab'); if (!el) return; e.preventDefault(); const t = st.tabs.find(x => x.id === +el.dataset.id);
  ctxMenu(e.clientX, e.clientY, [
    { label: 'Renombrar', fn: () => renameTab(t) }, ...(t.type === 'query' ? [{ label: 'Duplicar', fn: () => newTab('query', { title: t.title + ' (copia)', sql: t.sql }) }] : []),
    '-', { label: 'Cerrar', fn: () => closeTab(t.id) }, { label: 'Cerrar las demás', fn: () => { st.tabs = st.tabs.filter(x => x.id === t.id); st.cur = t.id; render(); } }, { label: 'Cerrar todas', danger: 1, fn: () => { st.tabs = []; st.cur = null; render(); } }]);
});
$('#tabs').addEventListener('dblclick', e => { const el = e.target.closest('.tab'); if (el) renameTab(st.tabs.find(x => x.id === +el.dataset.id)); });
function renameTab(t) { if (!t) return; ask('Renombrar pestaña', [{ name: 'n', label: 'Nombre', value: t.title, required: true }], 'Guardar', o => { t.title = o.n; render(); }); }

/* ---- latencia y persistencia ---- */
setInterval(async () => {
  if (!st.active || document.hidden) return;
  const t0 = performance.now();
  try { await invoke('query', { id: st.active.id, sql: 'SELECT 1', limit: 1 }); st.lat = Math.round(performance.now() - t0); } catch { st.lat = null; }
  const el = $('#ctx-info .lat'); if (el && st.lat != null) el.textContent = st.lat + ' ms'; else renderCtx();
}, 20000);
setInterval(() => { if (!st.restored) return; const q = st.tabs.filter(t => t.type === 'query' && t.sql?.trim()).map(({ title, sql }) => ({ title, sql })); if (q.length || load('tabs', []).length) save('tabs', q); }, 3000);
