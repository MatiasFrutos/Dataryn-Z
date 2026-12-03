/* Entornos (dev/staging/prod), solo lectura, auditoría local y tareas programadas. */
st.audit = load('audit', []); st.jobs = load('jobs', []);
let prodOK = false;
async function guardSQL(sql, ok) {
  const a = st.active; if (!a || isRead(sql)) return;
  if (a.readonly) throw 'Este servidor está en modo solo lectura: la operación fue bloqueada. Quita «Solo lectura» en el servidor para modificar datos.';
  if (a.env === 'prod' && !ok && !prodOK) {
    const go = await new Promise(res => {
      const d = modal('⚠ Estás modificando PRODUCCIÓN', `<p class="muted">${esc(a.name)} · ${esc(a.db)}</p><pre class="ddl">${esc(sql.slice(0, 900))}</pre><label class="inline"><input type="checkbox" name="all">No volver a preguntar en esta sesión</label>`, 'Ejecutar en producción', async fd => { if (fd.get('all') === 'on') prodOK = true; res(true); });
      $('.mf .primary', d).classList.add('danger-bg'); d.addEventListener('close', () => res(false), { once: true });
    });
    if (!go) throw 'Cancelado: no se ejecutó nada en producción.';
  }
}
function auditLog(sql, ms, err) {
  const a = st.active; if (!a) return;
  st.audit.unshift({ ts: Date.now(), server: a.name, db: a.db, env: a.env, sql: sql.slice(0, 2000), ms: Math.round(ms), err, write: !isRead(sql) });
  if (st.audit.length > 500) st.audit.length = 500;
  clearTimeout(auditLog.t); auditLog.t = setTimeout(() => save('audit', st.audit), 1500);
}

/* ---------- Historial con pestañas: Consultas / Auditoría / Tareas ---------- */
function renderHistory() {
  st.histTab ||= 'q';
  const tabs = () => `<div class="seg tabs2" id="h-tabs">${[['q', 'Consultas'], ['a', 'Auditoría'], ['j', 'Tareas programadas']].map(([k, l]) => `<button data-k="${k}" class="${st.histTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const bind = () => { $('#h-tabs').onclick = e => { const k = e.target.dataset.k; if (k) { st.histTab = k; renderHistory(); } }; };
  if (st.histTab === 'q') { renderHistoryBase(); $('.page .phead').insertAdjacentHTML('afterend', tabs()); return bind(); }
  $('#view').innerHTML = `<div class="page">${pageHead(st.histTab === 'a' ? 'Auditoría' : 'Tareas programadas', st.histTab === 'a' ? 'Registro local de lo que se ejecutó: todas las escrituras y las consultas lanzadas desde el editor.' : 'Consultas que se ejecutan solas mientras Dataryn está abierto.', '')}${tabs()}<div id="h-body"></div></div>`; bind();
  st.histTab === 'a' ? drawAudit() : drawJobs();
}
function drawAudit() {
  let q = '', only = false; const host = $('#h-body');
  const draw = () => {
    const rows = st.audit.filter(r => (!only || r.write) && (!q || (r.sql + r.server + r.db).toLowerCase().includes(q)));
    host.innerHTML = `<div class="adm-bar"><input class="s" id="au-q" placeholder="Buscar…" value="${esc(q)}"><label class="inline"><input type="checkbox" id="au-w" ${only ? 'checked' : ''}>Solo escrituras</label><span class="muted">${rows.length} de ${st.audit.length}</span><span class="sp"></span><button id="au-x" class="ghost sm">Exportar CSV</button><button id="au-c" class="ghost sm danger">Vaciar</button></div>
      <div class="card flush"><table class="grid"><thead><tr><th style="width:150px">Fecha</th><th>Servidor · base</th><th class="n" style="width:70px">ms</th><th>Sentencia</th><th style="width:70px">Estado</th></tr></thead><tbody>${rows.slice(0, 300).map(r => `<tr><td>${new Date(r.ts).toLocaleString()}</td><td>${r.env ? `<span class="env env-${r.env}">${r.env.toUpperCase()}</span> ` : ''}${esc(r.server)} · ${esc(r.db)}</td><td class="n">${r.ms}</td><td title="${esc(r.sql)}" class="mono">${r.write ? '✎ ' : ''}${esc(r.sql.replace(/\s+/g, ' ').slice(0, 140))}</td><td>${r.err ? `<span title="${esc(r.err)}" style="color:var(--err)">error</span>` : 'ok'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin registros.</td></tr>'}</tbody></table></div>`;
    $('#au-q').oninput = debounce(e => { q = e.target.value.toLowerCase(); draw(); const i = $('#au-q'); i.focus(); i.setSelectionRange(1e3, 1e3); }, 150);
    $('#au-w').onchange = e => { only = e.target.checked; draw(); };
    $('#au-x').onclick = () => download(`auditoria-${stamp()}.csv`, toCSV(['fecha', 'servidor', 'base', 'entorno', 'ms', 'escritura', 'error', 'sql'], st.audit.map(r => [new Date(r.ts).toISOString(), r.server, r.db, r.env || '', r.ms, r.write ? 'si' : 'no', r.err || '', r.sql])));
    $('#au-c').onclick = () => confirmDo('Vaciar auditoría', '¿Borrar todo el registro local?', 'Vaciar', () => { st.audit = []; save('audit', []); draw(); });
  }; draw();
}
function drawJobs() {
  const host = $('#h-body');
  const draw = () => {
    host.innerHTML = `<div class="adm-bar"><button class="primary" id="j-add">+ Nueva tarea</button><span class="muted">Se ejecutan en la conexión activa mientras la app está abierta.</span></div>
      <div class="card flush"><table class="grid"><thead><tr><th>Nombre</th><th>Cada</th><th>Destino</th><th>Última ejecución</th><th class="act" style="width:230px"></th></tr></thead><tbody>${st.jobs.map((j, i) => `<tr><td title="${esc(j.sql)}">${esc(j.name)}${j.on ? '' : ' <span class="muted">(pausada)</span>'}</td><td>${j.every} min</td><td>${{ toast: 'Aviso', csv: 'Archivo CSV', json: 'Archivo JSON' }[j.target]}${j.onlyRows ? ' · si hay filas' : ''}</td><td class="muted">${j.last ? new Date(j.last).toLocaleString() + ' · ' + esc(j.res || '') : 'nunca'}</td><td class="act"><a data-j="run" data-i="${i}">ejecutar</a><a data-j="tog" data-i="${i}">${j.on ? 'pausar' : 'activar'}</a><a data-j="del" data-i="${i}" class="danger">eliminar</a></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin tareas.</td></tr>'}</tbody></table></div>`;
    $('#j-add').onclick = () => ask('Nueva tarea programada', [{ name: 'name', label: 'Nombre', required: true }, { name: 'sql', label: 'Consulta (solo lectura recomendado)', type: 'textarea', required: true }, { name: 'every', label: 'Cada (minutos)', value: '60', required: true }, { name: 'target', label: 'Resultado', type: 'select', value: 'toast', options: [['toast', 'Solo aviso'], ['csv', 'Guardar CSV en Descargas'], ['json', 'Guardar JSON en Descargas']] }, { name: 'onlyRows', label: 'Actuar solo si la consulta devuelve filas', type: 'checkbox' }], 'Crear', async o => { st.jobs.push({ id: Date.now(), name: o.name, sql: o.sql, every: Math.max(1, +o.every || 60), target: o.target, onlyRows: o.onlyRows, on: true, last: 0 }); save('jobs', st.jobs); draw(); });
    host.onclick = e => { const a = e.target.dataset.j; if (!a) return; const i = +e.target.dataset.i, j = st.jobs[i]; if (a === 'run') runJob(j).then(draw); if (a === 'tog') { j.on = !j.on; save('jobs', st.jobs); draw(); } if (a === 'del') { st.jobs.splice(i, 1); save('jobs', st.jobs); draw(); } };
  }; draw();
}
async function runJob(j) {
  if (!st.active) { j.res = 'sin conexión'; return; }
  try {
    const r = await sql_(j.sql, 100000, { audit: true }); j.last = Date.now(); j.res = `${r.rows.length} filas`;
    if (j.onlyRows && !r.rows.length) return save('jobs', st.jobs);
    if (j.target === 'csv' || j.target === 'json') { const o = buildExport(j.target, { title: j.name, cols: r.columns, rows: r.rows }); await download(o.name, o.content); }
    else toast(`Tarea «${j.name}»: ${r.rows.length} filas`);
  } catch (e) { j.last = Date.now(); j.res = 'error: ' + String(e).slice(0, 80); toast(`Tarea «${j.name}» falló`); }
  save('jobs', st.jobs);
}
setInterval(() => { if (!st.active) return; const now = Date.now(); st.jobs.filter(j => j.on && now - j.last >= j.every * 60000).forEach(j => runJob(j)); }, 30000);
