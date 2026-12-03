/* Constructor visual de consultas, datos de ejemplo, pegar filas desde Excel, navegación por claves foráneas y visor JSON. */

/* ---------- constructor visual ---------- */
async function queryBuilder() {
  if (!st.active) return toast('Conecta primero a un servidor');
  const tabs = st.tables, fks = await schemaFKs().catch(() => []), S = { base: tabs[0]?.name, joins: [], cols: {}, where: [], order: [], limit: 100, distinct: false };
  if (!tabs.length) return toast('No hay tablas');
  const T = n => tabs.find(t => t.name === n), alias = i => 't' + i, entries = () => [{ t: T(S.base), a: alias(0) }, ...S.joins.map((j, i) => ({ t: T(j.table), a: alias(i + 1), j }))].filter(e => e.t);
  const colsOf = {}, load = async n => colsOf[n] ??= await getCols(T(n));
  const sqlOf = () => {
    const en = entries(); if (!en.length) return ''; const sel = [], gb = []; let agg = false;
    en.forEach(e => (colsOf[e.t.name] || []).forEach(c => { const k = e.a + '.' + c.name, f = S.cols[k]; if (f === undefined) return; const x = `${e.a}.${q(c.name)}`; if (f) { agg = true; sel.push(`${f.toUpperCase()}(${x}) AS ${q(f + '_' + c.name)}`); } else { sel.push(x); gb.push(x); } }));
    let s = `SELECT ${S.distinct ? 'DISTINCT ' : ''}${sel.join(', ') || '*'}\nFROM ${fq(en[0].t)} ${en[0].a}`;
    en.slice(1).forEach(e => { s += `\n${e.j.type} JOIN ${fq(e.t)} ${e.a} ON ${e.j.on || 'TRUE'}`; });
    const w = S.where.filter(x => x.col).map((x, i) => `${i ? x.link : ''} ${x.col} ${x.op === 'null' ? 'IS NULL' : x.op === 'notnull' ? 'IS NOT NULL' : x.op === 'like' ? `ILIKE ${lit('%' + x.val + '%')}` : `${x.op} ${isNum(x.val) ? x.val : lit(x.val)}`}`.trim());
    if (w.length) s += '\nWHERE ' + w.join('\n  ');
    if (agg && gb.length) s += '\nGROUP BY ' + gb.join(', ');
    if (S.order.length) s += '\nORDER BY ' + S.order.map(o => `${o.col} ${o.dir}`).join(', ');
    return s + (S.limit ? `\nLIMIT ${+S.limit || 100}` : '') + ';';
  };
  const allCols = () => entries().flatMap(e => (colsOf[e.t.name] || []).map(c => `${e.a}.${q(c.name)}`));
  await Promise.all([S.base].map(load));
  const draw = async () => {
    const en = entries(); await Promise.all(en.map(e => load(e.t.name)));
    const opt = (list, sel) => list.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join(''), cs = allCols();
    $('#qb').innerHTML = `<div class="qb-grid">
      <div><h4 class="mini-h">Tabla base</h4><select id="qb-base">${opt(tabs.map(t => t.name), S.base)}</select>
        <h4 class="mini-h">Relaciones (JOIN)</h4>${S.joins.map((j, i) => `<div class="qb-row"><select data-j="type" data-i="${i}">${opt(['LEFT', 'INNER', 'RIGHT', 'FULL'], j.type)}</select><select data-j="table" data-i="${i}">${opt(tabs.map(t => t.name), j.table)}</select><button class="ghost sm" data-jx="${i}">×</button><input data-j="on" data-i="${i}" value="${esc(j.on)}" placeholder="ON …" class="wide"></div>`).join('')}<button class="ghost sm" id="qb-addj">+ Añadir JOIN</button></div>
      <div><h4 class="mini-h">Columnas</h4><div class="qb-cols">${en.map(e => `<div class="qb-t"><b>${esc(e.t.name)}</b> <span class="muted">${e.a}</span></div>${(colsOf[e.t.name] || []).map(c => { const k = e.a + '.' + c.name, on = S.cols[k] !== undefined; return `<label class="qb-c"><input type="checkbox" data-c="${esc(k)}" ${on ? 'checked' : ''}>${esc(c.name)}<select data-agg="${esc(k)}" ${on ? '' : 'disabled'}>${['', 'count', 'sum', 'avg', 'min', 'max'].map(f => `<option value="${f}" ${S.cols[k] === f ? 'selected' : ''}>${f || '—'}</option>`).join('')}</select></label>`; }).join('')}`).join('')}</div>
        <label class="inline"><input type="checkbox" id="qb-dist" ${S.distinct ? 'checked' : ''}>DISTINCT</label></div></div>
      <h4 class="mini-h">Filtros</h4>${S.where.map((w, i) => `<div class="qb-row">${i ? `<select data-w="link" data-i="${i}">${opt(['AND', 'OR'], w.link)}</select>` : '<span class="qb-sp"></span>'}<select data-w="col" data-i="${i}"><option value="">(columna)</option>${opt(cs, w.col)}</select><select data-w="op" data-i="${i}">${['=', '<>', '>', '<', '>=', '<=', 'like', 'null', 'notnull'].map(o => `<option value="${o}" ${o === w.op ? 'selected' : ''}>${{ like: 'contiene', null: 'es nulo', notnull: 'no es nulo' }[o] || o}</option>`).join('')}</select><input data-w="val" data-i="${i}" value="${esc(w.val)}" placeholder="valor"><button class="ghost sm" data-wx="${i}">×</button></div>`).join('')}<button class="ghost sm" id="qb-addw">+ Añadir filtro</button>
      <h4 class="mini-h">Orden y límite</h4><div class="qb-row"><select id="qb-oc"><option value="">(ordenar por)</option>${opt(cs, S.order[0]?.col)}</select><select id="qb-od">${opt(['ASC', 'DESC'], S.order[0]?.dir)}</select><label class="inline">Límite <input id="qb-lim" value="${esc(S.limit)}" style="width:80px"></label></div>
      <h4 class="mini-h">SQL generado</h4><pre class="ddl" id="qb-sql">${esc(sqlOf())}</pre>`;
    const R = () => draw(), $q = s => $(s, $('#qb'));
    $q('#qb-base').onchange = async e => { S.base = e.target.value; S.joins = []; S.cols = {}; S.where = []; S.order = []; await load(S.base); R(); };
    $q('#qb-addj').onclick = async () => { const prev = en.at(-1).t, rel = fks.find(f => f[1] === prev.name || f[4] === prev.name); let table = tabs.find(t => t.name !== prev.name)?.name || prev.name, on = ''; if (rel) { const other = rel[1] === prev.name ? rel[4] : rel[1]; table = other; const a = en.at(-1).a, b = alias(S.joins.length + 1); on = rel[1] === prev.name ? `${a}.${q(rel[2])} = ${b}.${q(rel[5])}` : `${b}.${q(rel[2])} = ${a}.${q(rel[5])}`; } S.joins.push({ type: 'LEFT', table, on }); R(); };
    document.querySelectorAll('#qb [data-jx]').forEach(b => b.onclick = () => { S.joins.splice(+b.dataset.jx, 1); R(); });
    document.querySelectorAll('#qb [data-j]').forEach(el => el.onchange = () => { S.joins[+el.dataset.i][el.dataset.j] = el.value; R(); });
    document.querySelectorAll('#qb [data-c]').forEach(el => el.onchange = () => { if (el.checked) S.cols[el.dataset.c] = ''; else delete S.cols[el.dataset.c]; R(); });
    document.querySelectorAll('#qb [data-agg]').forEach(el => el.onchange = () => { S.cols[el.dataset.agg] = el.value; R(); });
    $q('#qb-dist').onchange = e => { S.distinct = e.target.checked; R(); };
    $q('#qb-addw').onclick = () => { S.where.push({ link: 'AND', col: '', op: '=', val: '' }); R(); };
    document.querySelectorAll('#qb [data-wx]').forEach(b => b.onclick = () => { S.where.splice(+b.dataset.wx, 1); R(); });
    document.querySelectorAll('#qb [data-w]').forEach(el => el.onchange = () => { S.where[+el.dataset.i][el.dataset.w] = el.value; R(); });
    $q('#qb-oc').onchange = e => { S.order = e.target.value ? [{ col: e.target.value, dir: $q('#qb-od').value }] : []; R(); };
    $q('#qb-od').onchange = e => { if (S.order[0]) S.order[0].dir = e.target.value; R(); };
    $q('#qb-lim').onchange = e => { S.limit = e.target.value; R(); };
  };
  const d = modal('Constructor visual de consultas', '<div id="qb"></div><div class="row" style="margin-top:12px"><button type="button" class="primary" id="qb-run">Abrir y ejecutar</button><button type="button" id="qb-open">Abrir en el editor</button><button type="button" id="qb-copy">Copiar SQL</button></div>', null, null, true);
  await draw();
  $('#qb-run', d).onclick = () => { const s = sqlOf(); d.close(); const t = newTab('query', { title: 'Constructor', sql: s }); execQuery(t, s, true); };
  $('#qb-open', d).onclick = () => { const s = sqlOf(); d.close(); newTab('query', { title: 'Constructor', sql: s }); };
  $('#qb-copy', d).onclick = () => navigator.clipboard?.writeText(sqlOf()).then(() => toast('Copiado'), () => toast('No se pudo copiar'));
}

/* ---------- datos de ejemplo ---------- */
const NAMES = 'Ana Luis María Carlos Lucía Javier Sofía Diego Valentina Mateo Camila Pablo Martina Tomás Julia Andrés Paula Nicolás Elena Gabriel'.split(' '), SURN = 'García Rodríguez López Martínez González Pérez Sánchez Romero Fernández Torres Díaz Silva Flores Castro Ruiz Ortega Vargas Molina'.split(' '), CITIES = 'Buenos Aires,Córdoba,Rosario,Mendoza,Montevideo,Santiago,Lima,Bogotá,Madrid,Ciudad de México'.split(','), WORDS = 'alfa beta gamma delta nuevo rápido seguro simple moderno claro datos sistema proyecto servicio cliente'.split(' ');
const pick = a => a[Math.floor(Math.random() * a.length)], rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
function genValue(c, i, fkIds) {
  const n = c.name.toLowerCase(), t = c.data_type.toLowerCase();
  if (fkIds) return String(pick(fkIds));
  if (/uuid/.test(t)) return crypto.randomUUID();
  if (/bool/.test(t)) return Math.random() < .5 ? 'true' : 'false';
  if (/timestamp|datetime/.test(t)) return new Date(Date.now() - rint(0, 3e10)).toISOString().replace('T', ' ').slice(0, 19);
  if (/date/.test(t)) return new Date(Date.now() - rint(0, 3e10)).toISOString().slice(0, 10);
  if (/json/.test(t)) return JSON.stringify({ id: i, tag: pick(WORDS) });
  if (/int|serial/.test(t)) return /edad|age/.test(n) ? String(rint(18, 80)) : String(rint(1, 1000));
  if (/numeric|decimal|real|double|float|money/.test(t)) return (Math.random() * 1000).toFixed(2);
  if (/mail/.test(n)) return `${pick(NAMES)}.${pick(SURN)}${i}@ejemplo.com`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/nombre|name/.test(n) && !/apellido|user/.test(n)) return pick(NAMES);
  if (/apellido|surname|last/.test(n)) return pick(SURN);
  if (/tel|phone|cel/.test(n)) return `+54 11 ${rint(4000, 6999)}-${rint(1000, 9999)}`;
  if (/ciudad|city/.test(n)) return pick(CITIES);
  if (/pais|country/.test(n)) return pick(['Argentina', 'Uruguay', 'Chile', 'España', 'México']);
  if (/direcc|address|calle/.test(n)) return `Calle ${pick(SURN)} ${rint(100, 9999)}`;
  if (/desc|nota|coment|text|detalle/.test(n)) return Array.from({ length: rint(4, 10) }, () => pick(WORDS)).join(' ');
  return `${pick(WORDS)} ${pick(WORDS)} ${i}`;
}
async function sampleData(t) {
  if (t.kind === 'view') return toast('No se puede insertar en una vista');
  const cols = await getCols(t); let defs = {};
  if (pg()) (await rowsOf(`SELECT column_name AS n, column_default AS d, is_identity AS i, is_generated AS g FROM information_schema.columns WHERE table_schema=${lit(t.schema)} AND table_name=${lit(t.name)}`)).forEach(r => defs[r.n] = r);
  const fks = (await schemaFKs().catch(() => [])).filter(f => f[0] === t.schema && f[1] === t.name);
  const auto = c => (defs[c.name]?.d || '').startsWith('nextval') || defs[c.name]?.i === 'YES' || defs[c.name]?.g === 'ALWAYS' || (!pg() && c.pk && /int/i.test(c.data_type));
  ask(`Datos de ejemplo en ${esc(t.name)}`, [{ name: 'n', label: 'Filas a generar (máx. 20 000)', value: '100', required: true }], 'Generar', async o => {
    const n = Math.min(20000, Math.max(1, parseInt(o.n) || 100)), use = cols.filter(c => !auto(c) && !(defs[c.name]?.d && !c.pk && c.nullable)), ids = {};
    for (const c of use) { const f = fks.find(x => x[2] === c.name); if (f) { const rt = st.tables.find(x => x.name === f[4]); if (rt) ids[c.name] = (await sql_(`SELECT ${q(f[5])} FROM ${fq(rt)} LIMIT 1000`)).rows.map(r => r[0]); if (ids[c.name] && !ids[c.name].length) throw `La tabla referenciada ${f[4]} está vacía: genera primero sus datos.`; } }
    if (!use.length) throw 'Todas las columnas son automáticas';
    await sql_('BEGIN'); try {
      for (let s = 0; s < n; s += 500) { const rows = []; for (let i = s; i < Math.min(n, s + 500); i++) rows.push('(' + use.map(c => lit(genValue(c, i + 1, ids[c.name]))).join(', ') + ')'); await sql_(`INSERT INTO ${fq(t)} (${use.map(c => q(c.name)).join(', ')}) VALUES ${rows.join(', ')}`); }
      await sql_('COMMIT');
    } catch (e) { await sql_('ROLLBACK').catch(() => {}); throw e; }
    toast(`${n} filas de ejemplo insertadas`); const tab = st.tabs.find(x => x.type === 'table' && x.tbl.t === t); if (tab) loadTable(tab);
  });
}

/* ---------- pegar filas desde Excel / CSV ---------- */
async function pasteRows(tab) {
  const t = tab.tbl.t, cols = await getCols(t);
  ask(`Pegar filas en ${esc(t.name)}`, [{ name: 'txt', label: 'Pega aquí celdas copiadas de Excel o CSV (la primera fila son los nombres de columna)', type: 'textarea', rows: 10, required: true }], 'Insertar', async o => {
    const rows = parseCSV(o.txt, o.txt.includes('\t') ? '\t' : detectDelim(o.txt)).filter(r => r.some(x => x !== '')), head = rows.shift() || [];
    const idx = head.map(h => cols.findIndex(c => c.name.toLowerCase() === h.trim().toLowerCase()));
    if (idx.every(i => i < 0)) throw 'Ninguna cabecera coincide con las columnas de la tabla: ' + cols.map(c => c.name).join(', ');
    const use = head.map((_, k) => k).filter(k => idx[k] >= 0); if (!rows.length) throw 'No hay filas después de la cabecera';
    await sql_('BEGIN'); try { for (let s = 0; s < rows.length; s += 500) await sql_(`INSERT INTO ${fq(t)} (${use.map(k => q(cols[idx[k]].name)).join(', ')}) VALUES ${rows.slice(s, s + 500).map(r => '(' + use.map(k => r[k] === '' || r[k] === undefined ? 'NULL' : lit(r[k])).join(', ') + ')').join(', ')}`); await sql_('COMMIT'); } catch (e) { await sql_('ROLLBACK').catch(() => {}); throw e; }
    toast(`${rows.length} filas insertadas`); loadTable(tab);
  });
}

/* ---------- navegación por claves foráneas ---------- */
async function relatedItems(t, i, j) {
  if (t.type !== 'table') return []; const b = t.tbl, col = t.result.columns[j], v = t.result.rows[i]?.[j]; if (v === null || v === undefined) return [];
  st.fks ||= await schemaFKs().catch(() => []); const items = [];
  const go = (tbl, c, val) => { const tab = openTable(tbl); Object.assign(tab.tbl, { col: c, op: 'eq', q: String(val), page: 0, mode: 'data' }); render(); loadTable(tab); };
  st.fks.filter(f => f[0] === b.t.schema && f[1] === b.t.name && f[2] === col).forEach(f => { const rt = st.tables.find(x => x.name === f[4] && x.schema === f[3]); if (rt) items.push({ label: `Ir a ${f[4]}.${f[5]} = ${String(v).slice(0, 20)}`, fn: () => go(rt, f[5], v) }); });
  st.fks.filter(f => f[3] === b.t.schema && f[4] === b.t.name && f[5] === col).forEach(f => { const rt = st.tables.find(x => x.name === f[1] && x.schema === f[0]); if (rt) items.push({ label: `Filas de ${f[1]} que referencian (${f[2]})`, fn: () => go(rt, f[2], v) }); });
  return items;
}

/* ---------- visor JSON ---------- */
function jsonHTML(v, d = 0) {
  if (v === null) return '<i class="jn">null</i>'; if (typeof v === 'string') return `<i class="js">"${esc(v)}"</i>`; if (typeof v !== 'object') return `<i class="jv">${esc(String(v))}</i>`;
  const ks = Array.isArray(v) ? v.map((_, i) => i) : Object.keys(v), br = Array.isArray(v) ? ['[', ']'] : ['{', '}']; if (!ks.length) return br.join('');
  return `<details ${d < 2 ? 'open' : ''}><summary>${br[0]} <span class="muted">${ks.length} ${Array.isArray(v) ? 'elementos' : 'claves'}</span></summary><div class="jc">${ks.map(k => `<div>${Array.isArray(v) ? '' : `<b class="jk">${esc(k)}</b>: `}${jsonHTML(v[k], d + 1)}</div>`).join('')}</div>${br[1]}</details>`;
}
function jsonDialog(raw) { let v; try { v = JSON.parse(raw); } catch { return toast('El valor no es JSON válido'); } modal('Visor JSON', `<div class="json">${jsonHTML(v)}</div><div class="row" style="margin-top:10px"><button type="button" id="j-cp">Copiar formateado</button></div>`, null, null, true); $('#j-cp').onclick = () => navigator.clipboard?.writeText(JSON.stringify(v, null, 2)).then(() => toast('Copiado'), () => toast('No se pudo copiar')); }
const looksJSON = v => typeof v === 'string' && /^\s*[\[{]/.test(v) && (() => { try { JSON.parse(v); return true; } catch { return false; } })();

document.addEventListener('click', e => { if (e.target.id === 't-paste') pasteRows(curTab()); });
