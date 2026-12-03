/* Rejilla virtualizada: solo se dibujan las filas visibles (poca RAM, scroll fluido con miles de filas). */
const RH = 26;
function mountGrid(host, o) {
  host._ro?.disconnect();
  const { cols, rows } = o, n = cols.length;
  const wd = cols.map((c, i) => Math.min(40, Math.max(5, String(c).length + 2, ...rows.slice(0, 60).map(r => String(r[i] ?? 'NULL').length))));
  const tpl = `${o.selectable ? '34px ' : ''}52px ${wd.map(w => `minmax(0,${w}fr)`).join(' ')}`;
  host.innerHTML = `<div class="vg" style="--tpl:${tpl}"><div class="vg-h">${o.selectable ? '<div class="c ck"><input type="checkbox" data-all></div>' : ''}<div class="c i">#</div>${
    cols.map((c, i) => `<div class="c h ${o.numc[i] ? 'n' : ''}" data-c="${i}" title="${esc(c)}">${esc(c)}${o.mark?.(i) || ''}</div>`).join('')}</div><div class="vg-s" style="height:${rows.length * RH}px"><div class="vg-b"></div></div></div>`;
  const body = host.querySelector('.vg-b');
  let ps = -1, pe = -1, queued = false;
  const rowHTML = (r, i) => {
    const sel = o.sel?.has(i);
    return `<div class="r${sel ? ' sel' : ''}" data-i="${i}">${o.selectable ? `<div class="c ck"><input type="checkbox" ${sel ? 'checked' : ''}></div>` : ''}<div class="c i">${o.offset + i + 1}</div>${
      r.map((v, j) => v === null ? `<div class="c null" data-c="${j}">NULL</div>`
        : `<div class="c ${o.numc[j] ? 'n' : ''}" data-c="${j}"${String(v).length > 28 ? ` title="${esc(String(v).slice(0, 300))}"` : ''}>${esc(v)}</div>`).join('')}</div>`;
  };
  const paint = (force) => {
    queued = false;
    const top = host.scrollTop, h = host.clientHeight || 600;
    const s = Math.max(0, Math.floor(top / RH) - 6), e = Math.min(rows.length, Math.ceil((top + h) / RH) + 6);
    if (!force && s === ps && e === pe) return;
    ps = s; pe = e;
    body.style.transform = `translateY(${s * RH}px)`;
    let html = ''; for (let i = s; i < e; i++) html += rowHTML(rows[i], i);
    body.innerHTML = html;
  };
  host.onscroll = () => { if (!queued) { queued = true; requestAnimationFrame(() => paint()); } };
  host._ro = new ResizeObserver(() => paint(true)); host._ro.observe(host);
  paint(true);
  return { repaint: () => paint(true), row: i => body.querySelector(`[data-i="${i}"]`) };
}
