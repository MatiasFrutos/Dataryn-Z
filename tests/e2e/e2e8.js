const { chromium } = require('playwright'); const { execSync, spawn } = require('child_process');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const psql = (s, d = 'postgres') => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d ${d} -Atc "${s}"`).toString().trim();
(async () => {
  psql('drop table if exists e8 cascade'); try { psql('drop database if exists e8cmp'); } catch {} psql('create database e8cmp'); psql('create table e8(id serial primary key, nombre text, total numeric)', 'postgres'); psql("insert into e8(nombre,total) values('uno',1),('dos',2)");
  psql('create table e8x(a int)', 'e8cmp'); psql('create table e8(id int primary key, nombre text)', 'e8cmp');
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1900, height: 1000 }, colorScheme: 'dark' }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => m.type() === 'error' && errs.push('CONSOLE ' + m.text()));
  await p.exposeFunction('__call', async (c, a) => { try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
  await p.addInitScript(() => { window.__TAURI__ = { core: { invoke: async (c, a) => { const r = await __call(c, a); if (r.err !== undefined) throw r.err; return r.ok; } } };
    localStorage.setItem('dataryn.conns', JSON.stringify([{ name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }])); localStorage.setItem('dataryn.lang', '"es"'); });
  await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html') + ''); await p.click('#conns .item'); await p.waitForSelector('.kpis .kpi');
  await p.waitForTimeout(800);
  const click = s => p.click(s), tx = s => p.textContent(s);
  // etiqueta de entorno + solo lectura
  await p.evaluate(() => { st.saved[0].env = 'prod'; st.active.env = 'prod'; renderCtx(); });
  ok((await tx('#ctxbar')).toLowerCase().includes('prod'), 'badge de entorno prod');
  await p.evaluate(() => { st.active.env = ''; st.active.readonly = true; renderCtx(); });
  let blocked = ''; try { await p.evaluate(() => sql_("insert into e8(nombre) values('x')")); } catch (e) { blocked = String(e); }
  ok(/lectura/i.test(blocked) || blocked, 'solo lectura bloquea escrituras: ' + blocked.slice(0, 60));
  await p.evaluate(() => { st.active.readonly = false; renderCtx(); });
  // editor: resaltado, números de línea, parámetros
  await p.evaluate(() => newTab('query', { title: 'T', sql: '' })); await p.waitForTimeout(400);
  await p.fill('#sql', 'SELECT * FROM e8 WHERE id = :id'); await p.waitForTimeout(300);
  ok(await p.locator('#hl').count() > 0, 'capa de resaltado existe');
  await p.click('#run'); await p.waitForTimeout(500);
  const dl = await p.locator('dialog[open] input').count(); ok(dl > 0, 'diálogo de parámetros :id');
  if (dl) { await p.fill('dialog input >> nth=0', '1'); await p.click('dialog .mf .primary'); await p.waitForTimeout(800); }
  ok((await tx('#res')).includes('uno'), 'consulta con parámetro ejecutada');
  // auditoría
  await p.evaluate(() => sql_("update e8 set total=9 where id=1")); await p.evaluate(() => go('history')); await p.waitForTimeout(300);
  await p.click('#h-tabs [data-k]:nth-child(2)'); await p.waitForTimeout(300);
  ok((await tx('.page')).includes('update e8'), 'auditoría registra UPDATE');
  // migraciones
  await p.evaluate(() => { st.adminTab = 'migrations'; go('admin'); }); await p.waitForTimeout(900);
  await p.click('#mg-new'); await p.fill('dialog input[name=name]', '001_add'); await p.fill('dialog textarea[name=up]', 'create table e8mig(a int); insert into e8mig values (1);'); await p.fill('dialog textarea[name=down]', 'drop table e8mig;'); await p.click('dialog .mf .primary'); await p.waitForTimeout(600);
  await p.click('#mg-run'); await p.waitForTimeout(900);
  ok(psql('select count(*) from e8mig') === '1' && psql("select count(*) from _dataryn_migrations") === '1', 'migración aplicada');
  await p.click('[data-rv]'); await p.waitForTimeout(800);
  ok(psql("select to_regclass('e8mig') is null") === 't', 'migración revertida');
  // comparar esquemas
  await p.evaluate(() => compareSchemas()); await p.waitForTimeout(400); await p.selectOption('dialog select[name=db]', 'e8cmp'); await p.click('dialog .mf .primary'); await p.waitForTimeout(1500);
  const cmp = await p.textContent('#cmp-sql').catch(() => ''); console.log(cmp);
  ok(/ADD COLUMN "total"/.test(cmp) && /CREATE TABLE/.test(cmp) , 'comparar esquemas genera script');
  await p.keyboard.press('Escape');
  // memoria agente
  const mem = await p.evaluate(async () => { await TOOL_IMPL.remember({ note: 'las tablas usan snake_case' }); return await systemPrompt(); });
  ok(mem.includes('snake_case'), 'memoria del agente en el prompt');
  // xlsx ida y vuelta
  const xl = await p.evaluate(async () => { let b = makeXLSX([{ name: 'Hoja', cols: ['a', 'b'], rows: [[1, 'x'], [2, 'ñ <&>']] }]); b = Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer; const r = await readXLSX(b); return JSON.stringify(r); });
  console.log('XLSX', xl); ok(xl.includes('ñ <&>') && xl.includes('"a"'), 'xlsx ida y vuelta');
  // splitSQL
  ok((await p.evaluate(() => splitSQL("select 'a;b'; create function f() returns int as $$ select 1; $$ language sql; select 2"))).length === 3, 'splitSQL respeta comillas y $$');
  console.log('ERRS', errs); await b.close(); bridge.kill(); process.exit(0);
})();
