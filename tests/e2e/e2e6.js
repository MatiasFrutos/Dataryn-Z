const { chromium } = require('playwright'); const { execSync, spawn } = require('child_process');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const psql = (s, d = 'postgres') => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d ${d} -Atc "${s}"`).toString().trim();
(async () => {
  try { psql('drop database if exists e6db'); } catch {} psql('drop table if exists t6 cascade'); psql("create table t6(id serial primary key, n text); insert into t6(n) select 'x'||g from generate_series(1,50) g");
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1900, height: 1000 }, colorScheme: 'dark' }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => m.type() === 'error' && errs.push('CONSOLE ' + m.text()));
  await p.exposeFunction('__call', async (c, a) => { try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
  await p.addInitScript(() => { window.__TAURI__ = { core: { invoke: async (c, a) => { const r = await __call(c, a); if (r.err !== undefined) throw r.err; return r.ok; } } };
    localStorage.setItem('dataryn.conns', JSON.stringify([{ name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }])); localStorage.setItem('dataryn.lang', '"es"'); });
  await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html') + ''); await p.click('#conns .item'); await p.waitForSelector('.kpis .kpi');
  await p.waitForTimeout(3500);
  const foot = await p.textContent('#foot'); console.log('FOOT:', foot.replace(/\s+/g, ' ')); ok(/RAM \d+ MB · CPU/.test(foot) && foot.includes('Zernyx Tech Studio') && foot.includes(String(new Date().getFullYear())), 'footer: RAM/CPU, año y Zernyx Tech Studio');
  await p.screenshot({ path: S + '/n6-home.png' });
  // espaciado
  const audit = async tag => { const bad = await p.evaluate(() => { const o = []; const els = [...document.querySelectorAll('#view button, #view select, #view input:not([type=checkbox]), #ctxbar button, .qbar button, .qbar select')].filter(e => e.offsetParent); const by = new Map(); els.filter(e => !e.closest('.seg')).forEach(e => { const k = e.parentElement; if (!by.has(k)) by.set(k, []); by.get(k).push(e); });
    by.forEach((arr, par) => { for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) { const a = arr[i].getBoundingClientRect(), c = arr[j].getBoundingClientRect(); const vo = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (vo > a.height * .5) { const gap = c.left - a.right; if (gap >= 0 && gap < 3) o.push(`H ${par.className || par.id || par.tagName}: ${arr[i].textContent.trim().slice(0, 14)}|${arr[j].textContent.trim().slice(0, 14)}`); } else { const ho = Math.min(a.right, c.right) - Math.max(a.left, c.left); const gap = c.top - a.bottom; if (ho > 10 && gap >= 0 && gap < 3) o.push(`V ${par.className || par.id}: ${arr[i].textContent.trim().slice(0, 14)}/${arr[j].textContent.trim().slice(0, 14)}`); } } }); return [...new Set(o)].slice(0, 6); }); if (bad.length) console.log('SPACING', tag, bad); };
  await audit('home');
  // idiomas
  await p.click('#tp-lang'); await p.click('#ctx >> text=English'); await p.waitForTimeout(300);
  ok((await p.textContent('#nav')).includes('Queries') && (await p.textContent('#nav')).includes('Settings'), 'idioma EN: sidebar');
  ok((await p.textContent('.kpis')).includes('tables') && (await p.textContent('.dash')).includes('Tables with most rows'), 'idioma EN: inicio dinámico');
  for (const [lc, w] of [['ja', 'クエリ'], ['de', 'Abfragen'], ['ru', 'Запросы'], ['zh', '查询'], ['ko', '쿼리'], ['fr', 'Requêtes'], ['pt', 'Consultas'], ['it', 'Query']]) { await p.click('#tp-lang'); await p.click(`#ctx >> text=${{ ja: '日本語', de: 'Deutsch', ru: 'Русский', zh: '中文', ko: '한국어', fr: 'Français', pt: 'Português', it: 'Italiano' }[lc]}`); await p.waitForTimeout(120); ok((await p.textContent('#nav')).includes(w), 'idioma ' + lc); }
  await p.screenshot({ path: S + '/n6-ko.png' });
  await p.click('#tp-lang'); await p.click('#ctx >> text=Español'); await p.waitForTimeout(200); ok((await p.textContent('#nav')).includes('Consultas') && (await p.textContent('#nav')).includes('Ajustes'), 'volver a español');
  // admin nuevas pestañas
  await p.click('#nav [data-p=admin]'); await p.waitForSelector('#adm-tabs');
  for (const t of ['panel', 'types', 'stmts', 'diag', 'repl', 'tspace', 'hba']) { await p.evaluate(k => { st.adminTab = k; renderAdmin(); }, t); await p.waitForTimeout(t === 'panel' ? 3600 : 700); const html = await p.innerHTML('#adm'); ok(!/class="error"/.test(html) && html.length > 200, 'admin: pestaña ' + t); if (t === 'panel') await p.screenshot({ path: S + '/n6-panel.png' }); await audit('admin-' + t); }
  // tipos: crear enum
  await p.evaluate(() => { st.adminTab = 'types'; renderAdmin(); }); await p.waitForSelector('#adm .adm-bar'); await p.click('#adm [data-tb="0"]'); await p.fill('dialog input[name=n]', 'public.mood'); await p.fill('dialog input[name=v]', 'ok, meh'); await p.click('dialog .mf .primary'); await p.waitForSelector('#adm td:has-text("mood")'); ok(true, 'crear enum desde la UI');
  psql('drop type mood');
  // nueva base de datos desde el sidebar
  await p.click('#new-db'); await p.fill('dialog input[name=n]', 'e6db'); await p.click('dialog .mf .primary'); await p.waitForTimeout(1500);
  ok(psql("select count(*) from pg_database where datname='e6db'") === '1' && (await p.inputValue('#dbsel')) === 'e6db', 'nueva BD desde el sidebar y se abre');
  await p.selectOption('#dbsel', 'postgres'); await p.waitForSelector('.kpis .kpi');
  // consultas
  await p.click('#nav [data-p=work]'); await audit('work');
  await p.fill('#sql', 'select * from t6 where id < 10 order by n'); await p.click('#b-plan'); await p.waitForSelector('.plan .pn'); ok(await p.locator('.pn').count() >= 1, 'plan visual');
  await p.screenshot({ path: S + '/n6-plan.png' });
  await p.click('#b-more'); await p.click('#ctx >> text=Contar filas del resultado'); await p.waitForTimeout(500); ok((await p.textContent('#toast')).includes('9 filas'), 'contar filas');
  await p.click('#b-more'); await p.click('#ctx >> text=Palabras clave en MAYÚSCULAS'); ok((await p.inputValue('#sql')).startsWith('SELECT * FROM t6 WHERE'), 'mayúsculas SQL');
  await p.click('#b-more'); await p.click('#ctx >> text=Buscar y reemplazar'); await p.fill('dialog input[name=f]', 't6'); await p.fill('dialog input[name=r]', 'public.t6'); await p.click('dialog .mf .primary'); ok((await p.inputValue('#sql')).includes('public.t6'), 'buscar y reemplazar');
  await p.click('#b-more'); await p.click('#ctx >> text=Copiar como JavaScript'); await p.waitForTimeout(150);
  await p.click('#tree .name >> text=t6', { button: 'right' }); await p.click('#ctx >> text=Script UPDATE'); await p.waitForTimeout(300); ok((await p.inputValue('#sql')).includes('UPDATE'), 'script UPDATE desde el árbol');
  await p.click('#tree .name >> text=t6', { button: 'right' }); await p.click('#ctx >> text=Contar filas'); await p.waitForSelector('#res .r'); ok((await p.textContent('#res')).includes('50'), 'script contar filas ejecuta');
  await p.click('#tp-th'); await p.waitForTimeout(100); ok(true, 'tema desde topbar');
  console.log('errores:', errs); bridge.kill(); await b.close(); try { psql('drop database if exists e6db'); } catch {} psql('drop table if exists t6');
})().catch(e => { console.error('FALLÓ', String(e).slice(0, 500), errs); bridge.kill(); process.exit(1); });
