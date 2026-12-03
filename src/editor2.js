/* Editor SQL: resaltado de sintaxis + números de línea (capa <pre> bajo un textarea transparente) y parámetros :nombre. */
const HL_KW = new Set(KW1.map(k => k.toLowerCase()).concat('with returning case when then else end exists asc desc using over partition primary key foreign references default constraint unique index view table column add into values set begin commit rollback if cascade replace materialized temp temporary true false'.split(' ')));
function hlSQL(sql) {
  const re = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?)|("(?:[^"]|"")*"?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w$]*)(\s*\()?|(::\w+)|(:[A-Za-z_]\w*)/g;
  return sql.split('\n').map((ln, i) => {
    let out = '', last = 0, m; re.lastIndex = 0;
    while ((m = re.exec(ln))) {
      out += esc(ln.slice(last, m.index)); last = re.lastIndex;
      if (m[1]) out += `<i class="hc">${esc(m[1])}</i>`; else if (m[2]) out += `<i class="hs">${esc(m[2])}</i>`; else if (m[3]) out += `<i class="hi">${esc(m[3])}</i>`;
      else if (m[4]) out += `<i class="hn">${m[4]}</i>`; else if (m[5]) out += HL_KW.has(m[5].toLowerCase()) ? `<i class="hk">${esc(m[5])}</i>${esc(m[6] || '')}` : m[6] ? `<i class="hf">${esc(m[5])}</i>${esc(m[6])}` : esc(m[5]);
      else if (m[7]) out += `<i class="hk">${m[7]}</i>`; else if (m[8]) out += `<i class="hp">${m[8]}</i>`;
    }
    return `<div class="ln" data-n="${i + 1}">${out + esc(ln.slice(last)) || '​'}</div>`;
  }).join('');
}
function initEditor(ta) {
  const hl = $('#hl'); if (!hl) return;
  const upd = () => { hl.innerHTML = hlSQL(ta.value) + '<div class="ln pad">​</div>'; hl.scrollTop = ta.scrollTop; };
  const d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  Object.defineProperty(ta, 'value', { get() { return d.get.call(this); }, set(v) { d.set.call(this, v); upd(); }, configurable: true });
  ta.addEventListener('input', upd); ta.addEventListener('scroll', () => { hl.scrollTop = ta.scrollTop; }, { passive: true });
  new ResizeObserver(() => { hl.style.height = ta.clientHeight + 'px'; }).observe(ta);
}

/* ---------- parámetros :nombre ---------- */
function sqlParams(sql) {
  const names = []; sql.split(/('(?:[^']|'')*'|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\/|::)/).forEach((p, i) => { if (i % 2 === 0) for (const m of p.matchAll(/(?<![:\w]):([A-Za-z_]\w*)/g)) if (!names.includes(m[1])) names.push(m[1]); });
  return names;
}
const substParams = (sql, vals) => sql.split(/('(?:[^']|'')*'|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\/|::)/).map((p, i) => i % 2 ? p : p.replace(/(?<![:\w]):([A-Za-z_]\w*)/g, (_, n) => { const v = vals[n]; return v === '' || v == null ? 'NULL' : /^-?\d+(\.\d+)?$/.test(v) ? v : /^(true|false|null)$/i.test(v) ? v : lit(v); })).join('');
const _execQuery = execQuery;
execQuery = async function (t, sql, record) {
  const names = sql ? sqlParams(sql) : [];
  if (!names.length) return _execQuery(t, sql, record);
  t.params ||= {};
  const vals = await new Promise(res => {
    const d = ask('Parámetros de la consulta', names.map(n => ({ name: n, label: ':' + n, value: t.params[n] ?? '', placeholder: 'vacío = NULL' })), 'Ejecutar', async o => { Object.assign(t.params, o); res(o); });
    d.addEventListener('close', () => res(null), { once: true });
  });
  if (!vals) return;
  return _execQuery(t, substParams(sql, vals), record);
};
