/* Páginas: Inicio, Importar/Exportar, Ajustes, Historial y Esquema (ER). Depende de app.js en tiempo de ejecución. */

const pageHead = (title, sub = '', right = '') => `<div class="phead"><div><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>${right}</div>`;
const needConn = title => `<div class="page">${pageHead(title)}<div class="card empty-card"><p>Conecta un servidor para usar esta sección.</p><button class="primary" data-act="add-conn">Nuevo servidor</button></div></div>`;


const PAL = ['#c96442', '#5b8fc7', '#7a9a6a', '#a07cc0', '#c9a24a', '#4aa3a0', '#c06a8a', '#8a8f98'];
function barsH(items, fmt = v => v.toLocaleString()) {
  const max = Math.max(1, ...items.map(i => i.v)); if (!items.length) return '<p class="muted">Sin datos.</p>';
  return `<div class="hbars">${items.map((i, k) => `<div class="hb" ${i.attr || ''}><span class="hl" title="${esc(i.l)}">${esc(i.l)}</span><div class="ht"><i style="width:${Math.max(1.5, i.v / max * 100)}%;background:${PAL[k % PAL.length]}"></i></div><span class="hv">${fmt(i.v)}</span></div>`).join('')}</div>`;
}
function donut(items, centre = '') {
  const tot = items.reduce((a, i) => a + i.v, 0); if (!tot) return '<p class="muted">Sin datos.</p>';
  let acc = 0; const R = 42, C = 2 * Math.PI * R;
  const arcs = items.map((i, k) => { const len = i.v / tot * C, a = `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${PAL[k % PAL.length]}" stroke-width="16" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-acc}" transform="rotate(-90 60 60)"><title>${esc(i.l)}: ${i.v.toLocaleString()} (${(i.v / tot * 100).toFixed(1)} %)</title></circle>`; acc += len; return a; }).join('');
  return `<div class="donut"><svg viewBox="0 0 120 120" width="130" height="130">${arcs}<text x="60" y="64" text-anchor="middle" class="dc">${esc(centre)}</text></svg><div class="dl">${items.map((i, k) => `<div><i style="background:${PAL[k % PAL.length]}"></i><span>${esc(i.l)}</span><b>${(i.v / tot * 100).toFixed(0)}%</b></div>`).join('')}</div></div>`;
}
function spark(vals, labels = []) {
  const max = Math.max(1, ...vals), w = 100 / vals.length;
  return `<svg class="spark" viewBox="0 0 100 34" preserveAspectRatio="none">${vals.map((v, i) => `<rect x="${i * w + .6}" y="${34 - v / max * 32}" width="${w - 1.2}" height="${Math.max(.8, v / max * 32)}" rx=".8"><title>${esc(labels[i] || '')}: ${v}</title></rect>`).join('')}</svg>`;
}

/* ---------- Inicio ---------- */
async function renderHome() {
  const v = $('#view');
  if (!st.active) {
    v.innerHTML = `<div class="page"><div class="hero"><img src="logo.svg" width="64" height="64" alt=""><h1>Dataryn</h1><p>Administra PostgreSQL y SQLite de forma rápida y sencilla.</p></div>
      <div class="grid2"><div class="card"><h3>Servidores</h3>${st.saved.length ? st.saved.map((c, i) => `<div class="list-row" data-conn="${i}"><span>${esc(c.name)}${c.group ? ` <span class="muted">· ${esc(c.group)}</span>` : ''}</span><span class="muted">${c.cfg.kind === 'sqlite' ? 'SQLite' : 'PostgreSQL'}</span></div>`).join('') : '<p class="muted">Aún no has registrado ningún servidor.</p>'}
        <div class="row" style="margin-top:12px"><button class="primary" data-act="add-conn">Registrar servidor</button></div></div>
        <div class="card"><h3>Empieza aquí</h3><ul class="tips"><li>Registra un servidor PostgreSQL o abre un archivo SQLite.</li><li>Crea bases de datos, roles y esquemas desde <b>Servidor</b>.</li><li>Importa Excel, CSV, JSON o SQL desde <b>Importar / exportar</b>.</li><li>Conecta Claude, ChatGPT u Ollama en <b>Ajustes</b>.</li></ul></div></div></div>`;
    return;
  }
  v.innerHTML = `<div class="page">${pageHead('Inicio', `${esc(st.active.name)} · ${pg() ? 'PostgreSQL' : 'SQLite'}`)}<p class="note">Cargando…</p></div>`;
  try {
    const info = await homeInfo();
    if (st.page !== 'home') return;
    const max = Math.max(1, ...info.rows.map(r => r.n)), c = st.active.cfg, hx = info.health;
    const top = info.rows.filter(r => r.t.kind === 'table').slice().sort((a, b) => b.n - a.n).slice(0, 8);
    const bySize = info.rows.slice().sort((a, b) => b.size - a.size).filter(r => r.size).slice(0, 6);
    const days = [...Array(14)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i); return d; });
    const perDay = days.map(d => st.hist.filter(h => h.ts >= +d && h.ts < +d + 864e5).length);
    const slow = st.hist.filter(h => h.ms != null).slice().sort((a, b) => b.ms - a.ms).slice(0, 4);
    const kpi = (v, l, col, sub = '') => `<div class="kpi" style="--kc:${col}"><b>${v}</b><span>${l}</span>${sub ? `<em>${sub}</em>` : ''}</div>`;
    v.innerHTML = `<div class="page">${pageHead('Inicio', `${esc(st.active.name)} · ${pg() ? 'PostgreSQL' : 'SQLite'} · ${esc(st.active.db)}`, '<button class="ghost sm" data-act="home-refresh">↻ Actualizar</button>')}
      <div class="kpis">
        ${kpi(info.tables, 'tablas', PAL[0])}${kpi(info.views, 'vistas', PAL[1])}${kpi(info.total.toLocaleString(), 'filas', PAL[2])}${kpi(fmtBytes(info.size), 'tamaño', PAL[3])}
        ${info.srv ? kpi(info.srv.conns, 'conexiones', PAL[4], 'de ' + info.srv.max) + kpi(info.srv.hit + ' %', 'caché', PAL[5], 'aciertos') : kpi(hx.indexes, 'índices', PAL[4]) + kpi(hx.fks, 'relaciones', PAL[5])}
      </div>
      <div class="quick">
        <button class="primary" data-act="new-query">＋ Nueva consulta</button><button data-act="new-table">▦ Nueva tabla</button>${pg() ? '<button data-act="new-db">＋ Nueva base de datos</button>' : ''}<button data-act="goto-io">⇅ Importar / exportar</button>
        <button data-act="goto-admin">▤ Servidor</button><button data-act="goto-schema">◇ Diagrama</button><button data-act="home-xlsx">⊞ Excel de toda la base</button><button data-act="report">⎙ Informe PDF</button><button data-act="palette">⌘ Buscar (Ctrl+K)</button>
      </div>
      <div class="dash">
        <div class="card"><h3>Tablas con más filas</h3>${barsH(top.map(r => ({ l: r.t.name, v: r.n, attr: `data-open="${r.i}"` })))}</div>
        <div class="card"><h3>${bySize.length ? 'Espacio por tabla' : 'Distribución de filas'}</h3>${bySize.length ? donut(bySize.map(r => ({ l: r.t.name, v: r.size })), fmtBytes(bySize.reduce((a, r) => a + r.size, 0))) : donut(top.slice(0, 6).map(r => ({ l: r.t.name, v: r.n })), info.total.toLocaleString())}</div>
        <div class="card"><h3>Actividad (14 días)</h3>${spark(perDay, days.map(d => d.toLocaleDateString()))}<p class="muted">${perDay.reduce((a, b) => a + b, 0)} consultas guardadas en el historial</p>
          ${slow.length ? '<h4 class="mini-h">Más lentas</h4>' + slow.map(h => `<div class="list-row" data-recent="${st.hist.indexOf(h)}" title="${esc(h.sql)}"><span class="mono">${esc(h.sql.replace(/\s+/g, ' ').slice(0, 34))}</span><span class="muted">${h.ms} ms</span></div>`).join('') : ''}</div>
        <div class="card"><h3>Salud del esquema</h3>${hx.items.length ? hx.items.map(i => `<div class="alert ${i.k}" ${i.open !== undefined ? `data-open="${i.open}"` : ''}><b>${esc(i.t)}</b><span>${esc(i.d)}</span></div>`).join('') : '<p class="muted">✓ Sin avisos: todas las tablas tienen clave primaria y datos.</p>'}</div>
      </div>
      <div class="split">
        <div class="card"><div class="chead"><h3>Tablas y vistas</h3><input id="home-q" class="s" placeholder="Buscar…"></div><div id="home-t"></div></div>
        <div class="side-cards">
          <div class="card"><h3>Conexión</h3><table class="grid kv"><tbody>
            <tr><td>Servidor</td><td>${esc(pg() ? `${c.host}:${c.port}` : 'local')}</td></tr>${pg() ? `<tr><td>Usuario</td><td>${esc(c.user)}</td></tr>` : ''}
            <tr><td>${pg() ? 'Base de datos' : 'Archivo'}</td><td title="${esc(st.active.db)}">${esc(st.active.db)}</td></tr><tr><td>Versión</td><td title="${esc(info.version)}">${esc(info.version.split(' on ')[0])}</td></tr></tbody></table></div>
          <div class="card"><h3>Consultas recientes</h3>${st.hist.length ? st.hist.slice(0, 8).map((h, i) => `<div class="list-row" data-recent="${i}" title="${esc(h.sql)}"><span class="mono">${esc(h.sql.replace(/\s+/g, ' ').slice(0, 56))}</span></div>`).join('') : '<p class="muted">Todavía no has ejecutado consultas.</p>'}</div>
        </div>
      </div></div>`;
    const draw = () => {
      const f = ($('#home-q')?.value || '').toLowerCase(), rows = info.rows.filter(r => r.t.name.toLowerCase().includes(f));
      $('#home-t').innerHTML = rows.length ? `<table class="grid"><thead><tr><th>Nombre</th><th>Tipo</th><th class="n">Filas</th>${pg() ? '<th class="n">Tamaño</th>' : ''}<th style="width:90px"></th></tr></thead><tbody>${
        rows.map(r => `<tr data-open="${r.i}"><td>${esc(pg() && r.t.schema !== 'public' ? r.t.schema + '.' + r.t.name : r.t.name)}</td><td>${r.t.kind === 'view' ? 'vista' : 'tabla'}</td><td class="n">${r.n.toLocaleString()}</td>${pg() ? `<td class="n">${fmtBytes(r.size)}</td>` : ''}<td><div class="bar"><i style="width:${r.n / max * 100}%"></i></div></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin resultados.</p>';
    };
    draw(); $('#home-q').oninput = debounce(draw, 100);
  } catch (e) { v.innerHTML = `<div class="page">${pageHead('Inicio')}<div class="error">${esc(e)}</div></div>`; }
}
/** Filas por tabla: en PostgreSQL usa la estimación del catálogo (instantánea) y solo cuenta exacto en tablas pequeñas sin analizar; las vistas no se cuentan. */
async function rowCounts(tabs) {
  if (!tabs.length) return {};
  if (!pg()) { const r = await sql_(tabs.map((t, i) => t.kind === 'view' ? `SELECT ${i}, NULL` : `SELECT ${i} AS i, COUNT(*) AS n FROM ${fq(t)}`).join(' UNION ALL '), 100000); return Object.fromEntries(r.rows.map(x => [+x[0], x[1] === null ? null : +x[1]])); }
  const est = {}; (await sql_("SELECT n.nspname || '.' || c.relname, c.reltuples::bigint, c.relpages FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','m')", 100000)).rows.forEach(r => est[r[0]] = [+r[1], +r[2]]);
  const by = {}, exact = [];
  tabs.forEach((t, i) => { const e = est[t.schema + '.' + t.name]; if (!e) by[i] = null; else if (e[0] < 0 || (e[1] < 128 && t.kind === 'table')) exact.push(i); else by[i] = e[0]; });
  for (let k = 0; k < exact.length; k += 200) { const part = exact.slice(k, k + 200); (await sql_(part.map(i => `SELECT ${i} AS i, COUNT(*) AS n FROM ${fq(tabs[i])}`).join(' UNION ALL '), 100000)).rows.forEach(r => by[+r[0]] = +r[1]); }
  return by;
}
async function homeInfo() {
  const tabs = st.tables;
  const by = await rowCounts(tabs);
  let size = 0, sizes = {}, version = '';
  try {
    version = (await sql_(pg() ? 'SELECT version()' : "SELECT 'SQLite ' || sqlite_version()")).rows[0][0];
    size = +(await sql_(pg() ? 'SELECT pg_database_size(current_database())' : 'SELECT page_count * page_size FROM pragma_page_count(), pragma_page_size()')).rows[0][0];
    if (pg()) (await sql_("SELECT n.nspname || '.' || c.relname, pg_total_relation_size(c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','v','m','p') AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')", 100000)).rows.forEach(r => (sizes[r[0]] = +r[1]));
  } catch { }
  const rows = tabs.map((t, i) => ({ t, i, n: by[i] ?? 0, size: sizes[t.schema + '.' + t.name] || 0 }));
  const items = []; let indexes = 0, fks = 0;
  try {
    const pks = pg() ? new Set((await sql_("SELECT n.nspname || '.' || c.relname FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE k.contype='p'", 100000)).rows.map(r => r[0])) : null;
    for (const r of rows.slice(0, pg() ? 500 : 80)) { if (r.t.kind !== 'table') continue; const hasPK = pks ? pks.has(r.t.schema + '.' + r.t.name) : (await getCols(r.t)).some(c => c.pk); if (!hasPK) items.push({ k: 'warn', t: r.t.name, d: 'sin clave primaria', open: r.i }); else if (!r.n) items.push({ k: 'info', t: r.t.name, d: 'tabla vacía', open: r.i }); }
    fks = (await schemaFKs()).length;
    indexes = +(await sql_(pg() ? "SELECT count(*) FROM pg_indexes WHERE schemaname NOT IN ('pg_catalog','information_schema')" : "SELECT count(*) FROM sqlite_master WHERE type='index'")).rows[0][0];
  } catch { }
  let srv = null;
  if (pg()) try { const x = (await sql_("SELECT (SELECT count(*) FROM pg_stat_activity), current_setting('max_connections'), COALESCE(round(100.0*blks_hit/NULLIF(blks_hit+blks_read,0),1),0) FROM pg_stat_database WHERE datname=current_database()")).rows[0]; srv = { conns: x[0], max: x[1], hit: x[2] }; } catch { }
  return { rows, size, version, srv, health: { items: items.slice(0, 8), indexes, fks }, tables: tabs.filter(t => t.kind === 'table').length, views: tabs.filter(t => t.kind === 'view').length, total: rows.reduce((a, r) => a + r.n, 0) };
}
async function homeReport() {
  toast('Generando informe…');
  const info = await homeInfo(), structure = [];
  for (const t of st.tables.slice(0, 100)) for (const c of await getCols(t)) structure.push([t.name, c.name, c.data_type, c.nullable ? 'si' : 'no', c.pk ? 'PK' : '']);
  const pdf = makePDF([
    { title: 'Resumen', note: `${info.tables} tablas, ${info.views} vistas, ${info.total.toLocaleString()} filas, ${fmtBytes(info.size)}`, cols: ['tabla', 'tipo', 'filas'], rows: info.rows.map(r => [r.t.name, r.t.kind, String(r.n)]) },
    { title: 'Estructura', cols: ['tabla', 'columna', 'tipo', 'nulo', 'clave'], rows: structure },
  ], `Informe de ${st.active.name}`);
  download(`informe-${slug(st.active.name)}-${stamp()}.pdf`, pdf, { base64: true });
}

/* ---------- DDL y volcados ---------- */
async function tableDDL(t) {
  if (!pg()) return ((await sql_(`SELECT sql FROM sqlite_master WHERE type='table' AND name=${lit(t.name)}`)).rows[0]?.[0] || '') + ';';
  const r = await sql_(`SELECT column_name, data_type, udt_name, character_maximum_length, numeric_precision, numeric_scale, is_nullable, column_default FROM information_schema.columns WHERE table_schema=${lit(t.schema)} AND table_name=${lit(t.name)} ORDER BY ordinal_position`);
  const pks = (await getCols(t)).filter(c => c.pk).map(c => q(c.name));
  const lines = r.rows.map(([n, dt, udt, len, prec, scale, nul, def]) => {
    let type = dt === 'ARRAY' ? udt.replace(/^_/, '') + '[]' : dt === 'USER-DEFINED' ? udt : dt;
    if (len) type += `(${len})`; else if (dt === 'numeric' && prec) type += `(${prec},${scale || 0})`;
    if (def && /^nextval\(/.test(def)) { type = type === 'bigint' ? 'bigserial' : type === 'smallint' ? 'smallserial' : 'serial'; def = null; }
    return `  ${q(n)} ${type}${nul === 'NO' ? ' NOT NULL' : ''}${def ? ' DEFAULT ' + def : ''}`;
  });
  if (pks.length) lines.push(`  PRIMARY KEY (${pks.join(', ')})`);
  return `CREATE TABLE ${fq(t)} (\n${lines.join(',\n')}\n);`;
}
async function exportDB(fmt, names) {
  const tabs = st.tables.filter(t => names.includes(t.schema + '.' + t.name)), base = slug(st.active.name);
  if (!tabs.length && fmt !== 'db') return toast('Selecciona al menos una tabla');
  toast('Exportando…');
  try {
    if (fmt === 'db') {
      const p = `${await invoke('downloads_dir')}/${base}-${stamp()}-${Date.now() % 100000}.db`;
      await sql_(`VACUUM INTO ${lit(p)}`); return toast('Guardado en ' + p);
    }
    const data = [];
    for (const t of tabs) data.push([t, await sql_(`SELECT * FROM ${fq(t)}`, 2_000_000)]);
    if (fmt === 'sql') {
      let out = `-- Dataryn · ${st.active.name} · ${new Date().toISOString()}\n\n`;
      const o = st.expOpt || {};
      for (const [t, r] of data.filter(([t]) => t.kind === 'table')) out += (o.drop ? `DROP TABLE IF EXISTS ${fq(t)};\n` : '') + (await tableDDL(t)) + '\n' + (!o.schemaOnly && r.rows.length ? toSQL(fq(t), r.columns, r.rows) + '\n' : '') + '\n';
      return download(`${base}-${stamp()}.sql`, out);
    }
    if (fmt === 'csv') {
      const dir = `${base}-${stamp()}`; let last = '';
      for (const [t, r] of data) last = await invoke('save_file', { name: `${t.name}.csv`, content: toCSV(r.columns, r.rows), dir });
      return toast(`${data.length} archivos en ${last.replace(/[^/\\]*$/, '')}`);
    }
    if (fmt === 'json') return download(`${base}-${stamp()}.json`, JSON.stringify(Object.fromEntries(data.map(([t, r]) => [t.name, toObjs(r.columns, r.rows)])), null, 2));
    if (fmt === 'xlsx') return download(`${base}-${stamp()}.xlsx`, makeXLSX(data.map(([t, r]) => ({ name: t.name, cols: r.columns, rows: r.rows }))), { base64: true });
    if (fmt === 'pdf') {
      const pdf = makePDF(data.map(([t, r]) => ({ title: t.name, cols: r.columns, rows: r.rows })), `Base de datos ${st.active.name}`);
      return download(`${base}-${stamp()}.pdf`, pdf, { base64: true });
    }
  } catch (e) { toast(String(e)); }
}

/* ---------- Importar / exportar ---------- */
function renderIO() {
  const v = $('#view');
  if (!st.active) { v.innerHTML = needConn('Importar y exportar'); return; }
  const sel = st.expSel ??= new Set(st.tables.map(t => t.schema + '.' + t.name));
  const o = st.expOpt ??= { schemaOnly: false, drop: false };
  const fm = [['xlsx', 'Excel', 'Una hoja por tabla'], ['sql', 'SQL', 'Esquema y datos'], ['csv', 'CSV', 'Un archivo por tabla'], ['json', 'JSON', 'Todo en un archivo'], ['pdf', 'PDF', 'Documento imprimible'], ...(pg() ? [] : [['db', '.db', 'Copia del archivo SQLite']])];
  v.innerHTML = `<div class="page">${pageHead('Importar y exportar', 'Los archivos se guardan en tu carpeta Descargas.')}
    <div class="grid3">
      <section class="card"><h3>Exportar</h3>
        <div class="checks">${st.tables.length ? st.tables.map(t => { const k = t.schema + '.' + t.name; return `<label><input type="checkbox" data-sel="${esc(k)}" ${sel.has(k) ? 'checked' : ''}>${esc(pg() ? k : t.name)}</label>`; }).join('') : '<p class="muted">Sin tablas.</p>'}</div>
        <div class="row wrap"><button class="ghost sm" data-act="sel-all">Todas</button><button class="ghost sm" data-act="sel-none">Ninguna</button></div>
        <div class="form" style="margin-bottom:0"><label class="inline"><input type="checkbox" data-opt="schemaOnly" ${o.schemaOnly ? 'checked' : ''}>SQL: solo estructura</label><label class="inline"><input type="checkbox" data-opt="drop" ${o.drop ? 'checked' : ''}>SQL: incluir DROP TABLE IF EXISTS</label></div>
        <div class="fmts">${fm.map(([id, l, d]) => `<button data-exp="${id}"><b>${l}</b><span>${d}</span></button>`).join('')}</div>
      </section>
      <section class="card"><h3>Importar archivo</h3>${importHTML()}</section>
      <section class="card"><h3>Pegar datos</h3><p class="muted">Pega CSV, JSON o sentencias SQL.</p>
        <textarea id="paste" rows="9" spellcheck="false" placeholder="id,nombre&#10;1,Ana&#10;2,Luis"></textarea>
        <div class="row" style="margin-top:10px"><button class="primary" data-act="paste-go">Analizar</button><span class="muted">${pg() ? 'Se importará a la base actual.' : ''}</span></div>
      </section>
    </div></div>`;
  bindImport();
}
function importHTML() {
  const m = st.imp;
  if (!m) return `<label class="drop" id="drop"><input type="file" id="imp-file" accept=".csv,.tsv,.txt,.json,.ndjson,.sql,.xlsx" hidden><b>Elige un archivo</b><span>o arrástralo aquí</span><span class="muted">Excel (.xlsx), CSV, TSV, JSON, NDJSON o script SQL</span></label>`;
  const head = `<div class="row"><b class="grow">${esc(m.file)}</b><button class="ghost sm" data-act="imp-clear">Cambiar</button></div>`;
  if (m.kind === 'sql') return `${head}<pre class="ddl">${esc(m.text.slice(0, 1500))}${m.text.length > 1500 ? '\n…' : ''}</pre><button class="primary" data-act="imp-run-sql">Ejecutar script</button>`;
  const dests = st.tables.filter(t => t.kind === 'table');
  return `${head}
    <div class="form">
      <label>Destino<select id="imp-dest"><option value="">Tabla nueva</option>${dests.map(t => `<option value="${esc(t.schema + '.' + t.name)}" ${m.dest === t.schema + '.' + t.name ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      ${m.dest ? '' : `<label>Nombre<input id="imp-name" value="${esc(m.newName)}"></label>`}
      ${m.kind === 'csv' ? `<label>Separador<select id="imp-delim">${[['', 'Automático'], [',', 'Coma ,'], [';', 'Punto y coma ;'], ['\t', 'Tabulación'], ['|', 'Barra |']].map(([v, l]) => `<option value="${esc(v)}" ${m.delim === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="inline"><input type="checkbox" id="imp-header" ${m.header ? 'checked' : ''}>La primera fila contiene los nombres</label>` : ''}
    </div>
    <p class="muted">${m.rows.length.toLocaleString()} filas · ${m.cols.length} columnas</p>
    <div class="prev"><table class="grid"><thead><tr>${m.cols.map((c, i) => `<th>${esc(c)}${m.dest ? '' : `<br><input class="ty" data-ty="${i}" value="${esc(m.types[i])}" list="itypes">`}</th>`).join('')}</tr></thead><tbody>${
      m.rows.slice(0, 6).map(r => `<tr>${m.cols.map((_, i) => `<td>${esc(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <datalist id="itypes">${(pg() ? TYPES.postgres : TYPES.sqlite).map(x => `<option value="${x}">`).join('')}</datalist>
    <button class="primary" data-act="imp-run" ${m.rows.length ? '' : 'disabled'}>Importar ${m.rows.length.toLocaleString()} filas</button><p class="err" id="imp-err"></p>`;
}
function bindImport() {
  const f = $('#imp-file'), drop = $('#drop');
  if (f) f.onchange = () => f.files[0] && readImport(f.files[0]);
  if (drop) {
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); e.dataTransfer.files[0] && readImport(e.dataTransfer.files[0]); };
  }
  const m = st.imp; if (!m) return;
  const on = (id, fn, ev = 'onchange') => { const el = $(id); if (el) el[ev] = fn; };
  on('#imp-dest', e => { m.dest = e.target.value; renderIO(); });
  on('#imp-name', e => (m.newName = e.target.value), 'oninput');
  on('#imp-delim', e => { m.delim = e.target.value; parseImport(); renderIO(); });
  on('#imp-header', e => { m.header = e.target.checked; parseImport(); renderIO(); });
  document.querySelectorAll('[data-ty]').forEach(i => (i.oninput = () => (m.types[+i.dataset.ty] = i.value)));
}
async function readImport(file) {
  if (/\.xlsx$/i.test(file.name)) { try { const rows = await readXLSX(await file.arrayBuffer()); if (!rows.length) throw new Error('hoja vacía'); return loadImport(file.name.replace(/\.xlsx$/i, '.csv'), toCSV(rows[0], rows.slice(1)).replace(/^\uFEFF/, '')); } catch (e) { return toast('No se pudo leer el Excel: ' + e.message); } }
  loadImport(file.name, await file.text());
}
function loadImport(name, text, kind) {
  const ext = name.split('.').pop().toLowerCase();
  st.imp = { file: name, text, kind: kind || (ext === 'sql' ? 'sql' : ext === 'json' || ext === 'ndjson' ? 'json' : 'csv'), delim: '', header: true, dest: '', newName: slug(name.replace(/\.[^.]+$/, '')).toLowerCase(), cols: [], rows: [], types: [] };
  try { parseImport(); } catch (e) { toast('No se pudo leer el archivo: ' + e.message); st.imp = null; }
  renderIO();
}
function parseImport() {
  const m = st.imp; if (m.kind === 'sql') return;
  if (m.kind === 'csv') {
    const rows = parseCSV(m.text, m.delim || detectDelim(m.text));
    const w = Math.max(0, ...rows.slice(0, 200).map(r => r.length));
    m.cols = cleanHeaders(m.header ? Array.from({ length: w }, (_, i) => rows[0]?.[i]) : Array.from({ length: w }, (_, i) => 'col' + (i + 1)));
    m.rows = (m.header ? rows.slice(1) : rows).map(r => m.cols.map((_, i) => r[i] ?? ''));
  } else {
    let data = m.file.endsWith('.ndjson') ? m.text.split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l)) : JSON.parse(m.text);
    if (!Array.isArray(data)) { const arr = Object.values(data).find(Array.isArray); if (!arr) throw new Error('Se esperaba un arreglo de objetos'); data = arr; }
    const keys = [...new Set(data.flatMap(o => Object.keys(o)))];
    m.cols = keys;
    m.rows = data.map(o => keys.map(k => { const x = o[k]; return x === null || x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x); }));
  }
  m.types = m.cols.map((_, i) => inferType(m.rows.map(r => r[i]), pg()));
}
async function runImport() {
  const m = st.imp, err = $('#imp-err'); err.textContent = '';
  let tbl, cols = m.cols, idx = m.cols.map((_, i) => i);
  try {
    await sql_('BEGIN');
    if (m.dest) {
      tbl = st.tables.find(t => t.schema + '.' + t.name === m.dest);
      const have = (await getCols(tbl)).map(c => c.name), low = have.map(c => c.toLowerCase());
      idx = m.cols.map((c, i) => [i, low.indexOf(c.toLowerCase())]).filter(([, j]) => j >= 0).map(([i]) => i);
      if (!idx.length) throw new Error('Ninguna columna del archivo coincide con la tabla ' + tbl.name);
      cols = idx.map(i => have[low.indexOf(m.cols[i].toLowerCase())]);
    } else {
      if (!m.newName.trim()) throw new Error('Falta el nombre de la tabla');
      tbl = { schema: pg() ? 'public' : 'main', name: m.newName.trim() };
      await sql_(`CREATE TABLE ${fq(tbl)} (${m.cols.map((c, i) => `${q(c)} ${m.types[i] || 'TEXT'}`).join(', ')})`);
    }
    for (let o = 0; o < m.rows.length; o += 500) {
      const vals = m.rows.slice(o, o + 500).map(r => '(' + idx.map(i => r[i] === '' ? 'NULL' : lit(r[i])).join(', ') + ')').join(',\n');
      await sql_(`INSERT INTO ${fq(tbl)} (${cols.map(q).join(', ')}) VALUES ${vals}`);
      $('[data-act=imp-run]').textContent = `Importando… ${Math.min(o + 500, m.rows.length).toLocaleString()} / ${m.rows.length.toLocaleString()}`;
      await new Promise(r => setTimeout(r));
    }
    await sql_('COMMIT');
    toast(`${m.rows.length.toLocaleString()} filas importadas en ${tbl.name}`);
    st.imp = null; st.expSel = null; await loadTables(); renderIO();
  } catch (e) { try { await sql_('ROLLBACK'); } catch { } err.textContent = String(e); const b = $('[data-act=imp-run]'); if (b) b.textContent = `Importar ${m.rows.length.toLocaleString()} filas`; }
}

/* ---------- Ajustes ---------- */
function renderSettings() {
  const th = load('theme', 'auto'), a = st.ai;
  $('#view').innerHTML = `<div class="page">${pageHead('Ajustes')}
    <div class="grid2">
      <section class="card"><h3>Apariencia</h3><div class="seg" id="s-theme">${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([v, l]) => `<button data-th="${v}" class="${th === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="form"><label>Idioma<select id="s-lang">${LANGS.map(([c, n]) => `<option value="${c}" ${c === LANG ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Escala de la interfaz<select id="s-zoom">${[80, 90, 100, 110, 125, 150].map(n => `<option value="${n}" ${(load('zoom', 100)) === n ? 'selected' : ''}>${n} %</option>`).join('')}</select></label><label>Tamaño de letra del editor<select id="s-font">${[12, 13, 14, 15, 16, 18].map(n => `<option ${st.set.fontSize === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div></section>
      <section class="card"><h3>Datos</h3><div class="form">
        <label>Máximo de filas por consulta<select id="s-limit">${[1000, 5000, 20000, 100000].map(n => `<option ${st.set.limit === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Filas por página en tablas<select id="s-page">${[50, 100, 500, 1000].map(n => `<option ${st.set.pageSize === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
        <p class="muted">Menos filas = menos memoria y respuestas más rápidas.</p></section>
      <section class="card"><h3>Asistente de IA</h3><div class="form">
        <label>Proveedor<select id="s-prov">${['anthropic', 'openai', 'ollama'].map(p => `<option value="${p}" ${a.provider === p ? 'selected' : ''}>${{ anthropic: 'Claude (Anthropic)', openai: 'ChatGPT (OpenAI)', ollama: 'Ollama (local)' }[p]}</option>`).join('')}</select></label>
        <label>Token / API key<input id="s-token" type="password" value="${esc(a.token)}" placeholder="No necesario para Ollama"></label>
        <label>Modelo<input id="s-model" value="${esc(a.model)}"></label>
        <label>URL base (opcional)<input id="s-url" value="${esc(a.base_url)}" placeholder="p. ej. http://localhost:11434"></label></div>
        <div class="row"><button class="primary" id="s-save">Guardar</button></div></section>
      <section class="card"><h3>Atajos de teclado</h3><table class="grid kv"><tbody>${[['Ctrl + Enter', 'Ejecutar consulta (o la selección)'], ['Ctrl + Espacio', 'Autocompletar tablas, columnas y palabras'], ['Ctrl + /', 'Comentar / descomentar líneas'], ['Ctrl + K', 'Buscar tabla en la barra lateral'], ['Doble clic en una celda', 'Editar el valor (tablas con clave primaria)'], ['Clic en una celda', 'Copiar el valor'], ['Clic derecho en una tabla', 'Menú de acciones'], ['Clic central en una pestaña', 'Cerrarla']].map(([k, d]) => `<tr><td><kbd>${k}</kbd></td><td>${d}</td></tr>`).join('')}</tbody></table></section>
    </div>
    <section class="card"><div class="chead"><h3>Servidores</h3><button class="sm" data-act="add-conn">+ Registrar</button></div>
      ${st.saved.length ? `<table class="grid"><thead><tr><th>Nombre</th><th>Grupo</th><th>Motor</th><th>Destino</th><th class="act" style="width:200px"></th></tr></thead><tbody>${st.saved.map((c, i) => `<tr><td>${esc(c.name)}</td><td>${esc(c.group)}</td><td>${c.cfg.kind === 'sqlite' ? 'SQLite' : 'PostgreSQL'}</td><td title="${esc(c.cfg.path || c.cfg.host)}">${esc(c.cfg.kind === 'sqlite' ? c.cfg.path : `${c.cfg.user}@${c.cfg.host}:${c.cfg.port}/${c.cfg.database}`)}</td><td class="act"><a data-conn="${i}">conectar</a><a data-sv="edit" data-i="${i}">editar</a><a data-sv="dup" data-i="${i}">duplicar</a><a data-sv="del" data-i="${i}" class="danger">quitar</a></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin servidores registrados.</p>'}</section>
    <section class="card"><h3>Datos locales</h3><div class="row wrap"><button data-clear="hist">Borrar historial (${st.hist.length})</button><button data-clear="snips">Borrar consultas guardadas (${st.snips.length})</button><button data-clear="chat">Borrar conversación con la IA</button></div>
      <h4 class="mini-h">Copia de la configuración</h4><div class="row wrap"><label class="inline"><input type="checkbox" id="cfg-secrets">Incluir contraseñas y token</label><button id="cfg-exp">Exportar (.json)</button><button id="cfg-imp">Importar…</button></div>
      <p class="muted" style="margin-top:10px">Dataryn 0.1 · Tu token y tus conexiones se guardan solo en este equipo (almacenamiento local de la aplicación).</p></section></div>`;
  $('#s-lang').onchange = e => setLang(e.target.value);
  $('#s-zoom').onchange = e => setZoom(+e.target.value);
  $('#cfg-exp').onclick = () => { const sec = $('#cfg-secrets').checked, strip = c => sec ? c : { ...c, cfg: { ...c.cfg, password: '' } };
    download(`dataryn-config-${stamp()}.json`, JSON.stringify({ app: 'dataryn', v: 1, conns: st.saved.map(strip), set: st.set, snips: st.snips, theme: load('theme', 'auto'), ai: sec ? st.ai : { ...st.ai, token: '' } }, null, 2)); };
  $('#cfg-imp').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { const j = JSON.parse(await i.files[0].text()); if (j.app !== 'dataryn') throw 'Archivo no válido';
    if (j.conns) { const have = new Set(st.saved.map(c => c.name)); st.saved.push(...j.conns.filter(c => !have.has(c.name))); save('conns', st.saved); renderConns(); }
    if (j.snips) { st.snips = [...j.snips, ...st.snips.filter(s => !j.snips.some(x => x.sql === s.sql))]; save('snips', st.snips); }
    if (j.set) { Object.assign(st.set, j.set); save('set', st.set); applyPrefs(); } if (j.theme) { save('theme', j.theme); applyTheme(j.theme); }
    if (j.ai) { st.ai = { ...st.ai, ...j.ai, token: j.ai.token || st.ai.token }; save('ai', st.ai); } toast('Configuración importada'); renderSettings(); } catch (e) { toast('No se pudo importar: ' + e); } }; i.click(); };
  $('#s-theme').onclick = e => { const t = e.target.dataset.th; if (t) { save('theme', t); applyTheme(t); renderSettings(); } };
  const setv = (id, k) => ($(id).onchange = e => { st.set[k] = +e.target.value; save('set', st.set); applyPrefs(); });
  setv('#s-limit', 'limit'); setv('#s-page', 'pageSize'); setv('#s-font', 'fontSize');
  $('#s-prov').onchange = e => { const m = $('#s-model'); if (Object.values(AI_DEFAULTS).includes(m.value)) m.value = AI_DEFAULTS[e.target.value]; };
  $('#s-save').onclick = () => { st.ai = { provider: $('#s-prov').value, token: $('#s-token').value, model: $('#s-model').value, base_url: $('#s-url').value }; save('ai', st.ai); toast('Guardado'); };
}

/* ---------- Historial ---------- */
function renderHistoryBase() {
  const v = $('#view'); let q0 = '';
  const draw = () => {
    const f = s => !q0 || s.toLowerCase().includes(q0);
    const sn = st.snips.map((s, i) => [s, i]).filter(([s]) => f((s.folder || '') + s.name + s.sql)), hi = st.hist.map((h, i) => [h, i]).filter(([h]) => f(h.sql));
    const item = (title, sql, k, i, sub) => `<div class="hitem"><div class="hmeta"><b>${esc(title)}</b><span class="muted">${esc(sub || '')}</span><span class="sp"></span><a data-hk="${k}" data-a="open" data-i="${i}">abrir</a><a data-hk="${k}" data-a="copy" data-i="${i}">copiar</a>${k === 'h' ? `<a data-hk="h" data-a="save" data-i="${i}">guardar</a>` : ''}<a class="danger" data-hk="${k}" data-a="del" data-i="${i}">quitar</a></div><pre>${esc(sql.slice(0, 600))}</pre></div>`;
    $('#hist-list').innerHTML = `<h3 class="sec-h">Guardadas (${sn.length})</h3>${sn.map(([s, i]) => item((s.folder ? s.folder + ' / ' : '') + s.name, s.sql, 's', i)).join('') || '<p class="muted">Guarda consultas desde el editor con «Guardar».</p>'}
      <h3 class="sec-h">Recientes (${hi.length})</h3>${hi.slice(0, 100).map(([h, i]) => item(h.ts ? new Date(h.ts).toLocaleString() : 'Anterior', h.sql, 'h', i, h.ms != null ? h.ms + ' ms' : '')).join('') || '<p class="muted">Aún no hay consultas.</p>'}`;
  };
  v.innerHTML = `<div class="page">${pageHead('Historial', 'Consultas guardadas y ejecutadas recientemente.', '<div class="row wrap"><input id="hist-q" class="s" placeholder="Buscar en el historial…"><button id="hist-exp" class="ghost sm">Exportar .sql</button><button data-act="hist-xlsx" class="ghost sm">Excel</button><button id="hist-clr" class="ghost sm danger">Vaciar recientes</button></div>')}<div id="hist-list"></div></div>`;
  draw();
  $('#hist-exp').onclick = () => st.hist.length || st.snips.length ? download(`historial-${stamp()}.sql`, [...st.snips.map(x => `-- ${x.name}\n${x.sql.replace(/;?\s*$/, ';')}`), ...st.hist.map(h => `-- ${h.ts ? new Date(h.ts).toLocaleString() : ''}${h.ms != null ? ' · ' + h.ms + ' ms' : ''}\n${h.sql.replace(/;?\s*$/, ';')}`)].join('\n\n')) : toast('No hay nada que exportar');
  $('#hist-clr').onclick = () => confirmDo('Vaciar historial', '¿Borrar todas las consultas recientes?', 'Vaciar', () => { st.hist = []; save('hist', []); draw(); });
  $('#hist-q').oninput = debounce(e => { q0 = e.target.value.toLowerCase(); draw(); }, 120);
  $('#hist-list').onclick = e => {
    const { hk, a, i } = e.target.dataset; if (!a) return;
    const arr = hk === 's' ? st.snips : st.hist, it = arr[+i];
    if (a === 'open') newTab('query', { title: hk === 's' ? it.name : 'Historial', sql: it.sql });
    if (a === 'copy') navigator.clipboard?.writeText(it.sql).then(() => toast('Copiado'));
    if (a === 'save') saveSnippet(it.sql);
    if (a === 'del') { arr.splice(+i, 1); save(hk === 's' ? 'snips' : 'hist', arr); draw(); }
  };
}

/* ---------- Esquema (diagrama ER) ---------- */
async function schemaFKs() {
  if (pg()) return (await sql_(`SELECT tc.table_schema, tc.table_name, kcu.column_name, ccu.table_schema, ccu.table_name, ccu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name=kcu.constraint_name AND tc.table_schema=kcu.table_schema JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name=tc.constraint_name AND ccu.table_schema=tc.table_schema WHERE tc.constraint_type='FOREIGN KEY' AND tc.table_schema NOT IN ('pg_catalog','information_schema')`, 100000)).rows;
  return (await sql_(`SELECT m.name, f."from", f."table", f."to" FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type='table'`, 100000)).rows.map(r => ['main', r[0], r[1], 'main', r[2], r[3]]);
}
async function renderSchema() {
  const v = $('#view');
  if (!st.active) { v.innerHTML = needConn('Diagrama del esquema'); return; }
  const schemas = [...new Set(st.tables.map(t => t.schema))];
  st.erSchema = schemas.includes(st.erSchema) ? st.erSchema : (schemas.includes('public') ? 'public' : schemas[0]);
  const tok = st.erTok = (st.erTok || 0) + 1;
  const O = st.erOpt ??= { cols: 'all', types: true, related: false, layout: 'rel', lines: 'curve' };
  st.erPos ??= {};
  const btn = (id, t, l) => `<button id="${id}" class="ghost sm" title="${t}">${l}</button>`;
  v.innerHTML = `<div class="page er-page">${pageHead('Diagrama del esquema', 'Tablas y relaciones. Arrastra el fondo para mover, las tablas para reordenarlas, rueda para ampliar, clic para ver detalle, doble clic para abrir.', '')}
    <div class="er-tools">
      ${pg() ? `<select id="er-s" title="Esquema">${schemas.map(s => `<option ${s === st.erSchema ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>` : ''}
      <input id="er-q" class="s" placeholder="Buscar tabla o columna…" autocomplete="off">
      <select id="er-cols" title="Columnas mostradas"><option value="all">Todas las columnas</option><option value="keys">Solo claves</option><option value="none">Solo nombres</option></select>
      <select id="er-lay" title="Disposición"><option value="rel">Por relaciones</option><option value="grid">Cuadrícula</option><option value="alpha">Alfabético</option></select>
      <label class="inline"><input type="checkbox" id="er-types">Tipos</label>
      <label class="inline"><input type="checkbox" id="er-rel">Solo relacionadas</label>
      <label class="inline"><input type="checkbox" id="er-ortho">Líneas rectas</label>
      <span class="sp"></span><span class="muted" id="er-info"></span>
      ${btn('er-out', 'Alejar', '−')}${btn('er-in', 'Acercar', '+')}${btn('er-100', 'Zoom 100 %', '100 %')}${btn('er-fit', 'Ajustar a la ventana', 'Ajustar')}${btn('er-reset', 'Restablecer posiciones', 'Reordenar')}
      ${btn('er-svg', 'Exportar como SVG', 'SVG')}${btn('er-png', 'Exportar como PNG', 'PNG')}${btn('er-ddl', 'Copiar el DDL de las tablas visibles', 'DDL')}
    </div>
    <div class="er-wrap"><div class="er" id="er"><p class="note">Cargando…</p></div><aside id="er-side" class="er-side" hidden></aside></div></div>`;
  $('#er-cols').value = O.cols; $('#er-lay').value = O.layout; $('#er-types').checked = O.types; $('#er-rel').checked = O.related; $('#er-ortho').checked = O.lines === 'ortho';
  $('#er-s') && ($('#er-s').onchange = e => { st.erSchema = e.target.value; renderSchema(); });
  try {
    const sch = st.erSchema, tabs = st.tables.filter(t => t.schema === sch).slice(0, 150);
    const [cols, fks] = [await Promise.all(tabs.map(getCols)), await schemaFKs()];
    if (st.page !== 'schema' || st.erTok !== tok) return;
    if (!tabs.length) { $('#er').innerHTML = '<p class="note">Este esquema no tiene tablas.</p>'; return; }
    const W = 220, RH = 17, HH = 28, GX = 80, GY = 40;
    const rels = fks.filter(f => f[0] === sch && f[3] === sch && tabs.some(t => t.name === f[1]) && tabs.some(t => t.name === f[4]));
    const fkCols = new Set(rels.map(f => f[1] + '.' + f[2])), related = new Set(rels.flatMap(f => [f[1], f[4]]));
    const info = {}; tabs.forEach((t, i) => info[t.name] = { t, cs: cols[i] });
    let sel = null, query = '';
    const key = n => sch + '.' + n, pos = () => st.erPos;
    const visible = () => tabs.filter(t => !O.related || related.has(t.name));
    const shownCols = n => { const cs = info[n].cs; return O.cols === 'none' ? [] : O.cols === 'keys' ? cs.filter(c => c.pk || fkCols.has(n + '.' + c.name)) : cs.slice(0, 18); };
    const height = n => { const cs = info[n].cs, sc = shownCols(n); return HH + sc.length * RH + (O.cols === 'all' && cs.length > sc.length ? RH : 0) + 8; };
    const layout = () => {
      const vis = visible().map(t => t.name); let L = {};
      if (O.layout === 'rel') {
        const lv = Object.fromEntries(vis.map(n => [n, 0]));
        for (let i = 0; i < vis.length; i++) { let ch = false; for (const f of rels) if (f[1] !== f[4] && lv[f[1]] != null && lv[f[4]] != null && lv[f[1]] < lv[f[4]] + 1 && lv[f[4]] < vis.length) { lv[f[1]] = lv[f[4]] + 1; ch = true; } if (!ch) break; }
        const colY = {};
        vis.slice().sort((a, b) => lv[a] - lv[b] || (related.has(b) - related.has(a)) || a.localeCompare(b)).forEach(n => { const y = colY[lv[n]] || 0; L[n] = { x: lv[n] * (W + GX), y }; colY[lv[n]] = y + height(n) + GY; });
      } else {
        const names = O.layout === 'alpha' ? vis.slice().sort() : vis, per = Math.max(1, Math.ceil(Math.sqrt(names.length * 1.6))); let x = 0, y = 0, rowH = 0;
        names.forEach((n, i) => { if (i && i % per === 0) { x = 0; y += rowH + GY; rowH = 0; } L[n] = { x, y }; rowH = Math.max(rowH, height(n)); x += W + GX; });
      }
      vis.forEach(n => pos()[key(n)] = L[n]);
    };
    const need = () => visible().some(t => !pos()[key(t.name)]);
    if (need()) layout();
    const box = $('#er'), view = { x: 20, y: 20, k: 1 };
    box.innerHTML = '<svg id="er-cv" width="100%" height="100%"><g id="vp"></g></svg>';
    const svg = $('#er-cv'), vp = $('#vp');
    const match = n => { if (!query) return true; const i = info[n]; return n.toLowerCase().includes(query) || i.cs.some(c => c.name.toLowerCase().includes(query)); };
    const link = n => sel && (n === sel || rels.some(f => (f[1] === sel && f[4] === n) || (f[4] === sel && f[1] === n)));
    const anchorY = (n, col) => { const sc = shownCols(n), i = sc.findIndex(c => c.name === col), p = pos()[key(n)]; return p.y + (i < 0 ? HH / 2 : HH + i * RH + RH / 2); };
    const draw = () => {
      const vis = visible(), names = new Set(vis.map(t => t.name));
      const lines = rels.filter(f => names.has(f[1]) && names.has(f[4])).map(f => {
        const A = pos()[key(f[1])], B = pos()[key(f[4])], ya = anchorY(f[1], f[2]), yb = anchorY(f[4], f[5]); let xa, xb, d;
        if (f[1] === f[4]) { xa = A.x + W; d = `M${xa} ${ya} C${xa + 50} ${ya - 10},${xa + 50} ${ya + 24},${xa} ${ya + 14}`; }
        else { const right = B.x >= A.x; xa = right ? A.x + W : A.x; xb = right ? B.x : B.x + W; if (B.x === A.x) { xa = A.x + W; xb = B.x + W; const o = 50; d = `M${xa} ${ya} C${xa + o} ${ya},${xb + o} ${yb},${xb} ${yb}`; } else { const m = (xa + xb) / 2; d = O.lines === 'ortho' ? `M${xa} ${ya} H${m} V${yb} H${xb}` : `M${xa} ${ya} C${m} ${ya},${m} ${yb},${xb} ${yb}`; } }
        const hot = sel && (f[1] === sel || f[4] === sel), dim = sel && !hot;
        return `<path d="${d}" class="rel${hot ? ' hot' : ''}${dim ? ' dim' : ''}" marker-end="url(#ar)"><title>${esc(f[1])}.${esc(f[2])} → ${esc(f[4])}.${esc(f[5])}</title></path>`;
      }).join('');
      const bx = vis.map(t => {
        const n = t.name, p = pos()[key(n)], cs = info[n].cs, sc = shownCols(n), h = height(n), isV = t.kind === 'view';
        const cl = `tb${n === sel ? ' sel' : ''}${!match(n) ? ' dim' : ''}${sel && !link(n) ? ' fade' : ''}${query && match(n) ? ' hit' : ''}`;
        return `<g class="${cl}" data-t="${esc(n)}" transform="translate(${p.x} ${p.y})"><rect width="${W}" height="${h}" rx="8" class="tbox"/><rect width="${W}" height="${HH}" rx="8" class="thd"/><rect y="14" width="${W}" height="${HH - 14}" class="thd"/><text x="12" y="18" class="tt">${esc(n.slice(0, 26))}</text><text x="${W - 10}" y="18" text-anchor="end" class="tc ty">${isV ? 'vista' : cs.length + ' col.'}</text>${
          sc.map((c, i) => { const fk = fkCols.has(n + '.' + c.name); return `<text x="12" y="${HH + i * RH + 13}" class="tc${c.pk ? ' pk' : ''}${query && c.name.toLowerCase().includes(query) ? ' mk' : ''}">${c.pk ? '◆ ' : fk ? '↗ ' : ''}${esc(c.name.slice(0, 20))}</text>${O.types ? `<text x="${W - 10}" y="${HH + i * RH + 13}" text-anchor="end" class="tc ty">${esc(String(c.data_type).slice(0, 14))}</text>` : ''}`; }).join('')}${O.cols === 'all' && cs.length > sc.length ? `<text x="12" y="${HH + sc.length * RH + 13}" class="tc ty">+${cs.length - sc.length} más…</text>` : ''}</g>`;
      }).join('');
      vp.innerHTML = `<defs><marker id="ar" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" class="arrow"/></marker></defs>${lines}${bx}`;
      $('#er-info').textContent = `${vis.length} tablas · ${rels.length} relaciones`;
    };
    const bounds = () => { const v = visible(); if (!v.length) return { x: 0, y: 0, w: 1, h: 1 }; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; v.forEach(t => { const p = pos()[key(t.name)]; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + W); y1 = Math.max(y1, p.y + height(t.name)); }); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
    const apply = () => vp.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
    const fit = () => { const b = bounds(), vw = box.clientWidth || 900, vh = box.clientHeight || 500; view.k = Math.min(1.2, (vw - 40) / b.w, (vh - 40) / b.h) || 1; view.x = 20 - b.x * view.k + Math.max(0, (vw - 40 - b.w * view.k) / 2); view.y = 20 - b.y * view.k; apply(); };
    const zoom = (f, cx, cy) => { const r = svg.getBoundingClientRect(); cx ??= r.width / 2; cy ??= r.height / 2; const k = Math.min(3, Math.max(.08, view.k * f)); view.x = cx - (cx - view.x) * k / view.k; view.y = cy - (cy - view.y) * k / view.k; view.k = k; apply(); };
    const center = n => { const p = pos()[key(n)], vw = box.clientWidth, vh = box.clientHeight; view.k = Math.max(view.k, .8); view.x = vw / 2 - (p.x + W / 2) * view.k; view.y = vh / 2 - (p.y + height(n) / 2) * view.k; apply(); };
    const detail = () => {
      const side = $('#er-side'); if (!sel) { side.hidden = true; return; }
      const i = info[sel], out = rels.filter(f => f[1] === sel), inn = rels.filter(f => f[4] === sel && f[1] !== sel);
      side.hidden = false;
      side.innerHTML = `<div class="sd-h"><b>${esc(sel)}</b><a data-x>×</a></div><p class="muted">${esc(sch)} · ${i.cs.length} columnas</p>
        <div class="sd-b"><button class="primary sm" data-o="data">Ver datos</button><button class="sm" data-o="structure">Estructura</button><button class="sm" data-o="sel">SELECT</button></div>
        <h4>Columnas</h4><div class="sd-cols">${i.cs.map(c => `<div><span>${c.pk ? '◆ ' : fkCols.has(sel + '.' + c.name) ? '↗ ' : ''}${esc(c.name)}</span><i>${esc(c.data_type)}${c.nullable === false || c.is_nullable === 'NO' ? ' · NN' : ''}</i></div>`).join('')}</div>
        <h4>Referencia a (${out.length})</h4>${out.map(f => `<div class="sd-r"><a data-n="${esc(f[4])}">${esc(f[4])}</a><i>${esc(f[2])} → ${esc(f[5])}</i></div>`).join('') || '<p class="muted">—</p>'}
        <h4>Referenciada por (${inn.length})</h4>${inn.map(f => `<div class="sd-r"><a data-n="${esc(f[1])}">${esc(f[1])}</a><i>${esc(f[2])} → ${esc(f[5])}</i></div>`).join('') || '<p class="muted">—</p>'}`;
    };
    const choose = n => { sel = n; draw(); detail(); };
    draw(); fit();
    // interacción
    let drag = null; svg.classList.remove('drag');
    svg.onmousedown = e => { const g = e.target.closest('.tb'); drag = g ? { t: g.dataset.t, sx: e.clientX, sy: e.clientY, ox: pos()[key(g.dataset.t)].x, oy: pos()[key(g.dataset.t)].y, moved: false } : { pan: 1, x: e.clientX - view.x, y: e.clientY - view.y }; if (!g) svg.classList.add('drag'); };
    window.onmouseup = () => { if (drag?.t && !drag.moved) choose(drag.t); else if (drag?.pan && !drag.moved) choose(null); drag = null; svg.classList.remove('drag'); };
    let raf = 0;
    svg.onmousemove = e => {
      if (!drag) return;
      if (drag.pan) { view.x = e.clientX - drag.x; view.y = e.clientY - drag.y; drag.moved = drag.moved || Math.abs(e.movementX) + Math.abs(e.movementY) > 0; apply(); return; }
      const dx = (e.clientX - drag.sx) / view.k, dy = (e.clientY - drag.sy) / view.k; if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return; drag.moved = true;
      pos()[key(drag.t)] = { x: drag.ox + dx, y: drag.oy + dy }; if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); });
    };
    svg.onwheel = e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.12 : .89, e.clientX - r.left, e.clientY - r.top); };
    svg.ondblclick = e => { const g = e.target.closest('.tb'); if (g) openTable(info[g.dataset.t].t); };
    $('#er-side').onclick = e => {
      if (e.target.closest('[data-x]')) return choose(null);
      const n = e.target.closest('[data-n]')?.dataset.n; if (n) { choose(n); return center(n); }
      const o = e.target.closest('[data-o]')?.dataset.o; if (!o) return;
      if (o === 'sel') return newTab('query', { sql: `SELECT * FROM ${fq(info[sel].t)} LIMIT 100;` });
      openTable(info[sel].t, o);
    };
    $('#er-q').oninput = debounce(e => { query = e.target.value.trim().toLowerCase(); draw(); const m = visible().find(t => match(t.name)); if (query && m) center(m.name); }, 150);
    const redo = () => { layout(); draw(); fit(); };
    $('#er-cols').onchange = e => { O.cols = e.target.value; redo(); };
    $('#er-lay').onchange = e => { O.layout = e.target.value; redo(); };
    $('#er-types').onchange = e => { O.types = e.target.checked; draw(); };
    $('#er-rel').onchange = e => { O.related = e.target.checked; redo(); };
    $('#er-ortho').onchange = e => { O.lines = e.target.checked ? 'ortho' : 'curve'; draw(); };
    $('#er-fit').onclick = fit; $('#er-in').onclick = () => zoom(1.25); $('#er-out').onclick = () => zoom(.8); $('#er-100').onclick = () => { view.k = 1; apply(); };
    $('#er-reset').onclick = redo;
    // exportación
    const css = getComputedStyle(document.documentElement), cv = n => css.getPropertyValue(n).trim() || '#888';
    const svgDoc = () => { const b = bounds(), pad = 24; return `<svg xmlns="http://www.w3.org/2000/svg" width="${b.w + pad * 2}" height="${b.h + pad * 2}" viewBox="${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}" font-family="Helvetica,Arial,sans-serif"><style>.bgr{fill:${cv('--bg')}}.tbox{fill:${cv('--bg')};stroke:${cv('--line')}}.thd{fill:${cv('--hover')}}.tt{font-weight:600;font-size:12px;fill:${cv('--text')}}.tc{font-size:11px;fill:${cv('--text')}}.ty{fill:${cv('--muted')}}.pk{font-weight:700}.rel{fill:none;stroke:${cv('--accent')};stroke-width:1.5;opacity:.8}.arrow{fill:${cv('--accent')}}.dim,.fade{opacity:.35}.mk{fill:${cv('--accent')}}</style><rect class="bgr" x="${b.x - pad}" y="${b.y - pad}" width="${b.w + pad * 2}" height="${b.h + pad * 2}"/>${vp.innerHTML}</svg>`; };
    const base = () => `esquema-${slug(st.active.db)}-${slug(sch)}-${stamp()}`;
    $('#er-svg').onclick = () => download(base() + '.svg', svgDoc());
    $('#er-png').onclick = () => { const doc = svgDoc(), b = bounds(), sc = 2, im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = (b.w + 48) * sc; c.height = (b.h + 48) * sc; if (c.width * c.height > 1.6e8) return toast('El diagrama es demasiado grande para PNG; usa SVG'); const x = c.getContext('2d'); x.scale(sc, sc); x.drawImage(im, 0, 0); download(base() + '.png', c.toDataURL('image/png').split(',')[1], { base64: true }); }; im.onerror = () => toast('No se pudo generar el PNG; usa SVG'); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(doc); };
    $('#er-ddl').onclick = async () => { try { const d = (await Promise.all(visible().map(t => tableDDL(t)))).join('\n\n'); await navigator.clipboard.writeText(d); toast('DDL copiado'); } catch { toast('No se pudo copiar'); } };
  } catch (e) { $('#er').innerHTML = `<div class="error">${esc(e)}</div>`; }
}

/* delegación de acciones de página */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act],[data-conn],[data-open],[data-exp],[data-sel],[data-opt],[data-recent],[data-sv],[data-clear]'); if (!t || !$('#view').contains(t)) return;
  const d = t.dataset;
  if (d.conn !== undefined) return connect(st.saved[+d.conn]).catch(x => toast(String(x)));
  if (d.open !== undefined) return openTable(st.tables[+d.open]);
  if (d.recent !== undefined) return newTab('query', { sql: st.hist[+d.recent].sql });
  if (d.exp) return exportDB(d.exp, [...st.expSel]);
  if (d.sel) { t.checked ? st.expSel.add(d.sel) : st.expSel.delete(d.sel); return; }
  if (d.opt) { st.expOpt[d.opt] = t.checked; return; }
  if (d.clear) { if (d.clear === 'chat') st.chat = []; else { st[d.clear] = []; save(d.clear, []); } toast('Borrado'); return renderSettings(); }
  if (d.sv) {
    const c = st.saved[+d.i];
    if (d.sv === 'edit') return connModal(+d.i);
    if (d.sv === 'dup') { st.saved.push({ ...c, name: c.name + ' (copia)' }); save('conns', st.saved); renderConns(); return renderSettings(); }
    return confirmDo('Quitar servidor', `¿Quitar «${esc(c.name)}» de la lista?`, 'Quitar', () => { st.saved.splice(+d.i, 1); save('conns', st.saved); renderConns(); renderSettings(); });
  }
  switch (d.act) {
    case 'add-conn': return connModal();
    case 'home-refresh': return renderHome();
    case 'new-db': return newDatabase();
    case 'palette': return openPalette();
    case 'new-query': return newTab('query');
    case 'new-table': return $('#new-t').click();
    case 'goto-io': return go('io');
    case 'goto-admin': return go('admin');
    case 'goto-schema': return go('schema');
    case 'report': return homeReport().catch(x => toast(String(x)));
    case 'sel-all': st.expSel = new Set(st.tables.map(t => t.schema + '.' + t.name)); return renderIO();
    case 'sel-none': st.expSel = new Set(); return renderIO();
    case 'imp-clear': st.imp = null; return renderIO();
    case 'imp-run': return runImport();
    case 'paste-go': {
      const txt = $('#paste').value.trim(); if (!txt) return toast('Pega algún contenido');
      return loadImport(/^[[{]/.test(txt) ? 'pegado.json' : /^\s*(insert|create|drop|alter|update|delete|begin|with|select|--)/i.test(txt) ? 'pegado.sql' : 'pegado.csv', txt);
    }
    case 'imp-run-sql':
      t.disabled = true; t.textContent = 'Ejecutando…';
      return sql_(st.imp.text).then(async () => { toast('Script ejecutado'); st.imp = null; await loadTables(); renderIO(); }, x => { toast(String(x)); t.disabled = false; t.textContent = 'Ejecutar script'; });
  }
});
