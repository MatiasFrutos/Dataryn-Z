const { chromium } = require('playwright'); const { execSync, spawn } = require('child_process');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const sh = s => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -q -c "${s}"`, { stdio: 'ignore' });
(async () => {
  try { sh('drop schema er cascade'); } catch {} sh("create schema er; create table er.a(id serial primary key, n text); create table er.b(id serial primary key, a_id int references er.a(id), c_id int); create table er.c(id serial primary key, b_id int references er.b(id)); alter table er.b add foreign key(c_id) references er.c(id); create table er.lonely(x int)");
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => m.type() === 'error' && errs.push('CONSOLE ' + m.text()));
  await p.exposeFunction('__call', async (c, a) => { try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
  await p.addInitScript(() => { localStorage.setItem('dataryn.lang', '"es"'); window.__TAURI__ = { core: { invoke: async (c, a) => { const r = await __call(c, a); if (r.err !== undefined) throw r.err; return r.ok; } } };
    localStorage.setItem('dataryn.conns', JSON.stringify([{ name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }])); });
  await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html') + '');
  ok((await p.textContent('#ctx-info')).includes('Sin conexión'), 'ctxbar sin conexión');
  await p.click('#conns .item'); await p.waitForSelector('.kpis .kpi');
  ok(/pg-test.*PostgreSQL.*postgres/.test(await p.textContent('#ctx-info')), 'ctxbar muestra servidor/base');
  await p.click('#nav [data-p=work]'); ok((await p.textContent('.target')).includes('pg-test · postgres'), 'objetivo en el editor');
  await p.fill('#sql', 'select generate_series(1,50)'); await p.selectOption('#b-lim', '100'); await p.keyboard.press('Control+Enter'); await p.waitForSelector('#res .r');
  ok(await p.locator('#nav .grp-t').count() === 3, 'sidebar con 3 áreas');
  // diagrama
  await p.click('#nav [data-p=schema]'); await p.waitForSelector('#er .tb'); await p.selectOption('#er-s', 'er'); await p.waitForTimeout(500);
  ok(await p.locator('#er .tb').count() === 4, 'diagrama: 4 tablas');
  ok(await p.locator('#er .rel').count() === 3, 'diagrama: 3 relaciones');
  await p.check('#er-rel'); await p.waitForTimeout(200); ok(await p.locator('#er .tb').count() === 3, 'solo relacionadas');
  await p.uncheck('#er-rel');
  const pos0 = await p.locator('#er .tb[data-t=a]').getAttribute('transform'); const bb = await p.locator('#er .tb[data-t=a] .thd').first().boundingBox();
  await p.mouse.move(bb.x + 20, bb.y + 10); await p.mouse.down(); await p.mouse.move(bb.x + 120, bb.y + 90, { steps: 5 }); await p.mouse.up();
  ok(pos0 !== await p.locator('#er .tb[data-t=a]').getAttribute('transform'), 'arrastrar tabla');
  await p.click('#er .tb[data-t=b] .thd >> nth=0'); await p.waitForSelector('#er-side:not([hidden])'); ok((await p.textContent('#er-side')).includes('Referenciada por'), 'panel de detalle');
  await p.selectOption('#er-cols', 'keys'); await p.fill('#er-q', 'b_id'); await p.waitForTimeout(400);
  ok(await p.locator('#er .tb.dim').count() >= 1, 'búsqueda atenúa el resto');
  await p.fill('#er-q', ''); await p.click('#er-png'); await p.waitForTimeout(800); await p.click('#er-svg'); await p.waitForTimeout(400); await p.click('#er-ddl'); await p.waitForTimeout(400);
  console.log('descargas:', require('fs').readdirSync(S + '/dl2').filter(f=>/esquema/.test(f)).join(','));
  await p.screenshot({ path: S + '/n3-er.png' });
  // responsive
  for (const [w, h] of [[1280, 800], [1000, 700], [800, 600], [600, 700], [420, 800]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const pg of ['home', 'work', 'schema', 'admin', 'io', 'history', 'settings']) {
      if (await p.isVisible('#menu')) await p.click('#menu'); await p.click(`#nav [data-p=${pg}]`, { timeout: 3000 }); await p.waitForTimeout(250);
      const bad = await p.evaluate(() => { const o = []; if (document.documentElement.scrollWidth > innerWidth + 1) o.push('doc'); document.querySelectorAll('#view *, #ctxbar, #bar').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && r.right > innerWidth + 2 && !e.closest('svg') && !e.closest('.vg') && getComputedStyle(e).position !== 'fixed') o.push(e.tagName + '.' + e.className); }); return [...new Set(o)].slice(0, 5); });
      if (bad.length) console.log('OVERFLOW', w, pg, bad);
    }
    if (w === 800 || w === 420) { if (await p.isVisible('#menu')) await p.click('#menu'); await p.click('#nav [data-p=work]'); await p.screenshot({ path: `${S}/n3-r${w}.png` }); }
  }
  console.log('errores:', errs); bridge.kill(); await b.close(); sh('drop schema er cascade');
})().catch(e => { console.error('FALLÓ', String(e).slice(0,200), errs); bridge.kill(); process.exit(1); });
