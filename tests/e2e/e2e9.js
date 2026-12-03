// Auditoría: recorre todas las páginas y pestañas (PostgreSQL y SQLite) en varios anchos.
// Falla si hay errores de JS o barras de desplazamiento horizontales visibles fuera de la rejilla de datos.
const { chromium } = require('playwright'); const { spawn } = require('child_process');
const S = process.env.S || require('os').tmpdir(), errs = [], ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', m);
const bridge = spawn(process.env.BRIDGE, { env: { ...process.env, HOME: S + '/dl2' } });
const pend = new Map(); let nid = 0;
require('readline').createInterface({ input: bridge.stdout }).on('line', l => { const m = JSON.parse(l), f = pend.get(m.id); pend.delete(m.id); m.err !== undefined ? f.rej(m.err) : f.res(m.ok); });
const call = (cmd, args) => new Promise((res, rej) => { const id = ++nid; pend.set(id, { res, rej }); bridge.stdin.write(JSON.stringify({ id, cmd, args }) + '\n'); });
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch();
  for (const [kind, conn] of [['pg', { name: 'pg-test', cfg: { kind: 'postgres', host: '127.0.0.1', port: 5433, user: 'postgres', database: 'postgres', ssl: false } }], ['sqlite', { name: 'sq-test', cfg: { kind: 'sqlite', path: S + '/audit.db' } }]]) {
    for (const [w, h] of [[1600, 950], [1024, 768], [700, 900], [400, 820]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage(), tag = `${kind}@${w}`;
      p.on('pageerror', e => errs.push(`${tag} PAGEERR ${e}`)); p.on('console', m => m.type() === 'error' && errs.push(`${tag} CONSOLE ${m.text()}`));
      await p.exposeFunction('__call', async (c, a) => { try { return { ok: await call(c, a) }; } catch (e) { return { err: String(e) }; } });
      await p.addInitScript(c => { window.__TAURI__ = { core: { invoke: async (x, a) => { const r = await __call(x, a); if (r.err !== undefined) throw r.err; return r.ok; } } }; localStorage.setItem('dataryn.conns', JSON.stringify([c])); localStorage.setItem('dataryn.lang', '"es"'); }, conn);
      await p.goto('file://' + require('path').resolve(__dirname, '../../src/index.html'));
      await p.evaluate(() => connect(st.saved[0])); await p.waitForTimeout(900);
      if (kind === 'sqlite') await p.evaluate(async () => { await sql_('CREATE TABLE IF NOT EXISTS clientes(id INTEGER PRIMARY KEY, nombre TEXT, email TEXT)'); await sql_("INSERT INTO clientes(nombre,email) VALUES ('Ana','a@x.com'),('Luis','l@x.com')"); await loadTables(); });
      const bars = async where => {
        const bad = await p.evaluate(() => [...document.querySelectorAll('body *')].filter(el => {
          if (el.closest('.vg, .er, .er-wrap, #res .grid, svg, .plan, .tbl-wrap, .lc') || !el.offsetParent) return false;
          const cs = getComputedStyle(el); return ['auto', 'scroll'].includes(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
        }).map(el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : '') + ` ${el.scrollWidth}>${el.clientWidth}`));
        const docOver = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        if (bad.length || docOver) { ok(false, `${tag} ${where}: barras horizontales ${bad.slice(0, 4).join(', ')}${docOver ? ' + documento' : ''}`); return 1; } return 0;
      };
      let fails = 0;
      const pages = ['home', 'work', 'schema', 'admin', 'history', 'io', 'settings'];
      for (const pg of pages) {
        await p.evaluate(x => go(x), pg); await p.waitForTimeout(pg === 'schema' ? 900 : 450);
        if (pg === 'work') { await p.evaluate(() => { const t = newTab('query', { title: 'Audit', sql: "SELECT 1 AS uno, 'texto largo de prueba para la auditoría' AS b" }); return execQuery(t, t.sql, false); }); await p.waitForTimeout(400); }
        fails += await bars(pg);
        if (SHOTS && w !== 1024) await p.screenshot({ path: `${SHOTS}/${tag}-${pg}.png` });
        if (pg === 'admin') {
          const tabs = await p.evaluate(() => (pg() ? PG_TABS : SQ_TABS).map(t => t[0]));
          for (const t of tabs) { await p.evaluate(k => { st.adminTab = k; renderAdmin(); }, t); await p.waitForTimeout(t === 'panel' ? 1200 : 500); fails += await bars('admin/' + t); const html = await p.innerHTML('#adm'); if (/class="error"/.test(html) && !/pg_stat_statements|permission|permiso|logging_collector/i.test(html)) { ok(false, `${tag} admin/${t} muestra error: ${(await p.textContent('#adm .error')).slice(0, 100)}`); fails++; } }
          await p.evaluate(() => { st.adminTab = 'panel'; }); await p.evaluate(() => { timers.forEach(clearInterval); });
        }
      }
      // asistente abierto
      await p.evaluate(() => { go('home'); $('#ai').hidden = false; renderMsgs(); }); await p.waitForTimeout(300);
      await p.fill('#ai-in', 'una pregunta bastante larga para comprobar que el cuadro de texto del asistente no muestra ninguna barra horizontal aunque el texto sea más ancho que el panel '.repeat(2));
      fails += await bars('asistente');
      if (SHOTS && w !== 1024) await p.screenshot({ path: `${SHOTS}/${tag}-ai.png` });
      // manual
      await p.keyboard.press('F1'); await p.waitForTimeout(200); const man = await p.locator('dialog[open] .man').count(); if (!man) { ok(false, `${tag} manual F1`); fails++; }
      if (SHOTS && w === 1600) await p.screenshot({ path: `${SHOTS}/${tag}-manual.png` });
      await p.keyboard.press('Escape');
      ok(!fails, `${tag}: páginas, pestañas, asistente y manual`);
      await ctx.close();
    }
  }
  console.log('ERRS', errs); await b.close(); bridge.kill(); process.exit(0);
})();
