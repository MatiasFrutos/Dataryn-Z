// Descargas a Excel desde resultados, tablas, listas de administración, inicio e historial; manual y escala.
const { chromium } = require('playwright'); const { spawn, execSync } = require('child_process'); const fs = require('fs');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const psql = s => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -Atc "${s}"`).toString().trim();
(async () => {
  psql('drop table if exists x10'); psql("create table x10(id serial primary key, nombre text); insert into x10(nombre) select 'fila '||g from generate_series(1,1200) g");
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1500, height: 950 } }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => m.type() === 'error' && errs.push('CONSOLE ' + m.text()));
  await p.exposeFunction('__call', async (c, a) => { try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
  await p.addInitScript(() => { window.__TAURI__ = { core: { invoke: async (c, a) => { const r = await __call(c, a); if (r.err !== undefined) throw r.err; return r.ok; } } }; localStorage.setItem('dataryn.conns', JSON.stringify([{ name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }])); localStorage.setItem('dataryn.lang', '"es"'); });
  await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html')); await p.evaluate(() => connect(st.saved[0])); await p.waitForTimeout(800);
  const dl = S + '/dl2';
  const newest = () => fs.readdirSync(dl).map(f => [f, fs.statSync(dl + '/' + f).mtimeMs]).sort((a, c) => c[1] - a[1])[0]?.[0] || '';
  const sheetRows = async f => p.evaluate(async b64 => (await readXLSX(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer)).length, fs.readFileSync(dl + '/' + f).toString('base64'));
  const before = () => fs.readdirSync(dl).length;
  // resultado de consulta
  let n0 = before(); await p.evaluate(() => { const t = newTab('query', { title: 'Ventas', sql: 'select * from x10 order by id limit 50' }); return execQuery(t, t.sql, false); }); await p.waitForTimeout(400);
  await p.click('#b-xlsx'); await p.waitForTimeout(600); let f = newest(); ok(before() === n0 + 1 && /ventas.*\.xlsx$/i.test(f) && await sheetRows(f) === 51, 'Excel del resultado: ' + f);
  // tabla completa (más que la página visible)
  n0 = before(); await p.evaluate(() => openTable(st.tables.find(t => t.name === 'x10'))); await p.waitForTimeout(800);
  await p.click('#b-xlsx >> nth=0'); await p.waitForTimeout(900); f = newest(); ok(before() === n0 + 1 && await sheetRows(f) === 1201, 'Excel de la tabla completa: ' + f);
  // lista de administración
  await p.evaluate(() => { st.adminTab = 'databases'; go('admin'); }); await p.waitForTimeout(900);
  n0 = before(); await p.click('#adm [data-xl]'); await p.waitForTimeout(500); f = newest(); ok(before() === n0 + 1 && await sheetRows(f) >= 2, 'Excel de lista de administración: ' + f);
  // inicio: toda la base (multi-hoja)
  await p.evaluate(() => go('home')); await p.waitForTimeout(800); n0 = before(); await p.click('[data-act=home-xlsx]'); await p.waitForTimeout(1500); f = newest();
  const sheets = execSync(`unzip -l "${dl}/${f}" | grep -c 'xl/worksheets/sheet'`).toString().trim(); ok(before() === n0 + 1 && +sheets >= 2, `Excel de toda la base: ${f} (${sheets} hojas)`);
  // historial
  await p.evaluate(() => { st.histTab = 'q'; go('history'); }); await p.waitForTimeout(400); n0 = before(); await p.click('[data-act=hist-xlsx]'); await p.waitForTimeout(500); ok(before() === n0 + 1, 'Excel del historial');
  // formato Excel primero en el diálogo de exportar
  ok((await p.evaluate(() => FORMATS[0][0])) === 'xlsx', 'Excel es el primer formato de exportación');
  // manual y botón de ayuda
  await p.click('.phead .help-btn'); await p.waitForSelector('dialog[open] .man'); await p.click('dialog[open] [data-man=admin]'); ok((await p.textContent('#man-body')).includes('Migraciones'), 'manual navegable'); await p.keyboard.press('Escape');
  // escala
  await p.keyboard.press('Control+='); ok((await p.evaluate(() => document.body.style.zoom)) === '1.1', 'escala de la interfaz'); await p.keyboard.press('Control+0');
  // idioma: asistente traducido
  await p.evaluate(() => { setLang('en'); $('#ai').hidden = false; renderMsgs(); }); await p.waitForTimeout(200);
  ok((await p.textContent('#msgs')).includes('Ask me anything') && (await p.getAttribute('#ai-in', 'placeholder')) === 'Ask about your database…', 'asistente traducido (texto y placeholder)');
  await p.evaluate(() => setLang('es'));
  console.log('ERRS', errs); await b.close(); bridge.kill(); process.exit(0);
})();
