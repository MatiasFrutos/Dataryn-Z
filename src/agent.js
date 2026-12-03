/* Asistente con herramientas: protocolo de bloques ```tool JSON``` válido para Claude, ChatGPT y Ollama. */
st.aiBusy = false; st.aiAuto = load('aiauto', false);
const AGENT_MAX = 10, READ_RE = /^\s*(select|with|explain|show|pragma|values|table)\b/i, WRITE_RE = /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|vacuum|reindex|copy|merge|replace|attach|detach|reassign|cluster|refresh)\b/i, DANGER_RE = /\b(drop|truncate|revoke|reassign|detach)\b|\bdelete\s+from\b(?![\s\S]*\bwhere\b)|\bupdate\b(?![\s\S]*\bwhere\b)/i;
const isRead = sql => sql.split(';').map(x => x.trim()).filter(Boolean).every(x => READ_RE.test(x) && !/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|into\s+\w)/i.test(x.replace(/'[^']*'/g, "''")));
const TOOLS = [
  ['list_tables', '{}', 'Lista las tablas y vistas con su número de filas.'],
  ['describe_table', '{"table":"nombre"}', 'Columnas, tipos, claves, índices y relaciones de una tabla.'],
  ['run_sql', '{"sql":"SELECT ...","limit":50}', 'Ejecuta SQL en la base activa y devuelve el resultado. Las escrituras (INSERT/UPDATE/DDL…) piden confirmación al usuario.'],
  ['open_query', '{"sql":"...","title":"...","run":true,"chart":false}', 'Abre una pestaña de consulta en el editor del usuario (opcionalmente la ejecuta y muestra un gráfico).'],
  ['open_table', '{"table":"nombre","mode":"data|structure|summary"}', 'Abre una tabla en la interfaz.'],
  ['export_table', '{"table":"nombre","format":"csv|json|sql|md|html"}', 'Exporta una tabla a la carpeta de descargas.'],
  ['explain', '{"sql":"SELECT ..."}', 'Devuelve el plan de ejecución de una consulta.'],
  ['navigate', '{"page":"home|work|admin|schema|history|io|settings"}', 'Cambia de página en la aplicación.'],
];
async function systemPrompt() {
  let s = `Eres el agente de Dataryn, un cliente de bases de datos tipo pgAdmin. Responde en español, breve y claro. Puedes ACTUAR sobre la base de datos del usuario usando herramientas.

Para usar una herramienta responde con UN bloque así (y nada más después del bloque):
\`\`\`tool
{"name":"run_sql","args":{"sql":"SELECT 1"}}
\`\`\`
Recibirás el resultado en el siguiente mensaje y podrás encadenar más herramientas hasta resolver la tarea. Cuando termines, responde en texto normal con un resumen (sin bloque tool). No inventes datos: consulta primero. Para ver SQL sugerido sin ejecutarlo usa bloques \`\`\`sql.
Herramientas:\n${TOOLS.map(([n, a, d]) => `- ${n} ${a}: ${d}`).join('\n')}
Reglas: explora antes de escribir (list_tables, describe_table); usa LIMIT en las lecturas; para crear tablas, índices, roles, etc. usa run_sql con DDL; haz cambios mínimos y explica lo que harás antes de operaciones destructivas.`;
  if (!st.active) return s + '\nNo hay base de datos conectada: pide al usuario que conecte un servidor.';
  s += `\nMotor: ${pg() ? 'PostgreSQL' : 'SQLite'} · servidor «${st.active.name}» · base «${st.active.db}».\nEsquema (resumen):\n`;
  const lines = await Promise.all(st.tables.slice(0, 40).map(async t => `${t.schema === 'main' || t.schema === 'public' ? '' : t.schema + '.'}${t.name}(${(await getCols(t)).map(c => `${c.name} ${c.data_type}${c.pk ? ' pk' : ''}`).join(', ')})`));
  s += lines.join('\n') || '(sin tablas)';
  const t = curTab(); if (t?.type === 'query' && t.sql?.trim()) s += `\nConsulta abierta en el editor:\n${t.sql.slice(0, 1500)}${t.err ? '\nÚltimo error: ' + t.err : ''}`;
  return s;
}
const findTable = n => { n = String(n || '').toLowerCase(); return st.tables.find(t => (t.schema + '.' + t.name).toLowerCase() === n) || st.tables.find(t => t.name.toLowerCase() === n); };
const asText = (r, max = 30) => { if (!r.columns?.length) return `OK (${r.affected ?? 0} filas afectadas, ${r.ms} ms)`; const rows = r.rows.slice(0, max).map(x => x.map(v => v === null ? 'NULL' : String(v).slice(0, 80)).join(' | ')); return `${r.columns.join(' | ')}\n${rows.join('\n')}${r.rows.length > max ? `\n… ${r.rows.length - max} filas más (total ${r.rows.length})` : ''}${r.truncated ? ' [resultado truncado]' : ''}`.slice(0, 6000); };
const confirmSQL = (sql, danger) => new Promise(res => {
  const d = modal(danger ? '⚠ El asistente quiere ejecutar una operación destructiva' : 'El asistente quiere modificar la base de datos', `<p class="muted">${esc(st.active.name)} · ${esc(st.active.db)}</p><pre class="ddl">${esc(sql)}</pre><label class="inline"><input type="checkbox" name="auto">Permitir cambios no destructivos sin preguntar</label>`, 'Ejecutar', async fd => { if (fd.get('auto') && !danger) { st.aiAuto = true; save('aiauto', true); } res(true); });
  if (danger) $('.mf .primary', d).classList.add('danger-bg');
  d.addEventListener('close', () => res(false), { once: true });
});
const TOOL_IMPL = {
  async list_tables() { const by = await rowCounts(st.tables); return st.tables.map((t, i) => `${t.schema}.${t.name} (${t.kind}, ${by[i] ?? '?'} filas${pg() && t.kind !== 'view' ? ' aprox.' : ''})`).join('\n') || 'No hay tablas.'; },
  async describe_table({ table }) {
    const t = findTable(table); if (!t) throw `No existe la tabla «${table}»`;
    let out = `${t.schema}.${t.name}\n` + (await getCols(t)).map(c => `- ${c.name} ${c.data_type}${c.pk ? ' PK' : ''}${c.nullable === false ? ' NOT NULL' : ''}`).join('\n');
    try { const fk = (await schemaFKs()).filter(f => f[1] === t.name || f[4] === t.name).map(f => `${f[1]}.${f[2]} → ${f[4]}.${f[5]}`); if (fk.length) out += '\nRelaciones:\n' + fk.join('\n'); } catch { }
    try { out += '\nIndices:\n' + asText(await sql_(pg() ? `SELECT indexdef FROM pg_indexes WHERE schemaname=${lit(t.schema)} AND tablename=${lit(t.name)}` : `SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name=${lit(t.name)} AND sql IS NOT NULL`)); } catch { }
    return out;
  },
  async run_sql({ sql, limit }, ctx) {
    sql = String(sql || '').trim(); if (!sql) throw 'SQL vacío';
    if (!isRead(sql)) {
      const danger = DANGER_RE.test(sql.replace(/'[^']*'/g, "''"));
      if (danger || !st.aiAuto) { if (!(await confirmSQL(sql, danger))) { ctx.status = 'rechazado'; return 'El usuario rechazó la ejecución. No insistas; propón una alternativa o pregunta.'; } }
    }
    const r = await sql_(sql, Math.min(+limit || 100, 1000), { ok: !isRead(sql) }); ctx.rows = r.columns?.length ? r : null;
    if (/\b(create|drop|alter|rename)\b/i.test(sql)) loadTables();
    pushHistory(sql, r.ms); return asText(r);
  },
  async open_query({ sql, title, run, chart }) { const t = newTab('query', { title: title || 'Asistente', sql: String(sql || '') }); if (run) { await execQuery(t, t.sql, true); if (chart && t.result?.columns.length) { t.chart = defaultChart(t); } if (st.page === 'work' && st.cur === t.id) renderData(t); } return `Abierta la pestaña «${t.title}»` + (run ? (t.err ? `. Error: ${t.err}` : `. ${t.result?.rows.length ?? 0} filas`) : ''); },
  async open_table({ table, mode }) { const t = findTable(table); if (!t) throw `No existe la tabla «${table}»`; openTable(t, ['structure', 'summary'].includes(mode) ? mode : 'data'); return 'Tabla abierta'; },
  async export_table({ table, format }) {
    const t = findTable(table); if (!t) throw `No existe la tabla «${table}»`; const f = FORMATS.some(x => x[0] === format) ? format : 'csv', r = await sql_(`SELECT * FROM ${fq(t)}`, 100000);
    const o = buildExport(f, { title: t.name, table: fq(t), cols: r.columns, rows: r.rows }); await download(o.name, o.content, { base64: o.base64 }); return `Exportadas ${r.rows.length} filas como ${f}`;
  },
  async explain({ sql }) { return asText(await sql_(`EXPLAIN ${pg() ? '(ANALYZE false)' : 'QUERY PLAN'} ${sql}`.replace('EXPLAIN QUERY PLAN', 'EXPLAIN QUERY PLAN')), 60); },
  async navigate({ page }) { if (!['home', 'work', 'admin', 'schema', 'history', 'io', 'settings'].includes(page)) throw 'Página desconocida'; go(page); return 'Navegado a ' + page; },
};
const parseTool = text => { const m = text.match(/```(?:tool|json)?\s*\n?(\{[\s\S]*?\})\s*```/); if (!m) return null; try { const j = JSON.parse(m[1]); return j.name && TOOL_IMPL[j.name] ? { name: j.name, args: j.args || {}, raw: m[0] } : null; } catch { return null; } };
const stripTool = text => text.replace(/```tool[\s\S]*?```/g, '').trim();
function agentStop() { st.aiAbort = true; }
function renderMsgs(pending) {
  const m = $('#msgs'), items = st.chat.map(x => {
    if (x.tool) { const t = x.tool, r = t.rows; return `<details class="m toolc ${t.status}"><summary><b>${esc(t.name)}</b><span class="muted">${esc(t.brief || '')}</span><span class="tst">${t.status === 'ok' ? '✓' : t.status === 'rechazado' ? '⊘' : '✕'}</span></summary>${t.name === 'run_sql' || t.name === 'open_query' ? `<pre class="ddl">${esc(t.args.sql || '')}</pre>` : ''}${r ? `<div class="mini"><table class="grid"><thead><tr>${r.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${r.rows.slice(0, 8).map(x => `<tr>${x.map(v => `<td>${v === null ? '<i>NULL</i>' : esc(String(v).slice(0, 40))}</td>`).join('')}</tr>`).join('')}</tbody></table>${r.rows.length > 8 ? `<p class="muted">${r.rows.length} filas</p>` : ''}</div>` : `<pre class="ddl">${esc(String(t.text).slice(0, 1200))}</pre>`}</details>`; }
    if (x.role === 'user') return `<div class="m user">${esc(x.content)}</div>`;
    const txt = stripTool(x.content); return txt || x.err ? `<div class="m assistant ${x.err ? 'err' : ''}">${fmt(txt || x.content)}</div>` : '';
  });
  m.innerHTML = (st.chat.length || pending ? '' : `<div class="empty">Pregúntame lo que quieras: puedo explorar tu esquema, ejecutar consultas, crear tablas e índices, exportar datos y abrir cosas por ti.<div class="sugg">${['Resume la base de datos', 'Encuentra tablas sin clave primaria', 'Sugiere índices útiles', 'Crea una tabla de ejemplo'].map(x => `<button class="ghost sm" data-sg="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`)
    + items.join('') + (pending ? `<div class="m empty">${esc(pending === true ? 'Pensando…' : pending)}</div>` : '');
  m.scrollTop = m.scrollHeight;
  $('#ai-send').textContent = st.aiBusy ? 'Detener' : 'Enviar';
  const au = $('#ai-auto'); if (au) au.checked = st.aiAuto;
}
$('#msgs').onclick = e => {
  const sg = e.target.dataset.sg; if (sg) return send(sg);
  if (!('ins' in e.target.dataset)) return;
  const sql = e.target.previousElementSibling.textContent, t = curTab();
  if (t?.type === 'query' && st.page === 'work') { t.sql = (t.sql.trim() ? t.sql.trimEnd() + '\n\n' : '') + sql; renderData(t); }
  else newTab('query', { sql });
};
async function send(text) {
  if (st.aiBusy) return;
  const inp = $('#ai-in'), v = (text ?? inp.value).trim(); if (!v) return;
  if (text === undefined) inp.value = '';
  if (!st.ai.token && st.ai.provider !== 'ollama') { st.chat.push({ role: 'user', content: v }, { role: 'assistant', content: 'Falta el token del proveedor de IA. Configúralo en Ajustes.', err: true }); return renderMsgs(); }
  st.chat.push({ role: 'user', content: v }); st.aiBusy = true; st.aiAbort = false; renderMsgs(true);
  try {
    for (let step = 0; step < AGENT_MAX && !st.aiAbort; step++) {
      const content = await invoke('ai_chat', { req: { ...st.ai, system: await systemPrompt(), messages: st.chat.filter(m => !m.err).map(({ role, content }) => ({ role, content })) } });
      st.chat.push({ role: 'assistant', content });
      const call = parseTool(content); if (!call) break;
      const tool = { name: call.name, args: call.args, status: 'ok', brief: call.args.table || call.args.title || (call.args.sql || call.args.page || '').replace(/\s+/g, ' ').slice(0, 50) };
      renderMsgs(`Ejecutando ${call.name}…`);
      let text; try { text = await TOOL_IMPL[call.name](call.args, tool); if (tool.status === 'rechazado') text = String(text); } catch (e) { tool.status = 'error'; text = 'ERROR: ' + e; }
      tool.text = text; st.chat.push({ role: 'user', content: `Resultado de ${call.name}:\n${text}`, tool }); renderMsgs(true);
      if (step === AGENT_MAX - 1) st.chat.push({ role: 'assistant', content: 'Llegué al máximo de pasos. Dime si quieres que continúe.' });
    }
    if (st.aiAbort) st.chat.push({ role: 'assistant', content: 'Detenido.' });
  } catch (e) { st.chat.push({ role: 'assistant', content: String(e), err: true }); }
  st.aiBusy = false; renderMsgs();
}
$('#ai-in').oninput = e => { const a = e.target; a.style.height = 'auto'; a.style.height = Math.min(a.scrollHeight + 2, 180) + 'px'; };
$('#ai-in').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) { e.preventDefault(); send(); } };
const aiAuto = $('#ai-auto'); if (aiAuto) aiAuto.onchange = e => { st.aiAuto = e.target.checked; save('aiauto', st.aiAuto); };
