const { chromium } = require('playwright'); const { execSync, spawn } = require('child_process'); const fs = require('fs');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const psql = s => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -Atc "${s}"`).toString().trim();
const script = [
  'Voy a ver las tablas.\n```tool\n{"name":"list_tables","args":{}}\n```',
  '```tool\n{"name":"run_sql","args":{"sql":"SELECT count(*) FROM agt_a"}}\n```',
  '```tool\n{"name":"run_sql","args":{"sql":"CREATE TABLE agt_nueva(id serial primary key, nombre text)"}}\n```',
  '```tool\n{"name":"run_sql","args":{"sql":"DROP TABLE agt_nueva"}}\n```',
  '```tool\n{"name":"open_query","args":{"sql":"SELECT * FROM agt_a","title":"Datos A","run":true,"chart":true}}\n```',
  'Listo: creé la tabla y abrí los datos.'];
let n = 0, seen = [];
(async () => {
  try { psql('drop table if exists agt_a, agt_nueva cascade'); } catch {} psql("create table agt_a(id int, v int); insert into agt_a select g, g*2 from generate_series(1,20) g; create table nopk(x int)");
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark', acceptDownloads: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => m.type() === 'error' && errs.push('CONSOLE ' + m.text()));
  await p.exposeFunction('__call', async (c, a) => { if (c === 'ai_chat') { seen.push(a.req.messages.length); return { ok: script[n++] }; } try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
  await p.addInitScript(() => { localStorage.setItem('dataryn.lang', '"es"'); window.__TAURI__ = { core: { invoke: async (c, a) => { const r = await __call(c, a); if (r.err !== undefined) throw r.err; return r.ok; } } };
    localStorage.setItem('dataryn.conns', JSON.stringify([{ name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }]));
    localStorage.setItem('dataryn.ai', JSON.stringify({ provider: 'anthropic', model: 'x', token: 'tok', base_url: '' })); });
  await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html') + ''); await p.click('#conns .item'); await p.waitForSelector('.kpis .kpi');
  ok(await p.locator('.kpi').count() >= 6 && await p.locator('.hbars .hb').count() >= 1 && await p.locator('.donut svg circle').count() >= 1 && await p.locator('.spark').count() === 1, 'inicio: KPIs, barras, donut, sparkline');
  ok((await p.textContent('.dash')).includes('nopk'), 'salud: detecta tabla sin PK');
  await p.screenshot({ path: S + '/n4-home.png' });
  // paleta
  await p.keyboard.press('Control+k'); await p.waitForSelector('#pal-q'); await p.fill('#pal-q', 'agt_a'); await p.keyboard.press('Enter'); await p.waitForSelector('#res .r');
  ok(await p.locator('.tab.on').count() === 1, 'paleta abre la tabla');
  // agente
  await p.click('#toggle-ai'); await p.fill('#ai-in', 'crea una tabla y muéstrame datos'); await p.click('#ai-send');
  await p.waitForSelector('dialog[open] .ddl'); ok((await p.textContent('dialog[open]')).includes('CREATE TABLE agt_nueva'), 'pide confirmación para CREATE');
  await p.click('dialog[open] .mf .primary'); await p.waitForSelector('dialog[open] .danger-bg', { timeout: 8000 }); ok(true, 'DROP exige confirmación destructiva');
  await p.click('dialog[open] [data-x] >> nth=-1'); // cancelar
  await p.waitForFunction(() => !document.querySelector('#ai-send').textContent.includes('Detener'), null, { timeout: 15000 });
  ok(psql("select count(*) from pg_tables where tablename='agt_nueva'") === '1', 'CREATE confirmado se ejecutó; DROP rechazado no');
  ok(await p.locator('.toolc').count() === 5, 'tarjetas de herramientas: ' + await p.locator('.toolc').count());
  ok((await p.textContent('#msgs')).includes('Listo: creé'), 'respuesta final'); ok(seen.join() === '1,3,5,7,9,11' || console.log(seen), 'conversación acumula pasos ' + seen);
  ok(await p.locator('.tab:has-text("Datos A")').count() === 1, 'open_query abrió pestaña');
  await p.screenshot({ path: S + '/n4-ai.png' });
  // ajustes: exportar config
  await p.click('#nav [data-p=settings]'); await p.click('#cfg-exp'); await p.waitForTimeout(400);
  ok(fs.readdirSync(S + '/dl2').some(f => f.includes('dataryn-config')), 'exportar configuración');
  for (const [w, h] of [[1280, 800], [700, 700], [420, 800]]) { await p.setViewportSize({ width: w, height: h }); for (const pg of ['home', 'settings']) { if (await p.isVisible('#menu')) await p.click('#menu'); await p.click(`#nav [data-p=${pg}]`); await p.waitForTimeout(250);
    const o = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('#view *')].some(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 2 && !e.closest('svg'); })); if (o) console.log('OVERFLOW', w, pg); } }
  await p.setViewportSize({ width: 1280, height: 800 }); await p.click('#nav [data-p=home]'); await p.waitForTimeout(500); await p.screenshot({ path: S + '/n4-dark.png' });
  console.log('errores:', errs); bridge.kill(); await b.close(); psql('drop table if exists agt_a, agt_nueva, nopk cascade');
})().catch(e => { console.error('FALLÓ', String(e).slice(0, 300), errs); bridge.kill(); process.exit(1); });
