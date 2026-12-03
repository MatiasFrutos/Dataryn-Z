const { chromium } = require('playwright'); const { execSync, spawn } = require('child_process');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const psql = (s, d = 'postgres') => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d ${d} -Atc "${s}"`).toString().trim();
(async () => {
  psql('drop table if exists e7c cascade'); psql('drop table if exists e7p cascade'); psql('create table e7p(id serial primary key, nombre text, email text, edad int, meta jsonb)'); psql('create table e7c(id serial primary key, p_id int references e7p(id), total numeric)'); psql("insert into e7p(nombre) values('a')"); psql('insert into e7c(p_id,total) values(1,5)');
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1900, height: 1000 }, colorScheme: 'dark' }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => m.type() === 'error' && errs.push('CONSOLE ' + m.text()));
  await p.exposeFunction('__call', async (c, a) => { try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
  await p.addInitScript(() => { window.__TAURI__ = { core: { invoke: async (c, a) => { const r = await __call(c, a); if (r.err !== undefined) throw r.err; return r.ok; } } };
    localStorage.setItem('dataryn.conns', JSON.stringify([{ name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }])); localStorage.setItem('dataryn.lang', '"es"'); });
  await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html') + ''); await p.click('#conns .item'); await p.waitForSelector('.kpis .kpi');
  await p.waitForTimeout(800);
  const rows = t => +psql('select count(*) from ' + t);
  await p.click('#nav [data-p=work]').catch(() => {});
  // sample data via context menu on tree
  await p.waitForSelector('#tree .item[data-t]');
  const idx = await p.evaluate(() => st.tables.findIndex(t => t.name === 'e7p'));
  await p.click(`#tree .item[data-t="${idx}"]`, { button: 'right' }); await p.click('#ctx >> text=Generar datos de ejemplo');
  await p.fill('dialog input[name=n]', '250'); await p.click('dialog .mf .primary'); await p.waitForTimeout(1200);
  ok(rows('e7p') === 251, 'datos de ejemplo e7p: ' + rows('e7p'));
  const idc = await p.evaluate(() => st.tables.findIndex(t => t.name === 'e7c'));
  await p.click(`#tree .item[data-t="${idc}"]`, { button: 'right' }); await p.click('#ctx >> text=Generar datos de ejemplo');
  await p.fill('dialog input[name=n]', '40'); await p.click('dialog .mf .primary'); await p.waitForTimeout(1200);
  ok(rows('e7c') === 41 && psql('select count(*) from e7c where p_id not in (select id from e7p)') === '0', 'datos de ejemplo FK-aware');
  // constructor visual
  await p.click('#menu').catch(() => {});
  await p.evaluate(() => queryBuilder()); await p.waitForSelector('#qb .qb-grid');
  await p.selectOption('#qb-base', 'e7c'); await p.waitForTimeout(300);
  await p.click('#qb-addj'); await p.waitForTimeout(500);
  const sql = await p.textContent('#qb-sql'); console.log(sql);
  ok(/LEFT JOIN .*e7p t1 ON t0\."p_id" = t1\."id"/.test(sql.replace(/"public"\./g,"")) || /ON t0\."p_id" = t1\."id"/.test(sql), 'JOIN por FK automático');
  await p.check('[data-c="t0.total"]'); await p.waitForTimeout(200); await p.selectOption('[data-agg="t0.total"]', 'sum'); await p.waitForTimeout(200);
  ok(/SUM\(t0\."total"\)/.test(await p.textContent('#qb-sql')), 'agregado SUM');
  await p.click('#qb-run'); await p.waitForTimeout(1200);
  ok((await p.textContent('#res')).length > 5, 'constructor ejecuta');
  // pegar filas
  await p.evaluate(() => openTable(st.tables.find(t => t.name === 'e7p'))); await p.waitForTimeout(800);
  await p.click('#t-paste'); await p.fill('dialog textarea', 'nombre\temail\nZed\tz@x.com\nYan\ty@x.com'); await p.click('dialog .mf .primary'); await p.waitForTimeout(800);
  ok(psql("select count(*) from e7p where nombre in ('Zed','Yan')") === '2', 'pegar filas TSV');
  // FK nav + JSON
  await p.evaluate(() => openTable(st.tables.find(t => t.name === 'e7c'))); await p.waitForTimeout(800);
  await p.click('#res .r[data-i="0"] .c[data-c="1"]', { button: 'right' }); await p.waitForTimeout(200);
  ok((await p.textContent('#ctx')).includes('Ir a e7p.id'), 'navegación FK en menú');
  await p.click('#ctx >> text=Ir a e7p.id'); await p.waitForTimeout(900);
  ok((await p.textContent('#res')).length > 5 && (await p.evaluate(() => curTab().tbl.t.name)) === 'e7p', 'navega a fila relacionada');
  await p.click('#res .r[data-i="0"] .c[data-c="4"]', { button: 'right' }).catch(() => {}); 
  console.log('ERRS', errs); await b.close(); bridge.kill(); process.exit(0);
})();
