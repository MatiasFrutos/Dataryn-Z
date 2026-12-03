// Herramientas de Servidor al nivel de pgAdmin: bloqueos, consola psql, permisos, RLS, mantenimiento, particiones,
// datos externos, catálogo, búsqueda, publicaciones y registro. Además, rendimiento del conteo de filas.
const { chromium } = require('playwright'); const { spawn, execSync } = require('child_process');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const psql = s => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -Atc "${s}"`).toString().trim();
(async () => {
  for (const s of ['drop table if exists x11, x11p, x11r cascade', 'drop schema if exists rem11 cascade', 'drop server if exists srv11 cascade', 'drop publication if exists pub11', "do \\$\\$ begin if exists (select 1 from pg_roles where rolname='lector11') then execute 'drop owned by lector11'; drop role lector11; end if; end \\$\\$",
    'create role lector11', 'create table x11(id int primary key, owner text default current_user, n text)', "insert into x11 select g, 'postgres', 'n'||g from generate_series(1,5000) g", 'create table x11r(id int)']) psql(s);
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1500, height: 950 } }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => m.type() === 'error' && errs.push('CONSOLE ' + m.text()));
  await p.exposeFunction('__call', async (c, a) => { try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
  await p.addInitScript(() => { window.__TAURI__ = { core: { invoke: async (c, a) => { const r = await __call(c, a); if (r.err !== undefined) throw r.err; return r.ok; } } }; localStorage.setItem('dataryn.conns', JSON.stringify([{ name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }])); localStorage.setItem('dataryn.lang', '"es"'); });
  await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html')); await p.evaluate(() => connect(st.saved[0])); await p.waitForTimeout(800);
  const tab = async k => { await p.evaluate(x => { st.adminTab = x; go('admin'); }, k); await p.waitForTimeout(700); };
  const txt = () => p.textContent('#adm');
  // grupos
  await tab('panel'); ok(await p.locator('#adm-groups button').count() === 6, 'grupos de pestañas del Servidor');
  await p.click('#adm-groups [data-g=roles]'); await p.waitForTimeout(500); ok((await p.textContent('#adm-tabs')).includes('Políticas RLS'), 'grupo Seguridad muestra sus herramientas');
  // bloqueos reales
  const holder = spawn('psql', ['-h', '127.0.0.1', '-p', '5433', '-U', 'postgres', '-c', 'begin; lock table x11r in access exclusive mode; select pg_sleep(6); commit;']);
  await p.waitForTimeout(600); const waiter = spawn('psql', ['-h', '127.0.0.1', '-p', '5433', '-U', 'postgres', '-c', 'select count(*) from x11r']); await p.waitForTimeout(900);
  await tab('locks'); ok((await txt()).includes('select count(*) from x11r') && (await txt()).includes('pg_sleep'), 'bloqueos: muestra bloqueado y bloqueador');
  await p.click('#adm [data-a=t]'); await p.click('dialog .mf .primary'); await p.waitForTimeout(800); ok((await txt()).includes('No hay sesiones bloqueadas'), 'terminar al bloqueador libera');
  holder.kill(); waiter.kill();
  // consola psql
  await tab('console');
  const cmd = async c => { await p.fill('#ps-in', c); await p.press('#ps-in', 'Enter'); await p.waitForTimeout(500); };
  await cmd('\\dt x11*'); ok((await p.textContent('#ps-out')).includes('x11r'), 'consola: \\dt con patrón');
  await cmd('\\d x11'); ok((await p.textContent('#ps-out')).includes('x11_pkey') && (await p.textContent('#ps-out')).includes('integer'), 'consola: \\d describe tabla');
  await cmd('\\du'); ok((await p.textContent('#ps-out')).includes('lector11'), 'consola: \\du');
  await cmd('\\x'); await cmd('select 1 as a, 2 as b'); ok((await p.textContent('#ps-out')).includes('registro 1'), 'consola: vista expandida');
  await cmd('\\x'); await cmd('select 1/0'); ok((await p.textContent('#ps-out')).includes('division by zero'), 'consola: muestra errores');
  await cmd('\\zz'); ok((await p.textContent('#ps-out')).includes('no soportado'), 'consola: meta-comando desconocido');
  // permisos
  await tab('grants'); await p.click('#adm [data-tb="0"]'); await p.waitForSelector('dialog[open] select[name=role]');
  await p.selectOption('dialog select[name=role]', 'lector11'); await p.fill('dialog input[name=obj]', 'x11'); await p.check('dialog input[name=p_UPDATE]');
  ok((await p.textContent('#gr-prev')).includes('GRANT SELECT, UPDATE'), 'permisos: vista previa');
  await p.click('dialog .mf .primary'); await p.waitForTimeout(700);
  ok(psql("select string_agg(privilege_type, ',' order by 1) from information_schema.role_table_grants where grantee='lector11' and table_name='x11'") === 'SELECT,UPDATE', 'permisos: GRANT aplicado');
  // RLS
  await tab('rls'); const ri = await p.evaluate(() => [...document.querySelectorAll('#rl-a tbody tr')].findIndex(tr => tr.textContent.includes('x11') && !tr.textContent.includes('x11r')));
  await p.click(`#rl-a tbody tr:nth-child(${ri + 1}) [data-a=e]`); await p.waitForTimeout(500); ok(psql("select relrowsecurity from pg_class where relname='x11'") === 't', 'RLS activada');
  await p.click('#rl-a tbody tr:has-text("x11"):not(:has-text("x11r")) [data-a=p]'); await p.fill('dialog input[name=u]', 'owner = current_user'); await p.click('dialog .mf .primary'); await p.waitForTimeout(600);
  ok(psql("select count(*) from pg_policies where tablename='x11'") === '1' && (await p.textContent('#rl-b')).includes('solo_propias'), 'política RLS creada');
  // mantenimiento
  psql('delete from x11 where id > 4000'); await tab('maint'); await p.click('#adm tbody tr:has-text("x11") >> nth=0 >> [data-a=v]'); await p.waitForTimeout(900);
  ok(psql("select last_vacuum is not null from pg_stat_user_tables where relname='x11'") === 't', 'mantenimiento: VACUUM por tabla');
  // particiones
  await tab('parts'); await p.click('#pt-a [data-tb="0"]'); await p.fill('dialog input[name=n]', 'public.x11p'); await p.click('dialog .mf .primary'); await p.waitForTimeout(700);
  await p.click('#pt-a tbody tr:has-text("x11p") [data-a=p]'); await p.click('dialog .mf .primary'); await p.waitForTimeout(800);
  ok(psql("select count(*) from pg_inherits where inhparent='x11p'::regclass") === '1' && (await p.textContent('#pt-b')).includes('x11p_p1'), 'particiones: crear tabla y partición');
  // datos externos: postgres_fdw contra el mismo servidor
  await tab('fdw'); await p.click('#adm .sub [data-tb="0"]'); await p.fill('dialog input[name=n]', 'srv11'); await p.fill('dialog input[name=h]', '127.0.0.1'); await p.fill('dialog input[name=p]', '5433'); await p.fill('dialog input[name=d]', 'postgres'); await p.fill('dialog input[name=u]', 'postgres'); await p.fill('dialog input[name=pw]', 'x'); await p.fill('dialog input[name=ls]', 'rem11');
  await p.click('dialog .mf .primary'); await p.waitForTimeout(1500);
  ok(psql("select count(*) from information_schema.foreign_tables where foreign_table_schema='rem11' and foreign_table_name='x11'") === '1', 'FDW: servidor remoto + esquema importado');
  // catálogo: todas las sub-vistas cargan
  await tab('catalog'); let catOk = true; for (const k of ['evt', 'coll', 'casts', 'lang', 'xstats', 'ops']) { await p.click(`#adm .seg [data-s=${k}]`); await p.waitForTimeout(400); if (await p.locator('#adm .error').count()) { catOk = false; console.log('catálogo', k, await p.textContent('#adm .error')); } }
  ok(catOk && (await txt()).includes('Operador'), 'catálogo: 6 vistas sin errores');
  // búsqueda
  await tab('search'); await p.fill('#so-q', 'x11'); await p.click('#so-go'); await p.waitForTimeout(700);
  const sr = await txt(); ok(sr.includes('tabla') && sr.includes('restricción') && sr.includes('x11_pkey'), 'buscar objetos');
  // publicaciones
  await tab('pubsub'); await p.click('#adm .sub [data-tb="0"]'); await p.fill('dialog input[name=n]', 'pub11'); await p.fill('dialog input[name=t]', 'public.x11'); await p.click('dialog .mf .primary'); await p.waitForTimeout(700);
  ok(psql("select count(*) from pg_publication_tables where pubname='pub11'") === '1', 'publicación creada');
  for (const k of ['sub', 'slots']) { await p.click(`#adm .seg [data-s=${k}]`); await p.waitForTimeout(400); ok(!(await p.locator('#adm .error').count()), 'pubsub/' + k + ' carga'); }
  // registro: con logging_collector apagado muestra la ayuda en vez de fallar
  await tab('logs'); await p.waitForTimeout(600); ok(await p.locator('#lg-v .lg-e, #lg-v span').count() > 0 || /logging_collector/i.test(await txt()), 'registro: muestra líneas o explica cómo activarlo');
  // rendimiento: conteos por catálogo
  psql('analyze x11'); const t0 = Date.now(); const by = await p.evaluate(async () => { const r = await rowCounts(st.tables); return r[st.tables.findIndex(t => t.name === 'x11')]; }); ok(by === 4000, `rowCounts x11 = ${by} en ${Date.now() - t0} ms`);
  console.log('ERRS', errs); await b.close(); bridge.kill();
  for (const s of ['drop publication if exists pub11', 'drop schema if exists rem11 cascade', 'drop server if exists srv11 cascade', 'drop table if exists x11, x11p, x11r cascade', 'drop owned by lector11', 'drop role lector11']) psql(s);
  process.exit(0);
})();
