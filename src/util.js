/* Utilidades compartidas: helpers, CSV, exportadores y generador de PDF (sin dependencias). */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('dataryn.' + k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem('dataryn.' + k, JSON.stringify(v));
const q = s => '"' + String(s).replace(/"/g, '""') + '"';
const lit = s => "'" + String(s).replace(/'/g, "''") + "'";
const isNum = v => v !== null && v !== '' && /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(String(v));
const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const stamp = () => new Date().toISOString().slice(0, 10);
const slug = s => String(s).replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'datos';
function fmtBytes(n) {
  n = +n; if (!n) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
  while (n >= 1024 && i < 4) { n /= 1024; i++; }
  return n.toFixed(i ? 1 : 0) + ' ' + u[i];
}

/* ---------- CSV ---------- */
function detectDelim(text) {
  const line = text.slice(0, 4000).split(/\r?\n/)[0] || '';
  const n = d => line.split(d).length;
  return [',', ';', '\t', '|'].reduce((best, d) => (n(d) > n(best) ? d : best), ',');
}
function parseCSV(text, d = ',') {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = [], f = '', inq = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inq) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else inq = false; } else f += c; }
    else if (c === '"' && f === '') inq = true;
    else if (c === d) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; rows.push(row); row = []; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => !(r.length === 1 && r[0] === ''));
}
function cleanHeaders(h) {
  const seen = new Map();
  return h.map((x, i) => {
    let n = String(x ?? '').trim() || 'col' + (i + 1); const k = n.toLowerCase();
    const c = seen.get(k) || 0; seen.set(k, c + 1);
    return c ? `${n}_${c + 1}` : n;
  });
}
function inferType(vals, pg) {
  const v = vals.filter(x => x !== '' && x !== null);
  if (!v.length) return 'TEXT';
  const lead0 = x => /^-?0\d/.test(x);
  if (v.every(x => /^-?\d+$/.test(x) && x.length < 16 && !lead0(x))) return pg ? 'bigint' : 'INTEGER';
  if (v.every(x => /^-?\d+(\.\d+)?$/.test(x) && !lead0(x))) return pg ? 'numeric' : 'REAL';
  if (pg && v.every(x => /^(true|false)$/i.test(x))) return 'boolean';
  if (pg && v.every(x => /^\d{4}-\d{2}-\d{2}$/.test(x))) return 'date';
  if (pg && v.every(x => /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(x))) return 'timestamp';
  return 'TEXT';
}

/* ---------- exportadores de texto ---------- */
function toCSV(cols, rows, d = ',') {
  const c = v => { if (v === null || v === undefined) return ''; v = String(v); return v.includes(d) || /["\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '﻿' + [cols, ...rows].map(r => r.map(c).join(d)).join('\r\n');
}
const toObjs = (cols, rows) => rows.map(r => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
const toJSON = (cols, rows) => JSON.stringify(toObjs(cols, rows), null, 2);
const toNDJSON = (cols, rows) => toObjs(cols, rows).map(o => JSON.stringify(o)).join('\n');
function toMD(cols, rows) {
  const c = v => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return [`| ${cols.map(c).join(' | ')} |`, `|${cols.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.map(c).join(' | ')} |`)].join('\n');
}
const sqlVal = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? v : lit(v);
const toSQL = (table, cols, rows) => rows.map(r => `INSERT INTO ${table} (${cols.map(q).join(', ')}) VALUES (${r.map(sqlVal).join(', ')});`).join('\n');
function toHTML(title, cols, rows) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:14px system-ui;margin:32px;color:#1f1e1d}table{border-collapse:collapse}th,td{border:1px solid #e6e3d8;padding:5px 10px;text-align:left}th{background:#f3f1ea}</style></head><body><h1>${esc(title)}</h1><table><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(v => `<td>${v === null ? '' : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
}

/* ---------- PDF (Courier, A4 apaisado, paginado) ---------- */
function makePDF(sections, docTitle = 'Dataryn') {
  const PW = 842, PH = 595, M = 36, FS = 7, LH = 10.5, CW = FS * 0.6, MAXC = Math.floor((PW - 2 * M) / CW), MAXROWS = 2000;
  const map = { '…': '...', '–': '-', '—': '-', '“': '"', '”': '"', '‘': "'", '’': "'", '•': '*' };
  const clean = s => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7e\xa0-\xff]/g, c => map[c] ?? '?');
  const pe = s => s.replace(/[\\()]/g, '\\$&');
  const pages = []; let y = 0;
  const newPage = () => { pages.push([]); y = PH - M; };
  const text = (s, x, size = FS, font = 'F1') => pages[pages.length - 1].push(`BT /${font} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${pe(clean(s))}) Tj ET`);
  const line = () => pages[pages.length - 1].push(`0.6 0.6 0.58 RG 0.5 w ${M} ${(y - 3).toFixed(1)} m ${PW - M} ${(y - 3).toFixed(1)} l S`);
  const need = h => { if (!pages.length || y - h < M + 14) newPage(); };
  newPage();
  text(docTitle, M, 16, 'F2'); y -= 14; text(`Generado ${new Date().toLocaleString()}`, M, 8); y -= 22;
  for (const sec of sections) {
    const { cols, rows } = sec, shown = rows.slice(0, MAXROWS);
    need(60); text(sec.title, M, 11, 'F2'); y -= 14;
    if (sec.note) { text(sec.note, M, 8); y -= 12; }
    if (!cols.length) { y -= 6; continue; }
    let w = cols.map((c, i) => Math.min(40, Math.max(3, clean(c).length, ...shown.slice(0, 200).map(r => clean(r[i]).length))));
    const gap = 2, total = w.reduce((a, b) => a + b, 0) + gap * (cols.length - 1);
    if (total > MAXC) { const k = (MAXC - gap * (cols.length - 1)) / w.reduce((a, b) => a + b, 0); w = w.map(x => Math.max(3, Math.floor(x * k))); }
    const xs = []; let acc = 0; w.forEach(x => { xs.push(M + acc * CW); acc += x + gap; });
    const cell = (v, i) => { const s = clean(v === null ? 'NULL' : v); return s.length > w[i] ? s.slice(0, Math.max(1, w[i] - 1)) + '~' : s; };
    const header = () => { cols.forEach((c, i) => text(cell(c, i), xs[i], FS, 'F2')); line(); y -= LH; };
    need(LH * 3); header();
    for (const r of shown) {
      if (y - LH < M + 14) { newPage(); header(); }
      r.forEach((v, i) => text(cell(v, i), xs[i])); y -= LH;
    }
    if (rows.length > shown.length) { text(`... mostrando ${shown.length} de ${rows.length} filas`, M, 7); y -= LH; }
    y -= 14;
  }
  pages.forEach((ops, i) => { y = M - 14 + 14; ops.push(`BT /F1 7 Tf ${M} 22 Td (${pe(clean(`${docTitle}  -  pagina ${i + 1} de ${pages.length}`))}) Tj ET`); });
  let out = '%PDF-1.4\n'; const offs = [];
  const add = (n, body) => { offs[n] = out.length; out += `${n} 0 obj\n${body}\nendobj\n`; };
  add(1, '<< /Type /Catalog /Pages 2 0 R >>');
  add(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  add(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  add(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  pages.forEach((ops, i) => {
    const c = ops.join('\n');
    add(5 + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    add(6 + i * 2, `<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  });
  const xref = out.length, n = 5 + pages.length * 2;
  out += `xref\n0 ${n}\n0000000000 65535 f \n` + offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return typeof btoa === 'function' ? btoa(out) : Buffer.from(out, 'latin1').toString('base64');
}

/* ---------- registro de formatos ---------- */
const FORMATS = [
  ['xlsx', 'Excel (.xlsx)', 'Libro de Excel'], ['csv', 'CSV', 'Hojas de cálculo y texto'], ['tsv', 'TSV', 'Texto separado por tabulaciones'],
  ['json', 'JSON', 'Lista de objetos'], ['ndjson', 'NDJSON', 'Un objeto JSON por línea'],
  ['md', 'Markdown', 'Tabla para documentación'], ['html', 'HTML', 'Página web con tabla'],
  ['sql', 'SQL', 'Sentencias INSERT'], ['pdf', 'PDF', 'Documento imprimible'],
];
/** Devuelve { name, content, base64 } listo para guardar. */
function buildExport(fmt, { title, table, cols, rows }) {
  const name = `${slug(title)}-${stamp()}.${fmt}`;
  switch (fmt) {
    case 'csv': return { name, content: toCSV(cols, rows) };
    case 'tsv': return { name, content: toCSV(cols, rows, '\t') };
    case 'json': return { name, content: toJSON(cols, rows) };
    case 'ndjson': return { name, content: toNDJSON(cols, rows) };
    case 'md': return { name, content: toMD(cols, rows) };
    case 'html': return { name, content: toHTML(title, cols, rows) };
    case 'sql': return { name, content: toSQL(table ? table : q(slug(title)), cols, rows) + '\n' };
    case 'xlsx': return { name, content: makeXLSX([{ name: title, cols, rows }]), base64: true };
    case 'pdf': return { name, content: makePDF([{ title, cols, rows }], title), base64: true };
  }
}
if (typeof module !== 'undefined') module.exports = { parseCSV, detectDelim, inferType, toCSV, makePDF, cleanHeaders, buildExport };
