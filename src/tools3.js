/* Consultas: plan visual, menú «Más», auto-actualizar, buscar/reemplazar, scripts de tabla, nueva base de datos. */

/* ---------- nueva base de datos (guía) ---------- */
function newDatabase() {
  if (!st.active) { toast('Primero registra y conecta un servidor'); return connModal(); }
  if (!pg()) return toast('SQLite: cada archivo es una base de datos. Registra un servidor SQLite con una ruta nueva.');
  createDatabase(async () => {});
}
$('#new-db').onclick = newDatabase;

/* ---------- scripts de tabla ---------- */
async function tableScript(t, kind) {
  const cs = await getCols(t), n = fq(t), names = cs.map(c => q(c.name)), pk = cs.filter(c => c.pk).map(c => `${q(c.name)} = ?`).join(' AND ') || 'condición';
  const sql = {
    select: `SELECT ${names.join(', ')}\nFROM ${n}\nLIMIT 100;`,
    insert: `INSERT INTO ${n} (${names.join(', ')})\nVALUES (${cs.map(c => `/* ${c.name} */`).join(', ')});`,
    update: `UPDATE ${n}\nSET ${cs.filter(c => !c.pk).map(c => `${q(c.name)} = ?`).join(',\n    ') || '/* columnas */'}\nWHERE ${pk};`,
    delete: `DELETE FROM ${n}\nWHERE ${pk};`,
    count: `SELECT COUNT(*) AS total FROM ${n};`,
    deps: `SELECT DISTINCT d.classid::regclass::text AS tipo, COALESCE(v.relname, c.conname) AS dependiente, v.relkind
FROM pg_depend d
LEFT JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
LEFT JOIN pg_class v ON v.oid = r.ev_class
LEFT JOIN pg_constraint c ON c.oid = d.objid AND d.classid = 'pg_constraint'::regclass
WHERE d.refobjid = ${lit(`${q(t.schema)}.${q(t.name)}`)}::regclass AND d.deptype IN ('n','a') AND COALESCE(v.relname, c.conname) IS NOT NULL AND v.oid IS DISTINCT FROM d.refobjid;`,
  };
  if (kind === 'ddl') return newTab('query', { title: 'DDL ' + t.name, sql: await tableDDL(t) });
  const tab = newTab('query', { title: { count: 'Conteo', deps: 'Dependencias' }[kind] || kind.toUpperCase() + ' ' + t.name, sql: sql[kind] });
  if (kind === 'count' || kind === 'deps') execQuery(tab, tab.sql, false).then(() => st.cur === tab.id && st.page === 'work' && renderData(tab));
}

/* ---------- plan visual ---------- */
const nodeTitle = p => `${p['Node Type']}${p['Relation Name'] ? ' · ' + p['Relation Name'] : ''}${p['Index Name'] ? ' · ' + p['Index Name'] : ''}`;
function planNode(p, total, depth = 0) {
  const loops = p['Actual Loops'] || 1, incl = (p['Actual Total Time'] || 0) * loops, kids = p.Plans || [], kt = kids.reduce((a, k) => a + (k['Actual Total Time'] || 0) * (k['Actual Loops'] || 1), 0), ex = Math.max(0, incl - kt), pct = total ? ex / total * 100 : 0;
  const est = p['Plan Rows'] || 0, act = p['Actual Rows'] ?? 0, bad = est && act ? Math.max(est / Math.max(act, 1), act / est) > 10 : false;
  const warn = p['Node Type'] === 'Seq Scan' && act > 10000;
  const info = [p['Filter'] && `Filtro: ${p.Filter}`, p['Index Cond'] && `Cond. índice: ${p['Index Cond']}`, p['Hash Cond'] && `Hash: ${p['Hash Cond']}`, p['Join Type'] && `Join: ${p['Join Type']}`, p['Sort Key'] && `Orden: ${p['Sort Key'].join(', ')}`, p['Rows Removed by Filter'] && `Filas descartadas: ${p['Rows Removed by Filter']}`, p['Shared Hit Blocks'] != null && `Bloques: ${p['Shared Hit Blocks']} en caché / ${p['Shared Read Blocks'] || 0} de disco`].filter(Boolean);
  return `<div class="pn ${pct > 30 ? 'hot' : pct > 10 ? 'warm' : ''}" style="margin-left:${depth ? 18 : 0}px"><div class="pt"><b>${esc(nodeTitle(p))}</b><span class="muted">${ex.toFixed(2)} ms propio · ${pct.toFixed(0)} %</span></div>
    <div class="pb"><i style="width:${Math.min(100, pct)}%"></i></div><div class="pm muted">filas ${act.toLocaleString()} (est. ${est.toLocaleString()})${loops > 1 ? ` × ${loops}` : ''} · coste ${(+p['Total Cost']).toFixed(1)}${bad ? ' <span class="pw">⚠ estimación errónea: ejecuta ANALYZE</span>' : ''}${warn ? ' <span class="pw">⚠ lectura secuencial grande: ¿falta un índice?</span>' : ''}</div>
    ${info.length ? `<div class="pi2 muted">${info.map(esc).join('<br>')}</div>` : ''}</div>${kids.map(k => planNode(k, total, depth + 1)).join('')}`;
}
async function planVisual(t) {
  const sql = (editorSQL() || '').replace(/;\s*$/, ''); if (!sql) return toast('Escribe una consulta primero');
  if (!pg()) return execQuery(t, 'EXPLAIN QUERY PLAN ' + sql, false);
  const res = $('#res'); res.innerHTML = '<p class="note">Analizando (se ejecuta dentro de una transacción que se revierte)…</p>';
  try {
    await sql_('BEGIN'); let r; try { r = await sql_(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, 10); } finally { await sql_('ROLLBACK').catch(() => {}); }
    const j = JSON.parse(r.rows[0][0])[0], total = j['Execution Time'] ?? j.Plan['Actual Total Time'];
    t.result = null; t.err = null;
    res.innerHTML = `<div class="plan"><div class="plsum"><b>Plan de ejecución</b><span class="muted">Planificación ${(+j['Planning Time']).toFixed(2)} ms · Ejecución ${(+j['Execution Time']).toFixed(2)} ms</span><span class="sp"></span><button class="ghost sm" id="pl-copy">Copiar JSON</button></div>${planNode(j.Plan, total)}</div>`;
    $('#pl-copy').onclick = () => navigator.clipboard?.writeText(JSON.stringify(j, null, 2)).then(() => toast('Copiado'));
    $('#stat').textContent = `${(+j['Execution Time']).toFixed(1)} ms`;
  } catch (e) { res.innerHTML = `<div class="error">${esc(e)}</div>`; }
}
document.addEventListener('click', e => { if (e.target.id === 'b-plan') planVisual(curTab()); if (e.target.id === 'b-more') moreMenu(curTab(), e); });

/* ---------- menú «Más» del editor ---------- */
const KW = 'select from where and or not in is null like ilike between join left right inner outer full cross on group by order having limit offset union all distinct as insert into values update set delete create table index view drop alter add column primary key foreign references default constraint unique case when then else end with returning exists asc desc using over partition'.split(' ');
const upKeywords = sql => sql.split(/('(?:[^']|'')*'|"[^"]*"|--[^\n]*)/).map((p, i) => i % 2 ? p : p.replace(new RegExp(`\\b(${KW.join('|')})\\b`, 'gi'), m => m.toUpperCase())).join('');
const oneLine = sql => sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const stmtAtCaret = ta => { const v = ta.value, pos = ta.selectionStart; let s = 0, inq = null; for (let i = 0; i < v.length; i++) { const c = v[i]; if (inq) { if (c === inq) inq = null; } else if (c === "'" || c === '"') inq = c; else if (c === ';') { if (pos <= i) return v.slice(s, i); s = i + 1; } } return v.slice(s); };
function moreMenu(t, ev) {
  const ta = $('#sql'), r = ev.target.getBoundingClientRect(), set = v => { ta.value = t.sql = v; ta.focus(); };
  const cp = (x, n) => navigator.clipboard?.writeText(x).then(() => toast(n + ' copiado'), () => toast('No se pudo copiar')), cur = () => editorSQL() || ta.value.trim();
  const code = lang => { const s = cur(); if (!s) return toast('Escribe una consulta primero'); cp({ js: 'const sql = `\n' + s + '\n`;', py: 'sql = """\n' + s + '\n"""', rs: 'let sql = r#"\n' + s + '\n"#;', php: '$sql = <<<SQL\n' + s + '\nSQL;', sh: `psql -c "${s.replace(/"/g, '\\"').replace(/\n/g, ' ')}"`, line: oneLine(s) }[lang], 'Código'); };
  const items = [
    { label: 'Ejecutar sentencia actual (Ctrl+Shift+Enter)', fn: () => execQuery(t, stmtAtCaret(ta).trim(), true) },
    { label: 'Contar filas del resultado', fn: async () => { const s = cur().replace(/;\s*$/, ''); if (!s) return; try { toast(`${(await sql_(`SELECT COUNT(*) FROM (${s}) AS q`)).rows[0][0]} filas`); } catch (x) { toast(String(x)); } } },
    { label: 'Constructor visual de consultas…', fn: () => queryBuilder() },
    { label: 'Comparar esquemas entre bases…', fn: () => compareSchemas() },
    '-', { label: 'Buscar y reemplazar…', fn: () => findReplace(t) }, { label: 'Palabras clave en MAYÚSCULAS', fn: () => set(upKeywords(ta.value)) }, { label: 'Minificar (una línea)', fn: () => set(oneLine(ta.value)) }, { label: 'Limpiar editor', fn: () => set('') },
    '-', { label: 'Abrir archivo .sql…', fn: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.sql,.txt'; i.onchange = async () => { const f = i.files[0]; if (f) { set(await f.text()); toast(f.name + ' cargado'); } }; i.click(); } },
    { label: 'Descargar como .sql', fn: () => ta.value.trim() ? download(`consulta-${stamp()}.sql`, ta.value) : toast('No hay nada que descargar') }, { label: 'Duplicar pestaña', fn: () => newTab('query', { title: t.title + ' (copia)', sql: ta.value }) },
    '-', { label: 'Copiar como JavaScript', fn: () => code('js') }, { label: 'Copiar como Python', fn: () => code('py') }, { label: 'Copiar como Rust', fn: () => code('rs') }, { label: 'Copiar como PHP', fn: () => code('php') }, { label: 'Copiar como comando psql', fn: () => code('sh') },
    '-', ...[[5, '5 s'], [10, '10 s'], [30, '30 s'], [60, '1 min']].map(([s, l]) => ({ label: `${t.autoMs === s * 1000 ? '✓ ' : ''}Auto-actualizar cada ${l}`, fn: () => autoRefresh(t, s * 1000) })), ...(t.autoMs ? [{ label: 'Detener auto-actualización', fn: () => autoRefresh(t, 0) }] : []),
  ];
  setTimeout(() => ctxMenu(Math.min(r.left, innerWidth - 300), r.bottom + 4, items), 0);
}
function autoRefresh(t, ms) {
  clearInterval(t._tm); t.autoMs = ms; if (!ms) return toast('Auto-actualización detenida');
  t._tm = setInterval(() => { if (!st.tabs.includes(t)) return clearInterval(t._tm); if (st.page === 'work' && st.cur === t.id && !document.hidden && t.sql.trim()) execQuery(t, t.sql, false); }, ms);
  toast(`Se ejecutará cada ${ms / 1000} s mientras esta pestaña esté visible`); execQuery(t, t.sql, false);
}
function findReplace(t) {
  const ta = $('#sql');
  const d = ask('Buscar y reemplazar', [{ name: 'f', label: 'Buscar', required: true }, { name: 'r', label: 'Reemplazar por' }, { name: 'c', label: 'Distinguir mayúsculas', type: 'checkbox', value: false }], 'Reemplazar todo', async o => {
    const re = new RegExp(o.f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), o.c ? 'g' : 'gi'), n = (ta.value.match(re) || []).length;
    ta.value = t.sql = ta.value.replace(re, () => o.r); toast(`${n} reemplazo${n === 1 ? '' : 's'}`);
  }); return d;
}
document.addEventListener('keydown', e => {
  if (e.target.id !== 'sql') return; const t = curTab();
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') { e.preventDefault(); execQuery(t, stmtAtCaret(e.target).trim(), true); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && !e.shiftKey) { e.preventDefault(); findReplace(t); }
});
