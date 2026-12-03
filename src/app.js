const { invoke } = window.__TAURI__.core;

const AI_DEFAULTS = { anthropic: 'claude-sonnet-5-5', openai: 'gpt-4o-mini', ollama: 'llama3.1' };
const st = {
  saved: load('conns', []),
  active: null,                       // { id, name, kind, cfg, db }
  tables: [], cols: {}, open: new Set(), closed: new Set(), tq: '',
  tabs: [], cur: null,
  hist: load('hist', []).map(h => typeof h === 'string' ? { sql: h, ts: 0 } : h),
  snips: load('snips', []),
  ai: load('ai', { provider: 'anthropic', model: AI_DEFAULTS.anthropic, token: '', base_url: '' }),
  chat: [], page: 'home', imp: null, expSel: null, adminTab: 'databases',
  set: { limit: 5000, pageSize: 100, fontSize: 13, ...load('set', {}) },
};
let tid = 0;
const pg = () => st.active?.kind === 'postgres';
const curTab = () => st.tabs.find(t => t.id === st.cur);

/* ---------- tema y preferencias ---------- */
function applyTheme(t) {
  t === 'auto' ? document.documentElement.removeAttribute('data-theme') : document.documentElement.setAttribute('data-theme', t);
}
function applyPrefs() { document.documentElement.style.setProperty('--efs', (st.set.fontSize || 13) + 'px'); }
applyTheme(load('theme', 'auto')); applyPrefs();

/* ---------- utilidades de UI ---------- */
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3500);
}
function modal(title, body, ok, onOk, wide) {
  const d = $('#dlg');
  d.classList.toggle('wide', !!wide);
  d.innerHTML = `<form><div class="mh"><h3>${title}</h3><button type="button" class="icon" data-x title="Cerrar">×</button></div><div class="mb">${body}<p class="err"></p></div>${ok ? `<div class="mf"><button type="button" class="ghost" data-x>Cancelar</button><button class="primary">${ok}</button></div>` : ''}</form>`;
  const f = $('form', d);
  d.onclick = e => { if (e.target === d || e.target.dataset.x !== undefined) d.close(); };
  f.onsubmit = async e => {
    e.preventDefault();
    const b = $('.mf .primary', d); b && (b.disabled = true);
    try { await onOk(new FormData(f)); d.close(); } catch (x) { $('.err', d).textContent = String(x); b && (b.disabled = false); }
  };
  d.showModal();
  $('input:not([type=checkbox]),select', d)?.focus();
  return d;
}
const sql_ = async (sql, limit, o = {}) => {
  await guardSQL(sql, o.ok);
  const t0 = performance.now();
  try { const r = await invoke('query', { id: st.active.id, sql, limit: limit ?? st.set.limit }); if (o.audit || !isRead(sql)) auditLog(sql, performance.now() - t0, null); if (!isRead(sql)) st.tabs.forEach(x => x.tbl && (x.tbl.cntKey = null)); return r; }
  catch (e) { if (o.audit || !isRead(sql)) auditLog(sql, performance.now() - t0, String(e)); throw e; }
};
async function download(name, content, o = {}) {
  try { toast('Guardado en ' + await invoke('save_file', { name, content, base64: !!o.base64, dir: o.dir })); } catch (e) { toast(String(e)); }
}
const saveExport = e => download(e.name, e.content, { base64: e.base64 });

/* ventana de exportación: formato y alcance */
function exportDialog(t) {
  const tb = t.type === 'table';
  const d = modal('Exportar', `${tb ? `<div class="seg" id="scope" style="margin-bottom:14px"><button type="button" class="on" data-s="view">Vista actual</button><button type="button" data-s="all">Tabla completa</button></div>` : ''}
    <div class="fmts">${FORMATS.map(([id, l, desc]) => `<button type="button" data-fmt="${id}"><b>${l}</b><span>${desc}</span></button>`).join('')}</div>`);
  let scope = 'view';
  const sc = $('#scope', d); if (sc) sc.onclick = e => { const s = e.target.dataset.s; if (!s) return; scope = s; sc.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.s === s)); };
  $('.fmts', d).onclick = async e => {
    const fmt = e.target.closest('[data-fmt]')?.dataset.fmt; if (!fmt) return;
    try {
      let cols, rows;
      if (tb && scope === 'all') { toast('Exportando…'); const r = await sql_(`SELECT * FROM ${fq(t.tbl.t)}`, 5_000_000); cols = r.columns; rows = r.rows; }
      else ({ cols, rows } = viewData(t));
      d.close(); saveExport(buildExport(fmt, { title: tb ? t.tbl.t.name : t.title, table: tb ? fq(t.tbl.t) : null, cols, rows }));
    } catch (x) { toast(String(x)); }
  };
}
/** Formulario genérico: fields = [{name,label,type,value,options,placeholder,hint}] */
function ask(title, fields, ok, onOk, extra = '') {
  const f = x => {
    const lbl = esc(x.label), v = esc(x.value ?? '');
    if (x.type === 'checkbox') return `<label class="inline"><input type="checkbox" name="${x.name}" ${x.value ? 'checked' : ''}>${lbl}</label>`;
    if (x.type === 'select') return `<label>${lbl}<select name="${x.name}">${x.options.map(o => { const [val, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${val === x.value ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select></label>`;
    if (x.type === 'textarea') return `<label>${lbl}<textarea name="${x.name}" rows="${x.rows || 5}" spellcheck="false" placeholder="${esc(x.placeholder || '')}">${v}</textarea></label>`;
    return `<label>${lbl}<input name="${x.name}" type="${x.type || 'text'}" value="${v}" placeholder="${esc(x.placeholder || '')}" ${x.required ? 'required' : ''} autocomplete="off"></label>`;
  };
  return modal(title, `<div class="form">${fields.map(f).join('')}</div>${extra}`, ok, async fd => {
    const o = {}; for (const x of fields) o[x.name] = x.type === 'checkbox' ? fd.get(x.name) === 'on' : (fd.get(x.name) ?? '').toString();
    await onOk(o);
  });
}
function confirmDo(title, msg, ok, fn, danger = true) {
  const d = modal(title, `<p>${msg}</p>`, ok, async () => { await fn(); });
  if (danger) $('.mf .primary', d).classList.add('danger-bg');
}
let ctxEl;
function ctxMenu(x, y, items) {
  ctxEl?.remove(); ctxEl = document.createElement('div'); ctxEl.id = 'ctx';
  ctxEl.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<div data-i="${i}" class="${it.danger ? 'danger' : ''}">${esc(it.label)}</div>`).join('');
  document.body.appendChild(ctxEl);
  ctxEl.style.left = Math.min(x, innerWidth - 200) + 'px'; ctxEl.style.top = Math.min(y, innerHeight - ctxEl.offsetHeight - 8) + 'px';
  ctxEl.onclick = e => { const i = e.target.dataset.i; if (i !== undefined) { ctxEl.remove(); items[+i].fn(); } };
}
document.addEventListener('click', e => { if (ctxEl && !ctxEl.contains(e.target)) { ctxEl.remove(); ctxEl = null; } });

/* ---------- conexiones / servidores ---------- */
function renderConns() {
  const groups = [...new Set(st.saved.map(c => c.group || ''))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
  $('#conns').innerHTML = st.saved.length
    ? groups.map(g => (g ? `<div class="grp">${esc(g)}</div>` : '') + st.saved.map((c, i) => [c, i]).filter(([c]) => (c.group || '') === g).map(([c, i]) =>
      `<div class="item ${st.active?.name === c.name ? 'on' : ''}" data-i="${i}" title="${c.cfg.kind === 'sqlite' ? esc(c.cfg.path) : esc(`${c.cfg.user}@${c.cfg.host}:${c.cfg.port}`)}"><span class="dot"></span><span class="name">${esc(c.name)}</span><span class="x" data-edit="${i}" title="Editar">✎</span><span class="x" data-del="${i}" title="Eliminar">×</span></div>`).join('')).join('')
    : '<div class="empty">Sin servidores. Pulsa +</div>';
}
$('#conns').onclick = e => {
  const { edit, del } = e.target.dataset;
  if (edit !== undefined) return connModal(+edit);
  if (del !== undefined) { const c = st.saved[+del]; return confirmDo('Eliminar servidor', `¿Quitar «${esc(c.name)}» de la lista? No se borra ninguna base de datos.`, 'Quitar', () => { st.saved.splice(+del, 1); save('conns', st.saved); renderConns(); }); }
  const it = e.target.closest('.item');
  if (it) connect(st.saved[+it.dataset.i]).catch(x => toast(String(x)));
};
async function connect(c) {
  if (c.keychain && c.cfg.kind === 'postgres' && !c.cfg.password) { try { const pw = await invoke('secret_get', { key: c.name }); if (pw !== null) c = { ...c, cfg: { ...c.cfg, password: pw } }; } catch {} }
  const id = await invoke('connect', { cfg: c.cfg });
  if (st.active) await invoke('disconnect', { id: st.active.id }).catch(() => {});
  st.active = { id, name: c.name, kind: c.cfg.kind, cfg: c.cfg, db: c.cfg.database || c.cfg.path, env: c.env || '', readonly: !!c.readonly, saved: c };
  st.tabs = st.tabs.filter(t => t.type !== 'table'); st.open.clear(); st.expSel = null; st.imp = null;
  renderConns();
  await loadTables(); refreshDbSel();
  if (!st.tabs.length) {
    const old = st.restored ? [] : load('tabs', []); st.restored = true;
    (old.length ? old : [{ title: '', sql: '' }]).forEach(o => { const t = { id: ++tid, type: 'query', title: o.title || 'Consulta ' + tid, sql: o.sql || '', result: null, err: null, f: '', sort: null, chart: null, sel: new Set() }; st.tabs.push(t); st.cur = t.id; });
    st.cur = st.tabs[0].id;
  }
  st.cur = st.tabs.some(t => t.id === st.cur) ? st.cur : st.tabs[0].id;
  st.page = 'home'; render();
}
const cfgFrom = fd => fd.get('kind') === 'sqlite'
  ? { kind: 'sqlite', path: fd.get('path') }
  : { kind: 'postgres', host: fd.get('host'), port: +fd.get('port') || 5432, user: fd.get('user'), password: fd.get('password'), database: fd.get('database'), ssl: fd.get('ssl') === 'on', ...(fd.get('sshon') === 'on' && fd.get('ssh_host') ? { ssh: { host: fd.get('ssh_host').trim(), port: +fd.get('ssh_port') || 22, user: fd.get('ssh_user').trim(), key: fd.get('ssh_key').trim() } } : {}) };
function connModal(idx) {
  const ex = idx === undefined ? null : st.saved[idx], c = ex?.cfg || {}, kind = c.kind || 'postgres';
  const d = modal(ex ? 'Editar servidor' : 'Nuevo servidor', `
    <div class="two"><label>Nombre<input name="name" required placeholder="Producción" value="${esc(ex?.name)}"></label><label>Grupo<input name="group" placeholder="Opcional" value="${esc(ex?.group)}" list="groups"></label></div>
    <p class="muted hint2">Un servidor puede contener varias bases de datos. Tras conectar, créalas con <b>＋</b> junto al selector de base de datos, o en Servidor › Bases de datos. Con SQLite, indica una ruta nueva y el archivo se crea al conectar.</p>
    <datalist id="groups">${[...new Set(st.saved.map(x => x.group).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join('')}</datalist>
    <div class="two"><label>Entorno<select name="env">${[['', 'Sin etiqueta'], ['dev', 'Desarrollo'], ['staging', 'Pruebas / staging'], ['prod', 'Producción']].map(([v, l]) => `<option value="${v}" ${(ex?.env || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="inline" style="align-self:end"><input name="readonly" type="checkbox" ${ex?.readonly ? 'checked' : ''}>Solo lectura</label></div>
    <label>Motor<select name="kind"><option value="postgres" ${kind === 'postgres' ? 'selected' : ''}>PostgreSQL</option><option value="sqlite" ${kind === 'sqlite' ? 'selected' : ''}>SQLite</option></select></label>
    <div id="f-pg" ${kind === 'sqlite' ? 'hidden' : ''}>
      <div class="two"><label>Host<input name="host" value="${esc(c.host ?? 'localhost')}"></label><label>Puerto<input name="port" value="${esc(c.port ?? 5432)}"></label></div>
      <label>Usuario<input name="user" value="${esc(c.user ?? 'postgres')}"></label>
      <label>Contraseña<input name="password" type="password" value="${esc(c.password)}"></label>
      <label>Base de datos de mantenimiento<input name="database" value="${esc(c.database ?? 'postgres')}"></label>
      <label class="inline"><input name="ssl" type="checkbox" ${c.ssl ? 'checked' : ''}>Usar SSL/TLS</label>
      <label class="inline"><input name="keychain" type="checkbox" ${ex ? (ex.keychain ? 'checked' : '') : 'checked'}>Guardar la contraseña en el llavero del sistema</label>
      <label class="inline"><input name="sshon" type="checkbox" ${c.ssh ? 'checked' : ''}>Conectar mediante túnel SSH</label>
      <div id="f-ssh" ${c.ssh ? '' : 'hidden'}><div class="two"><label>Host SSH<input name="ssh_host" value="${esc(c.ssh?.host)}" placeholder="bastion.ejemplo.com"></label><label>Puerto SSH<input name="ssh_port" value="${esc(c.ssh?.port ?? 22)}"></label></div>
      <div class="two"><label>Usuario SSH<input name="ssh_user" value="${esc(c.ssh?.user)}"></label><label>Clave privada (ruta, opcional)<input name="ssh_key" value="${esc(c.ssh?.key)}" placeholder="~/.ssh/id_ed25519"></label></div>
      <p class="muted hint2">Usa el cliente <code>ssh</code> del sistema sin interacción: la clave debe estar sin contraseña o cargada en ssh-agent. «Host» y «Puerto» de arriba son los del servidor visto desde el bastión.</p></div>
    </div>
    <div id="f-sq" ${kind === 'sqlite' ? '' : 'hidden'}><label>Ruta del archivo (se crea si no existe)<input name="path" placeholder="/ruta/datos.db" value="${esc(c.path)}"></label></div>
    <div class="row"><button type="button" id="c-test">Probar conexión</button><span id="c-res" class="muted grow"></span></div>`,
    ex ? 'Guardar y conectar' : 'Registrar y conectar', async fd => {
      const item = { name: fd.get('name').trim(), group: fd.get('group').trim(), env: fd.get('env'), readonly: fd.get('readonly') === 'on', cfg: cfgFrom(fd), keychain: !!ex?.keychain && ex.name === fd.get('name').trim() };
      await connect(item);
      if (item.cfg.kind === 'postgres' && fd.get('keychain') === 'on' && (item.cfg.password || item.keychain)) { try { if (item.cfg.password) await invoke('secret_set', { key: item.name, value: item.cfg.password }); item.keychain = true; item.cfg = { ...item.cfg, password: '' }; } catch (e) { toast('Llavero no disponible: la contraseña se guarda en la configuración local'); } }
      else if (ex?.keychain && fd.get('keychain') !== 'on') invoke('secret_del', { key: ex.name }).catch(() => {});
      if (ex) st.saved[idx] = item; else st.saved = st.saved.filter(x => x.name !== item.name).concat(item);
      save('conns', st.saved); renderConns();
    });
  $('input[name=sshon]', d).onchange = e => { $('#f-ssh', d).hidden = !e.target.checked; };
  $('select[name=kind]', d).onchange = e => { $('#f-pg', d).hidden = e.target.value === 'sqlite'; $('#f-sq', d).hidden = e.target.value !== 'sqlite'; };
  $('#c-test', d).onclick = async () => {
    const r = $('#c-res', d); r.textContent = 'Probando…'; r.style.color = '';
    try { r.textContent = '✓ ' + (await invoke('ping', { cfg: cfgFrom(new FormData($('form', d))) })).slice(0, 70); } catch (e) { r.textContent = String(e).slice(0, 120); r.style.color = 'var(--err)'; }
  };
}
$('#add-conn').onclick = () => connModal();

/* selector de base de datos del servidor (PostgreSQL) */
async function refreshDbSel() {
  const box = $('#dbbox'); box.hidden = !pg(); if (!pg()) return;
  try {
    const r = await sql_("SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate ORDER BY 1", 1000);
    $('#dbsel').innerHTML = r.rows.map(x => `<option ${x[0] === st.active.db ? 'selected' : ''}>${esc(x[0])}</option>`).join('');
  } catch { box.hidden = true; }
}
$('#dbsel').onchange = e => switchDb(e.target.value);
function switchDb(name) {
  connect({ ...(st.active.saved || {}), name: st.active.name, cfg: { ...st.active.cfg, database: name } }).then(() => toast('Base de datos: ' + name)).catch(x => { toast(String(x)); refreshDbSel(); });
}

/* ---------- esquema / árbol ---------- */
async function loadTables() {
  st.cols = {}; st.fks = null;
  st.tables = await invoke('tables', { id: st.active.id });
  st.expSel = null;
  renderTree();
}
async function getCols(t) {
  const k = t.schema + '.' + t.name;
  return st.cols[k] ??= await invoke('columns', { id: st.active.id, schema: t.schema, table: t.name });
}
const fq = t => pg() ? `${q(t.schema)}.${q(t.name)}` : q(t.name);
async function renderTree() {
  if (!st.active) { $('#tree').innerHTML = '<div class="empty">Conecta a una base de datos</div>'; return; }
  const list = st.tables.map((t, i) => [t, i]).filter(([t]) => t.name.toLowerCase().includes(st.tq));
  if (!list.length) { $('#tree').innerHTML = `<div class="empty">${st.tables.length ? 'Sin coincidencias' : 'Sin tablas'}</div>`; return; }
  let html = '', last = null, hidden = false;
  for (const [t, i] of list) {
    if (pg() && t.schema !== last) { last = t.schema; hidden = st.closed.has(t.schema) && !st.tq; html += `<div class="grp" data-schema="${esc(t.schema)}">${hidden ? '›' : '⌄'} ${esc(t.schema)}</div>`; }
    if (hidden) continue;
    const k = t.schema + '.' + t.name, open = st.open.has(k);
    html += `<div class="item" data-t="${i}"><span class="chev" data-chev>${open ? '⌄' : '›'}</span><span class="name">${esc(t.name)}</span>${t.kind === 'view' ? '<span class="muted">vista</span>' : ''}</div>`;
    if (open) html += (await getCols(t)).map(c => `<div class="col"><span>${esc(c.name)}${c.pk ? ' ·pk' : ''}</span><i>${esc(c.data_type)}</i></div>`).join('');
  }
  $('#tree').innerHTML = html;
}
$('#tree').onclick = e => {
  const g = e.target.closest('[data-schema]');
  if (g) { const s = g.dataset.schema; st.closed.has(s) ? st.closed.delete(s) : st.closed.add(s); return renderTree(); }
  const it = e.target.closest('[data-t]'); if (!it) return;
  const t = st.tables[+it.dataset.t], k = t.schema + '.' + t.name;
  if (e.target.matches('[data-chev]')) { st.open.has(k) ? st.open.delete(k) : st.open.add(k); return renderTree(); }
  openTable(t);
};
$('#tree').oncontextmenu = e => {
  const it = e.target.closest('[data-t]'); if (!it) return; e.preventDefault();
  const t = st.tables[+it.dataset.t];
  ctxMenu(e.clientX, e.clientY, [
    { label: 'Ver datos', fn: () => openTable(t) },
    { label: 'Estructura', fn: () => openTable(t, 'structure') },
    { label: 'Resumen', fn: () => openTable(t, 'summary') },
    { label: 'Nueva consulta SELECT', fn: () => newTab('query', { title: t.name, sql: `SELECT * FROM ${fq(t)}\nLIMIT 100;` }) },
    { label: 'Exportar…', fn: () => exportDialog(openTable(t)) },
    ...(t.kind === 'table' ? [{ label: 'Generar datos de ejemplo…', fn: () => sampleData(t) }] : []),
    '-',
    { label: 'Script SELECT', fn: () => tableScript(t, 'select') }, { label: 'Script INSERT', fn: () => tableScript(t, 'insert') },
    { label: 'Script UPDATE', fn: () => tableScript(t, 'update') }, { label: 'Script DELETE', fn: () => tableScript(t, 'delete') },
    { label: 'Script CREATE (DDL)', fn: () => tableScript(t, 'ddl') }, { label: 'Contar filas', fn: () => tableScript(t, 'count') },
    ...(pg() ? [{ label: 'Dependencias', fn: () => tableScript(t, 'deps') }] : []),
    '-',
    ...(t.kind === 'table' ? [{ label: 'Vaciar tabla', danger: true, fn: () => truncateTable(t) }] : []),
    { label: t.kind === 'view' ? 'Eliminar vista' : 'Eliminar tabla', danger: true, fn: () => dropTable(t) },
  ]);
};
$('#tree-q').oninput = debounce(e => { st.tq = e.target.value.toLowerCase(); renderTree(); }, 100);
$('#refresh').onclick = () => st.active && loadTables().then(refreshDbSel).catch(x => toast(String(x)));

/* ---------- pestañas y páginas ---------- */
function newTab(type, o = {}) {
  const t = { id: ++tid, type, title: o.title || (type === 'query' ? 'Consulta ' + tid : 'Nueva tabla'), sql: o.sql || '', result: null, err: null, f: '', sort: null, chart: null, sel: new Set(), design: o.design, tbl: o.tbl };
  st.tabs.push(t); st.cur = t.id; st.page = 'work'; render(); return t;
}
function closeTab(id) {
  const i = st.tabs.findIndex(t => t.id === id);
  st.tabs.splice(i, 1);
  if (st.cur === id) st.cur = (st.tabs[i] || st.tabs[i - 1])?.id ?? null;
  render();
}
$('#new-q').onclick = () => newTab('query');
$('#new-t').onclick = () => newTab('design', { design: { name: '', cols: [{ name: 'id', type: pg() ? 'serial' : 'INTEGER', pk: true, nn: true, def: '' }] } });
$('#tabs').onclick = e => {
  const tab = e.target.closest('.tab'); if (!tab) return;
  e.target.dataset.close !== undefined ? closeTab(+tab.dataset.id) : (st.cur = +tab.dataset.id, st.page = 'work', render());
};
$('#tabs').onauxclick = e => { const tab = e.target.closest('.tab'); if (tab && e.button === 1) closeTab(+tab.dataset.id); };
let timers = [];
const every = (fn, ms) => timers.push(setInterval(fn, ms));
function go(p) { st.page = p; render(); }
$('#nav').onclick = e => { const p = e.target.closest('[data-p]')?.dataset.p; if (p) go(p); };
function renderCtx() {
  const a = st.active, el = $('#ctx-info');
  el.innerHTML = a
    ? `<span class="dot on"></span><b>${esc(a.name)}</b>${a.env ? `<span class="env env-${a.env}">${{ dev: 'DEV', staging: 'STAGING', prod: 'PRODUCCIÓN' }[a.env]}</span>` : ''}${a.readonly ? '<span class="env env-ro" title="Solo lectura">🔒 SOLO LECTURA</span>' : ''}<span class="badge">${a.kind === 'sqlite' ? 'SQLite' : 'PostgreSQL'}</span><span class="muted ctx-db" title="Base de datos activa">${esc(a.kind === 'sqlite' ? (a.db || '').split('/').pop() : a.db)}</span>${a.kind === 'sqlite' ? '' : `<span class="muted ctx-host">${esc(a.cfg.user || '')}@${esc(a.cfg.host || '')}:${esc(a.cfg.port || '')}</span>`}<span class="sp"></span>${st.lat != null ? `<span class="muted lat" title="Latencia de la conexión">${st.lat} ms</span>` : ''}<button class="ghost sm" id="ctx-sw" title="Cambiar de servidor o base de datos">Cambiar</button>`
    : '<span class="dot"></span><span class="muted">Sin conexión</span><span class="sp"></span><button class="ghost sm" id="ctx-sw">Conectar</button>';
  $('#ctx-sw').onclick = () => { if (!st.active) return go('home'); document.body.classList.add('nav-open'); $('#scrim').hidden = false; (pg() ? $('#dbsel') : $('#conns .item'))?.focus(); };
}
$('#menu').onclick = () => { document.body.classList.add('nav-open'); $('#scrim').hidden = false; };
$('#scrim').onclick = () => { document.body.classList.remove('nav-open'); $('#scrim').hidden = true; };
function render() {
  timers.forEach(clearInterval); timers = [];
  renderCtx(); $('#ctxbar').dataset.env = st.active?.env || ''; document.body.classList.remove('nav-open'); $('#scrim').hidden = true;
  hideAC?.();
  document.querySelectorAll('#nav [data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === st.page));
  $('#bar').hidden = st.page !== 'work';
  const P = { home: renderHome, io: renderIO, settings: renderSettings, admin: renderAdmin, schema: renderSchema, history: () => renderHistory() };
  if (P[st.page]) return P[st.page]();
  $('#tabs').innerHTML = st.tabs.map(t => `<div class="tab ${t.id === st.cur ? 'on' : ''}" data-id="${t.id}" title="${esc(t.title)}"><span>${esc(t.title)}</span><span class="x" data-close>×</span></div>`).join('');
  const t = curTab();
  if (!t) $('#view').innerHTML = '<div class="hero"><h1>Dataryn</h1><p>Abre una consulta o una tabla para empezar.</p><p><button class="primary" data-act="new-query">Nueva consulta</button></p></div>';
  else if (t.type === 'design') renderDesign(t);
  else renderData(t);
}

/* ---------- vista de datos (consultas y tablas) ---------- */
function renderData(t) {
  const tb = t.type === 'table', b = t.tbl;
  $('#view').innerHTML = `<div class="q">${tb ? `
    <div class="thead"><span class="ttl">${esc(b.t.name)}</span><span class="muted" id="cnt"></span>
      <div class="seg">${[['data', 'Datos'], ['structure', 'Estructura'], ['summary', 'Resumen']].map(([m, l]) => `<button data-m="${m}" class="${b.mode === m ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span class="sp"></span>
      ${b.t.kind === 'table' ? '<button id="t-del" class="danger" hidden></button><button id="t-new">Nueva fila</button><button id="t-paste" title="Pegar filas desde Excel o CSV">Pegar filas</button>' : ''}
      <button id="t-imp">Importar</button><button id="b-xlsx" class="xl" title="Descargar la tabla completa en Excel">Excel</button><button id="t-exp">Exportar</button>
    </div>` : `
    <div class="ed"><pre id="hl" aria-hidden="true"></pre><textarea id="sql" spellcheck="false" placeholder="SELECT * FROM …"></textarea></div>
    <div class="qbar"><button class="primary" id="run">Ejecutar</button><button id="b-explain">Explicar</button><button id="b-plan" title="EXPLAIN ANALYZE con plan en árbol (se revierte)">Plan visual</button><button class="ghost" id="b-format">Formatear</button><button class="ghost" id="b-save">Guardar</button><button class="ghost" id="hist">Historial</button>
      <button class="ghost" id="b-more">Más ▾</button>
      <select id="b-tpl" class="tpl" title="Insertar plantilla"><option value="">Plantillas…</option>${['SELECT con filtro', 'INSERT', 'UPDATE', 'DELETE', 'CREATE TABLE', 'CREATE INDEX', 'CTE (WITH)', 'JOIN', 'Conteo por grupo', 'Duplicados'].map(x => `<option>${x}</option>`).join('')}</select>
      ${pg() ? `<label class="inline" title="Ejecuta dentro de una transacción y hace ROLLBACK: nada se guarda"><input type="checkbox" id="b-dry" ${t.dry ? 'checked' : ''}>Probar (ROLLBACK)</label>` : ''}
      <label class="inline lim">Límite <select id="b-lim">${[100, 500, 1000, 5000].map(n => `<option ${n === (t.lim || st.set.limit) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <span class="sp"></span><span class="target" title="La consulta se ejecuta aquí">▸ ${esc(st.active ? st.active.name + ' · ' + (st.active.kind === 'sqlite' ? 'SQLite' : st.active.db) : 'sin conexión')}</span>
      <span class="sp"></span><span class="hint">Ctrl+Enter ejecutar · Ctrl+Espacio autocompletar · Ctrl+/ comentar</span></div>`}
    <div class="tools" id="tools">
      <input id="f" placeholder="${tb ? 'Buscar valor…' : 'Filtrar resultados…'}" value="${esc(tb ? b.q : t.f)}">
      ${tb ? '<select id="fcol"></select><select id="fop"></select>' : ''}
      <span class="sp"></span><span id="stat"></span>
      <button class="ghost sm" id="b-copy">Copiar ▾</button>${tb ? '' : '<button class="ghost sm" id="b-saveas">Guardar como…</button>'}<button class="ghost sm" id="b-chart">Gráfico</button><button class="ghost sm xl" id="b-xlsx" title="Descargar en Excel (.xlsx)">Excel</button><button class="ghost sm" id="b-exp">Exportar</button>
    </div>
    <div id="chart" hidden></div>
    <div class="res" id="res"></div>
    ${tb ? '<div class="pager" id="pager"></div>' : ''}</div>`;
  if (tb) bindTable(t); else bindQuery(t);
  $('#f').oninput = debounce(e => {
    if (tb) { b.q = e.target.value; b.page = 0; loadTable(t); } else { t.f = e.target.value; showResult(t); }
  }, tb ? 350 : 120);
  $('#b-chart').onclick = () => { t.chart = t.chart ? null : defaultChart(t); showChart(t); };
  $('#b-exp').onclick = () => t.result?.columns.length ? exportDialog(t) : toast('No hay resultados para exportar');
  $('#b-copy').onclick = e => copyAsMenu(t, e);
  const res = $('#res');
  res.onclick = e => {
    const h = e.target.closest('.h[data-c]'); if (h) return sortBy(t, +h.dataset.c);
    if (e.target.matches('input[data-all]')) { t.sel = e.target.checked ? new Set(t.result.rows.map((_, i) => i)) : new Set(); t.grid?.repaint(); return updSel(t); }
    const row = e.target.closest('.r'); if (!row) return;
    if (e.target.matches('.ck input')) { const i = +row.dataset.i; e.target.checked ? t.sel.add(i) : t.sel.delete(i); row.classList.toggle('sel', e.target.checked); return updSel(t); }
    const c = e.target.closest('.c[data-c]');
    if (c && !c.querySelector('input')) navigator.clipboard?.writeText(c.classList.contains('null') ? '' : c.textContent).then(() => toast('Copiado'), () => {});
  };
  res.ondblclick = e => { const c = e.target.closest('.r .c[data-c]'); if (c && tb) editCell(t, +c.parentElement.dataset.i, +c.dataset.c, c); };
  if (!tb) showResult(t);
  else if (b.mode !== 'data') showTableMode(t);
  else if (t.result || t.err) { showResult(t); renderPager(t); updSel(t); }
  else loadTable(t);
}

function bindQuery(t) {
  const ta = $('#sql'); initEditor(ta); ta.value = t.sql;
  ta.oninput = () => { t.sql = ta.value; hideAC(); };
  ta.onblur = () => setTimeout(hideAC, 150);
  ta.onkeydown = e => {
    if (acKey(e, ta)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === 'Enter') { e.preventDefault(); run(t); }
    else if (mod && e.key === '/') { e.preventDefault(); toggleComment(ta); t.sql = ta.value; }
    else if (mod && e.code === 'Space') { e.preventDefault(); showAC(ta); }
    else if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
  };
  $('#run').onclick = () => run(t);
  $('#b-explain').onclick = () => explainQuery(t);
  $('#b-format').onclick = () => { ta.value = t.sql = formatSQL(ta.value); };
  $('#b-save').onclick = () => editorSQL() ? saveSnippet(editorSQL()) : toast('Escribe una consulta primero');
  $('#b-lim').onchange = e => { t.lim = +e.target.value; };
  $('#hist').onclick = () => historyDialog(sql => { t.sql = ta.value = sql; ta.focus(); });
}
const run = t => execQuery(t, editorSQL(), true);
async function execQuery(t, sql, record) {
  if (!st.active) return toast('Conecta primero a un servidor');
  if (!sql) return;
  $('#stat').textContent = 'Ejecutando…';
  try {
    if (t.dry && pg()) { await sql_('BEGIN'); try { t.result = await sql_(sql, t.lim); } finally { await sql_('ROLLBACK').catch(() => {}); } toast('Prueba: se hizo ROLLBACK, no se guardó nada'); }
    else t.result = await sql_(sql, t.lim, { audit: true });
    t.err = null; t.sort = null; t.sel = new Set();
    if (record) pushHistory(sql, t.result.ms);
    if (/\b(create|drop|alter|rename)\b/i.test(sql)) loadTables();
  } catch (e) { t.err = String(e); t.result = null; }
  if (st.cur === t.id && st.page === 'work') showResult(t);
}

/* filtrado/orden local (consultas) o ya aplicado por el servidor (tablas) */
function viewData(t) {
  const r = t.result; if (!r) return { cols: [], rows: [] };
  let rows = r.rows;
  if (t.type === 'query') {
    if (t.f) { const f = t.f.toLowerCase(); rows = rows.filter(row => row.some(v => v !== null && String(v).toLowerCase().includes(f))); }
    if (t.sort) {
      const { i, dir } = t.sort, num = rows.every(x => x[i] === null || isNum(x[i]));
      rows = [...rows].sort((a, b) => {
        if (a[i] === null) return 1; if (b[i] === null) return -1;
        const c = num ? a[i] - b[i] : String(a[i]).localeCompare(String(b[i]), undefined, { numeric: true });
        return dir === 'asc' ? c : -c;
      });
    }
  }
  return { cols: r.columns, rows };
}
function sortBy(t, i) {
  if (t.type === 'table') {
    const col = t.result.columns[i], s = t.tbl.sort;
    t.tbl.sort = s?.col === col ? (s.dir === 'ASC' ? { col, dir: 'DESC' } : null) : { col, dir: 'ASC' };
    t.tbl.page = 0; return loadTable(t);
  }
  const s = t.sort;
  t.sort = s?.i === i ? (s.dir === 'asc' ? { i, dir: 'desc' } : null) : { i, dir: 'asc' };
  showResult(t);
}
function showResult(t) {
  const res = $('#res'), stat = $('#stat'); if (!res) return;
  const r = t.result, tb = t.type === 'table'; stat.textContent = '';
  if (t.err) res.innerHTML = `<div class="error">${esc(t.err)}</div>`;
  else if (!r) res.innerHTML = '';
  else if (!r.columns.length) { res.innerHTML = `<div class="note">OK · ${r.affected ?? 0} filas afectadas</div>`; stat.textContent = r.ms + ' ms'; }
  else {
    const { cols, rows } = viewData(t), numc = cols.map((_, i) => rows.slice(0, 50).every(x => x[i] === null || isNum(x[i])));
    const mark = i => { const s = tb ? (t.tbl.sort?.col === cols[i] ? t.tbl.sort.dir.toLowerCase() : null) : (t.sort?.i === i ? t.sort.dir : null); return s ? (s === 'asc' ? ' ▲' : ' ▼') : ''; };
    t.grid = mountGrid(res, { cols, rows, numc, mark, offset: tb ? t.tbl.page * t.tbl.size : 0, selectable: tb && canEdit(t), sel: t.sel });
    stat.textContent = tb ? `${r.ms} ms` : `${rows.length}${rows.length === r.rows.length && r.truncated ? '+' : ''} filas · ${r.ms} ms`;
  }
  showChart(t);
}

/* ---------- explorador de tablas ---------- */
function openTable(t, mode = 'data') {
  const k = t.schema + '.' + t.name, ex = st.tabs.find(x => x.type === 'table' && x.tbl.t.schema + '.' + x.tbl.t.name === k);
  if (ex) { ex.tbl.mode = mode; st.cur = ex.id; st.page = 'work'; render(); return ex; }
  return newTab('table', { title: t.name, tbl: { t, mode, page: 0, size: st.set.pageSize, q: '', col: '', op: 'like', sort: null, total: null } });
}
const OPS = [['like', 'contiene'], ['eq', '='], ['ne', '≠'], ['gt', '>'], ['lt', '<'], ['null', 'es nulo'], ['notnull', 'no es nulo']];
function bindTable(t) {
  const b = t.tbl;
  getCols(b.t).then(cols => {
    const s = $('#fcol'), o = $('#fop'); if (!s) return;
    s.innerHTML = '<option value="">Todas las columnas</option>' + cols.map(c => `<option ${b.col === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    o.innerHTML = OPS.map(([v, l]) => `<option value="${v}" ${b.op === v ? 'selected' : ''}>${l}</option>`).join('');
    const sync = () => { o.hidden = !b.col; $('#f').hidden = ['null', 'notnull'].includes(b.op) && !!b.col; };
    s.onchange = () => { b.col = s.value; if (!b.col) b.op = 'like'; sync(); b.page = 0; loadTable(t); };
    o.onchange = () => { b.op = o.value; sync(); b.page = 0; loadTable(t); };
    sync();
  });
  $('.seg').onclick = e => { const m = e.target.dataset.m; if (m) { b.mode = m; renderData(t); } };
  $('#cnt').textContent = b.total != null ? `· ${b.approx ? '≈ ' : ''}${b.total.toLocaleString()} filas` : '';
  $('.thead').onclick = e => {
    const id = e.target.id;
    if (id === 't-new') newRow(t);
    if (id === 't-exp') exportDialog(t);
    if (id === 't-del') deleteSelected(t);
    if (id === 't-imp') { st.imp = null; st.page = 'io'; render(); }
  };
}
function filterWhere(b, cols) {
  const nullOp = ['null', 'notnull'].includes(b.op) && b.col;
  if (!b.q && !nullOp) return '';
  const like = c => pg() ? `${q(c)}::text ILIKE ${lit('%' + b.q + '%')}` : `CAST(${q(c)} AS TEXT) LIKE ${lit('%' + b.q + '%')}`;
  if (!b.col) return cols.length ? ' WHERE ' + cols.map(c => like(c.name)).join(' OR ') : '';
  const c = q(b.col), cmp = { eq: '=', ne: '<>', gt: '>', lt: '<' };
  if (b.op === 'null') return ` WHERE ${c} IS NULL`;
  if (b.op === 'notnull') return ` WHERE ${c} IS NOT NULL`;
  return cmp[b.op] ? ` WHERE ${c} ${cmp[b.op]} ${lit(b.q)}` : ` WHERE ${like(b.col)}`;
}
async function loadTable(t) {
  const b = t.tbl;
  try {
    const cols = await getCols(b.t), where = filterWhere(b, cols);
    const order = b.sort ? ` ORDER BY ${q(b.sort.col)} ${b.sort.dir}` : '';
    // el total se cachea por filtro; en tablas grandes de PostgreSQL sin filtro se usa la estimación del catálogo
    const key = where, countQ = b.cntKey === key && b.total != null ? null : (async () => {
      if (pg() && !where) { const e = +(await sql_(`SELECT reltuples::bigint FROM pg_class WHERE oid = ${lit(fq(b.t))}::regclass`)).rows[0]?.[0]; if (e > 200000) return [e, true]; }
      return [+(await sql_(`SELECT COUNT(*) FROM ${fq(b.t)}${where}`)).rows[0][0], false];
    })();
    const [cnt, res] = await Promise.all([countQ, sql_(`SELECT * FROM ${fq(b.t)}${where}${order} LIMIT ${b.size} OFFSET ${b.page * b.size}`, b.size)]);
    if (cnt) { [b.total, b.approx] = cnt; b.cntKey = key; }
    t.result = res; t.err = null; t.sel = new Set();
  } catch (e) { t.err = String(e); t.result = null; }
  if (st.cur !== t.id || st.page !== 'work' || b.mode !== 'data') return;
  if ($('#cnt')) $('#cnt').textContent = b.total != null ? `· ${b.total.toLocaleString()} filas` : '';
  showResult(t); renderPager(t); updSel(t);
}
function renderPager(t) {
  const b = t.tbl, p = $('#pager'); if (!p) return;
  const pages = Math.max(1, Math.ceil((b.total || 0) / b.size));
  p.innerHTML = `<button class="sm" data-p="-1" ${b.page <= 0 ? 'disabled' : ''}>‹</button><span>Página <input id="pg" value="${b.page + 1}" size="3"> de ${pages}</span><button class="sm" data-p="1" ${b.page + 1 >= pages ? 'disabled' : ''}>›</button><span class="sp"></span><span>Filas por página</span><select id="size">${[50, 100, 500, 1000].map(n => `<option ${n === b.size ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  p.onclick = e => { const d = e.target.dataset.p; if (d) { b.page += +d; loadTable(t); } };
  $('#pg').onchange = e => { b.page = Math.min(pages, Math.max(1, +e.target.value || 1)) - 1; loadTable(t); };
  $('#size').onchange = e => { b.size = +e.target.value; b.page = 0; loadTable(t); };
}
function showTableMode(t) {
  const res = $('#res'); $('#tools').hidden = true; $('#chart').hidden = true; $('#pager').hidden = true;
  res.innerHTML = '<div class="note">Cargando…</div>';
  (t.tbl.mode === 'structure' ? renderStructure : renderSummary)(t, res);
}
async function newRow(t) {
  const b = t.tbl, cols = await getCols(b.t);
  ask(`Nueva fila en ${esc(b.t.name)}`, cols.map((c, i) => ({ name: 'c' + i, label: `${c.name} · ${c.data_type}`, placeholder: 'vacío = valor por defecto' })), 'Insertar', async o => {
    const used = cols.map((c, i) => [c, o['c' + i]]).filter(([, v]) => v !== '');
    await sql_(used.length ? `INSERT INTO ${fq(b.t)} (${used.map(([c]) => q(c.name)).join(', ')}) VALUES (${used.map(([, v]) => lit(v)).join(', ')})` : `INSERT INTO ${fq(b.t)} DEFAULT VALUES`);
    loadTable(t);
  });
}

/* ---------- gráficos ---------- */
const PALETTE = ['#c96442', '#6a8f8c', '#d4a259', '#7c6f9b', '#8a9a5b', '#b5645e', '#5f7a99', '#a89f8d'];
function showChart(t) {
  const box = $('#chart'); if (!box) return;
  $('#b-chart')?.classList.toggle('on', !!t.chart);
  box.hidden = !t.chart || !t.result?.columns.length;
  if (box.hidden) return;
  const c = t.chart, cols = t.result.columns, opts = (sel, extra = '') => extra + cols.map((n, i) => `<option value="${i}" ${sel === i ? 'selected' : ''}>${esc(n)}</option>`).join('');
  box.innerHTML = `<div class="ctl">
    <select data-k="type">${[['bar', 'Barras'], ['line', 'Líneas'], ['pie', 'Circular']].map(([v, l]) => `<option value="${v}" ${c.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select data-k="x" title="Eje X / categoría">${opts(c.x)}</select>
    <select data-k="y" title="Valor">${opts(c.y, `<option value="-1" ${c.y === -1 ? 'selected' : ''}>(conteo)</option>`)}</select></div>${chartSVG(t)}`;
  box.onchange = e => { const k = e.target.dataset.k; if (k) { c[k] = k === 'type' ? e.target.value : +e.target.value; showChart(t); } };
}
function defaultChart(t) {
  const r = t.result; if (!r) return { type: 'bar', x: 0, y: -1 };
  const num = r.columns.map((_, i) => r.rows.slice(0, 50).length && r.rows.slice(0, 50).every(x => x[i] === null || isNum(x[i])));
  const y = num.indexOf(true), x = num.indexOf(false);
  return y >= 0 && x >= 0 ? { type: 'bar', x, y } : { type: 'bar', x: Math.max(x, 0), y: -1 };
}
function niceMax(v) { const p = 10 ** Math.floor(Math.log10(v || 1)), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
function chartSVG(t) {
  const c = t.chart, { rows } = viewData(t);
  let pts;
  if (c.y === -1) {
    const m = new Map(); rows.forEach(r => m.set(r[c.x] ?? 'NULL', (m.get(r[c.x] ?? 'NULL') || 0) + 1));
    pts = [...m]; if (c.type !== 'line') pts.sort((a, b) => b[1] - a[1]);
  } else pts = rows.map(r => [r[c.x] ?? 'NULL', parseFloat(r[c.y])]).filter(p => Number.isFinite(p[1]));
  pts = pts.slice(0, c.type === 'pie' ? 8 : 60);
  if (!pts.length) return '<div class="note">Sin datos numéricos para graficar con esta selección.</div>';
  const W = 800, H = 240, L = 48, B = 34, T = 10, R = 12, pw = W - L - R, ph = H - B - T;
  const lab = s => esc(String(s).length > 12 ? String(s).slice(0, 11) + '…' : s);
  if (c.type === 'pie') {
    const tot = pts.reduce((a, p) => a + Math.max(p[1], 0), 0) || 1; let a0 = -Math.PI / 2;
    const arcs = pts.map((p, i) => {
      const a = Math.max(p[1], 0) / tot * Math.PI * 2, a1 = a0 + a, big = a > Math.PI ? 1 : 0, cx = 120, cy = 120, r = 100;
      const d = a >= Math.PI * 2 - 1e-6 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${PALETTE[i % 8]}"><title>${esc(p[0])}: ${p[1]}</title></circle>`
        : `<path d="M${cx} ${cy}L${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)}A${r} ${r} 0 ${big} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}Z" fill="${PALETTE[i % 8]}" stroke="var(--bg)" stroke-width="2"><title>${esc(p[0])}: ${p[1]}</title></path>`;
      a0 = a1; return d;
    }).join('');
    const leg = pts.map((p, i) => `<g transform="translate(260 ${24 + i * 24})"><rect width="10" height="10" rx="2" fill="${PALETTE[i % 8]}"/><text x="18" y="9" style="font-size:12px">${lab(p[0])} · ${(p[1] / tot * 100).toFixed(1)}%</text></g>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}">${arcs}${leg}</svg>`;
  }
  const max = niceMax(Math.max(...pts.map(p => p[1]), 0)), min = Math.min(0, ...pts.map(p => p[1])), span = max - min || 1;
  const y = v => T + ph - (v - min) / span * ph, step = pw / pts.length, every = Math.ceil(pts.length / 12);
  const grid = [0, 1, 2, 3, 4].map(i => { const v = min + span * i / 4; return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${+v.toFixed(2)}</text>`; }).join('');
  const xl = pts.map((p, i) => i % every ? '' : `<text x="${L + step * (i + .5)}" y="${H - 14}" text-anchor="middle">${lab(p[0])}</text>`).join('');
  const body = c.type === 'bar'
    ? pts.map((p, i) => `<rect x="${L + step * i + step * .15}" y="${Math.min(y(p[1]), y(0))}" width="${step * .7}" height="${Math.abs(y(p[1]) - y(0))}" rx="2" fill="var(--accent)"><title>${esc(p[0])}: ${p[1]}</title></rect>`).join('')
    : `<polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${pts.map((p, i) => `${L + step * (i + .5)},${y(p[1])}`).join(' ')}"/>` + pts.map((p, i) => `<circle cx="${L + step * (i + .5)}" cy="${y(p[1])}" r="3" fill="var(--accent)"><title>${esc(p[0])}: ${p[1]}</title></circle>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}">${grid}${body}${xl}</svg>`;
}

/* ---------- diseñador de tablas ---------- */
const TYPES = {
  postgres: ['serial', 'bigserial', 'integer', 'bigint', 'text', 'varchar(255)', 'boolean', 'numeric', 'real', 'date', 'timestamptz', 'uuid', 'jsonb'],
  sqlite: ['INTEGER', 'TEXT', 'REAL', 'NUMERIC', 'BLOB'],
};
function ddl(d) {
  const cols = d.cols.filter(c => c.name.trim()), pks = cols.filter(c => c.pk), one = pks.length === 1;
  const lines = cols.map(c => `  ${q(c.name)} ${c.type}${c.nn && !c.pk ? ' NOT NULL' : ''}${one && c.pk ? ' PRIMARY KEY' : ''}${c.def ? ' DEFAULT ' + c.def : ''}`);
  if (pks.length > 1) lines.push(`  PRIMARY KEY (${pks.map(c => q(c.name)).join(', ')})`);
  return `CREATE TABLE ${q(d.name || 'tabla')} (\n${lines.join(',\n')}\n);`;
}
function renderDesign(t) {
  const d = t.design, kind = st.active?.kind || 'postgres';
  $('#view').innerHTML = `<div class="design"><h2>Nueva tabla</h2>
    <input id="d-name" placeholder="Nombre de la tabla" value="${esc(d.name)}">
    <div class="cols"><span class="h">Columna</span><span class="h">Tipo</span><span class="h">PK</span><span class="h">NN</span><span class="h">Default</span><span></span>${
      d.cols.map((c, i) => `<input data-i="${i}" data-f="name" value="${esc(c.name)}" placeholder="nombre">
        <input data-i="${i}" data-f="type" list="types" value="${esc(c.type)}">
        <input data-i="${i}" data-f="pk" type="checkbox" ${c.pk ? 'checked' : ''}>
        <input data-i="${i}" data-f="nn" type="checkbox" ${c.nn ? 'checked' : ''}>
        <input data-i="${i}" data-f="def" value="${esc(c.def)}" placeholder="opcional">
        <button class="icon" data-rm="${i}">×</button>`).join('')}</div>
    <datalist id="types">${TYPES[kind].map(x => `<option value="${x}">`).join('')}</datalist>
    <button class="ghost" id="d-add">+ Columna</button>
    <pre class="ddl" id="d-ddl"></pre>
    <div class="row"><button class="primary" id="d-create">Crear tabla</button><button id="d-edit">Abrir en el editor</button></div>
    <p class="err" id="d-err"></p></div>`;
  const prev = () => ($('#d-ddl').textContent = ddl(d));
  prev();
  const v = $('.design');
  v.oninput = e => {
    const { i, f } = e.target.dataset;
    if (e.target.id === 'd-name') d.name = e.target.value;
    else if (f) d.cols[+i][f] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    t.title = d.name || 'Nueva tabla'; $('.tab.on span').textContent = t.title; prev();
  };
  v.onclick = e => { if (e.target.dataset.rm !== undefined) { d.cols.splice(+e.target.dataset.rm, 1); renderDesign(t); } };
  $('#d-add').onclick = () => { d.cols.push({ name: '', type: TYPES[kind][kind === 'sqlite' ? 1 : 4], pk: false, nn: false, def: '' }); renderDesign(t); };
  $('#d-edit').onclick = () => newTab('query', { title: d.name || 'DDL', sql: ddl(d) });
  $('#d-create').onclick = async () => {
    if (!st.active) return toast('Conecta primero a una base de datos');
    if (!d.name.trim()) return ($('#d-err').textContent = 'Falta el nombre de la tabla');
    try { await sql_(ddl(d)); await loadTables(); toast('Tabla creada'); closeTab(t.id); }
    catch (x) { $('#d-err').textContent = String(x); }
  };
}

/* ---------- asistente IA ---------- */
$('#toggle-ai').onclick = () => { const a = $('#ai'); a.hidden = !a.hidden; renderMsgs(); };
$('#ai-settings').onclick = () => go('settings');
$('#ai-clear').onclick = () => { st.chat = []; renderMsgs(); };
function fmt(text) {
  return text.split(/```[\w-]*\n?([\s\S]*?)```/).map((p, i) => i % 2
    ? `<div class="code"><pre>${esc(p.trim())}</pre><button class="ghost sm" data-ins>Insertar</button></div>`
    : p.trim() ? `<p>${esc(p.trim()).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>')}</p>` : '').join('');
}
$('#ai-send').onclick = () => (st.aiBusy ? agentStop() : send());
$('#ai-quick').onclick = e => {
  const k = e.target.dataset.q; if (!k) return;
  if (k === 'summary') return send('Explora la base de datos (tablas, relaciones, volúmenes) y dame un resumen claro de qué contiene y cómo se relaciona.');
  if (k === 'audit') return send('Audita la base de datos: tablas sin clave primaria, claves foráneas sin índice, columnas sospechosas y posibles mejoras. Usa las herramientas para comprobarlo y dame recomendaciones priorizadas.');
  const t = curTab(), sql = t?.type === 'query' ? t.sql.trim() : '';
  if (!sql) return toast('Abre una consulta con texto para usar esta acción');
  const p = { explain: 'Explica qué hace esta consulta paso a paso:', optimize: 'Optimiza esta consulta y explica los cambios:', fix: `Corrige esta consulta${t.err ? ` (error: ${t.err})` : ''}:` }[k];
  send(`${p}\n\`\`\`sql\n${sql}\n\`\`\``);
};

renderConns(); renderTree(); render();
