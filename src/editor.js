/* Herramientas del editor SQL: formato, explicar, autocompletado, comentarios, guardadas e historial. */
const KW1 = ['SELECT', 'FROM', 'WHERE', 'GROUP', 'ORDER', 'BY', 'HAVING', 'LIMIT', 'OFFSET', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'FULL', 'CROSS', 'ON', 'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL', 'AS', 'DISTINCT', 'UNION', 'ALL', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'ALTER', 'DROP', 'INDEX', 'VIEW', 'RETURNING', 'WITH', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'LIKE', 'ILIKE', 'BETWEEN', 'EXISTS', 'ASC', 'DESC', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'DEFAULT', 'UNIQUE', 'BEGIN', 'COMMIT', 'ROLLBACK', 'EXPLAIN', 'ANALYZE', 'TRUNCATE', 'GRANT', 'REVOKE', 'COALESCE', 'CAST', 'EXTRACT', 'USING', 'LATERAL', 'OVER', 'PARTITION'];
const KW_RE = new RegExp('\\b(' + KW1.join('|') + ')\\b', 'gi');
const CLAUSE_RE = /\s*\b(from|where|group by|order by|having|limit|offset|union all|union|values|set|returning|(?:(?:left|right|inner|full|cross)\s+(?:outer\s+)?)?join)\b/gi;

function formatSQL(sql) {
  const parts = sql.split(/('(?:[^']|'')*'|"(?:[^"]|"")*"|--[^\n]*|\/\*[\s\S]*?\*\/)/);
  const out = parts.map((p, i) => i % 2 ? p : p.replace(/\s+/g, ' ')
    .replace(KW_RE, m => m.toUpperCase())
    .replace(CLAUSE_RE, (_, k) => '\n' + k.toUpperCase())
    .replace(/\s+\b(AND|OR)\b/g, '\n  $1')
    .replace(/;\s*/g, ';\n\n')).join('');
  return out.replace(/^\s+/, '').replace(/\n{3,}/g, '\n\n').trimEnd();
}

function toggleComment(ta) {
  const v = ta.value; let a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1, b = v.indexOf('\n', ta.selectionEnd); if (b < 0) b = v.length;
  const lines = v.slice(a, b).split('\n'), all = lines.every(l => /^\s*--/.test(l) || !l.trim());
  const nl = lines.map(l => all ? l.replace(/^(\s*)-- ?/, '$1') : l.trim() ? '-- ' + l : l).join('\n');
  ta.setSelectionRange(a, b); document.execCommand('insertText', false, nl); ta.setSelectionRange(a, a + nl.length);
}

/* alias → tabla a partir de FROM / JOIN */
function aliasMap(sql) {
  const m = {}, re = /\b(?:from|join|update|into)\s+("?[\w.]+"?)(?:\s+(?:as\s+)?("?\w+"?))?/gi, stop = new Set(KW1.map(k => k.toLowerCase())); let x;
  while ((x = re.exec(sql))) { const t = x[1].replace(/"/g, '').toLowerCase(), a = (x[2] || '').replace(/"/g, '').toLowerCase(); m[t.split('.').pop()] = t; if (a && !stop.has(a)) m[a] = t; }
  return m;
}
/* ---------- autocompletado ---------- */
let acState = null;
async function allColumns() {
  const names = new Set();
  for (const t of st.tables.slice(0, 80)) (await getCols(t)).forEach(c => names.add(c.name));
  return [...names];
}
function wordAt(ta) {
  const pos = ta.selectionStart, m = /[\w$.]*$/.exec(ta.value.slice(0, pos));
  return { start: pos - m[0].length, word: m[0] };
}
let charW = 0;
async function showAC(ta) {
  const { start, word } = wordAt(ta), w = word.toLowerCase();
  const tableNames = st.tables.map(t => t.name);
  let items = [];
  if (w.includes('.')) {                       // tabla.columna
    const tn0 = w.split('.')[0], tn = (aliasMap(ta.value)[tn0] || tn0).split('.').pop(), t = st.tables.find(x => x.name.toLowerCase() === tn);
    if (t) items = (await getCols(t)).map(c => `${word.split('.')[0]}.${c.name}`).filter(x => x.toLowerCase().startsWith(w));
  } else {
    const cols = await allColumns(), used = [...new Set(Object.values(aliasMap(ta.value)))].map(n => st.tables.find(x => x.name.toLowerCase() === n.split('.').pop())).filter(Boolean), uc = (await Promise.all(used.map(getCols))).flat().map(c => c.name);
    items = [...new Set([...uc, ...tableNames, ...cols, ...KW1])].filter(x => x.toLowerCase().startsWith(w) && x.toLowerCase() !== w);
    items.sort((a, b) => (uc.includes(b) - uc.includes(a)) || (tableNames.includes(b) - tableNames.includes(a)) || a.length - b.length);
  }
  items = items.slice(0, 8);
  hideAC(); if (!items.length) return;
  if (!charW) { const c = document.createElement('canvas').getContext('2d'); c.font = `${st.set.fontSize || 13}px ui-monospace, monospace`; charW = c.measureText('M').width; }
  const before = ta.value.slice(0, start).split('\n'), lh = (st.set.fontSize || 13) * 1.6;
  const el = document.createElement('div'); el.id = 'ac';
  el.style.left = Math.min(ta.clientWidth - 160, parseFloat(getComputedStyle(ta).paddingLeft) + before[before.length - 1].length * charW) + 'px';
  el.style.top = Math.min(ta.clientHeight - 20, 14 + before.length * lh - ta.scrollTop) + 'px';
  el.innerHTML = items.map((x, i) => `<div class="${i ? '' : 'on'}" data-v="${esc(x)}">${esc(x)}</div>`).join('');
  ta.parentElement.appendChild(el);
  el.onmousedown = e => { e.preventDefault(); const v = e.target.dataset.v; if (v) pickAC(ta, v); };
  acState = { start, i: 0, items, ta };
}
function hideAC() { $('#ac')?.remove(); acState = null; }
function pickAC(ta, v) {
  const { start } = acState || wordAt(ta);
  ta.setSelectionRange(start, ta.selectionStart); document.execCommand('insertText', false, v); hideAC();
}
function acKey(e, ta) {
  if (!acState) return false;
  const move = d => { acState.i = (acState.i + d + acState.items.length) % acState.items.length; document.querySelectorAll('#ac div').forEach((x, i) => x.classList.toggle('on', i === acState.i)); };
  if (e.key === 'ArrowDown') { e.preventDefault(); move(1); return true; }
  if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); return true; }
  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickAC(ta, acState.items[acState.i]); return true; }
  if (e.key === 'Escape') { hideAC(); return true; }
  return false;
}

/* ---------- historial y consultas guardadas ---------- */
function pushHistory(sql, ms) {
  st.hist = [{ sql, ts: Date.now(), ms }, ...st.hist.filter(h => h.sql !== sql)].slice(0, 200);
  save('hist', st.hist);
}
function saveSnippet(sql) {
  modal('Guardar consulta', `<label>Nombre<input name="name" required value="${esc(sql.split('\n')[0].slice(0, 40))}"></label><label>Carpeta / etiqueta (opcional)<input name="folder" list="folders" placeholder="Reportes, Mantenimiento…"></label><datalist id="folders">${[...new Set(st.snips.map(s => s.folder).filter(Boolean))].map(f => `<option value="${esc(f)}">`).join('')}</datalist>`, 'Guardar', async fd => {
    st.snips = [{ name: fd.get('name'), sql, folder: fd.get('folder').trim() }, ...st.snips.filter(s => s.name !== fd.get('name'))]; save('snips', st.snips); toast('Consulta guardada');
  });
}
function historyDialog(onPick) {
  const row = (title, sub, i, k) => `<div data-k="${k}" data-h="${i}" title="${esc(sub)}"><b>${esc(title)}</b><span class="muted">${esc(sub.replace(/\s+/g, ' ').slice(0, 90))}</span></div>`;
  const d = modal('Historial y guardadas', `<div class="hist">${st.snips.length ? '<h4>Guardadas</h4>' + st.snips.map((s, i) => row(s.name, s.sql, i, 's')).join('') : ''}
    <h4>Recientes</h4>${st.hist.length ? st.hist.slice(0, 40).map((h, i) => row(new Date(h.ts).toLocaleString(), h.sql, i, 'h')).join('') : '<p class="muted">Aún no hay consultas.</p>'}</div>`);
  $('.hist', d).onclick = e => {
    const el = e.target.closest('[data-h]'); if (!el) return;
    onPick((el.dataset.k === 's' ? st.snips : st.hist)[+el.dataset.h].sql); d.close();
  };
}

/* ---------- ejecutar / explicar ---------- */
function editorSQL() {
  const ta = $('#sql');
  return (ta.selectionStart !== ta.selectionEnd ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : ta.value).trim();
}
async function explainQuery(t) {
  const sql = editorSQL().replace(/;\s*$/, ''); if (!sql) return;
  await execQuery(t, (pg() ? 'EXPLAIN ' : 'EXPLAIN QUERY PLAN ') + sql, false);
}
