/* Migraciones versionadas, comparación de esquemas, memoria del agente y botones de IA sobre el plan. */

const memKey = () => 'mem:' + (st.active?.name || '');
const getMem = () => load(memKey(), []);

/* ---------- migraciones ---------- */
const migKey = () => 'migs:' + st.active.name + ':' + st.active.db;
ADM2.migrations = async host => {
  const MT = '_dataryn_migrations';
  await sql_(`CREATE TABLE IF NOT EXISTS ${MT} (name TEXT PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)`, 1, { ok: true }).catch(() => {});
  const list = load(migKey(), []), done = new Map((await sql_(`SELECT name, applied_at FROM ${MT}`, 100000).catch(() => ({ rows: [] }))).rows.map(r => [r[0], r[1]]));
  host.innerHTML = `<div class="adm-bar"><button class="primary" id="mg-new">Nueva migración</button><button id="mg-run" ${list.some(m => !done.has(m.name)) ? '' : 'disabled'}>Aplicar pendientes</button><span class="sp"></span><span class="muted">${list.length} migraciones · ${[...done.keys()].length} aplicadas · tabla <code>${MT}</code></span></div>
  <div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Nombre</th><th>Estado</th><th>Aplicada</th><th></th></tr></thead><tbody>${list.map((m, i) => `<tr><td>${i + 1}</td><td>${esc(m.name)}</td><td>${done.has(m.name) ? '<span class="ok">aplicada</span>' : '<span class="warn">pendiente</span>'}</td><td>${esc(done.get(m.name) || '')}</td><td class="acts"><button class="ghost sm" data-v="${i}">Ver</button>${done.has(m.name) ? (m.down ? `<button class="ghost sm" data-rv="${i}">Revertir</button>` : '') : `<button class="ghost sm" data-ap="${i}">Aplicar</button><button class="ghost sm danger" data-rm="${i}">Quitar</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin migraciones. Crea la primera con «Nueva migración».</td></tr>'}</tbody></table></div>`;
  const apply = async m => { await sql_('BEGIN', 1, { ok: true }); try { for (const part of splitSQL(m.up)) await sql_(part, 1000, { ok: true }); await sql_(`INSERT INTO ${MT}(name) VALUES (${lit(m.name)})`, 1, { ok: true }); await sql_('COMMIT', 1, { ok: true }); } catch (e) { await sql_('ROLLBACK').catch(() => {}); throw `${m.name}: ${e}`; } };
  const R = () => ADM2.migrations(host);
  $('#mg-new').onclick = () => ask('Nueva migración', [{ name: 'name', label: 'Nombre (se aplican en orden)', value: new Date().toISOString().slice(0, 10).replace(/-/g, '') + '_', required: true }, { name: 'up', label: 'SQL para aplicar (up)', type: 'textarea', rows: 8, required: true }, { name: 'down', label: 'SQL para revertir (down, opcional)', type: 'textarea', rows: 4 }], 'Guardar', o => { if (list.some(m => m.name === o.name)) throw 'Ya existe una migración con ese nombre'; list.push({ name: o.name.trim(), up: o.up, down: o.down }); save(migKey(), list); R(); });
  $('#mg-run').onclick = async () => { try { for (const m of list) if (!done.has(m.name)) await apply(m); toast('Migraciones aplicadas'); loadTables(); } catch (e) { toast(String(e)); } R(); };
  host.onclick = async e => {
    const b = e.target.closest('button[data-ap],button[data-rv],button[data-rm],button[data-v]'); if (!b) return; const d = b.dataset, m = list[+(d.ap ?? d.rv ?? d.rm ?? d.v)];
    if (d.v !== undefined) return modal(esc(m.name), `<p class="muted">UP</p><pre class="ddl">${esc(m.up)}</pre>${m.down ? `<p class="muted">DOWN</p><pre class="ddl">${esc(m.down)}</pre>` : ''}`, null, null, true);
    if (d.rm !== undefined) { list.splice(+d.rm, 1); save(migKey(), list); return R(); }
    try {
      if (d.ap !== undefined) await apply(m);
      else { await sql_('BEGIN', 1, { ok: true }); try { for (const part of splitSQL(m.down)) await sql_(part, 1000, { ok: true }); await sql_(`DELETE FROM ${MT} WHERE name=${lit(m.name)}`, 1, { ok: true }); await sql_('COMMIT', 1, { ok: true }); } catch (x) { await sql_('ROLLBACK').catch(() => {}); throw x; } }
      toast('Hecho'); loadTables();
    } catch (x) { toast(String(x)); } R();
  };
};
/** Divide un script en sentencias respetando comillas, $$ y comentarios. */
function splitSQL(s) {
  const out = []; let cur = '', i = 0, q = null;
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (q) { cur += c; if (q === '$$' ? s.startsWith('$$', i) : c === q) { if (q === '$$') { cur += '$'; i++; } if (!(q !== '$$' && n === q)) q = null; else { cur += n; i++; } } i++; continue; }
    if (c === '-' && n === '-') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; i++; continue; }
    if (c === '$' && n === '$') { q = '$$'; cur += '$$'; i += 2; continue; }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue; }
    cur += c; i++;
  }
  if (cur.trim()) out.push(cur.trim()); return out;
}

/* ---------- comparación de esquemas ---------- */
async function schemaOf(id) {
  const Q = async sql => { const r = await invoke('query', { id, sql, limit: 100000 }); return r.rows; };
  const sch = {};
  if (pg()) {
    (await Q(`SELECT table_schema, table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_schema, table_name, ordinal_position`)).forEach(r => { ((sch[r[0] + '.' + r[1]] ||= { cols: {}, idx: {} }).cols[r[2]] = { type: r[3], nn: r[4] === 'NO', def: r[5] }); });
    (await Q(`SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes WHERE schemaname NOT IN ('pg_catalog','information_schema')`)).forEach(r => { const t = sch[r[0] + '.' + r[1]]; if (t) t.idx[r[2]] = r[3]; });
  } else {
    for (const [n] of await Q(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`)) {
      const t = sch['main.' + n] = { cols: {}, idx: {} }; (await Q(`SELECT name, type, "notnull", dflt_value FROM pragma_table_info(${lit(n)})`)).forEach(r => t.cols[r[0]] = { type: r[1], nn: !!+r[2], def: r[3] });
      (await Q(`SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name=${lit(n)} AND sql IS NOT NULL`)).forEach(r => t.idx[r[0]] = r[1]);
    }
  }
  return sch;
}
/** Genera el script que lleva `dst` hasta `src` y la lista de diferencias. */
function diffSchemas(src, dst) {
  const diffs = [], sql = [], qn = k => k.startsWith('main.') ? q(k.slice(5)) : k.split('.').map(q).join('.');
  const ser = c => pg() && /^nextval\(/.test(c.def || '') ? ({ integer: 'SERIAL', bigint: 'BIGSERIAL', smallint: 'SMALLSERIAL' })[c.type] : null;
  const colDef = (n, c) => ser(c) ? `${q(n)} ${ser(c)}` : `${q(n)} ${c.type}${c.nn ? ' NOT NULL' : ''}${c.def ? ' DEFAULT ' + c.def : ''}`;
  const idxSQL = (k, n, d) => /_pkey$/.test(n) && pg() ? `ALTER TABLE ${qn(k)} ADD PRIMARY KEY (${(d.match(/\(([^)]*)\)\s*$/) || [, ''])[1]});` : d + ';';
  for (const k of Object.keys(src)) {
    if (!dst[k]) { diffs.push(['+', 'Tabla', k, 'falta en destino']); sql.push(`CREATE TABLE ${qn(k)} (\n  ${Object.entries(src[k].cols).map(([n, c]) => colDef(n, c)).join(',\n  ')}\n);`); Object.entries(src[k].idx).forEach(([n, d]) => sql.push(idxSQL(k, n, d))); continue; }
    for (const [n, c] of Object.entries(src[k].cols)) {
      const d = dst[k].cols[n];
      if (!d) { diffs.push(['+', 'Columna', k + '.' + n, c.type]); sql.push(`ALTER TABLE ${qn(k)} ADD COLUMN ${colDef(n, c)};`); }
      else if (d.type !== c.type) { diffs.push(['~', 'Tipo', k + '.' + n, `${d.type} → ${c.type}`]); sql.push(pg() ? `ALTER TABLE ${qn(k)} ALTER COLUMN ${q(n)} TYPE ${c.type} USING ${q(n)}::${c.type};` : `-- SQLite no permite cambiar el tipo de ${k}.${n} (${d.type} → ${c.type})`); }
      else if (d.nn !== c.nn && pg()) { diffs.push(['~', 'NOT NULL', k + '.' + n, `${d.nn} → ${c.nn}`]); sql.push(`ALTER TABLE ${qn(k)} ALTER COLUMN ${q(n)} ${c.nn ? 'SET' : 'DROP'} NOT NULL;`); }
    }
    for (const n of Object.keys(dst[k].cols)) if (!src[k].cols[n]) { diffs.push(['-', 'Columna', k + '.' + n, 'sobra en destino']); sql.push(`-- ALTER TABLE ${qn(k)} DROP COLUMN ${q(n)};  -- destructivo, revisar`); }
    for (const [n, d] of Object.entries(src[k].idx)) if (!dst[k].idx[n]) { diffs.push(['+', 'Índice', n, k]); sql.push(idxSQL(k, n, d)); }
    for (const n of Object.keys(dst[k].idx)) if (!src[k].idx[n]) { diffs.push(['-', 'Índice', n, k]); sql.push(`-- DROP INDEX ${pg() ? k.split('.')[0] + '.' : ''}${q(n)};`); }
  }
  for (const k of Object.keys(dst)) if (!src[k]) { diffs.push(['-', 'Tabla', k, 'sobra en destino']); sql.push(`-- DROP TABLE ${qn(k)};  -- destructivo, revisar`); }
  return { diffs, sql: sql.join('\n') };
}
async function compareSchemas() {
  if (!st.active) return toast('Conecta primero a un servidor');
  let opts = [];
  if (pg()) opts = (await sql_('SELECT datname FROM pg_database WHERE NOT datistemplate ORDER BY 1', 1000)).rows.map(r => r[0]).filter(x => x !== st.active.db);
  const fields = pg() ? [{ name: 'db', label: `Comparar «${st.active.db}» (origen) con la base (destino)`, type: 'select', options: opts.length ? opts : ['—'] }] : [{ name: 'db', label: 'Ruta del archivo SQLite destino', required: true }];
  ask('Comparar esquemas', fields, 'Comparar', async o => {
    const cfg = { ...st.active.cfg, ...(pg() ? { database: o.db } : { path: o.db }) }, id = await invoke('connect', { cfg });
    let dst; try { dst = await schemaOf(id); } finally { invoke('disconnect', { id }).catch(() => {}); }
    const src = await schemaOf(st.active.id), r = diffSchemas(src, dst);
    setTimeout(() => modal(`Diferencias · ${esc(st.active.db)} → ${esc(o.db)}`, r.diffs.length ? `<table class="tbl"><thead><tr><th></th><th>Tipo</th><th>Objeto</th><th>Detalle</th></tr></thead><tbody>${r.diffs.map(d => `<tr><td><b>${d[0]}</b></td><td>${d[1]}</td><td>${esc(d[2])}</td><td>${esc(d[3])}</td></tr>`).join('')}</tbody></table><h4 class="mini-h">Script para igualar el destino al origen</h4><pre class="ddl" id="cmp-sql">${esc(r.sql)}</pre><div class="row"><button type="button" id="cmp-open">Abrir script en el editor</button><button type="button" id="cmp-mig">Guardar como migración</button></div>` : '<p class="note">Los esquemas son idénticos.</p>', null, null, true), 0);
    st.cmp = r;
  });
}
document.addEventListener('click', e => {
  if (e.target.id === 'cmp-open') { $('#dlg').close(); newTab('query', { title: 'Comparación', sql: st.cmp.sql }); }
  if (e.target.id === 'cmp-mig') { const l = load(migKey(), []); l.push({ name: new Date().toISOString().slice(0, 10).replace(/-/g, '') + '_sync', up: st.cmp.sql, down: '' }); save(migKey(), l); $('#dlg').close(); toast('Migración guardada: Servidor → Migraciones'); }
});

/* ---------- memoria del agente ---------- */
TOOLS.push(['remember', '{"note":"texto"}', 'Guarda una nota duradera sobre esta base (convenciones, significado de tablas, preferencias del usuario). Se te mostrará en futuras conversaciones.']);
TOOL_IMPL.remember = async ({ note }) => { note = String(note || '').trim().slice(0, 400); if (!note) throw 'Nota vacía'; const m = getMem(); if (!m.includes(note)) m.push(note); save(memKey(), m.slice(-30)); return 'Guardado. Notas: ' + m.length; };
const _sysPrompt = systemPrompt;
systemPrompt = async function () { let s = await _sysPrompt(); const m = st.active ? getMem() : []; if (m.length) s += '\n\nNotas guardadas sobre esta base (memoria):\n' + m.map(x => '- ' + x).join('\n'); return s; };

/* ---------- IA sobre el plan ---------- */
function askAI(text) { const a = $('#ai'); if (a.hidden) $('#toggle-ai').click(); send(text); }
const _planVisual = planVisual;
planVisual = async function (t) {
  await _planVisual(t);
  const bar = $('.plsum'); if (!bar || $('#pl-ai')) return;
  bar.insertAdjacentHTML('beforeend', '<button class="ghost sm" id="pl-ai">Explicar con IA</button><button class="ghost sm" id="pl-idx">Sugerir índices</button>');
  const sql = (editorSQL() || '').trim();
  $('#pl-ai').onclick = () => askAI(`Explica este plan de ejecución en lenguaje claro y dime dónde está el cuello de botella. Usa la herramienta explain si necesitas datos.\n\nConsulta:\n${sql}`);
  $('#pl-idx').onclick = () => askAI(`Analiza esta consulta con la herramienta explain, revisa los índices existentes con describe_table y sugiere los índices (CREATE INDEX) que la acelerarían, justificando cada uno. No los ejecutes sin preguntarme.\n\nConsulta:\n${sql}`);
};
