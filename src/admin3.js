/* Más herramientas de PostgreSQL al nivel de pgAdmin: bloqueos, registro del servidor, particiones, datos externos (FDW),
   catálogo, búsqueda de objetos, asistente de permisos, políticas RLS, mantenimiento, publicaciones/suscripciones y consola psql. */

const SYS = "NOT IN ('pg_catalog','information_schema','pg_toast')";
const ago = v => v ? String(v).replace(/\.\d+$/, '') : '';
const subSeg = (host, key, items, def) => {
  const cur = (st[key] ||= def);
  host.innerHTML = `<div class="seg" style="margin-bottom:12px">${items.map(([k, l]) => `<button data-s="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="sub"></div>`;
  $('.seg', host).onclick = e => { const k = e.target.dataset.s; if (k) { st[key] = k; ADM2[st.adminTab](host); } };
  return [cur, $('.sub', host)];
};
const defDialog = (title, sql) => { const d = modal(esc(title), `<pre class="ddl">${esc(sql)}</pre><div class="row"><button type="button" id="d-cp">Copiar</button><button type="button" id="d-op">Abrir en el editor</button></div>`, null, null, true); $('#d-cp', d).onclick = () => navigator.clipboard?.writeText(sql).then(() => toast('Copiado')); $('#d-op', d).onclick = () => { d.close(); newTab('query', { title, sql }); }; };
const confirmSQL2 = (title, sql, okMsg, load) => confirmDo(title, `<pre class="ddl">${esc(sql)}</pre>`, 'Ejecutar', async () => { await sql_(sql); toast(okMsg); load && await load(); });

/* ---------- bloqueos: quién bloquea a quién ---------- */
ADM2.locks = host => {
  admView(host, {
    load: () => rowsOf(`SELECT a.pid, a.usename AS usuario, a.datname AS base, date_trunc('second', now() - a.query_start)::text AS espera, a.wait_event_type || ':' || coalesce(a.wait_event, '') AS evento,
      array_to_string(pg_blocking_pids(a.pid), ', ') AS bloqueado_por, b.query AS bloqueador, left(a.query, 300) AS consulta
      FROM pg_stat_activity a LEFT JOIN LATERAL (SELECT left(x.query, 200) AS query FROM pg_stat_activity x WHERE x.pid = (pg_blocking_pids(a.pid))[1]) b ON true
      WHERE cardinality(pg_blocking_pids(a.pid)) > 0 ORDER BY a.query_start`),
    cols: [{ k: 'pid', l: 'PID', n: 1 }, { k: 'usuario', l: 'Usuario' }, { k: 'espera', l: 'Esperando' }, { k: 'evento', l: 'Evento' }, { k: 'bloqueado_por', l: 'Bloqueado por' }, { k: 'consulta', l: 'Consulta bloqueada' }, { k: 'bloqueador', l: 'Consulta que bloquea' }],
    toolbar: [{ label: 'Auto (3 s)', fn: load => { timers.forEach(clearInterval); timers = []; every(() => $('#adm') && st.adminTab === 'locks' && load(), 3000); toast('Actualización automática cada 3 s'); } }],
    actions: [{ id: 'c', label: 'cancelar bloqueador', fn: (r, load) => confirmSQL2('Cancelar consulta', `SELECT pg_cancel_backend(${parseInt(r.bloqueado_por)})`, 'Cancelada', load) },
      { id: 't', label: 'terminar bloqueador', danger: 1, fn: (r, load) => confirmSQL2('Terminar sesión', `SELECT pg_terminate_backend(${parseInt(r.bloqueado_por)})`, 'Sesión terminada', load) }], actW: 260,
    empty: 'No hay sesiones bloqueadas ahora mismo.',
  });
};

/* ---------- registro del servidor ---------- */
ADM2.logs = async host => {
  host.innerHTML = '<p class="note">Cargando…</p>';
  let files;
  try { files = await rowsOf(`SELECT name, size, modification::text AS mod FROM pg_ls_logdir() ORDER BY modification DESC LIMIT 200`); }
  catch (e) { host.innerHTML = `<div class="card"><p>No se puede leer el registro: ${esc(e)}</p><p class="muted">Requiere superusuario o el rol <code>pg_monitor</code>, y <code>logging_collector = on</code> (Servidor › Configuración).</p></div>`; return; }
  if (!files.length) { host.innerHTML = '<div class="card"><p>No hay archivos de registro. Activa <code>logging_collector</code> en Configuración y reinicia el servidor.</p></div>'; return; }
  host.innerHTML = `<div class="adm-bar"><select id="lg-f">${files.map(f => `<option value="${esc(f.name)}">${esc(f.name)} · ${fmtBytes(+f.size)} · ${esc(ago(f.mod))}</option>`).join('')}</select>
    <select id="lg-l"><option value="">Todo</option><option value="ERROR|FATAL|PANIC">Errores</option><option value="WARNING|ERROR|FATAL|PANIC">Avisos y errores</option><option value="duration:">Duración</option></select>
    <input id="lg-q" class="s" placeholder="Filtrar texto…"><span class="sp"></span><button id="lg-r" class="ghost">↻</button></div><pre class="ddl logv" id="lg-v">Cargando…</pre>`;
  let text = '';
  const show = () => { const lv = $('#lg-l').value, f = $('#lg-q').value.toLowerCase(), re = lv && new RegExp(lv); const lines = text.split('\n').filter(l => (!re || re.test(l)) && (!f || l.toLowerCase().includes(f))); $('#lg-v').innerHTML = lines.slice(-2000).map(l => `<span class="${/ERROR|FATAL|PANIC/.test(l) ? 'lg-e' : /WARNING/.test(l) ? 'lg-w' : ''}">${esc(l)}</span>`).join('\n') || '<span class="muted">(sin líneas)</span>'; };
  const read = async () => { const f = files.find(x => x.name === $('#lg-f').value); try { text = (await sql_(`SELECT pg_read_file(current_setting('log_directory') || '/' || ${lit(f.name)}, greatest(${+f.size} - 400000, 0), 400000)`, 1)).rows[0][0] || ''; } catch (e) { text = String(e); } show(); };
  $('#lg-f').onchange = read; $('#lg-l').onchange = show; $('#lg-q').oninput = debounce(show, 150); $('#lg-r').onclick = () => ADM2.logs(host);
  read();
};

/* ---------- particiones ---------- */
ADM2.parts = async host => {
  host.innerHTML = '<div id="pt-a"></div><h4 class="mini-h" style="margin-top:18px">Particiones</h4><div id="pt-b"></div>';
  admView($('#pt-a'), {
    load: () => rowsOf(`SELECT n.nspname AS schema, c.relname AS name, pg_get_partkeydef(c.oid) AS clave, (SELECT count(*) FROM pg_inherits i WHERE i.inhparent = c.oid) AS particiones, pg_size_pretty(pg_total_relation_size(c.oid)) AS tam
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'p' AND n.nspname ${SYS} ORDER BY 1, 2`),
    cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Tabla particionada' }, { k: 'clave', l: 'Clave' }, { k: 'particiones', l: 'Particiones', n: 1 }, { k: 'tam', l: 'Tamaño', n: 1 }],
    toolbar: [{ label: '+ Tabla particionada', primary: 1, fn: load => ask('Crear tabla particionada', [{ name: 'n', label: 'Nombre (esquema.tabla)', value: 'public.', required: true }, { name: 'c', label: 'Columnas', type: 'textarea', rows: 4, value: 'id bigint generated always as identity,\nfecha date not null,\ntotal numeric' }, { name: 'k', label: 'Particionar por', value: 'RANGE (fecha)', hint: 'RANGE (col), LIST (col) o HASH (col)' }], 'Crear', async o => { await sql_(`CREATE TABLE ${o.n.split('.').map(q).join('.')} (${o.c}) PARTITION BY ${o.k}`); toast('Creada'); loadTables(); load(); }) }],
    actions: [{ id: 'p', label: '+ partición', fn: (r, load) => ask(`Nueva partición de ${esc(r.name)}`, [{ name: 'n', label: 'Nombre', value: `${r.name}_p${(+r.particiones || 0) + 1}`, required: true }, { name: 'b', label: 'Límites', value: /^RANGE/i.test(r.clave) ? "FROM ('2026-01-01') TO ('2027-01-01')" : /^LIST/i.test(r.clave) ? "IN ('valor')" : /^HASH/i.test(r.clave) ? 'WITH (MODULUS 4, REMAINDER 0)' : 'DEFAULT' }, { name: 'd', label: 'Partición por defecto (DEFAULT)', type: 'checkbox' }], 'Crear', async o => { await sql_(`CREATE TABLE ${qn(r.schema, o.n)} PARTITION OF ${qn(r.schema, r.name)} ${o.d ? 'DEFAULT' : 'FOR VALUES ' + o.b}`); toast('Partición creada'); loadTables(); load(); ADM2.parts(host); }) }],
  });
  admView($('#pt-b'), {
    load: () => rowsOf(`SELECT pn.nspname AS schema, p.relname AS padre, c.relname AS name, pg_get_expr(c.relpartbound, c.oid) AS limites, pg_size_pretty(pg_total_relation_size(c.oid)) AS tam, c.reltuples::bigint AS filas
      FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid JOIN pg_class p ON p.oid = i.inhparent JOIN pg_namespace pn ON pn.oid = p.relnamespace WHERE p.relkind = 'p' ORDER BY 1, 2, 3`),
    cols: [{ k: 'padre', l: 'Tabla' }, { k: 'name', l: 'Partición' }, { k: 'limites', l: 'Límites' }, { k: 'filas', l: 'Filas (aprox.)', n: 1 }, { k: 'tam', l: 'Tamaño', n: 1 }],
    actions: [{ id: 'o', label: 'abrir', fn: r => { const t = st.tables.find(x => x.schema === r.schema && x.name === r.name); t ? openTable(t) : toast('Actualiza las tablas'); } },
      { id: 'd', label: 'separar', fn: (r, load) => confirmSQL2('Separar partición', `ALTER TABLE ${qn(r.schema, r.padre)} DETACH PARTITION ${qn(r.schema, r.name)}`, 'Separada', load) },
      { id: 'x', label: 'eliminar', danger: 1, fn: (r, load) => confirmSQL2('Eliminar partición', `DROP TABLE ${qn(r.schema, r.name)}`, 'Eliminada', load) }], actW: 230,
  });
};

/* ---------- datos externos (FDW) ---------- */
ADM2.fdw = host => {
  const [k, sub] = subSeg(host, 'fdwK', [['servers', 'Servidores remotos'], ['ftables', 'Tablas externas'], ['maps', 'Mapeos de usuario'], ['wrappers', 'Wrappers']], 'servers');
  const wizard = load => ask('Conectar otra base PostgreSQL (postgres_fdw)', [{ name: 'n', label: 'Nombre del servidor', value: 'remoto', required: true }, { name: 'h', label: 'Host', value: 'localhost' }, { name: 'p', label: 'Puerto', value: '5432' }, { name: 'd', label: 'Base de datos', required: true }, { name: 'u', label: 'Usuario remoto', required: true }, { name: 'pw', label: 'Contraseña remota', type: 'password' }, { name: 'rs', label: 'Esquema remoto a importar', value: 'public' }, { name: 'ls', label: 'Esquema local de destino (se crea)', value: 'remoto' }], 'Conectar', async o => {
    const sv = q(o.n);
    for (const s of ['CREATE EXTENSION IF NOT EXISTS postgres_fdw', `CREATE SERVER ${sv} FOREIGN DATA WRAPPER postgres_fdw OPTIONS (host ${lit(o.h)}, port ${lit(o.p)}, dbname ${lit(o.d)})`, `CREATE USER MAPPING FOR CURRENT_USER SERVER ${sv} OPTIONS (user ${lit(o.u)}${o.pw ? `, password ${lit(o.pw)}` : ''})`, ...(o.rs ? [`CREATE SCHEMA IF NOT EXISTS ${q(o.ls)}`, `IMPORT FOREIGN SCHEMA ${q(o.rs)} FROM SERVER ${sv} INTO ${q(o.ls)}`] : [])]) await sql_(s);
    toast('Servidor remoto conectado'); loadTables(); load && load();
  });
  const S = {
    servers: { load: () => rowsOf(`SELECT s.srvname AS name, w.fdwname AS wrapper, pg_get_userbyid(s.srvowner) AS owner, array_to_string(s.srvoptions, ', ') AS opciones FROM pg_foreign_server s JOIN pg_foreign_data_wrapper w ON w.oid = s.srvfdw ORDER BY 1`),
      cols: [{ k: 'name', l: 'Servidor' }, { k: 'wrapper', l: 'Wrapper' }, { k: 'owner', l: 'Propietario' }, { k: 'opciones', l: 'Opciones' }],
      toolbar: [{ label: '+ Conectar base remota', primary: 1, fn: wizard }],
      actions: [{ id: 'i', label: 'importar esquema', fn: (r, load) => ask('Importar esquema remoto', [{ name: 'rs', label: 'Esquema remoto', value: 'public' }, { name: 'ls', label: 'Esquema local', value: r.name }], 'Importar', async o => { await sql_(`CREATE SCHEMA IF NOT EXISTS ${q(o.ls)}`); await sql_(`IMPORT FOREIGN SCHEMA ${q(o.rs)} FROM SERVER ${q(r.name)} INTO ${q(o.ls)}`); toast('Importado'); loadTables(); }) },
        { id: 'x', label: 'eliminar', danger: 1, fn: (r, load) => confirmSQL2('Eliminar servidor remoto', `DROP SERVER ${q(r.name)} CASCADE`, 'Eliminado', load) }], actW: 220 },
    ftables: { load: () => rowsOf(`SELECT foreign_table_schema AS schema, foreign_table_name AS name, foreign_server_name AS servidor FROM information_schema.foreign_tables ORDER BY 1, 2`),
      cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Tabla externa' }, { k: 'servidor', l: 'Servidor' }],
      actions: [{ id: 'o', label: 'abrir', fn: r => { const t = st.tables.find(x => x.schema === r.schema && x.name === r.name); t ? openTable(t) : toast('Actualiza las tablas'); } }, { id: 'x', label: 'eliminar', danger: 1, fn: (r, load) => confirmSQL2('Eliminar tabla externa', `DROP FOREIGN TABLE ${qn(r.schema, r.name)}`, 'Eliminada', load) }] },
    maps: { load: () => rowsOf(`SELECT srvname AS servidor, usename AS usuario FROM pg_user_mappings ORDER BY 1, 2`), cols: [{ k: 'servidor', l: 'Servidor' }, { k: 'usuario', l: 'Usuario local' }],
      actions: [{ id: 'x', label: 'eliminar', danger: 1, fn: (r, load) => confirmSQL2('Eliminar mapeo', `DROP USER MAPPING FOR ${r.usuario === 'public' ? 'PUBLIC' : q(r.usuario)} SERVER ${q(r.servidor)}`, 'Eliminado', load) }] },
    wrappers: { load: () => rowsOf(`SELECT fdwname AS name, pg_get_userbyid(fdwowner) AS owner, fdwhandler::regproc::text AS handler FROM pg_foreign_data_wrapper ORDER BY 1`), cols: [{ k: 'name', l: 'Wrapper' }, { k: 'owner', l: 'Propietario' }, { k: 'handler', l: 'Handler' }],
      toolbar: [{ label: 'Instalar postgres_fdw', fn: load => sql_('CREATE EXTENSION IF NOT EXISTS postgres_fdw').then(() => { toast('Instalado'); load(); }, e => toast(String(e))) }, { label: 'Instalar file_fdw', fn: load => sql_('CREATE EXTENSION IF NOT EXISTS file_fdw').then(() => { toast('Instalado'); load(); }, e => toast(String(e))) }] },
  };
  admView(sub, S[k]);
};

/* ---------- catálogo: colaciones, conversiones de tipo, lenguajes, disparadores de evento, estadísticas ---------- */
ADM2.catalog = host => {
  const [k, sub] = subSeg(host, 'catK', [['evt', 'Disparadores de evento'], ['coll', 'Colaciones'], ['casts', 'Conversiones (casts)'], ['lang', 'Lenguajes'], ['xstats', 'Estadísticas extendidas'], ['ops', 'Operadores']], 'evt');
  const S = {
    evt: { load: () => rowsOf(`SELECT evtname AS name, evtevent AS evento, evtfoid::regproc::text AS funcion, CASE evtenabled WHEN 'D' THEN 'no' ELSE 'sí' END AS activo, array_to_string(evttags, ', ') AS etiquetas FROM pg_event_trigger ORDER BY 1`),
      cols: [{ k: 'name', l: 'Nombre' }, { k: 'evento', l: 'Evento' }, { k: 'funcion', l: 'Función' }, { k: 'activo', l: 'Activo' }, { k: 'etiquetas', l: 'Comandos' }],
      actions: [{ id: 't', label: 'activar/desactivar', fn: (r, load) => doSQL(`ALTER EVENT TRIGGER ${q(r.name)} ${r.activo === 'sí' ? 'DISABLE' : 'ENABLE'}`, 'Hecho')(load).catch(e => toast(String(e))) }, { id: 'x', label: 'eliminar', danger: 1, fn: (r, load) => confirmSQL2('Eliminar', `DROP EVENT TRIGGER ${q(r.name)}`, 'Eliminado', load) }], actW: 220 },
    coll: { load: () => rowsOf(`SELECT n.nspname AS schema, c.collname AS name, CASE c.collprovider WHEN 'i' THEN 'icu' WHEN 'c' THEN 'libc' ELSE 'por defecto' END AS proveedor, c.collcollate AS collate, c.collctype AS ctype FROM pg_collation c JOIN pg_namespace n ON n.oid = c.collnamespace WHERE n.nspname ${SYS} OR c.collname IN ('default','C','POSIX') ORDER BY 1, 2`),
      cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Colación' }, { k: 'proveedor', l: 'Proveedor' }, { k: 'collate', l: 'Collate' }, { k: 'ctype', l: 'Ctype' }],
      toolbar: [{ label: '+ Colación ICU', primary: 1, fn: load => ask('Crear colación ICU', [{ name: 'n', label: 'Nombre', value: 'es_ci', required: true }, { name: 'l', label: 'Locale ICU', value: 'es-u-ks-level2', hint: 'es-u-ks-level2 = sin distinguir mayúsculas' }, { name: 'd', label: 'Determinista', type: 'checkbox' }], 'Crear', async o => { await sql_(`CREATE COLLATION ${q(o.n)} (provider = icu, locale = ${lit(o.l)}, deterministic = ${o.d})`); toast('Creada'); load(); }) }] },
    casts: { load: () => rowsOf(`SELECT format_type(castsource, NULL) AS origen, format_type(casttarget, NULL) AS destino, CASE castcontext WHEN 'i' THEN 'implícito' WHEN 'a' THEN 'en asignación' ELSE 'explícito' END AS contexto, coalesce(castfunc::regproc::text, '') AS funcion FROM pg_cast c WHERE c.oid >= 16384 OR castsource::regtype::text NOT LIKE 'pg_%' ORDER BY 1, 2 LIMIT 2000`),
      cols: [{ k: 'origen', l: 'Origen' }, { k: 'destino', l: 'Destino' }, { k: 'contexto', l: 'Contexto' }, { k: 'funcion', l: 'Función' }] },
    lang: { load: () => rowsOf(`SELECT lanname AS name, pg_get_userbyid(lanowner) AS owner, CASE WHEN lanpltrusted THEN 'sí' ELSE 'no' END AS confiable FROM pg_language ORDER BY 1`), cols: [{ k: 'name', l: 'Lenguaje' }, { k: 'owner', l: 'Propietario' }, { k: 'confiable', l: 'Confiable' }] },
    xstats: { load: () => rowsOf(`SELECT schemaname AS schema, tablename AS tabla, statistics_name AS name, array_to_string(attnames, ', ') AS columnas, array_to_string(kinds, ', ') AS tipos FROM pg_stats_ext ORDER BY 1, 2`),
      cols: [{ k: 'schema', l: 'Esquema' }, { k: 'tabla', l: 'Tabla' }, { k: 'name', l: 'Estadística' }, { k: 'columnas', l: 'Columnas' }, { k: 'tipos', l: 'Tipos' }],
      toolbar: [{ label: '+ Estadística', primary: 1, fn: load => ask('Crear estadística extendida', [{ name: 'n', label: 'Nombre', required: true }, { name: 't', label: 'Tabla (esquema.tabla)', value: 'public.', required: true }, { name: 'c', label: 'Columnas (separadas por coma)', required: true }, { name: 'k', label: 'Tipos', value: 'ndistinct, dependencies, mcv' }], 'Crear', async o => { const t = o.t.split('.').map(q).join('.'); await sql_(`CREATE STATISTICS ${q(o.n)} (${o.k}) ON ${o.c.split(',').map(x => q(x.trim())).join(', ')} FROM ${t}`); await sql_(`ANALYZE ${t}`); toast('Creada'); load(); }) }] },
    ops: { load: () => rowsOf(`SELECT n.nspname AS schema, o.oprname AS name, format_type(o.oprleft, NULL) AS izq, format_type(o.oprright, NULL) AS der, format_type(o.oprresult, NULL) AS resultado, o.oprcode::text AS funcion FROM pg_operator o JOIN pg_namespace n ON n.oid = o.oprnamespace WHERE n.nspname ${SYS} ORDER BY 1, 2`),
      cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Operador' }, { k: 'izq', l: 'Izquierda' }, { k: 'der', l: 'Derecha' }, { k: 'resultado', l: 'Resultado' }, { k: 'funcion', l: 'Función' }] },
  };
  admView(sub, S[k]);
};

/* ---------- búsqueda de objetos ---------- */
ADM2.search = host => {
  host.innerHTML = `<div class="adm-bar"><input id="so-q" class="s" placeholder="Nombre o parte del nombre (tablas, columnas, funciones, índices, tipos…)" value="${esc(st.soQ || '')}"><select id="so-k"><option value="">Todo</option><option>tabla</option><option>vista</option><option>columna</option><option>función</option><option>índice</option><option>secuencia</option><option>tipo</option><option>disparador</option><option>restricción</option></select><button class="primary" id="so-go">Buscar</button></div><div id="so-r"><p class="muted">Busca en todos los esquemas de la base actual.</p></div>`;
  const go = () => {
    const v = $('#so-q').value.trim(); st.soQ = v; if (!v) return; const pat = lit('%' + v + '%'), k = $('#so-k').value;
    admView($('#so-r'), {
      load: () => rowsOf(`SELECT * FROM (
        SELECT CASE c.relkind WHEN 'r' THEN 'tabla' WHEN 'p' THEN 'tabla' WHEN 'v' THEN 'vista' WHEN 'm' THEN 'vista' WHEN 'i' THEN 'índice' WHEN 'S' THEN 'secuencia' WHEN 'f' THEN 'tabla' ELSE c.relkind::text END AS tipo, n.nspname AS schema, c.relname AS name, '' AS en FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname ${SYS} AND c.relname ILIKE ${pat}
        UNION ALL SELECT 'columna', table_schema, column_name, table_name || ' (' || data_type || ')' FROM information_schema.columns WHERE table_schema ${SYS} AND column_name ILIKE ${pat}
        UNION ALL SELECT 'función', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname ${SYS} AND p.proname ILIKE ${pat}
        UNION ALL SELECT 'tipo', n.nspname, t.typname, '' FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname ${SYS} AND t.typtype IN ('e','d','c') AND t.typname ILIKE ${pat} AND NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.reltype = t.oid AND c.relkind <> 'c')
        UNION ALL SELECT 'disparador', n.nspname, tg.tgname, c.relname FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE NOT tg.tgisinternal AND tg.tgname ILIKE ${pat}
        UNION ALL SELECT 'restricción', n.nspname, co.conname, c.relname FROM pg_constraint co JOIN pg_class c ON c.oid = co.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname ${SYS} AND co.conname ILIKE ${pat}
      ) x ${k ? `WHERE tipo = ${lit(k)}` : ''} ORDER BY 1, 2, 3 LIMIT 1000`),
      cols: [{ k: 'tipo', l: 'Tipo' }, { k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Nombre' }, { k: 'en', l: 'En / detalle' }],
      actions: [{ id: 'o', label: 'abrir', show: r => ['tabla', 'vista', 'columna'].includes(r.tipo), fn: r => { const t = st.tables.find(x => x.schema === r.schema && x.name === (r.tipo === 'columna' ? r.en.replace(/ \(.*$/, '') : r.name)); t ? openTable(t, r.tipo === 'columna' ? 'structure' : 'data') : toast('No está en la lista de tablas'); } },
        { id: 'd', label: 'definición', show: r => r.tipo === 'función' || r.tipo === 'índice' || r.tipo === 'vista', fn: async r => { const s = r.tipo === 'función' ? `SELECT string_agg(pg_get_functiondef(p.oid), E'\\n\\n') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=${lit(r.schema)} AND p.proname=${lit(r.name)}` : r.tipo === 'índice' ? `SELECT pg_get_indexdef(${lit(qn(r.schema, r.name))}::regclass)` : `SELECT pg_get_viewdef(${lit(qn(r.schema, r.name))}::regclass, true)`; defDialog(r.name, (await sql_(s)).rows[0][0]); } }], actW: 170,
    });
  };
  $('#so-go').onclick = go; $('#so-q').onkeydown = e => { if (e.key === 'Enter') go(); }; $('#so-k').onchange = go; if (st.soQ) go(); $('#so-q').focus();
};

/* ---------- permisos: asistente GRANT/REVOKE ---------- */
ADM2.grants = host => {
  const PRIVS = { 'Tablas': ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'], 'Secuencias': ['USAGE', 'SELECT', 'UPDATE'], 'Funciones': ['EXECUTE'], 'Esquema': ['USAGE', 'CREATE'], 'Base de datos': ['CONNECT', 'CREATE', 'TEMPORARY'] };
  const wizard = async load => {
    const roles = (await sql_("SELECT rolname FROM pg_roles WHERE rolname !~ '^pg_' ORDER BY 1", 1000)).rows.map(r => r[0]).concat(['PUBLIC']), schemas = (await sql_(`SELECT nspname FROM pg_namespace WHERE nspname ${SYS} AND nspname !~ '^pg_' ORDER BY 1`, 1000)).rows.map(r => r[0]);
    const d = ask('Asistente de permisos', [{ name: 'act', label: 'Acción', type: 'select', options: [['GRANT', 'Conceder (GRANT)'], ['REVOKE', 'Quitar (REVOKE)']], value: 'GRANT' }, { name: 'role', label: 'Rol', type: 'select', options: roles, value: roles[0] }, { name: 'kind', label: 'Sobre', type: 'select', options: Object.keys(PRIVS), value: 'Tablas' }, { name: 'sch', label: 'Esquema', type: 'select', options: schemas, value: schemas.includes('public') ? 'public' : schemas[0] }, { name: 'obj', label: 'Objeto concreto (vacío = todos los del esquema)', placeholder: 'nombre de tabla, secuencia o función' }, ...['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'USAGE', 'EXECUTE', 'CONNECT', 'CREATE', 'TEMPORARY'].map(p => ({ name: 'p_' + p, label: p, type: 'checkbox', value: p === 'SELECT' })), { name: 'all', label: 'ALL PRIVILEGES', type: 'checkbox' }, { name: 'go', label: 'WITH GRANT OPTION', type: 'checkbox' }, { name: 'def', label: 'Aplicar también a los objetos que se creen en el futuro (ALTER DEFAULT PRIVILEGES)', type: 'checkbox' }], 'Ejecutar', async o => {
      const ok = PRIVS[o.kind], ps = o.all ? ['ALL PRIVILEGES'] : ok.filter(p => o['p_' + p]); if (!ps.length) throw `Marca al menos un privilegio válido para ${o.kind}: ${ok.join(', ')}`;
      const role = o.role === 'PUBLIC' ? 'PUBLIC' : q(o.role), to = o.act === 'GRANT' ? 'TO' : 'FROM', sch = q(o.sch), stmts = [];
      const target = { 'Tablas': o.obj ? `TABLE ${sch}.${q(o.obj)}` : `ALL TABLES IN SCHEMA ${sch}`, 'Secuencias': o.obj ? `SEQUENCE ${sch}.${q(o.obj)}` : `ALL SEQUENCES IN SCHEMA ${sch}`, 'Funciones': o.obj ? `FUNCTION ${sch}.${q(o.obj)}` : `ALL FUNCTIONS IN SCHEMA ${sch}`, 'Esquema': `SCHEMA ${sch}`, 'Base de datos': `DATABASE ${q(st.active.db)}` }[o.kind];
      stmts.push(`${o.act} ${ps.join(', ')} ON ${target} ${to} ${role}${o.go && o.act === 'GRANT' ? ' WITH GRANT OPTION' : ''}`);
      if (o.def && ['Tablas', 'Secuencias', 'Funciones'].includes(o.kind)) stmts.push(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${sch} ${o.act} ${ps.join(', ')} ON ${{ Tablas: 'TABLES', Secuencias: 'SEQUENCES', Funciones: 'FUNCTIONS' }[o.kind]} ${to} ${role}`);
      for (const s of stmts) await sql_(s); toast('Permisos aplicados'); load();
    });
    const prev = document.createElement('pre'); prev.className = 'ddl'; prev.id = 'gr-prev'; $('.form', d).after(prev);
    const upd = () => { const fd = new FormData($('form', d)), kind = fd.get('kind'), ok = PRIVS[kind]; d.querySelectorAll('[name^=p_]').forEach(i => i.closest('label').hidden = !ok.includes(i.name.slice(2))); const ps = fd.get('all') ? ['ALL PRIVILEGES'] : ok.filter(p => fd.get('p_' + p)); prev.textContent = `${fd.get('act')} ${ps.join(', ') || '…'} ON ${kind} ${fd.get('obj') ? q(fd.get('sch')) + '.' + q(fd.get('obj')) : 'de ' + fd.get('sch')} ${fd.get('act') === 'GRANT' ? 'TO' : 'FROM'} ${fd.get('role')}`; };
    $('form', d).addEventListener('input', upd); $('form', d).addEventListener('change', upd); upd();
  };
  admView(host, {
    load: () => rowsOf(`SELECT grantee AS rol, table_schema AS schema, table_name AS name, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privilegios, bool_or(is_grantable = 'YES') AS delegable FROM information_schema.role_table_grants WHERE table_schema ${SYS} GROUP BY 1, 2, 3 ORDER BY 2, 3, 1`),
    cols: [{ k: 'rol', l: 'Rol' }, { k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Tabla' }, { k: 'privilegios', l: 'Privilegios' }, { k: 'delegable', l: 'Delegable', fmt: yn }],
    toolbar: [{ label: 'Asistente de permisos', primary: 1, fn: wizard }],
    actions: [{ id: 'r', label: 'quitar todo', danger: 1, fn: (r, load) => confirmSQL2('Quitar permisos', `REVOKE ALL ON ${qn(r.schema, r.name)} FROM ${r.rol === 'PUBLIC' ? 'PUBLIC' : q(r.rol)}`, 'Permisos quitados', load) }],
  });
};

/* ---------- políticas RLS ---------- */
ADM2.rls = host => {
  host.innerHTML = '<div id="rl-a"></div><h4 class="mini-h" style="margin-top:18px">Políticas</h4><div id="rl-b"></div>';
  const newPolicy = (r, load) => ask(`Nueva política en ${esc(r.name)}`, [{ name: 'n', label: 'Nombre', value: 'solo_propias', required: true }, { name: 'c', label: 'Comando', type: 'select', options: ['ALL', 'SELECT', 'INSERT', 'UPDATE', 'DELETE'], value: 'ALL' }, { name: 'perm', label: 'Tipo', type: 'select', options: ['PERMISSIVE', 'RESTRICTIVE'], value: 'PERMISSIVE' }, { name: 'to', label: 'Roles', value: 'PUBLIC' }, { name: 'u', label: 'USING (filas visibles; p. ej. owner = current_user)', value: 'true' }, { name: 'w', label: 'WITH CHECK (filas que se pueden escribir, opcional)' }], 'Crear', async o => { await sql_(`CREATE POLICY ${q(o.n)} ON ${qn(r.schema, r.name)} AS ${o.perm} FOR ${o.c} TO ${o.to}${o.u && o.c !== 'INSERT' ? ` USING (${o.u})` : ''}${o.w ? ` WITH CHECK (${o.w})` : ''}`); toast('Política creada'); ADM2.rls(host); });
  admView($('#rl-a'), {
    load: () => rowsOf(`SELECT n.nspname AS schema, c.relname AS name, c.relrowsecurity AS rls, c.relforcerowsecurity AS forzada, (SELECT count(*) FROM pg_policies p WHERE p.schemaname = n.nspname AND p.tablename = c.relname) AS politicas FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname ${SYS} ORDER BY c.relrowsecurity DESC, 1, 2`),
    cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Tabla' }, { k: 'rls', l: 'RLS activa', fmt: yn }, { k: 'forzada', l: 'Forzada', fmt: yn }, { k: 'politicas', l: 'Políticas', n: 1 }],
    actions: [{ id: 'e', label: 'activar RLS', show: r => !yn(r.rls), fn: (r, load) => doSQL(`ALTER TABLE ${qn(r.schema, r.name)} ENABLE ROW LEVEL SECURITY`, 'RLS activada')(load).catch(e => toast(String(e))) },
      { id: 'd', label: 'desactivar', show: r => !!yn(r.rls), fn: (r, load) => confirmSQL2('Desactivar RLS', `ALTER TABLE ${qn(r.schema, r.name)} DISABLE ROW LEVEL SECURITY`, 'RLS desactivada', load) },
      { id: 'p', label: '+ política', fn: newPolicy }], actW: 210,
  });
  admView($('#rl-b'), {
    load: () => rowsOf(`SELECT schemaname AS schema, tablename AS tabla, policyname AS name, permissive AS tipo, array_to_string(roles, ', ') AS roles, cmd AS comando, coalesce(qual, '') AS using_, coalesce(with_check, '') AS check_ FROM pg_policies ORDER BY 1, 2, 3`),
    cols: [{ k: 'tabla', l: 'Tabla' }, { k: 'name', l: 'Política' }, { k: 'comando', l: 'Comando' }, { k: 'roles', l: 'Roles' }, { k: 'using_', l: 'USING' }, { k: 'check_', l: 'WITH CHECK' }],
    actions: [{ id: 'x', label: 'eliminar', danger: 1, fn: (r, load) => confirmSQL2('Eliminar política', `DROP POLICY ${q(r.name)} ON ${qn(r.schema, r.tabla)}`, 'Eliminada', load) }],
  });
};

/* ---------- mantenimiento ---------- */
ADM2.maint = host => admView(host, {
  load: () => rowsOf(`SELECT s.schemaname AS schema, s.relname AS name, s.n_live_tup AS vivas, s.n_dead_tup AS muertas, CASE WHEN s.n_live_tup + s.n_dead_tup > 0 THEN round(100.0 * s.n_dead_tup / (s.n_live_tup + s.n_dead_tup), 1) ELSE 0 END AS pct,
    s.seq_scan AS seq, coalesce(s.idx_scan, 0) AS idx, pg_size_pretty(pg_total_relation_size(s.relid)) AS tam, greatest(s.last_vacuum, s.last_autovacuum)::date::text AS vacuum, greatest(s.last_analyze, s.last_autoanalyze)::date::text AS analyze
    FROM pg_stat_user_tables s ORDER BY s.n_dead_tup DESC, pg_total_relation_size(s.relid) DESC`),
  cols: [{ k: 'schema', l: 'Esquema' }, { k: 'name', l: 'Tabla' }, { k: 'vivas', l: 'Vivas', n: 1 }, { k: 'muertas', l: 'Muertas', n: 1 }, { k: 'pct', l: '% muertas', n: 1 }, { k: 'seq', l: 'Lect. secuenciales', n: 1 }, { k: 'idx', l: 'Lect. por índice', n: 1 }, { k: 'tam', l: 'Tamaño', n: 1 }, { k: 'vacuum', l: 'Último VACUUM' }, { k: 'analyze', l: 'Último ANALYZE' }],
  toolbar: [{ label: 'VACUUM ANALYZE (toda la base)', primary: 1, fn: load => confirmSQL2('Mantenimiento de la base', 'VACUUM (ANALYZE)', 'VACUUM completado', load) }, { label: 'ANALYZE (toda la base)', fn: load => doSQL('ANALYZE', 'Estadísticas actualizadas')(load).catch(e => toast(String(e))) }],
  actions: [{ id: 'v', label: 'vacuum', fn: (r, load) => doSQL(`VACUUM (ANALYZE) ${qn(r.schema, r.name)}`, 'VACUUM completado')(load).catch(e => toast(String(e))) },
    { id: 'a', label: 'analyze', fn: (r, load) => doSQL(`ANALYZE ${qn(r.schema, r.name)}`, 'ANALYZE completado')(load).catch(e => toast(String(e))) },
    { id: 'r', label: 'reindex', fn: (r, load) => doSQL(`REINDEX TABLE ${qn(r.schema, r.name)}`, 'Índices reconstruidos')(load).catch(e => toast(String(e))) },
    { id: 'f', label: 'full', danger: 1, fn: (r, load) => confirmSQL2('VACUUM FULL (bloquea la tabla mientras se reescribe)', `VACUUM (FULL, ANALYZE) ${qn(r.schema, r.name)}`, 'VACUUM FULL completado', load) }], actW: 260,
});

/* ---------- publicaciones y suscripciones (replicación lógica) ---------- */
ADM2.pubsub = host => {
  const [k, sub] = subSeg(host, 'psK', [['pub', 'Publicaciones'], ['sub', 'Suscripciones'], ['slots', 'Slots de replicación']], 'pub');
  const S = {
    pub: { load: () => rowsOf(`SELECT p.pubname AS name, pg_get_userbyid(p.pubowner) AS owner, p.puballtables AS todas, concat_ws(', ', CASE WHEN p.pubinsert THEN 'insert' END, CASE WHEN p.pubupdate THEN 'update' END, CASE WHEN p.pubdelete THEN 'delete' END, CASE WHEN p.pubtruncate THEN 'truncate' END) AS operaciones, (SELECT string_agg(schemaname || '.' || tablename, ', ') FROM pg_publication_tables t WHERE t.pubname = p.pubname) AS tablas FROM pg_publication p ORDER BY 1`),
      cols: [{ k: 'name', l: 'Publicación' }, { k: 'owner', l: 'Propietario' }, { k: 'todas', l: 'Todas las tablas', fmt: yn }, { k: 'operaciones', l: 'Operaciones' }, { k: 'tablas', l: 'Tablas' }],
      toolbar: [{ label: '+ Publicación', primary: 1, fn: load => ask('Crear publicación', [{ name: 'n', label: 'Nombre', required: true }, { name: 'all', label: 'Todas las tablas', type: 'checkbox' }, { name: 't', label: 'Tablas (esquema.tabla, separadas por coma)', value: st.tables.filter(t => t.kind === 'table').slice(0, 3).map(t => t.schema + '.' + t.name).join(', ') }], 'Crear', async o => { await sql_(`CREATE PUBLICATION ${q(o.n)} ${o.all ? 'FOR ALL TABLES' : 'FOR TABLE ' + o.t.split(',').map(x => x.trim().split('.').map(q).join('.')).join(', ')}`); toast('Publicación creada'); load(); }) }],
      actions: [{ id: 'a', label: '+ tabla', show: r => !yn(r.todas), fn: (r, load) => ask('Añadir tabla', [{ name: 't', label: 'Tabla (esquema.tabla)', required: true }], 'Añadir', async o => { await sql_(`ALTER PUBLICATION ${q(r.name)} ADD TABLE ${o.t.split('.').map(q).join('.')}`); load(); }) }, { id: 'x', label: 'eliminar', danger: 1, fn: (r, load) => confirmSQL2('Eliminar publicación', `DROP PUBLICATION ${q(r.name)}`, 'Eliminada', load) }] },
    sub: { load: () => rowsOf(`SELECT s.subname AS name, s.subenabled AS activa, array_to_string(s.subpublications, ', ') AS publicaciones, st.received_lsn::text AS lsn, st.latest_end_time::text AS ultimo FROM pg_subscription s LEFT JOIN pg_stat_subscription st ON st.subid = s.oid AND st.relid IS NULL WHERE s.subdbid = (SELECT oid FROM pg_database WHERE datname = current_database()) ORDER BY 1`),
      cols: [{ k: 'name', l: 'Suscripción' }, { k: 'activa', l: 'Activa', fmt: yn }, { k: 'publicaciones', l: 'Publicaciones' }, { k: 'lsn', l: 'LSN recibido' }, { k: 'ultimo', l: 'Último mensaje' }],
      toolbar: [{ label: '+ Suscripción', primary: 1, fn: load => ask('Crear suscripción', [{ name: 'n', label: 'Nombre', required: true }, { name: 'c', label: 'Conexión al publicador', value: 'host=… port=5432 dbname=… user=… password=…', required: true }, { name: 'p', label: 'Publicaciones (separadas por coma)', required: true }, { name: 'cp', label: 'Copiar datos existentes', type: 'checkbox', value: true }], 'Crear', async o => { await sql_(`CREATE SUBSCRIPTION ${q(o.n)} CONNECTION ${lit(o.c)} PUBLICATION ${o.p.split(',').map(x => q(x.trim())).join(', ')} WITH (copy_data = ${o.cp})`); toast('Suscripción creada'); load(); }) }],
      actions: [{ id: 't', label: 'activar/pausar', fn: (r, load) => doSQL(`ALTER SUBSCRIPTION ${q(r.name)} ${yn(r.activa) ? 'DISABLE' : 'ENABLE'}`, 'Hecho')(load).catch(e => toast(String(e))) }, { id: 'r', label: 'refrescar', fn: (r, load) => doSQL(`ALTER SUBSCRIPTION ${q(r.name)} REFRESH PUBLICATION`, 'Refrescada')(load).catch(e => toast(String(e))) }, { id: 'x', label: 'eliminar', danger: 1, fn: (r, load) => confirmSQL2('Eliminar suscripción', `DROP SUBSCRIPTION ${q(r.name)}`, 'Eliminada', load) }], actW: 260 },
    slots: { load: () => rowsOf(`SELECT slot_name AS name, plugin, slot_type AS tipo, database AS base, active AS activo, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retenido FROM pg_replication_slots ORDER BY 1`),
      cols: [{ k: 'name', l: 'Slot' }, { k: 'plugin', l: 'Plugin' }, { k: 'tipo', l: 'Tipo' }, { k: 'base', l: 'Base' }, { k: 'activo', l: 'Activo', fmt: yn }, { k: 'retenido', l: 'WAL retenido', n: 1 }],
      actions: [{ id: 'x', label: 'eliminar', danger: 1, show: r => !yn(r.activo), fn: (r, load) => confirmSQL2('Eliminar slot (libera el WAL retenido)', `SELECT pg_drop_replication_slot(${lit(r.name)})`, 'Eliminado', load) }] },
  };
  admView(sub, S[k]);
};

/* ---------- consola psql (meta‑comandos traducidos a SQL) ---------- */
const META = {
  '\\l': () => "SELECT datname AS \"Nombre\", pg_get_userbyid(datdba) AS \"Propietario\", pg_encoding_to_char(encoding) AS \"Codificación\", pg_size_pretty(pg_database_size(datname)) AS \"Tamaño\" FROM pg_database WHERE NOT datistemplate ORDER BY 1",
  '\\dn': () => `SELECT nspname AS "Nombre", pg_get_userbyid(nspowner) AS "Propietario" FROM pg_namespace WHERE nspname ${SYS} AND nspname !~ '^pg_' ORDER BY 1`,
  '\\dt': p => rel("'r','p'", p), '\\dv': p => rel("'v','m'", p), '\\di': p => rel("'i'", p), '\\ds': p => rel("'S'", p), '\\dE': p => rel("'f'", p),
  '\\df': p => `SELECT n.nspname AS "Esquema", p.proname AS "Nombre", pg_get_function_result(p.oid) AS "Devuelve", pg_get_function_identity_arguments(p.oid) AS "Argumentos" FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname ${SYS}${p ? ` AND p.proname ILIKE ${lit(p.replace(/\*/g, '%'))}` : ''} ORDER BY 1, 2`,
  '\\du': () => "SELECT rolname AS \"Rol\", concat_ws(', ', CASE WHEN rolsuper THEN 'superusuario' END, CASE WHEN rolcreaterole THEN 'crea roles' END, CASE WHEN rolcreatedb THEN 'crea bases' END, CASE WHEN NOT rolcanlogin THEN 'sin login' END, CASE WHEN rolreplication THEN 'replicación' END) AS \"Atributos\" FROM pg_roles WHERE rolname !~ '^pg_' ORDER BY 1",
  '\\dx': () => 'SELECT extname AS "Nombre", extversion AS "Versión", extnamespace::regnamespace::text AS "Esquema" FROM pg_extension ORDER BY 1',
  '\\dT': () => `SELECT n.nspname AS "Esquema", t.typname AS "Nombre", CASE t.typtype WHEN 'e' THEN 'enum' WHEN 'd' THEN 'dominio' WHEN 'c' THEN 'compuesto' ELSE t.typtype::text END AS "Tipo" FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname ${SYS} AND t.typtype IN ('e','d') ORDER BY 1, 2`,
  '\\conninfo': () => "SELECT current_database() AS \"Base\", current_user AS \"Usuario\", inet_server_addr()::text AS \"Servidor\", inet_server_port() AS \"Puerto\", version() AS \"Versión\"",
};
function rel(kinds, p) { return `SELECT n.nspname AS "Esquema", c.relname AS "Nombre", CASE c.relkind WHEN 'r' THEN 'tabla' WHEN 'p' THEN 'tabla particionada' WHEN 'v' THEN 'vista' WHEN 'm' THEN 'vista materializada' WHEN 'i' THEN 'índice' WHEN 'S' THEN 'secuencia' WHEN 'f' THEN 'tabla externa' END AS "Tipo", pg_get_userbyid(c.relowner) AS "Propietario", pg_size_pretty(pg_total_relation_size(c.oid)) AS "Tamaño" FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN (${kinds}) AND n.nspname ${SYS}${p ? ` AND c.relname ILIKE ${lit(p.replace(/\*/g, '%'))}` : ''} ORDER BY 1, 2`; }
ADM2.console = host => {
  const log = st.psqlLog ||= [];
  host.innerHTML = `<div class="psql"><div class="psql-out" id="ps-out"></div><div class="psql-in"><span class="psql-p">${esc(st.active.db)}=#</span><textarea id="ps-in" rows="1" spellcheck="false" placeholder="SQL o meta‑comando (\\dt, \\d tabla, \\l, \\du, \\df, \\dx, \\x, \\?) · Enter ejecuta · Shift+Enter nueva línea"></textarea></div></div>`;
  const out = $('#ps-out'), inp = $('#ps-in'), hist = st.psqlHist ||= []; let hi = hist.length;
  const table = r => !r.columns?.length ? `<div class="muted">${r.affected != null ? r.affected + ' filas afectadas' : 'OK'} · ${r.ms} ms</div>` : st.psqlX
    ? r.rows.map((row, i) => `<div class="muted">-[ registro ${i + 1} ]</div><table class="grid xrec">${r.columns.map((c, j) => `<tr><th>${esc(c)}</th><td>${esc(row[j] ?? 'NULL')}</td></tr>`).join('')}</table>`).join('') + `<div class="muted">(${r.rows.length} filas)</div>`
    : `<table class="grid"><thead><tr>${r.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${r.rows.slice(0, 500).map(row => `<tr>${row.map(v => `<td title="${esc(v ?? 'NULL')}">${v === null ? '<i class="muted">NULL</i>' : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table><div class="muted">(${r.rows.length}${r.truncated ? '+' : ''} filas · ${r.ms} ms)</div>`;
  const paint = () => { out.innerHTML = log.map(e => `<div class="psql-cmd"><span class="psql-p">=#</span> ${esc(e.cmd)}</div>${e.html}`).join('') || `<div class="muted">Consola conectada a ${esc(st.active.name)} · ${esc(st.active.db)}. Escribe <code>\\?</code> para ver los meta‑comandos.</div>`; out.scrollTop = out.scrollHeight; };
  const describe = async name => {
    const [s, n] = name.includes('.') ? name.split('.') : [null, name];
    const oid = (await sql_(`SELECT c.oid FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace WHERE c.relname = ${lit(n)}${s ? ` AND ns.nspname = ${lit(s)}` : ` AND pg_table_is_visible(c.oid)`} LIMIT 1`)).rows[0]?.[0];
    if (!oid) throw `No se encontró «${name}»`;
    const cols = await sql_(`SELECT a.attname AS "Columna", format_type(a.atttypid, a.atttypmod) AS "Tipo", CASE WHEN a.attnotnull THEN 'not null' ELSE '' END AS "Nulo", coalesce(pg_get_expr(d.adbin, d.adrelid), '') AS "Por defecto" FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum WHERE a.attrelid = ${oid} AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`);
    const idx = await sql_(`SELECT pg_get_indexdef(indexrelid) AS "Índices" FROM pg_index WHERE indrelid = ${oid}`), con = await sql_(`SELECT conname AS "Restricción", pg_get_constraintdef(oid) AS "Definición" FROM pg_constraint WHERE conrelid = ${oid} AND contype <> 'n'`);
    return table(cols) + (idx.rows.length ? table(idx) : '') + (con.rows.length ? table(con) : '');
  };
  const run = async cmd => {
    const e = { cmd, html: '<div class="muted">…</div>' }; log.push(e); if (log.length > 60) log.shift(); paint();
    try {
      const m = cmd.match(/^(\\[a-zA-Z?]+)\s*(.*?);?\s*$/);
      if (!m) { const parts = splitSQL(cmd); let html = ''; for (const p of parts) { const r = await sql_(p, 5000, { audit: true }); html += table(r); } e.html = html; if (parts.some(p => !isRead(p))) loadTables(); }
      else if (m[1] === '\\?') e.html = `<pre class="ddl">\\l  bases de datos      \\dn esquemas         \\dt [patrón] tablas\n\\dv vistas           \\di índices          \\ds secuencias\n\\df [patrón] funciones \\du roles         \\dx extensiones\n\\dT tipos            \\dE tablas externas  \\d nombre  describir\n\\x  vista expandida  \\conninfo conexión   \\c base  cambiar de base\n\\clear limpiar</pre>`;
      else if (m[1] === '\\x') { st.psqlX = !st.psqlX; e.html = `<div class="muted">Vista expandida ${st.psqlX ? 'activada' : 'desactivada'}.</div>`; }
      else if (m[1] === '\\clear') { log.length = 0; return paint(); }
      else if (m[1] === '\\c') { await switchDb(m[2]); return; }
      else if (m[1] === '\\d' && m[2]) e.html = await describe(m[2]);
      else if (m[1] === '\\d') e.html = table(await sql_(rel("'r','p','v','m','S','f'", '')));
      else if (META[m[1]]) e.html = table(await sql_(META[m[1]](m[2]), 5000));
      else throw `Meta‑comando no soportado: ${m[1]} (escribe \\? para ver la lista)`;
    } catch (x) { e.html = `<div class="error">${esc(x)}</div>`; }
    paint();
  };
  inp.onkeydown = ev => {
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); const v = inp.value.trim(); if (!v) return; hist.push(v); hi = hist.length; inp.value = ''; inp.style.height = ''; run(v); }
    else if (ev.key === 'ArrowUp' && !inp.value.includes('\n') && hi > 0) { ev.preventDefault(); inp.value = hist[--hi]; }
    else if (ev.key === 'ArrowDown' && !inp.value.includes('\n')) { ev.preventDefault(); hi = Math.min(hist.length, hi + 1); inp.value = hist[hi] || ''; }
  };
  inp.oninput = () => { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight + 2, 200) + 'px'; };
  paint(); inp.focus();
};
