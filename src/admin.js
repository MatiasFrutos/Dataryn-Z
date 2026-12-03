/* Página «Servidor»: administración al estilo pgAdmin (bases de datos, roles, esquemas, extensiones, objetos,
   actividad, configuración y copias) y mantenimiento de SQLite. */

const PG_GROUPS = [
  ['Monitor', [['panel', 'Panel'], ['activity', 'Actividad'], ['locks', 'Bloqueos'], ['stmts', 'Consultas lentas'], ['logs', 'Registro']]],
  ['Objetos', [['databases', 'Bases de datos'], ['schemas', 'Esquemas'], ['objects', 'Objetos'], ['types', 'Tipos'], ['parts', 'Particiones'], ['extensions', 'Extensiones'], ['fdw', 'Datos externos'], ['catalog', 'Catálogo'], ['search', 'Buscar objetos']]],
  ['Seguridad', [['roles', 'Roles'], ['grants', 'Permisos'], ['rls', 'Políticas RLS'], ['hba', 'Accesos (HBA)']]],
  ['Mantenimiento', [['maint', 'Mantenimiento'], ['diag', 'Diagnóstico'], ['backup', 'Copias'], ['migrations', 'Migraciones']]],
  ['Replicación', [['repl', 'Replicación'], ['pubsub', 'Publicaciones']]],
  ['Sistema', [['config', 'Configuración'], ['tspace', 'Tablespaces'], ['console', 'Consola psql']]],
];
const PG_TABS = PG_GROUPS.flatMap(g => g[1]);
const ADM2 = {};
const SQ_TABS = [['sinfo', 'Información'], ['smaint', 'Mantenimiento'], ['spragma', 'Opciones'], ['migrations', 'Migraciones']];
const OBJ_KINDS = [['views', 'Vistas'], ['matviews', 'Vistas materializadas'], ['functions', 'Funciones'], ['sequences', 'Secuencias'], ['triggers', 'Disparadores'], ['indexes', 'Índices']];
const yn = v => v === true || v === 't' || v === 'true' ? 'sí' : '';
const rowsOf = async sql => { const r = await sql_(sql, 100000); return toObjs(r.columns, r.rows); };
const qn = (s, n) => `${q(s)}.${q(n)}`;

async function renderAdmin() {
  const v = $('#view');
  if (!st.active) { v.innerHTML = needConn('Servidor'); return; }
  const tabs = pg() ? PG_TABS : SQ_TABS;
  if (!tabs.some(t => t[0] === st.adminTab)) st.adminTab = tabs[0][0];
  v.innerHTML = `<div class="page">${pageHead('Servidor', `${esc(st.active.name)} · ${pg() ? 'PostgreSQL' : 'SQLite'}`)}
    <div id="adm-cards"></div>
    ${pg() ? (() => { const g = PG_GROUPS.find(x => x[1].some(t => t[0] === st.adminTab)); return `<div class="adm-groups" id="adm-groups">${PG_GROUPS.map(([n, ts]) => `<button data-g="${ts[0][0]}" class="${g[0] === n ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="seg wide" id="adm-tabs">${g[1].map(([k, l]) => `<button data-t="${k}" class="${st.adminTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`; })()
    : `<div class="seg wide" id="adm-tabs">${tabs.map(([k, l]) => `<button data-t="${k}" class="${st.adminTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`}
    <div id="adm"></div></div>`;
  $('#adm-tabs').onclick = e => { const k = e.target.dataset.t; if (k) { st.adminTab = k; renderAdmin(); } };
  if ($('#adm-groups')) $('#adm-groups').onclick = e => { const k = e.target.dataset.g; if (k) { st.adminTab = (st.lastTab ||= {})[k] || k; renderAdmin(); } };
  if (pg()) { const g = PG_GROUPS.find(x => x[1].some(t => t[0] === st.adminTab)); (st.lastTab ||= {})[g[1][0][0]] = st.adminTab; }
  if (pg()) admCards();
  loadAdminTab();
}
async function admCards() {
  const host = $('#adm-cards'); if (!host) return;
  try {
    const [r] = await rowsOf(`SELECT (SELECT count(*) FROM pg_stat_activity) AS conns, current_setting('max_connections') AS max, date_trunc('second', now()-pg_postmaster_start_time())::text AS uptime, pg_database_size(current_database()) AS size, version() AS version, current_user AS usr, d.xact_commit, d.xact_rollback, d.blks_hit, d.blks_read, d.deadlocks, d.temp_files FROM pg_stat_database d WHERE d.datname=current_database()`);
    if (!$('#adm-cards')) return;
    const hit = +r.blks_hit + +r.blks_read ? (+r.blks_hit / (+r.blks_hit + +r.blks_read) * 100).toFixed(1) + ' %' : '—';
    host.innerHTML = `<div class="stats">${[[r.conns + ' / ' + r.max, 'conexiones'], [fmtBytes(r.size), 'tamaño de la base'], [r.uptime.replace(/^(\d+) days?/, '$1 d'), 'en marcha'], [hit, 'caché (aciertos)'], [(+r.xact_commit).toLocaleString(), 'commits'], [(+r.xact_rollback).toLocaleString(), 'rollbacks'], [r.deadlocks, 'deadlocks']].map(([b, s]) => `<div class="stat"><b>${esc(b)}</b><span>${s}</span></div>`).join('')}</div>
      <p class="muted" style="margin:-6px 0 14px">${esc(r.version.split(' on ')[0])} · usuario ${esc(r.usr)} · base ${esc(st.active.db)}</p>`;
  } catch (e) { host.innerHTML = ''; }
}
function loadAdminTab() {
  timers.forEach(clearInterval); timers = [];
  const host = $('#adm'); if (!host) return;
  const f = { databases: admDatabases, roles: admRoles, schemas: admSchemas, extensions: admExtensions, objects: admObjects, activity: admActivity, config: admConfig, backup: admBackup, sinfo: sqInfo, smaint: sqMaint, spragma: sqPragma, ...ADM2 }[st.adminTab];
  f(host);
}

/* ---------- tabla genérica con acciones ---------- */
async function admView(host, spec) {
  const state = { q: '' };
  const draw = () => {
    const rows = spec.rows.filter(r => !state.q || Object.values(r).some(v => String(v ?? '').toLowerCase().includes(state.q)));
    const cell = (c, r) => { const t = c.fmt ? c.fmt(r[c.k], r) : r[c.k]; return `<td class="${c.n ? 'n' : ''}" title="${esc(t)}">${esc(t)}</td>`; };
    host.innerHTML = `<div class="adm-bar"><input class="s" placeholder="Buscar…" value="${esc(state.q)}"><span class="muted">${rows.length} de ${spec.rows.length}</span><span class="sp"></span>${(spec.toolbar || []).map((b, i) => `<button class="${b.primary ? 'primary' : ''}" data-tb="${i}">${b.label}</button>`).join('')}<button class="ghost" data-tb="r" title="Actualizar">↻</button></div>
      <div class="card flush"><table class="grid"><thead><tr>${spec.cols.map(c => `<th class="${c.n ? 'n' : ''}">${c.l}</th>`).join('')}${spec.actions ? `<th class="act" style="width:${spec.actW || 190}px"></th>` : ''}</tr></thead><tbody>${
        rows.map(r => `<tr>${spec.cols.map(c => cell(c, r)).join('')}${spec.actions ? `<td class="act">${spec.actions.filter(a => !a.show || a.show(r)).map(a => `<a data-r="${spec.rows.indexOf(r)}" data-a="${a.id}" class="${a.danger ? 'danger' : ''}">${a.label}</a>`).join('')}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${spec.cols.length + 1}" class="muted">${spec.empty || 'Sin elementos.'}</td></tr>`}</tbody></table></div>`;
    const inp = $('.s', host);
    inp.oninput = debounce(() => { state.q = inp.value.toLowerCase(); draw(); const i2 = $('.s', host); i2.focus(); i2.setSelectionRange(1e3, 1e3); }, 120);
    host.onclick = e => {
      const tb = e.target.closest('[data-tb]');
      if (tb) return tb.dataset.tb === 'r' ? load() : spec.toolbar[+tb.dataset.tb].fn(load);
      const a = e.target.dataset.a; if (a) spec.actions.find(x => x.id === a).fn(spec.rows[+e.target.dataset.r], load);
    };
  };
  const load = async () => {
    try { spec.rows = await spec.load(); } catch (e) { host.innerHTML = `<div class="error">${esc(e)}</div>`; return; }
    draw();
  };
  host.innerHTML = '<p class="note">Cargando…</p>'; await load();
}
const doSQL = (sql, msg) => async load => { await sql_(sql); if (msg) toast(msg); await load(); };

/* ---------- bases de datos ---------- */
async function admDatabases(host) {
  const cur = st.active.db;
  admView(host, {
    load: () => rowsOf(`SELECT d.datname AS name, pg_get_userbyid(d.datdba) AS owner, pg_encoding_to_char(d.encoding) AS encoding, d.datcollate AS collation, pg_database_size(d.datname) AS size, d.datconnlimit AS lim, (SELECT count(*) FROM pg_stat_activity a WHERE a.datname=d.datname) AS conns FROM pg_database d WHERE NOT d.datistemplate ORDER BY 1`),
    cols: [{ k: 'name', l: 'Nombre', fmt: v => v === cur ? v + '  (actual)' : v }, { k: 'owner', l: 'Propietario' }, { k: 'encoding', l: 'Codificación' }, { k: 'collation', l: 'Collation' }, { k: 'size', l: 'Tamaño', n: 1, fmt: fmtBytes }, { k: 'conns', l: 'Conexiones', n: 1 }],
    toolbar: [{ label: '+ Crear base de datos', primary: 1, fn: load => createDatabase(load) }],
    actions: [
      { id: 'open', label: 'abrir', show: r => r.name !== cur, fn: r => switchDb(r.name) },
      { id: 'rename', label: 'renombrar', show: r => r.name !== cur, fn: (r, load) => ask('Renombrar base de datos', [{ name: 'n', label: 'Nuevo nombre', value: r.name, required: true }], 'Renombrar', async o => { await sql_(`ALTER DATABASE ${q(r.name)} RENAME TO ${q(o.n)}`); toast('Renombrada'); load(); }) },
      { id: 'drop', label: 'eliminar', danger: 1, show: r => r.name !== cur, fn: (r, load) => confirmDo('Eliminar base de datos', `Se eliminará <b>${esc(r.name)}</b> con todos sus datos y se cerrarán sus conexiones. No se puede deshacer.`, 'Eliminar', async () => { await sql_(`DROP DATABASE ${q(r.name)} WITH (FORCE)`); toast('Base de datos eliminada'); await load(); refreshDbSel(); }) },
    ],
  });
}
async function createDatabase(load) {
  const roles = await pgRoles();
  ask('Crear base de datos', [
    { name: 'n', label: 'Nombre', required: true }, { name: 'o', label: 'Propietario', type: 'select', options: [['', '(el usuario actual)'], ...roles] },
    { name: 'e', label: 'Codificación', type: 'select', value: 'UTF8', options: ['UTF8', 'LATIN1', 'SQL_ASCII', 'WIN1252'] },
    { name: 't', label: 'Plantilla', type: 'select', value: 'template0', options: ['template0', 'template1'] },
    { name: 'l', label: 'Límite de conexiones (-1 = sin límite)', value: '-1' }, { name: 'open', label: 'Abrir la base de datos al crearla', type: 'checkbox', value: true }], 'Crear', async o => {
    await sql_(`CREATE DATABASE ${q(o.n)}${o.o ? ` OWNER ${q(o.o)}` : ''} ENCODING ${lit(o.e)} TEMPLATE ${q(o.t)} CONNECTION LIMIT ${parseInt(o.l) || -1}`);
    toast(`Base de datos «${o.n}» creada`); await load(); await refreshDbSel(); if (o.open) switchDb(o.n);
  });
}

/* ---------- roles ---------- */
const roleFlags = o => [o.login ? 'LOGIN' : 'NOLOGIN', o.su ? 'SUPERUSER' : 'NOSUPERUSER', o.cdb ? 'CREATEDB' : 'NOCREATEDB', o.crole ? 'CREATEROLE' : 'NOCREATEROLE', o.repl ? 'REPLICATION' : 'NOREPLICATION'].join(' ');
const roleFields = (r = {}) => [{ name: 'login', label: 'Puede iniciar sesión (LOGIN)', type: 'checkbox', value: r.login ?? true }, { name: 'su', label: 'Superusuario', type: 'checkbox', value: !!r.su }, { name: 'cdb', label: 'Puede crear bases de datos', type: 'checkbox', value: !!r.cdb }, { name: 'crole', label: 'Puede crear roles', type: 'checkbox', value: !!r.crole }, { name: 'repl', label: 'Replicación', type: 'checkbox', value: !!r.repl }, { name: 'lim', label: 'Límite de conexiones (-1 = sin límite)', value: r.lim ?? '-1' }];
function admRoles(host) {
  admView(host, {
    load: () => rowsOf(`SELECT rolname AS name, rolsuper AS su, rolcanlogin AS login, rolcreatedb AS cdb, rolcreaterole AS crole, rolreplication AS repl, rolconnlimit AS lim, rolvaliduntil::text AS until FROM pg_roles WHERE rolname !~ '^pg_' ORDER BY 1`),
    cols: [{ k: 'name', l: 'Rol' }, { k: 'login', l: 'Login', fmt: yn }, { k: 'su', l: 'Superusuario', fmt: yn }, { k: 'cdb', l: 'Crear BD', fmt: yn }, { k: 'crole', l: 'Crear roles', fmt: yn }, { k: 'repl', l: 'Replicación', fmt: yn }, { k: 'lim', l: 'Límite', n: 1 }, { k: 'until', l: 'Caduca' }],
    toolbar: [{ label: '+ Crear rol', primary: 1, fn: load => ask('Crear rol', [{ name: 'n', label: 'Nombre', required: true }, { name: 'pw', label: 'Contraseña', type: 'password' }, ...roleFields(), { name: 'until', label: 'Válido hasta (opcional)', placeholder: '2027-12-31' }], 'Crear', async o => {
      await sql_(`CREATE ROLE ${q(o.n)} ${roleFlags(o)} CONNECTION LIMIT ${parseInt(o.lim) || -1}${o.pw ? ` PASSWORD ${lit(o.pw)}` : ''}${o.until ? ` VALID UNTIL ${lit(o.until)}` : ''}`); toast('Rol creado'); load();
    }) }],
    actions: [
      { id: 'edit', label: 'editar', fn: (r, load) => ask(`Editar rol ${r.name}`, roleFields(r), 'Guardar', async o => { await sql_(`ALTER ROLE ${q(r.name)} ${roleFlags(o)} CONNECTION LIMIT ${parseInt(o.lim) || -1}`); toast('Rol actualizado'); load(); }) },
      { id: 'pw', label: 'contraseña', fn: r => ask(`Contraseña de ${r.name}`, [{ name: 'pw', label: 'Nueva contraseña', type: 'password', required: true }], 'Cambiar', async o => { await sql_(`ALTER ROLE ${q(r.name)} PASSWORD ${lit(o.pw)}`); toast('Contraseña cambiada'); }) },
      { id: 'drop', label: 'eliminar', danger: 1, fn: (r, load) => {
        const d = modal('Eliminar rol', `<p>¿Eliminar el rol <b>${esc(r.name)}</b>?</p><label class="inline" style="margin-top:12px"><input type="checkbox" name="owned">Eliminar también sus objetos y permisos en esta base (DROP OWNED)</label>`, 'Eliminar', async fd => { await sql_(`${fd.get('owned') ? `DROP OWNED BY ${q(r.name)}; ` : ''}DROP ROLE ${q(r.name)}`); toast('Rol eliminado'); load(); });
        $('.mf .primary', d).classList.add('danger-bg');
      } },
    ],
  });
}

/* ---------- esquemas ---------- */
function admSchemas(host) {
  admView(host, {
    load: () => rowsOf(`SELECT nspname AS name, pg_get_userbyid(nspowner) AS owner, (SELECT count(*) FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind IN ('r','p')) AS tables, (SELECT count(*) FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind='v') AS views FROM pg_namespace n WHERE nspname NOT LIKE 'pg\\_%' AND nspname<>'information_schema' ORDER BY 1`),
    cols: [{ k: 'name', l: 'Esquema' }, { k: 'owner', l: 'Propietario' }, { k: 'tables', l: 'Tablas', n: 1 }, { k: 'views', l: 'Vistas', n: 1 }],
    toolbar: [{ label: '+ Crear esquema', primary: 1, fn: async load => { const roles = await pgRoles(); ask('Crear esquema', [{ name: 'n', label: 'Nombre', required: true }, { name: 'o', label: 'Propietario', type: 'select', options: [['', '(el usuario actual)'], ...roles] }], 'Crear', async o => { await sql_(`CREATE SCHEMA ${q(o.n)}${o.o ? ` AUTHORIZATION ${q(o.o)}` : ''}`); toast('Esquema creado'); await load(); loadTables(); }); } }],
    actions: [
      { id: 'rename', label: 'renombrar', fn: (r, load) => ask('Renombrar esquema', [{ name: 'n', label: 'Nuevo nombre', value: r.name, required: true }], 'Renombrar', async o => { await sql_(`ALTER SCHEMA ${q(r.name)} RENAME TO ${q(o.n)}`); await load(); loadTables(); }) },
      { id: 'drop', label: 'eliminar', danger: 1, fn: (r, load) => {
        const d = modal('Eliminar esquema', `<p>¿Eliminar <b>${esc(r.name)}</b>?</p><label class="inline" style="margin-top:12px"><input type="checkbox" name="cascade">Eliminar también todo su contenido (CASCADE)</label>`, 'Eliminar', async fd => { await sql_(`DROP SCHEMA ${q(r.name)}${fd.get('cascade') ? ' CASCADE' : ''}`); toast('Esquema eliminado'); await load(); loadTables(); });
        $('.mf .primary', d).classList.add('danger-bg');
      } },
    ],
  });
}

/* ---------- extensiones ---------- */
function admExtensions(host) {
  admView(host, {
    load: () => rowsOf(`SELECT e.extname AS name, e.extversion AS version, n.nspname AS schema, c.description FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace LEFT JOIN pg_description c ON c.objoid=e.oid AND c.classoid='pg_extension'::regclass ORDER BY 1`),
    cols: [{ k: 'name', l: 'Extensión' }, { k: 'version', l: 'Versión' }, { k: 'schema', l: 'Esquema' }, { k: 'description', l: 'Descripción' }], actW: 150,
    toolbar: [{ label: '+ Instalar extensión', primary: 1, fn: async load => {
      const av = await rowsOf('SELECT name, default_version, comment FROM pg_available_extensions WHERE installed_version IS NULL ORDER BY name');
      if (!av.length) return toast('No hay extensiones disponibles para instalar');
      ask('Instalar extensión', [{ name: 'n', label: 'Extensión', type: 'select', options: av.map(x => [x.name, `${x.name} ${x.default_version} — ${(x.comment || '').slice(0, 60)}`]) }], 'Instalar', async o => { await sql_(`CREATE EXTENSION IF NOT EXISTS ${q(o.n)}`); toast('Extensión instalada'); load(); });
    } }],
    actions: [
      { id: 'up', label: 'actualizar', fn: (r, load) => doSQL(`ALTER EXTENSION ${q(r.name)} UPDATE`, 'Actualizada')(load).catch(e => toast(String(e))) },
      { id: 'drop', label: 'quitar', danger: 1, show: r => r.name !== 'plpgsql', fn: (r, load) => confirmDo('Quitar extensión', `¿Quitar <b>${esc(r.name)}</b>?`, 'Quitar', doSQL(`DROP EXTENSION ${q(r.name)}`, 'Extensión quitada').bind(null, load)) },
    ],
  });
}

/* ---------- objetos ---------- */
function admObjects(host) {
  host.innerHTML = `<div class="seg" id="objk" style="margin-bottom:12px">${OBJ_KINDS.map(([k, l]) => `<button data-k="${k}" class="${(st.objKind ||= 'views') === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="objv"></div>`;
  $('#objk').onclick = e => { const k = e.target.dataset.k; if (k) { st.objKind = k; admObjects(host); } };
  const v = $('#objv'), sys = "NOT IN ('pg_catalog','information_schema')", showSQL = (title, sql) => {
    const d = modal(title, `<pre class="ddl">${esc(sql)}</pre><div class="row"><button type="button" id="o-copy">Copiar</button><button type="button" id="o-open">Abrir en el editor</button></div>`, null, null, true);
    $('#o-copy', d).onclick = () => navigator.clipboard?.writeText(sql).then(() => toast('Copiado')); $('#o-open', d).onclick = () => { d.close(); newTab('query', { title, sql }); };
  };
  const drop = (kind, nm) => (r, load) => confirmDo(`Eliminar ${kind.toLowerCase()}`, `¿Eliminar <b>${esc(nm(r))}</b>?`, 'Eliminar', async () => { await sql_(`DROP ${kind} ${nm(r, true)}`); toast('Eliminado'); await load(); loadTables(); });
  const S = {
    views: { load: () => rowsOf(`SELECT schemaname AS schema, viewname AS name, viewowner AS owner FROM pg_views WHERE schemaname ${sys} ORDER BY 1,2`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Vista' }, { k: 'owner', l: 'Propietario' }],
      toolbar: [{ label: '+ Crear vista', primary: 1, fn: load => ask('Crear vista', [{ name: 'n', label: 'Nombre (esquema.nombre)', value: 'public.', required: true }, { name: 's', label: 'Consulta SELECT', type: 'textarea', rows: 6, required: true }], 'Crear', async o => { await sql_(`CREATE OR REPLACE VIEW ${o.n.split('.').map(q).join('.')} AS ${o.s}`); toast('Vista creada'); await load(); loadTables(); }) }],
      actions: [{ id: 'def', label: 'definición', fn: async r => showSQL(r.name, `CREATE OR REPLACE VIEW ${qn(r.schema, r.name)} AS\n${(await sql_(`SELECT pg_get_viewdef(${lit(qn(r.schema, r.name))}::regclass, true)`)).rows[0][0]}`) }, { id: 'drop', label: 'eliminar', danger: 1, fn: drop('VIEW', (r, f) => f ? qn(r.schema, r.name) : r.name) }] },
    matviews: { load: () => rowsOf(`SELECT schemaname AS schema, matviewname AS name, matviewowner AS owner, ispopulated AS populated FROM pg_matviews ORDER BY 1,2`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Vista materializada' }, { k: 'owner', l: 'Propietario' }, { k: 'populated', l: 'Poblada', fmt: yn }],
      actions: [{ id: 'ref', label: 'refrescar', fn: (r, load) => doSQL(`REFRESH MATERIALIZED VIEW ${qn(r.schema, r.name)}`, 'Refrescada')(load).catch(e => toast(String(e))) }, { id: 'drop', label: 'eliminar', danger: 1, fn: drop('MATERIALIZED VIEW', (r, f) => f ? qn(r.schema, r.name) : r.name) }] },
    functions: { load: () => rowsOf(`SELECT p.oid::text AS oid, n.nspname AS schema, p.proname AS name, pg_get_function_identity_arguments(p.oid) AS args, l.lanname AS lang, p.prokind AS kind FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang WHERE n.nspname ${sys} ORDER BY 2,3`),
      cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Nombre' }, { k: 'args', l: 'Argumentos' }, { k: 'lang', l: 'Lenguaje' }, { k: 'kind', l: 'Tipo', fmt: v => ({ f: 'función', p: 'procedimiento', a: 'agregada', w: 'ventana' }[v] || v) }],
      toolbar: [{ label: '+ Nueva función', primary: 1, fn: () => newTab('query', { title: 'Nueva función', sql: `CREATE OR REPLACE FUNCTION public.mi_funcion(a integer)\nRETURNS integer\nLANGUAGE plpgsql\nAS $$\nBEGIN\n  RETURN a + 1;\nEND;\n$$;` }) }],
      actions: [{ id: 'def', label: 'definición', fn: async r => showSQL(r.name, (await sql_(`SELECT pg_get_functiondef(${r.oid}::oid)`)).rows[0][0]) }, { id: 'drop', label: 'eliminar', danger: 1, fn: drop('FUNCTION', (r, f) => f ? `${qn(r.schema, r.name)}(${r.args})` : r.name) }] },
    sequences: { load: () => rowsOf(`SELECT schemaname AS schema, sequencename AS name, last_value, start_value AS start, increment_by AS inc, max_value AS max FROM pg_sequences ORDER BY 1,2`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Secuencia' }, { k: 'last_value', l: 'Último valor', n: 1 }, { k: 'start', l: 'Inicio', n: 1 }, { k: 'inc', l: 'Incremento', n: 1 }, { k: 'max', l: 'Máximo', n: 1 }],
      toolbar: [{ label: '+ Crear secuencia', primary: 1, fn: load => ask('Crear secuencia', [{ name: 'n', label: 'Nombre (esquema.nombre)', value: 'public.', required: true }, { name: 's', label: 'Inicio', value: '1' }, { name: 'i', label: 'Incremento', value: '1' }], 'Crear', async o => { await sql_(`CREATE SEQUENCE ${o.n.split('.').map(q).join('.')} START ${parseInt(o.s) || 1} INCREMENT ${parseInt(o.i) || 1}`); toast('Secuencia creada'); load(); }) }],
      actions: [{ id: 'set', label: 'fijar valor', fn: (r, load) => ask('Fijar valor', [{ name: 'v', label: 'Siguiente valor', value: r.last_value ? +r.last_value + 1 : r.start, required: true }], 'Fijar', async o => { await sql_(`SELECT setval(${lit(qn(r.schema, r.name))}, ${parseInt(o.v)}, false)`); toast('Valor fijado'); load(); }) }, { id: 'drop', label: 'eliminar', danger: 1, fn: drop('SEQUENCE', (r, f) => f ? qn(r.schema, r.name) : r.name) }] },
    triggers: { load: () => rowsOf(`SELECT n.nspname AS schema, c.relname AS "table", t.tgname AS name, pg_get_triggerdef(t.oid) AS def, t.tgenabled AS en FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal ORDER BY 1,2,3`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'table', l: 'Tabla' }, { k: 'name', l: 'Disparador' }, { k: 'def', l: 'Definición' }],
      actions: [{ id: 'def', label: 'ver', fn: r => showSQL(r.name, r.def + ';') }, { id: 'drop', label: 'eliminar', danger: 1, fn: (r, load) => confirmDo('Eliminar disparador', `¿Eliminar <b>${esc(r.name)}</b>?`, 'Eliminar', doSQL(`DROP TRIGGER ${q(r.name)} ON ${qn(r.schema, r.table)}`, 'Eliminado').bind(null, load)) }] },
    indexes: { load: () => rowsOf(`SELECT schemaname AS schema, tablename AS "table", indexname AS name, indexdef AS def, pg_relation_size(quote_ident(schemaname)||'.'||quote_ident(indexname)) AS size FROM pg_indexes WHERE schemaname ${sys} ORDER BY 1,2,3`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'table', l: 'Tabla' }, { k: 'name', l: 'Índice' }, { k: 'size', l: 'Tamaño', n: 1, fmt: fmtBytes }, { k: 'def', l: 'Definición' }],
      actions: [{ id: 're', label: 'reindexar', fn: (r, load) => doSQL(`REINDEX INDEX ${qn(r.schema, r.name)}`, 'Reindexado')(load).catch(e => toast(String(e))) }, { id: 'drop', label: 'eliminar', danger: 1, fn: drop('INDEX', (r, f) => f ? qn(r.schema, r.name) : r.name) }] },
  };
  admView(v, { actW: 200, ...S[st.objKind] });
}

/* ---------- actividad ---------- */
async function admActivity(host) {
  host.innerHTML = `<div class="row wrap" style="margin-bottom:10px"><label class="inline"><input type="checkbox" id="auto" checked>Actualizar cada 5 s</label><span class="grow"></span><button id="rf">Actualizar</button></div><div id="act"></div><h3 class="sec-h">Bloqueos</h3><div id="lck"></div>`;
  const sess = () => admView($('#act'), {
    load: () => rowsOf(`SELECT pid, usename AS "user", datname AS db, state, application_name AS app, date_trunc('second', now()-query_start)::text AS duration, wait_event AS wait, left(query, 300) AS query FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND datname IS NOT NULL ORDER BY query_start NULLS LAST`),
    cols: [{ k: 'pid', l: 'PID', n: 1 }, { k: 'user', l: 'Usuario' }, { k: 'db', l: 'Base' }, { k: 'state', l: 'Estado' }, { k: 'duration', l: 'Duración' }, { k: 'wait', l: 'Espera' }, { k: 'query', l: 'Consulta' }], empty: 'Sin sesiones activas.', actW: 130,
    actions: [{ id: 'c', label: 'cancelar', fn: (r, load) => doSQL(`SELECT pg_cancel_backend(${+r.pid})`, 'Consulta cancelada')(load) }, { id: 't', label: 'terminar', danger: 1, fn: (r, load) => confirmDo('Terminar sesión', `¿Cerrar la sesión <b>${r.pid}</b> (${esc(r.user)})?`, 'Terminar', doSQL(`SELECT pg_terminate_backend(${+r.pid})`, 'Sesión terminada').bind(null, load)) }],
  });
  const lck = () => admView($('#lck'), { load: () => rowsOf(`SELECT l.pid, l.locktype AS type, l.mode, l.granted, c.relname AS relation FROM pg_locks l LEFT JOIN pg_class c ON c.oid=l.relation WHERE l.pid<>pg_backend_pid() ORDER BY l.granted, l.pid`), cols: [{ k: 'pid', l: 'PID', n: 1 }, { k: 'type', l: 'Tipo' }, { k: 'mode', l: 'Modo' }, { k: 'granted', l: 'Concedido', fmt: v => v === 't' ? 'sí' : 'NO' }, { k: 'relation', l: 'Relación' }], empty: 'Sin bloqueos.' });
  const all = () => { sess(); lck(); admCards(); };
  all(); $('#rf').onclick = all;
  const arm = () => { timers.forEach(clearInterval); timers = []; if ($('#auto')?.checked) every(() => { if ($('#act')) all(); }, 5000); };
  $('#auto').onchange = arm; arm();
}

/* ---------- configuración ---------- */
function admConfig(host) {
  admView(host, {
    load: () => rowsOf(`SELECT name, setting, unit, category, short_desc AS description, context, source FROM pg_settings ORDER BY category, name`),
    cols: [{ k: 'name', l: 'Parámetro' }, { k: 'setting', l: 'Valor' }, { k: 'unit', l: 'Unidad' }, { k: 'category', l: 'Categoría' }, { k: 'context', l: 'Contexto' }, { k: 'source', l: 'Origen' }, { k: 'description', l: 'Descripción' }], actW: 130,
    actions: [
      { id: 'edit', label: 'editar', show: r => r.context !== 'internal', fn: (r, load) => ask(`Editar ${r.name}`, [{ name: 'v', label: `Valor${r.unit ? ' (' + r.unit + ')' : ''}`, value: r.setting }], 'Guardar', async o => {
        await sql_(`ALTER SYSTEM SET ${q(r.name)} = ${lit(o.v)}`); await sql_('SELECT pg_reload_conf()'); toast(r.context === 'postmaster' ? 'Guardado: requiere reiniciar el servidor' : 'Guardado y recargado'); load();
      }) },
      { id: 'reset', label: 'restablecer', show: r => r.source === 'configuration file' || r.source === 'override', fn: (r, load) => doSQL(`ALTER SYSTEM RESET ${q(r.name)}; SELECT pg_reload_conf()`, 'Restablecido')(load).catch(e => toast(String(e))) },
    ],
  });
}

/* ---------- copias de seguridad (pg_dump / pg_restore / psql) ---------- */
function admBackup(host) {
  const log = (el, r) => { el.hidden = false; el.textContent = (r.code === 0 ? '✓ Terminado' : `✗ Error (código ${r.code})`) + (r.path ? `\nArchivo: ${r.path}` : '') + (r.output ? '\n\n' + r.output.trim().slice(-3000) : ''); };
  host.innerHTML = `<div class="grid2">
    <section class="card"><h3>Crear copia de seguridad</h3><p class="muted">Usa <code>pg_dump</code> y guarda el archivo en Descargas.</p>
      <div class="form"><label>Formato<select id="b-fmt"><option value="p">SQL plano (.sql)</option><option value="c">Personalizado (.dump)</option><option value="t">Tar (.tar)</option></select></label>
      <label class="inline"><input type="checkbox" id="b-schema">Solo estructura (sin datos)</label>
      <label class="inline"><input type="checkbox" id="b-owner" checked>Sin propietarios (--no-owner)</label>
      <label class="inline"><input type="checkbox" id="b-clean">Incluir DROP antes de CREATE (--clean)</label></div>
      <button class="primary" id="b-go">Crear copia de «${esc(st.active.db)}»</button><pre class="ddl" id="b-log" hidden></pre></section>
    <section class="card"><h3>Restaurar</h3><p class="muted">Archivos <code>.sql</code> (psql) o <code>.dump</code> / <code>.tar</code> (pg_restore) en la base «${esc(st.active.db)}».</p>
      <label class="drop" id="r-drop"><input type="file" id="r-file" accept=".sql,.dump,.backup,.tar" hidden><b>Elige un archivo</b><span class="muted">o arrástralo aquí</span></label>
      <p id="r-name" class="muted"></p><label class="inline"><input type="checkbox" id="r-clean">Eliminar objetos existentes antes de restaurar (--clean)</label>
      <button class="danger" id="r-go" disabled>Restaurar</button><pre class="ddl" id="r-log" hidden></pre></section></div>
    <p class="muted">¿No tienes las herramientas de PostgreSQL instaladas? En <a data-act="goto-io">Importar / exportar</a> puedes generar y cargar volcados SQL sin ellas.</p>`;
  $('#b-go').onclick = async e => {
    const f = $('#b-fmt').value, ext = { p: 'sql', c: 'dump', t: 'tar' }[f], args = ['-F', f, '-f', '{out}'];
    if ($('#b-schema').checked) args.push('--schema-only'); if ($('#b-owner').checked) args.push('--no-owner'); if ($('#b-clean').checked) args.push('--clean', '--if-exists');
    e.target.disabled = true; $('#b-log').hidden = false; $('#b-log').textContent = 'Creando copia…';
    try { log($('#b-log'), await invoke('pg_tool', { tool: 'pg_dump', cfg: st.active.cfg, args, outName: `${slug(st.active.db)}-${stamp()}.${ext}` })); } catch (x) { $('#b-log').textContent = String(x); }
    e.target.disabled = false;
  };
  let file; const pick = f => { file = f; $('#r-name').textContent = f ? `Archivo: ${f.name} (${fmtBytes(f.size)})` : ''; $('#r-go').disabled = !f; };
  $('#r-file').onchange = e => pick(e.target.files[0]);
  const dz = $('#r-drop'); dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); pick(e.dataTransfer.files[0]); };
  $('#r-go').onclick = () => confirmDo('Restaurar copia', `Se aplicará <b>${esc(file.name)}</b> sobre la base «${esc(st.active.db)}». ¿Continuar?`, 'Restaurar', async () => {
    const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
    const sqlf = /\.sql$/i.test(file.name), clean = $('#r-clean').checked;
    $('#r-log').hidden = false; $('#r-log').textContent = 'Restaurando…';
    try { log($('#r-log'), await invoke('pg_tool', { tool: sqlf ? 'psql' : 'pg_restore', cfg: st.active.cfg, args: sqlf ? ['-f', '{in}'] : ['--no-owner', ...(clean ? ['--clean', '--if-exists'] : []), '{in}'], inputB64: b64 })); loadTables(); } catch (x) { $('#r-log').textContent = String(x); }
  });
}

/* ---------- SQLite ---------- */
const PRAGMAS = ['journal_mode', 'synchronous', 'foreign_keys', 'cache_size', 'page_size', 'page_count', 'freelist_count', 'encoding', 'user_version', 'auto_vacuum', 'busy_timeout'];
async function sqInfo(host) {
  try {
    const vals = {}; for (const p of PRAGMAS) vals[p] = (await sql_(`PRAGMA ${p}`)).rows[0]?.[0];
    const ver = (await sql_('SELECT sqlite_version()')).rows[0][0];
    host.innerHTML = `<div class="stats"><div class="stat"><b>${fmtBytes(vals.page_size * vals.page_count)}</b><span>tamaño</span></div><div class="stat"><b>${st.tables.filter(t => t.kind === 'table').length}</b><span>tablas</span></div><div class="stat"><b>${esc(ver)}</b><span>versión SQLite</span></div><div class="stat"><b>${vals.freelist_count}</b><span>páginas libres</span></div></div>
      <div class="card"><h3>Base de datos</h3><table class="grid kv"><tbody><tr><td>Archivo</td><td>${esc(st.active.cfg.path)}</td></tr>${PRAGMAS.map(p => `<tr><td>${p}</td><td>${esc(vals[p])}</td></tr>`).join('')}</tbody></table></div>`;
  } catch (e) { host.innerHTML = `<div class="error">${esc(e)}</div>`; }
}
function sqMaint(host) {
  const tools = [['PRAGMA integrity_check', 'Comprobar integridad', 'Verifica que el archivo no está corrupto.'], ['PRAGMA foreign_key_check', 'Comprobar claves foráneas', 'Lista filas que violan restricciones.'], ['VACUUM', 'VACUUM', 'Reconstruye el archivo y recupera espacio.'], ['ANALYZE', 'ANALYZE', 'Actualiza las estadísticas del optimizador.'], ['PRAGMA optimize', 'Optimizar', 'Ejecuta ANALYZE donde haga falta.'], ['REINDEX', 'REINDEX', 'Reconstruye todos los índices.'], ['PRAGMA wal_checkpoint(TRUNCATE)', 'Checkpoint WAL', 'Vuelca el WAL al archivo principal.']];
  host.innerHTML = `<div class="fmts">${tools.map(([s, l, d], i) => `<button data-i="${i}"><b>${l}</b><span>${d}</span></button>`).join('')}</div><pre class="ddl" id="m-out" hidden></pre>`;
  host.onclick = async e => {
    const i = e.target.closest('[data-i]')?.dataset.i; if (i === undefined) return;
    const out = $('#m-out'); out.hidden = false; out.textContent = 'Ejecutando…';
    try { const r = await sql_(tools[i][0]); out.textContent = r.columns.length ? (r.rows.length ? r.rows.map(x => x.join(' | ')).join('\n') : 'Sin problemas ✓') : 'Listo ✓'; } catch (x) { out.textContent = String(x); }
  };
}
function sqPragma(host) {
  const opts = { journal_mode: ['delete', 'wal', 'truncate', 'persist', 'memory', 'off'], synchronous: [['0', 'OFF'], ['1', 'NORMAL'], ['2', 'FULL'], ['3', 'EXTRA']], foreign_keys: [['0', 'desactivadas'], ['1', 'activadas']] };
  (async () => {
    const cur = {}; for (const k of ['journal_mode', 'synchronous', 'foreign_keys', 'cache_size', 'busy_timeout']) cur[k] = String((await sql_(`PRAGMA ${k}`)).rows[0][0]);
    host.innerHTML = `<div class="card"><h3>Opciones de la conexión</h3><p class="muted">Se aplican a esta sesión (journal_mode es persistente).</p><div class="form">${Object.entries(opts).map(([k, o]) => `<label>${k}<select data-p="${k}">${o.map(x => { const [v, l] = Array.isArray(x) ? x : [x, x]; return `<option value="${v}" ${String(v).toLowerCase() === cur[k].toLowerCase() ? 'selected' : ''}>${l}</option>`; }).join('')}</select></label>`).join('')}
      <label>cache_size (páginas; negativo = KiB)<input data-p="cache_size" value="${esc(cur.cache_size)}"></label><label>busy_timeout (ms)<input data-p="busy_timeout" value="${esc(cur.busy_timeout)}"></label></div></div>`;
    host.onchange = async e => { const p = e.target.dataset.p; if (!p) return; try { await sql_(`PRAGMA ${p} = ${/^-?\d+$/.test(e.target.value) ? e.target.value : e.target.value}`); toast(`${p} actualizado`); } catch (x) { toast(String(x)); } };
  })().catch(e => (host.innerHTML = `<div class="error">${esc(e)}</div>`));
}
