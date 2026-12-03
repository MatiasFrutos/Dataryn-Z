/* Herramientas de tabla: edición inline, borrado, estructura (columnas, índices, restricciones, permisos), resumen. */
const pgType = ([dt, udt, len, prec, scale]) => {
  let t = dt === 'ARRAY' ? udt.replace(/^_/, '') + '[]' : dt === 'USER-DEFINED' ? udt : dt;
  if (len) t += `(${len})`; else if (dt === 'numeric' && prec) t += `(${prec},${scale || 0})`;
  return t;
};
const isTableOpen = T => st.tabs.find(x => x.type === 'table' && x.tbl.t.schema === T.schema && x.tbl.t.name === T.name);
async function afterSchemaChange() { await loadTables(); refreshDbSel?.(); }
function refreshTable(t) { t.result = null; t.tbl.page = 0; renderData(t); }

/* ---------- edición de filas ---------- */
const canEdit = t => t.type === 'table' && t.tbl.t.kind === 'table' && !!st.cols[t.tbl.t.schema + '.' + t.tbl.t.name]?.some(c => c.pk);
const rowWhere = (cols, rc, row) => cols.filter(c => c.pk).map(c => { const v = row[rc.indexOf(c.name)]; return v === null ? `${q(c.name)} IS NULL` : `${q(c.name)} = ${lit(v)}`; }).join(' AND ');
async function editCell(t, i, j, el) {
  const b = t.tbl;
  if (b.t.kind === 'view') return toast('Las vistas no se pueden editar');
  if (!canEdit(t)) return toast('Para editar, la tabla necesita una clave primaria');
  if (el.querySelector('input')) return;
  const cols = await getCols(b.t), rc = t.result.columns, row = t.result.rows[i], old = row[j];
  const inp = document.createElement('input'); inp.className = 'cell-edit'; inp.value = old ?? ''; inp.title = 'Escribe NULL para dejarlo vacío (nulo)';
  el.textContent = ''; el.appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const finish = async commit => {
    if (done) return; done = true;
    const val = inp.value, nv = val === 'NULL' ? null : val;
    if (commit && nv !== old) {
      try {
        const r = await sql_(`UPDATE ${fq(b.t)} SET ${q(rc[j])} = ${nv === null ? 'NULL' : lit(nv)} WHERE ${rowWhere(cols, rc, row)}`);
        if (!r.affected) throw new Error('No se actualizó ninguna fila');
        row[j] = nv;
      } catch (e) { toast(String(e)); }
    }
    t.grid?.repaint();
  };
  inp.onkeydown = e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); e.stopPropagation(); };
  inp.onblur = () => finish(true);
}
function updSel(t) {
  const b = $('#t-del'); if (!b) return;
  b.hidden = !t.sel?.size; b.textContent = `Eliminar (${t.sel?.size || 0})`;
}
function deleteSelected(t) {
  const b = t.tbl, n = t.sel.size; if (!n) return;
  confirmDo('Eliminar filas', `¿Eliminar ${n} fila${n > 1 ? 's' : ''} de <b>${esc(b.t.name)}</b>? No se puede deshacer.`, 'Eliminar', async () => {
    const cols = await getCols(b.t), rc = t.result.columns, w = [...t.sel].map(i => '(' + rowWhere(cols, rc, t.result.rows[i]) + ')');
    for (let o = 0; o < w.length; o += 100) await sql_(`DELETE FROM ${fq(b.t)} WHERE ${w.slice(o, o + 100).join(' OR ')}`);
    toast(`${n} fila${n > 1 ? 's' : ''} eliminada${n > 1 ? 's' : ''}`); loadTable(t);
  });
}

/* ---------- operaciones sobre tablas ---------- */
function truncateTable(T) {
  confirmDo('Vaciar tabla', `Se borrarán <b>todas las filas</b> de ${esc(T.name)}.`, 'Vaciar', async () => {
    await sql_(pg() ? `TRUNCATE TABLE ${fq(T)} RESTART IDENTITY` : `DELETE FROM ${fq(T)}`);
    toast('Tabla vaciada'); const t = isTableOpen(T); if (t) { t.result = null; if (st.page === 'work' && st.cur === t.id) renderData(t); }
  });
}
function dropTable(T) {
  const v = T.kind === 'view';
  const d = modal(`Eliminar ${v ? 'vista' : 'tabla'}`, `<p>Se eliminará <b>${esc(T.name)}</b>. No se puede deshacer.</p>${pg() ? '<label class="inline" style="margin-top:12px"><input type="checkbox" name="cascade">Eliminar también los objetos que dependen (CASCADE)</label>' : ''}`, 'Eliminar', async fd => {
    await sql_(`DROP ${v ? 'VIEW' : 'TABLE'} ${fq(T)}${fd.get('cascade') ? ' CASCADE' : ''}`);
    const t = isTableOpen(T); if (t) closeTab(t.id);
    await afterSchemaChange(); toast('Eliminada'); if (st.page === 'home') render();
  });
  $('.mf .primary', d).classList.add('danger-bg');
}

/* ---------- estructura ---------- */
async function colDetails(T) {
  const pks = new Set((await getCols(T)).filter(c => c.pk).map(c => c.name));
  if (!pg()) return (await sql_(`PRAGMA table_info(${lit(T.name)})`)).rows.map(r => ({ name: r[1], type: r[2], nullable: r[3] != 1, def: r[4], pk: pks.has(r[1]) }));
  const r = await sql_(`SELECT column_name, data_type, udt_name, character_maximum_length, numeric_precision, numeric_scale, is_nullable, column_default FROM information_schema.columns WHERE table_schema=${lit(T.schema)} AND table_name=${lit(T.name)} ORDER BY ordinal_position`);
  return r.rows.map(x => ({ name: x[0], type: pgType(x.slice(1, 6)), nullable: x[6] === 'YES', def: x[7], pk: pks.has(x[0]) }));
}
async function indexList(T) {
  const r = await sql_(pg() ? `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname=${lit(T.schema)} AND tablename=${lit(T.name)} ORDER BY 1`
    : `SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name=${lit(T.name)} AND sql IS NOT NULL ORDER BY 1`);
  return r.rows.map(x => ({ name: x[0], def: x[1] }));
}
async function constraintList(T) {
  if (pg()) return (await sql_(`SELECT conname, contype, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = ${lit(fq(T))}::regclass ORDER BY contype, conname`)).rows.map(x => ({ name: x[0], kind: { p: 'PRIMARY KEY', f: 'FOREIGN KEY', u: 'UNIQUE', c: 'CHECK', x: 'EXCLUDE' }[x[1]] || x[1], def: x[2] }));
  return (await sql_(`PRAGMA foreign_key_list(${lit(T.name)})`)).rows.map(x => ({ name: 'fk' + x[0], kind: 'FOREIGN KEY', def: `(${x[3]}) REFERENCES ${x[2]}(${x[4] ?? ''})`, ro: true }));
}
const grantList = async T => (await sql_(`SELECT grantee, string_agg(privilege_type, ', ' ORDER BY privilege_type) FROM information_schema.role_table_grants WHERE table_schema=${lit(T.schema)} AND table_name=${lit(T.name)} GROUP BY grantee ORDER BY 1`)).rows;
const tableStats = async T => (await sql_(`SELECT n_live_tup, n_dead_tup, seq_scan, idx_scan, n_tup_ins, n_tup_upd, n_tup_del, COALESCE(last_vacuum, last_autovacuum)::text, COALESCE(last_analyze, last_autoanalyze)::text, pg_table_size(relid), pg_indexes_size(relid) FROM pg_stat_user_tables WHERE relid = ${lit(fq(T))}::regclass`)).rows[0];

async function renderStructure(t, host) {
  const T = t.tbl.t, view = T.kind === 'view';
  try {
    const [cols, idx, cons, grants, stt] = await Promise.all([colDetails(T), indexList(T), constraintList(T), pg() && !view ? grantList(T) : [], pg() && !view ? tableStats(T) : null]);
    if (st.cur !== t.id || st.page !== 'work' || t.tbl.mode !== 'structure') return;
    const btn = (a, l, c = '') => `<button class="${c}" data-a="${a}">${l}</button>`;
    host.innerHTML = `<div class="pane">
      <div class="row wrap" style="margin-bottom:14px">${view ? '' : btn('rename', 'Renombrar') + btn('dup', 'Duplicar') + btn('truncate', 'Vaciar')}
        ${view ? '' : `<select id="maint"><option value="">Mantenimiento…</option>${(pg() ? [['VACUUM (ANALYZE)', 'VACUUM + ANALYZE'], ['VACUUM FULL', 'VACUUM FULL'], ['ANALYZE', 'ANALYZE'], ['REINDEX TABLE', 'REINDEX']] : [['VACUUM', 'VACUUM'], ['ANALYZE', 'ANALYZE'], ['REINDEX', 'REINDEX']]).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`}
        ${btn('ddl', 'Ver DDL')}${btn('drop', view ? 'Eliminar vista' : 'Eliminar tabla', 'danger')}</div>
      <div class="cards">
        <section class="card span2"><div class="chead"><h3>Columnas</h3>${view ? '' : btn('add-col', '+ Añadir', 'sm')}</div>
          <table class="grid"><thead><tr><th>Nombre</th><th>Tipo</th><th>Nulo</th><th>Clave</th><th>Por defecto</th><th class="act"></th></tr></thead><tbody>${cols.map((c, i) =>
            `<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td>${c.nullable ? 'sí' : 'no'}</td><td>${c.pk ? 'PK' : ''}</td><td title="${esc(c.def)}">${esc(c.def)}</td><td class="act">${view ? '' : `<a data-a="edit-col" data-i="${i}">editar</a><a data-a="drop-col" data-i="${i}" class="danger">quitar</a>`}</td></tr>`).join('')}</tbody></table></section>
        <section class="card"><div class="chead"><h3>Índices</h3>${view ? '' : btn('new-idx', '+ Nuevo', 'sm')}</div>${idx.length ? `<table class="grid"><tbody>${idx.map((x, i) =>
          `<tr><td title="${esc(x.def)}"><b>${esc(x.name)}</b><br><span class="muted">${esc(x.def.replace(/^CREATE (UNIQUE )?INDEX .* ON /i, '$1ON ').slice(0, 90))}</span></td><td class="act"><a data-a="reindex" data-i="${i}">reindexar</a><a data-a="drop-idx" data-i="${i}" class="danger">quitar</a></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin índices.</p>'}</section>
        <section class="card"><div class="chead"><h3>Restricciones</h3>${view || !pg() ? '' : btn('add-con', '+ Añadir', 'sm')}</div>${cons.length ? `<table class="grid"><tbody>${cons.map((x, i) =>
          `<tr><td title="${esc(x.def)}"><b>${esc(x.name)}</b> <span class="muted">${x.kind}</span><br><span class="muted">${esc(x.def.slice(0, 100))}</span></td><td class="act">${x.ro ? '' : `<a data-a="drop-con" data-i="${i}" class="danger">quitar</a>`}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin restricciones.</p>'}</section>
        ${pg() && !view ? `<section class="card"><div class="chead"><h3>Permisos</h3>${btn('grant', '+ Conceder', 'sm')}</div>${grants.length ? `<table class="grid"><tbody>${grants.map((g, i) =>
          `<tr><td><b>${esc(g[0])}</b><br><span class="muted">${esc(g[1])}</span></td><td class="act"><a data-a="revoke" data-i="${i}" class="danger">revocar</a></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Solo el propietario tiene acceso.</p>'}</section>
        <section class="card"><div class="chead"><h3>Estadísticas</h3></div>${stt ? `<table class="grid kv"><tbody>${[['Filas vivas', stt[0]], ['Filas muertas', stt[1]], ['Lecturas secuenciales', stt[2]], ['Lecturas por índice', stt[3]], ['Inserciones / actualizaciones / borrados', `${stt[4]} / ${stt[5]} / ${stt[6]}`], ['Último vacuum', stt[7] || '—'], ['Último analyze', stt[8] || '—'], ['Tamaño tabla', fmtBytes(stt[9])], ['Tamaño índices', fmtBytes(stt[10])]].map(([k, v]) => `<tr><td>${k}</td><td class="n">${esc(v)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin datos.</p>'}</section>` : ''}
      </div></div>`;
    $('#maint', host)?.addEventListener('change', async e => {
      const v = e.target.value; if (!v) return; e.target.value = '';
      try { toast(v + '…'); await sql_(!pg() && v === 'VACUUM' ? 'VACUUM' : `${v} ${fq(T)}`); toast('Listo: ' + v); renderStructure(t, host); } catch (x) { toast(String(x)); }
    });
    host.querySelector('.pane').onclick = e => structAction(e, t, host, { T, cols, idx, cons, grants });
  } catch (e) { host.innerHTML = `<div class="error">${esc(e)}</div>`; }
}

async function pgRoles() { return (await sql_('SELECT rolname FROM pg_roles WHERE rolname !~ \'^pg_\' ORDER BY 1', 1000)).rows.map(r => r[0]); }
function structAction(e, t, host, ctx) {
  const a = e.target.dataset.a; if (!a) return;
  const { T, cols, idx, cons, grants } = ctx, i = +e.target.dataset.i, again = () => renderStructure(t, host);
  const run1 = async sql => { await sql_(sql); await afterSchemaChange(); st.cols = {}; again(); };
  switch (a) {
    case 'rename': return ask('Renombrar tabla', [{ name: 'n', label: 'Nuevo nombre', value: T.name, required: true }], 'Renombrar', async o => {
      await sql_(`ALTER TABLE ${fq(T)} RENAME TO ${q(o.n)}`); T.name = o.n; t.title = o.n; await afterSchemaChange(); render();
    });
    case 'dup': return ask('Duplicar tabla', [{ name: 'n', label: 'Nombre de la copia', value: T.name + '_copia', required: true }, { name: 'data', label: 'Incluir los datos', type: 'checkbox', value: true }], 'Duplicar', async o => {
      const nt = pg() ? `${q(T.schema)}.${q(o.n)}` : q(o.n);
      if (pg()) await sql_(`CREATE TABLE ${nt} (LIKE ${fq(T)} INCLUDING ALL)${o.data ? `; INSERT INTO ${nt} SELECT * FROM ${fq(T)}` : ''}`);
      else await sql_(`CREATE TABLE ${nt} AS SELECT * FROM ${fq(T)}${o.data ? '' : ' WHERE 0'}`);
      await afterSchemaChange(); toast('Tabla duplicada');
    });
    case 'truncate': return truncateTable(T);
    case 'drop': return dropTable(T);
    case 'ddl': return showDDL(T);
    case 'add-col': return ask('Añadir columna', [{ name: 'n', label: 'Nombre', required: true }, { name: 'ty', label: 'Tipo', value: pg() ? 'text' : 'TEXT', required: true }, { name: 'nn', label: 'No nulo', type: 'checkbox' }, { name: 'def', label: 'Valor por defecto', placeholder: 'opcional (expresión SQL)' }], 'Añadir', o =>
      run1(`ALTER TABLE ${fq(T)} ADD COLUMN ${q(o.n)} ${o.ty}${o.nn ? ' NOT NULL' : ''}${o.def ? ' DEFAULT ' + o.def : ''}`));
    case 'edit-col': {
      const c = cols[i];
      return ask('Editar columna', pg()
        ? [{ name: 'n', label: 'Nombre', value: c.name, required: true }, { name: 'ty', label: 'Tipo', value: c.type }, { name: 'nn', label: 'No nulo', type: 'checkbox', value: !c.nullable }, { name: 'def', label: 'Valor por defecto', value: c.def ?? '', placeholder: 'vacío = sin valor' }]
        : [{ name: 'n', label: 'Nombre (SQLite solo permite renombrar)', value: c.name, required: true }], 'Guardar', async o => {
        const base = `ALTER TABLE ${fq(T)}`, s = [];
        if (pg()) {
          if (o.ty !== c.type) s.push(`${base} ALTER COLUMN ${q(c.name)} TYPE ${o.ty} USING ${q(c.name)}::${o.ty}`);
          if (o.nn === c.nullable) s.push(`${base} ALTER COLUMN ${q(c.name)} ${o.nn ? 'SET' : 'DROP'} NOT NULL`);
          if ((o.def || null) !== (c.def || null)) s.push(`${base} ALTER COLUMN ${q(c.name)} ${o.def ? 'SET DEFAULT ' + o.def : 'DROP DEFAULT'}`);
        }
        if (o.n !== c.name) s.push(`${base} RENAME COLUMN ${q(c.name)} TO ${q(o.n)}`);
        if (s.length) { await sql_(s.join(';\n')); await afterSchemaChange(); st.cols = {}; again(); }
      });
    }
    case 'drop-col': return confirmDo('Quitar columna', `¿Quitar la columna <b>${esc(cols[i].name)}</b> y sus datos?`, 'Quitar', () => run1(`ALTER TABLE ${fq(T)} DROP COLUMN ${q(cols[i].name)}`));
    case 'new-idx': return ask('Nuevo índice', [{ name: 'n', label: 'Nombre', value: `idx_${T.name}_`, required: true }, { name: 'c', label: 'Columnas (separadas por coma)', value: cols.find(c => !c.pk)?.name || '', required: true }, { name: 'u', label: 'Único', type: 'checkbox' }, ...(pg() ? [{ name: 'm', label: 'Método', type: 'select', value: 'btree', options: ['btree', 'hash', 'gin', 'gist', 'brin'] }] : [])], 'Crear', o =>
      run1(`CREATE ${o.u ? 'UNIQUE ' : ''}INDEX ${q(o.n)} ON ${fq(T)}${pg() ? ` USING ${o.m}` : ''} (${o.c.split(',').map(x => q(x.trim())).join(', ')})`));
    case 'reindex': return run1(`REINDEX INDEX ${pg() ? q(T.schema) + '.' : ''}${q(idx[i].name)}`).then(() => toast('Índice reconstruido'));
    case 'drop-idx': return confirmDo('Quitar índice', `¿Quitar el índice <b>${esc(idx[i].name)}</b>?`, 'Quitar', () => run1(`DROP INDEX ${pg() ? q(T.schema) + '.' : ''}${q(idx[i].name)}`));
    case 'add-con': return ask('Añadir restricción', [
      { name: 'k', label: 'Tipo', type: 'select', value: 'FOREIGN KEY', options: ['FOREIGN KEY', 'UNIQUE', 'CHECK', 'PRIMARY KEY'] },
      { name: 'n', label: 'Nombre (opcional)' }, { name: 'c', label: 'Columnas (coma) / expresión si es CHECK', required: true },
      { name: 'rt', label: 'Solo FOREIGN KEY · tabla referenciada', placeholder: 'public.clientes' }, { name: 'rc', label: 'Solo FOREIGN KEY · columnas referenciadas', placeholder: 'id' },
      { name: 'od', label: 'Solo FOREIGN KEY · al borrar', type: 'select', value: 'NO ACTION', options: ['NO ACTION', 'CASCADE', 'SET NULL', 'RESTRICT'] }], 'Añadir', o => {
      const L = x => x.split(',').map(s => q(s.trim())).join(', '), nm = o.n ? `CONSTRAINT ${q(o.n)} ` : '';
      const body = o.k === 'CHECK' ? `CHECK (${o.c})` : o.k === 'FOREIGN KEY' ? `FOREIGN KEY (${L(o.c)}) REFERENCES ${o.rt.split('.').map(q).join('.')} (${L(o.rc)}) ON DELETE ${o.od}` : `${o.k} (${L(o.c)})`;
      return run1(`ALTER TABLE ${fq(T)} ADD ${nm}${body}`);
    });
    case 'drop-con': return confirmDo('Quitar restricción', `¿Quitar <b>${esc(cons[i].name)}</b>?`, 'Quitar', () => run1(`ALTER TABLE ${fq(T)} DROP CONSTRAINT ${q(cons[i].name)}`));
    case 'grant': return pgRoles().then(rs => ask('Conceder permisos', [{ name: 'r', label: 'Rol', type: 'select', options: ['PUBLIC', ...rs] }, ...['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'].map(p => ({ name: p, label: p, type: 'checkbox', value: p === 'SELECT' }))], 'Conceder', o => {
      const ps = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'].filter(p => o[p]); if (!ps.length) throw new Error('Elige al menos un permiso');
      return run1(`GRANT ${ps.join(', ')} ON ${fq(T)} TO ${o.r === 'PUBLIC' ? 'PUBLIC' : q(o.r)}`);
    }));
    case 'revoke': return confirmDo('Revocar permisos', `¿Revocar todo a <b>${esc(grants[i][0])}</b> sobre esta tabla?`, 'Revocar', () => run1(`REVOKE ALL ON ${fq(T)} FROM ${grants[i][0] === 'PUBLIC' ? 'PUBLIC' : q(grants[i][0])}`));
  }
}
async function showDDL(T) {
  try {
    let ddl = await tableDDL(T);
    if (T.kind === 'view') ddl = pg() ? `CREATE OR REPLACE VIEW ${fq(T)} AS\n${(await sql_(`SELECT pg_get_viewdef(${lit(fq(T))}::regclass, true)`)).rows[0][0]}` : (await sql_(`SELECT sql FROM sqlite_master WHERE name=${lit(T.name)}`)).rows[0][0] + ';';
    else ddl += (await indexList(T)).map(i => '\n' + i.def + ';').join('');
    const d = modal('DDL · ' + esc(T.name), `<pre class="ddl">${esc(ddl)}</pre><div class="row"><button type="button" id="d-copy">Copiar</button><button type="button" id="d-open">Abrir en el editor</button></div>`, null, null, true);
    $('#d-copy', d).onclick = () => navigator.clipboard?.writeText(ddl).then(() => toast('Copiado'));
    $('#d-open', d).onclick = () => { d.close(); newTab('query', { title: 'DDL ' + T.name, sql: ddl }); };
  } catch (e) { toast(String(e)); }
}

/* ---------- resumen por columna ---------- */
async function renderSummary(t, host) {
  const b = t.tbl;
  try {
    const cols = await getCols(b.t), numLike = /^(smallint|integer|bigint|numeric|decimal|real|double precision|date|timestamp.*|time.*|interval)$/;
    const ex = c => pg() && !numLike.test(c.data_type) ? `${q(c.name)}::text` : q(c.name);
    const r = await sql_(`SELECT COUNT(*), ${cols.map(c => `COUNT(${q(c.name)}), COUNT(DISTINCT ${ex(c)}), MIN(${ex(c)}), MAX(${ex(c)})`).join(', ')} FROM ${fq(b.t)}`);
    const row = r.rows[0], total = +row[0];
    b.summary = cols.map((c, i) => { const o = 1 + i * 4, nn = +row[o]; return { columna: c.name, tipo: c.data_type, filas: total, no_nulos: nn, nulos: total - nn, distintos: +row[o + 1], minimo: row[o + 2], maximo: row[o + 3] }; });
    const keys = Object.keys(b.summary[0] || {});
    if (st.cur !== t.id || b.mode !== 'summary') return;
    host.innerHTML = `<div class="pane"><div class="stats"><div class="stat"><b>${total.toLocaleString()}</b><span>filas</span></div><div class="stat"><b>${cols.length}</b><span>columnas</span></div><div class="stat"><b>${cols.filter(c => c.pk).length}</b><span>claves primarias</span></div></div>
      <div class="row wrap" style="margin-bottom:12px"><span class="muted">Descargar resumen:</span>${['csv', 'json', 'md', 'html', 'pdf'].map(f => `<button data-s="${f}">${f === 'md' ? 'Markdown' : f.toUpperCase()}</button>`).join('')}</div>
      <table class="grid"><thead><tr><th>Columna</th><th>Tipo</th><th class="n">Nulos</th><th>Completitud</th><th class="n">Distintos</th><th>Mínimo</th><th>Máximo</th></tr></thead><tbody>${
        b.summary.map(s => `<tr><td>${esc(s.columna)}</td><td>${esc(s.tipo)}</td><td class="n">${s.nulos}</td><td><div class="bar"><i style="width:${total ? s.no_nulos / total * 100 : 0}%"></i></div></td><td class="n">${s.distintos}</td><td title="${esc(s.minimo)}">${esc(s.minimo)}</td><td title="${esc(s.maximo)}">${esc(s.maximo)}</td></tr>`).join('')}</tbody></table></div>`;
    $('.pane', host).onclick = e => {
      const f = e.target.dataset.s; if (!f) return;
      saveExport(buildExport(f, { title: `${b.t.name}-resumen`, cols: keys, rows: b.summary.map(s => keys.map(k => s[k])) }));
    };
  } catch (e) { host.innerHTML = `<div class="error">${esc(e)}</div>`; }
}
