/* Paleta de comandos (Ctrl+K): navegación, tablas, servidores, acciones y consultas guardadas. */
let palEl;
function paletteItems() {
  const P = [['home', 'Inicio'], ['work', 'Consultas'], ['schema', 'Diagrama'], ['admin', 'Servidor'], ['io', 'Importar / exportar'], ['history', 'Historial'], ['settings', 'Ajustes']];
  const it = [];
  P.forEach(([p, l]) => it.push({ g: 'Ir a', l, run: () => go(p) }));
  it.push({ g: 'Acción', l: 'Nueva consulta', k: 'Ctrl+T', run: () => newTab('query') }, { g: 'Acción', l: 'Nueva tabla', run: () => $('#new-t').click() }, { g: 'Acción', l: 'Registrar servidor', run: () => connModal() }, { g: 'Acción', l: 'Crear base de datos', run: () => newDatabase() },
    ...LANGS.map(([c, n]) => ({ g: 'Idioma', l: n, run: () => setLang(c) })),
    { g: 'Acción', l: 'Manual (F1)', run: () => showManual() }, { g: 'Acción', l: 'Descargar resultado en Excel', run: () => quickXLSX(curTab()).catch(x => toast(String(x))) }, { g: 'Acción', l: 'Excel de toda la base', run: () => st.active ? exportDB('xlsx', st.tables.map(t => t.schema + '.' + t.name)) : toast('Conecta primero a un servidor') }, { g: 'Acción', l: 'Abrir / cerrar asistente', run: () => $('#toggle-ai').click() }, { g: 'Acción', l: 'Informe PDF de la base', run: () => st.active ? homeReport().catch(x => toast(String(x))) : toast('Conecta primero') },
    { g: 'Acción', l: 'Tema: claro', run: () => { save('theme', 'light'); applyTheme('light'); } }, { g: 'Acción', l: 'Tema: oscuro', run: () => { save('theme', 'dark'); applyTheme('dark'); } }, { g: 'Acción', l: 'Tema: automático', run: () => { save('theme', 'auto'); applyTheme('auto'); } });
  if (st.active) {
    (pg() ? PG_TABS : SQ_TABS).forEach(([k, l]) => it.push({ g: 'Servidor ›', l, run: () => { st.adminTab = k; go('admin'); } }));
    st.saved.forEach((c, i) => it.push({ g: 'Servidor', l: c.name, d: c.cfg.kind === 'sqlite' ? 'SQLite' : 'PostgreSQL', run: () => connect(st.saved[i]).catch(x => toast(String(x))) }));
    st.tables.forEach(t => { const n = (t.schema === 'public' || t.schema === 'main' ? '' : t.schema + '.') + t.name; it.push({ g: 'Tabla', l: n, d: t.kind === 'view' ? 'vista' : '', run: () => openTable(t) }, { g: 'Estructura', l: n, run: () => openTable(t, 'structure') }); });
  } else st.saved.forEach((c, i) => it.push({ g: 'Servidor', l: c.name, d: c.cfg.kind === 'sqlite' ? 'SQLite' : 'PostgreSQL', run: () => connect(st.saved[i]).catch(x => toast(String(x))) }));
  st.snips.forEach(s => it.push({ g: 'Guardada', l: s.name, d: s.sql.replace(/\s+/g, ' ').slice(0, 50), run: () => newTab('query', { title: s.name, sql: s.sql }) }));
  st.hist.slice(0, 30).forEach(h => it.push({ g: 'Reciente', l: h.sql.replace(/\s+/g, ' ').slice(0, 70), run: () => newTab('query', { sql: h.sql }) }));
  return it;
}
function openPalette() {
  if (palEl) return closePalette();
  const items = paletteItems(); palEl = document.createElement('div'); palEl.id = 'pal';
  palEl.innerHTML = '<div class="pbox"><input id="pal-q" placeholder="Busca tablas, páginas, acciones, consultas…" autocomplete="off"><div id="pal-l"></div><div class="phint">↑↓ navegar · Enter abrir · Esc cerrar</div></div>';
  document.body.appendChild(palEl); let sel = 0, list = [];
  const draw = () => {
    const q = $('#pal-q').value.toLowerCase().split(/\s+/).filter(Boolean);
    list = items.filter(i => q.every(w => (i.g + ' ' + i.l + ' ' + (i.d || '')).toLowerCase().includes(w))).slice(0, 40); sel = Math.min(sel, Math.max(0, list.length - 1));
    $('#pal-l').innerHTML = list.map((i, k) => `<div class="pi ${k === sel ? 'on' : ''}" data-k="${k}"><span class="pg">${esc(i.g)}</span><span class="pl">${esc(i.l)}</span><span class="muted pd">${esc(i.d || i.k || '')}</span></div>`).join('') || '<div class="empty">Sin resultados</div>';
    $('#pal-l .on')?.scrollIntoView({ block: 'nearest' });
  };
  const go_ = k => { const i = list[k]; closePalette(); i?.run(); };
  palEl.onclick = e => { const p = e.target.closest('.pi'); if (p) go_(+p.dataset.k); else if (e.target === palEl) closePalette(); };
  $('#pal-q').oninput = () => { sel = 0; draw(); };
  $('#pal-q').onkeydown = e => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, list.length - 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') go_(sel); else if (e.key === 'Escape') closePalette();
  };
  draw(); $('#pal-q').focus();
}
function closePalette() { palEl?.remove(); palEl = null; }
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (mod && e.key.toLowerCase() === 't' && !e.shiftKey && st.active) { e.preventDefault(); newTab('query'); }
  else if (mod && e.key.toLowerCase() === 'w' && st.page === 'work' && st.cur) { e.preventDefault(); closeTab(st.cur); }
  else if (e.key === 'Escape' && palEl) closePalette();
});
$('#ctxbar').addEventListener('dblclick', openPalette);
$('#pal-btn').onclick = openPalette;
