const { chromium } = require('playwright'); const { execSync, spawn } = require('child_process');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const psql = s => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -Atc "${s}"`).toString().trim();
(async () => {
  psql('drop table if exists t5, t5v cascade'); psql("create table t5(id serial primary key, n text, v int); insert into t5(n,v) select 'n'||(g%5), g from generate_series(1,40) g");
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => m.type() === 'error' && errs.push('CONSOLE ' + m.text()));
  await p.exposeFunction('__call', async (c, a) => { try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
  await p.addInitScript(() => { localStorage.setItem('dataryn.lang', '"es"'); window.__TAURI__ = { core: { invoke: async (c, a) => { const r = await __call(c, a); if (r.err !== undefined) throw r.err; return r.ok; } } };
    localStorage.setItem('dataryn.conns', JSON.stringify([{ name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }])); });
  await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html') + ''); await p.click('#conns .item'); await p.waitForSelector('.kpis .kpi');
  await p.screenshot({ path: S + '/n5-side.png', clip: { x: 0, y: 0, width: 260, height: 800 } });
  await p.click('#nav [data-p=work]'); await p.fill('#sql', 'select * from t5 order by id'); await p.keyboard.press('Control+Enter'); await p.waitForSelector('#res .r');
  // plantilla
  await p.selectOption('#b-tpl', 'Duplicados'); ok((await p.inputValue('#sql')).includes('HAVING COUNT(*) > 1'), 'plantilla SQL');
  await p.fill('#sql', 'select * from t5 order by id'); 
  // menú contextual fila
  await p.click('#res .r[data-i="2"] .c[data-c="1"]', { button: 'right' }); await p.waitForSelector('#ctx'); console.log('CTX:', JSON.stringify(await p.textContent('#ctx')), await p.evaluate(() => curTab().type + ' ' + !!curTab().result));
  ok((await p.textContent('#ctx')).includes('Ver registro') && (await p.textContent('#ctx')).includes('Filtrar por este valor'), 'menú contextual de celda');
  await p.click('#ctx >> text=Ver registro'); await p.waitForSelector('dialog[open] .rec'); ok((await p.textContent('dialog[open] .rec')).includes('n3'), 'registro'); await p.keyboard.press('Escape');
  await p.click('#res .r[data-i="2"] .c[data-c="1"]', { button: 'right' }); await p.click('#ctx >> text=Filtrar por este valor'); await p.waitForTimeout(200);
  ok((await p.locator('#res .r').count()) === 8, 'filtrar por valor: ' + await p.locator('#res .r').count() + ' filas');
  await p.fill('#f', ''); await p.waitForTimeout(300);
  await p.click('#res .h[data-c="2"]', { button: 'right' }); await p.click('#ctx >> text=Estadísticas de la columna'); await p.waitForSelector('dialog[open] .cs'); ok((await p.textContent('dialog[open] .cs')).includes('820'), 'estadísticas (suma 820)'); await p.keyboard.press('Escape');
  await p.click('#b-copy'); await p.waitForSelector('#ctx'); await p.click('#ctx >> text=JSON'); await p.waitForTimeout(200);
  ok((await p.evaluate(() => navigator.clipboard.readText())).startsWith('['), 'copiar como JSON');
  // guardar como vista
  await p.click('#b-saveas'); await p.fill('dialog input[name=n]', 't5v'); await p.selectOption('dialog select[name=k]', 'Vista'); await p.click('dialog .mf .primary'); await p.waitForTimeout(500);
  ok(psql("select count(*) from pg_views where viewname='t5v'") === '1', 'guardar resultado como vista');
  // prueba ROLLBACK
  await p.fill('#sql', 'delete from t5'); await p.check('#b-dry'); await p.keyboard.press('Control+Enter'); await p.waitForTimeout(500);
  ok(psql('select count(*) from t5') === '40', 'dry-run: DELETE revertido');
  await p.uncheck('#b-dry');
  // pestañas
  await p.click('.tab.on', { button: 'right' }); await p.click('#ctx >> text=Renombrar'); await p.fill('dialog input[name=n]', 'Mi consulta'); await p.click('dialog .mf .primary'); await p.waitForTimeout(200);
  ok((await p.textContent('.tab.on')).includes('Mi consulta'), 'renombrar pestaña');
  await p.waitForTimeout(3500); ok((await p.evaluate(() => localStorage.getItem('dataryn.tabs'))).includes('Mi consulta'), 'consultas persistidas');
  await p.reload(); await p.click('#conns .item'); await p.waitForSelector('.kpis .kpi'); await p.click('#nav [data-p=work]'); console.log('TABS', await p.textContent('#tabs'), await p.evaluate(() => localStorage.getItem('dataryn.tabs'))); ok((await p.textContent('#tabs')).includes('Mi consulta'), 'consultas restauradas al reabrir');
  // Ctrl+K no roba foco
  await p.keyboard.press('Control+k'); ok(await p.isVisible('#pal-q'), 'paleta Ctrl+K');
  console.log('errores:', errs); bridge.kill(); await b.close(); psql('drop table if exists t5 cascade');
})().catch(e => { console.error('FALLÓ', String(e).slice(0, 400), errs); bridge.kill(); process.exit(1); });
