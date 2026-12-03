/* Pestañas extra de «Servidor» (estilo pgAdmin): panel en vivo, tipos, consultas lentas, diagnóstico,
   replicación, tablespaces y reglas de acceso (pg_hba). */

/* ---------- panel en vivo (muestreo ligero cada 3 s, 60 muestras) ---------- */
function lineChart(series, { unit = '', h = 90, fill = true } = {}) {
  const n = Math.max(...series.map(s => s.v.length), 2), max = Math.max(1e-9, ...series.flatMap(s => s.v)) * 1.15, W = 300;
  const pts = v => v.map((y, i) => `${(i / (n - 1) * W).toFixed(1)},${(h - 4 - y / max * (h - 10)).toFixed(1)}`).join(' ');
  const last = series.map(s => s.v.at(-1) ?? 0);
  return `<div class="lc"><svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" width="100%" height="${h}"><line x1="0" x2="${W}" y1="${h - 4}" y2="${h - 4}" class="lax"/>${series.map((s, k) => `${fill && k === 0 ? `<polygon points="0,${h - 4} ${pts(s.v)} ${(s.v.length - 1) / (n - 1) * W},${h - 4}" fill="${PAL[s.c ?? k]}" opacity=".13"/>` : ''}<polyline points="${pts(s.v)}" fill="none" stroke="${PAL[s.c ?? k]}" stroke-width="1.8" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
    <div class="lleg">${series.map((s, k) => `<span><i style="background:${PAL[s.c ?? k]}"></i>${esc(s.l)} <b>${(+last[k].toFixed(last[k] < 10 ? 1 : 0)).toLocaleString()}${unit}</b></span>`).join('')}</div></div>`;
}
ADM2.panel = async host => {
  const S = { prev: null, t: [], tx: [], rd: [], wr: [], hit: [], act: [], tot: [] }, push = (k, v) => { S[k].push(v); if (S[k].length > 60) S[k].shift(); };
  host.innerHTML = `<div class="dash" id="pn"></div><p class="muted">Muestreo cada 3 s mientras esta pestaña está abierta (no consume nada más).</p>`;
  const tick = async () => {
    if (!$('#pn')) return;
    try {
      const [r] = await rowsOf(`SELECT (xact_commit+xact_rollback) tx, tup_returned+tup_fetched rd, tup_inserted+tup_updated+tup_deleted wr, blks_hit, blks_read, (SELECT count(*) FROM pg_stat_activity) tot, (SELECT count(*) FROM pg_stat_activity WHERE state='active') act FROM pg_stat_database WHERE datname=current_database()`), now = performance.now(), p = S.prev;
      if (p) { const dt = (now - p.t) / 1000, d = k => Math.max(0, (+r[k] - +p[k]) / dt), hr = (+r.blks_hit - +p.blks_hit), rr = (+r.blks_read - +p.blks_read); push('tx', d('tx')); push('rd', d('rd')); push('wr', d('wr')); push('hit', hr + rr ? hr / (hr + rr) * 100 : 100); push('act', +r.act); push('tot', +r.tot); }
      S.prev = { ...r, t: now };
      $('#pn').innerHTML = [['Transacciones / s', lineChart([{ l: 'tx/s', v: S.tx }], { unit: '' })], ['Filas leídas / s', lineChart([{ l: 'leídas', v: S.rd, c: 1 }])], ['Filas escritas / s', lineChart([{ l: 'escritas', v: S.wr, c: 2 }])], ['Sesiones', lineChart([{ l: 'totales', v: S.tot, c: 3 }, { l: 'activas', v: S.act, c: 0 }], { fill: false })], ['Caché de bloques', lineChart([{ l: 'aciertos', v: S.hit, c: 5 }], { unit: ' %' })]].map(([t, c]) => `<div class="card"><h3>${t}</h3>${c}</div>`).join('');
    } catch (e) { $('#pn').innerHTML = `<div class="error">${esc(e)}</div>`; }
  };
  await tick(); every(tick, 3000);
};

/* ---------- tipos (enum / dominio / compuesto) ---------- */
ADM2.types = host => admView(host, {
  load: () => rowsOf(`SELECT n.nspname AS schema, t.typname AS name, CASE t.typtype WHEN 'e' THEN 'enum' WHEN 'd' THEN 'dominio' ELSE 'compuesto' END AS kind,
      CASE t.typtype WHEN 'e' THEN (SELECT string_agg(e.enumlabel, ', ' ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid=t.oid) WHEN 'd' THEN format_type(t.typbasetype, t.typtypmod) || COALESCE(' ' || (SELECT string_agg(pg_get_constraintdef(c.oid), ' ') FROM pg_constraint c WHERE c.contypid=t.oid), '')
      ELSE (SELECT string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=t.typrelid AND a.attnum>0 AND NOT a.attisdropped) END AS detail
    FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND (t.typtype IN ('e','d') OR (t.typtype='c' AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=t.typrelid AND c.relkind='c'))) ORDER BY 1,2`),
  cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Nombre' }, { k: 'kind', l: 'Clase' }, { k: 'detail', l: 'Definición' }], actW: 170,
  toolbar: [
    { label: '+ Crear enum', primary: 1, fn: load => ask('Crear tipo enumerado', [{ name: 'n', label: 'Nombre (esquema.nombre)', value: 'public.', required: true }, { name: 'v', label: 'Valores separados por coma', placeholder: 'activo, inactivo, pendiente', required: true }], 'Crear', async o => { await sql_(`CREATE TYPE ${o.n.split('.').map(q).join('.')} AS ENUM (${o.v.split(',').map(x => lit(x.trim())).filter(x => x !== "''").join(', ')})`); toast('Tipo creado'); load(); }) },
    { label: '+ Crear dominio', fn: load => ask('Crear dominio', [{ name: 'n', label: 'Nombre (esquema.nombre)', value: 'public.', required: true }, { name: 't', label: 'Tipo base', value: 'text', required: true }, { name: 'c', label: 'CHECK (opcional)', placeholder: "VALUE ~ '^[0-9]+$'" }], 'Crear', async o => { await sql_(`CREATE DOMAIN ${o.n.split('.').map(q).join('.')} AS ${o.t}${o.c ? ` CHECK (${o.c})` : ''}`); toast('Dominio creado'); load(); }) }],
  actions: [
    { id: 'val', label: '+ valor', show: r => r.kind === 'enum', fn: (r, load) => ask('Añadir valor', [{ name: 'v', label: 'Nuevo valor', required: true }], 'Añadir', async o => { await sql_(`ALTER TYPE ${qn(r.schema, r.name)} ADD VALUE ${lit(o.v)}`); toast('Valor añadido'); load(); }) },
    { id: 'drop', label: 'eliminar', danger: 1, fn: (r, load) => confirmDo('Eliminar tipo', `¿Eliminar <b>${esc(r.name)}</b>?`, 'Eliminar', doSQL(`DROP ${r.kind === 'dominio' ? 'DOMAIN' : 'TYPE'} ${qn(r.schema, r.name)}`, 'Eliminado').bind(null, load)) }],
});

/* ---------- consultas lentas (pg_stat_statements) ---------- */
ADM2.stmts = async host => {
  const has = (await rowsOf("SELECT 1 FROM pg_extension WHERE extname='pg_stat_statements'")).length;
  if (!has) { host.innerHTML = `<div class="card"><h3>Estadísticas de consultas</h3><p class="muted">La extensión <code>pg_stat_statements</code> registra el tiempo y las llamadas de cada consulta. Requiere <code>shared_preload_libraries = 'pg_stat_statements'</code> en el servidor y reiniciarlo.</p><button class="primary" id="ps-i">Instalar extensión</button><p class="err" id="ps-e"></p></div>`;
    $('#ps-i').onclick = async () => { try { await sql_('CREATE EXTENSION pg_stat_statements'); await sql_('SELECT count(*) FROM pg_stat_statements'); toast('Extensión instalada'); ADM2.stmts(host); } catch (e) { $('#ps-e').textContent = String(e); } }; return; }
  const ver = +(await sql_("SHOW server_version_num")).rows[0][0], T = ver >= 130000 ? ['total_exec_time', 'mean_exec_time'] : ['total_time', 'mean_time'];
  admView(host, {
    load: () => rowsOf(`SELECT left(query, 400) AS query, calls, round(${T[0]}::numeric, 1) AS total, round(${T[1]}::numeric, 2) AS mean, rows, round(100.0*shared_blks_hit/NULLIF(shared_blks_hit+shared_blks_read,0),1) AS hit FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) ORDER BY ${T[0]} DESC LIMIT 200`),
    cols: [{ k: 'query', l: 'Consulta' }, { k: 'calls', l: 'Llamadas', n: 1 }, { k: 'total', l: 'Total (ms)', n: 1 }, { k: 'mean', l: 'Media (ms)', n: 1 }, { k: 'rows', l: 'Filas', n: 1 }, { k: 'hit', l: 'Caché %', n: 1 }], actW: 90,
    toolbar: [{ label: 'Restablecer estadísticas', fn: load => confirmDo('Restablecer', 'Se borrarán las estadísticas acumuladas.', 'Restablecer', doSQL('SELECT pg_stat_statements_reset()', 'Estadísticas restablecidas').bind(null, load)) }],
    actions: [{ id: 'o', label: 'abrir', fn: r => newTab('query', { title: 'Consulta lenta', sql: r.query }) }],
  });
};

/* ---------- diagnóstico ---------- */
ADM2.diag = host => {
  host.innerHTML = '<h3 class="sec-h" style="margin-top:0">Índices sin uso</h3><div id="d1"></div><h3 class="sec-h">Tablas con filas muertas</h3><div id="d2"></div><h3 class="sec-h">Tablas sin clave primaria</h3><div id="d3"></div><h3 class="sec-h">Lecturas secuenciales frecuentes</h3><div id="d4"></div>';
  const sys = "NOT IN ('pg_catalog','information_schema','pg_toast')";
  admView($('#d1'), { load: () => rowsOf(`SELECT s.schemaname AS schema, s.relname AS "table", s.indexrelname AS name, pg_relation_size(s.indexrelid) AS size FROM pg_stat_user_indexes s JOIN pg_index i ON i.indexrelid=s.indexrelid WHERE s.idx_scan=0 AND NOT i.indisunique AND NOT i.indisprimary ORDER BY size DESC LIMIT 100`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'table', l: 'Tabla' }, { k: 'name', l: 'Índice' }, { k: 'size', l: 'Tamaño', n: 1, fmt: fmtBytes }], empty: '✓ Todos los índices se han usado.', actW: 90,
    actions: [{ id: 'drop', label: 'eliminar', danger: 1, fn: (r, load) => confirmDo('Eliminar índice', `¿Eliminar <b>${esc(r.name)}</b>? No se ha usado desde el último reinicio de estadísticas.`, 'Eliminar', doSQL(`DROP INDEX ${qn(r.schema, r.name)}`, 'Índice eliminado').bind(null, load)) }] });
  admView($('#d2'), { load: () => rowsOf(`SELECT schemaname AS schema, relname AS name, n_live_tup AS live, n_dead_tup AS dead, round(100.0*n_dead_tup/NULLIF(n_live_tup+n_dead_tup,0),1) AS pct, COALESCE(last_autovacuum, last_vacuum)::text AS last FROM pg_stat_user_tables WHERE n_dead_tup>0 ORDER BY n_dead_tup DESC LIMIT 100`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Tabla' }, { k: 'live', l: 'Vivas', n: 1 }, { k: 'dead', l: 'Muertas', n: 1 }, { k: 'pct', l: '% muertas', n: 1 }, { k: 'last', l: 'Último vacuum', fmt: v => v ? v.slice(0, 19) : 'nunca' }], empty: '✓ Sin filas muertas.', actW: 100,
    actions: [{ id: 'v', label: 'VACUUM', fn: (r, load) => doSQL(`VACUUM ANALYZE ${qn(r.schema, r.name)}`, 'VACUUM completado')(load).catch(e => toast(String(e))) }] });
  admView($('#d3'), { load: () => rowsOf(`SELECT n.nspname AS schema, c.relname AS name, c.reltuples::bigint AS rows FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname ${sys} AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='p') ORDER BY 1,2`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Tabla' }, { k: 'rows', l: 'Filas (aprox.)', n: 1 }], empty: '✓ Todas las tablas tienen clave primaria.', actW: 90,
    actions: [{ id: 'o', label: 'abrir', fn: r => openTable(st.tables.find(t => t.name === r.name && t.schema === r.schema) || st.tables[0], 'structure') }] });
  admView($('#d4'), { load: () => rowsOf(`SELECT schemaname AS schema, relname AS name, seq_scan, idx_scan, n_live_tup AS rows FROM pg_stat_user_tables WHERE seq_scan>100 AND n_live_tup>1000 AND seq_scan > COALESCE(idx_scan,0)*2 ORDER BY seq_scan DESC LIMIT 50`), cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Tabla' }, { k: 'seq_scan', l: 'Seq scans', n: 1 }, { k: 'idx_scan', l: 'Index scans', n: 1 }, { k: 'rows', l: 'Filas', n: 1 }], empty: '✓ Sin patrones sospechosos.' });
};

/* ---------- replicación ---------- */
ADM2.repl = host => {
  host.innerHTML = '<h3 class="sec-h" style="margin-top:0">Publicaciones</h3><div id="r1"></div><h3 class="sec-h">Slots de replicación</h3><div id="r2"></div><h3 class="sec-h">Réplicas conectadas</h3><div id="r3"></div><h3 class="sec-h">Suscripciones</h3><div id="r4"></div>';
  admView($('#r1'), { load: () => rowsOf(`SELECT p.pubname AS name, pg_get_userbyid(p.pubowner) AS owner, p.puballtables AS "all", p.pubinsert AS ins, p.pubupdate AS upd, p.pubdelete AS del, (SELECT count(*) FROM pg_publication_tables t WHERE t.pubname=p.pubname) AS tables FROM pg_publication p ORDER BY 1`), cols: [{ k: 'name', l: 'Nombre' }, { k: 'owner', l: 'Propietario' }, { k: 'all', l: 'Todas las tablas', fmt: yn }, { k: 'ins', l: 'INSERT', fmt: yn }, { k: 'upd', l: 'UPDATE', fmt: yn }, { k: 'del', l: 'DELETE', fmt: yn }, { k: 'tables', l: 'Tablas', n: 1 }], empty: 'Sin publicaciones.', actW: 90,
    toolbar: [{ label: '+ Crear publicación', primary: 1, fn: load => ask('Crear publicación', [{ name: 'n', label: 'Nombre', required: true }, { name: 't', label: 'Tablas (coma) — vacío = todas', placeholder: 'public.clientes, public.pedidos' }], 'Crear', async o => { await sql_(`CREATE PUBLICATION ${q(o.n)} ${o.t.trim() ? 'FOR TABLE ' + o.t.split(',').map(x => x.trim().split('.').map(q).join('.')).join(', ') : 'FOR ALL TABLES'}`); toast('Publicación creada'); load(); }) }],
    actions: [{ id: 'drop', label: 'eliminar', danger: 1, fn: (r, load) => confirmDo('Eliminar publicación', `¿Eliminar <b>${esc(r.name)}</b>?`, 'Eliminar', doSQL(`DROP PUBLICATION ${q(r.name)}`, 'Eliminada').bind(null, load)) }] });
  admView($('#r2'), { load: () => rowsOf(`SELECT slot_name AS name, plugin, slot_type AS type, database, active, restart_lsn::text AS lsn FROM pg_replication_slots ORDER BY 1`), cols: [{ k: 'name', l: 'Slot' }, { k: 'plugin', l: 'Plugin' }, { k: 'type', l: 'Tipo' }, { k: 'database', l: 'Base' }, { k: 'active', l: 'Activo', fmt: yn }, { k: 'lsn', l: 'restart_lsn' }], empty: 'Sin slots.', actW: 90,
    toolbar: [{ label: '+ Crear slot lógico', fn: load => ask('Crear slot', [{ name: 'n', label: 'Nombre', required: true }, { name: 'p', label: 'Plugin', value: 'pgoutput' }], 'Crear', async o => { await sql_(`SELECT pg_create_logical_replication_slot(${lit(o.n)}, ${lit(o.p)})`); toast('Slot creado'); load(); }) }],
    actions: [{ id: 'drop', label: 'eliminar', danger: 1, show: r => !yn(r.active), fn: (r, load) => confirmDo('Eliminar slot', `¿Eliminar <b>${esc(r.name)}</b>?`, 'Eliminar', doSQL(`SELECT pg_drop_replication_slot(${lit(r.name)})`, 'Eliminado').bind(null, load)) }] });
  admView($('#r3'), { load: () => rowsOf(`SELECT pid, usename AS "user", application_name AS app, client_addr::text AS addr, state, sync_state AS sync, replay_lag::text AS lag FROM pg_stat_replication`), cols: [{ k: 'pid', l: 'PID', n: 1 }, { k: 'user', l: 'Usuario' }, { k: 'app', l: 'Aplicación' }, { k: 'addr', l: 'Dirección' }, { k: 'state', l: 'Estado' }, { k: 'sync', l: 'Sync' }, { k: 'lag', l: 'Retraso' }], empty: 'Sin réplicas conectadas.' });
  admView($('#r4'), { load: () => rowsOf(`SELECT subname AS name, subenabled AS enabled, array_to_string(subpublications, ', ') AS pubs FROM pg_subscription ORDER BY 1`), cols: [{ k: 'name', l: 'Nombre' }, { k: 'enabled', l: 'Activa', fmt: yn }, { k: 'pubs', l: 'Publicaciones' }], empty: 'Sin suscripciones.' });
};

/* ---------- tablespaces ---------- */
ADM2.tspace = host => admView(host, {
  load: () => rowsOf(`SELECT spcname AS name, pg_get_userbyid(spcowner) AS owner, pg_tablespace_location(oid) AS location, pg_tablespace_size(oid) AS size FROM pg_tablespace ORDER BY 1`),
  cols: [{ k: 'name', l: 'Nombre' }, { k: 'owner', l: 'Propietario' }, { k: 'location', l: 'Ruta', fmt: v => v || '(por defecto)' }, { k: 'size', l: 'Tamaño', n: 1, fmt: fmtBytes }], actW: 90,
  toolbar: [{ label: '+ Crear tablespace', primary: 1, fn: load => ask('Crear tablespace', [{ name: 'n', label: 'Nombre', required: true }, { name: 'l', label: 'Directorio (debe existir en el servidor)', required: true, placeholder: '/var/lib/postgresql/ts1' }], 'Crear', async o => { await sql_(`CREATE TABLESPACE ${q(o.n)} LOCATION ${lit(o.l)}`); toast('Tablespace creado'); load(); }) }],
  actions: [{ id: 'drop', label: 'eliminar', danger: 1, show: r => !r.name.startsWith('pg_'), fn: (r, load) => confirmDo('Eliminar tablespace', `¿Eliminar <b>${esc(r.name)}</b>?`, 'Eliminar', doSQL(`DROP TABLESPACE ${q(r.name)}`, 'Eliminado').bind(null, load)) }],
});

/* ---------- reglas de acceso (pg_hba.conf) ---------- */
ADM2.hba = host => admView(host, {
  load: () => rowsOf(`SELECT line_number AS line, type, array_to_string(database, ',') AS db, array_to_string(user_name, ',') AS usr, COALESCE(address, '') || COALESCE('/' || netmask, '') AS address, auth_method AS method, COALESCE(error, '') AS error FROM pg_hba_file_rules ORDER BY line_number`),
  cols: [{ k: 'line', l: 'Línea', n: 1 }, { k: 'type', l: 'Tipo' }, { k: 'db', l: 'Base' }, { k: 'usr', l: 'Usuario' }, { k: 'address', l: 'Dirección' }, { k: 'method', l: 'Método' }, { k: 'error', l: 'Error' }],
  empty: 'No hay reglas visibles (requiere privilegios de superusuario).',
  toolbar: [{ label: 'Recargar configuración', fn: load => doSQL('SELECT pg_reload_conf()', 'Configuración recargada')(load) }],
});
