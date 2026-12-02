/*
 * tree.html: the complete tree diagram on its own page.
 * The URL hash keeps the view and the selected path (tree.html#path=123&view=2),
 * so a link opens the tree at that path.
 */
(function () {
  'use strict';

  const { Sim, Theory, TreeDiagram: TD } = globalThis;
  const D = Sim.DIFFICULTIES;
  const $ = s => document.querySelector(s);
  const fmt = Sim.formatTime;
  const fmtM = m => fmt(m).slice(0, -4);
  const fmtS = m => fmt(m).slice(0, -2);

  let model, tv;
  let view = 'all';
  let sel = 0;
  let good = 8;
  try { good = Number(localStorage.getItem('anyodds.good')) || 8; } catch (e) { /* ignore */ }

  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    const p = Number(h.get('path'));
    if (p >= 1 && p <= model.leaves.length) sel = p - 1;
    const v = h.get('view');
    if (v === 'all' || ['0', '1', '2', '3'].includes(v)) view = v;
    if (view !== 'all' && model.leaves[sel].d !== Number(view)) view = String(model.leaves[sel].d);
  }
  const writeHash = () => history.replaceState(null, '', `#path=${sel + 1}&view=${view}`);

  // Fill the rest of the window with the tree.
  function fit() {
    const wrap = $('#tree-wrap');
    // on a phone the controls fill the screen, so the tree gets most of a screen below them
    const min = window.innerWidth < 720 ? Math.round(window.innerHeight * 0.8) : 360;
    let h = window.innerHeight - wrap.getBoundingClientRect().top - window.scrollY - 16;
    wrap.style.height = `${Math.max(min, h)}px`;
    // take back anything below the tree (padding, margins) that makes the page scroll
    const extra = document.documentElement.scrollHeight - window.innerHeight;
    if (extra > 0 && h > min) {
      h = Math.max(min, h - extra);
      wrap.style.height = `${h}px`;
    }
    if (tv) tv.draw();
  }

  function showSel() {
    const l = model.leaves[sel];
    $('#tree-jump').value = sel + 1;
    $('#tree-sel').innerHTML = `<b>Path ${(sel + 1).toLocaleString()}</b>: <span class="${D[l.d].toLowerCase()}">${l.difficulty}</span> → O ${fmtS(l.overworld.time)} → ${l.fortress.label} → ${l.bastion.label} → S ${fmtS(l.stronghold.time)} → perch ${fmtM(l.dragon)}
      <span class="dim">·</span> P = ${TD.pTxt(l.p)} <span class="dim">·</span> ${fmtS(l.time)} <span class="dim">·</span> <b class="${l.tickets >= good ? 'c-good' : ''}">${l.tickets} ticket${l.tickets === 1 ? '' : 's'}</b>
      <a href="stats.html#path=${sel + 1}">see the working &rarr;</a>`;
    if (tv) fit();   // the line can wrap differently, which moves the tree
  }

  function setView(v, { keepScroll = false } = {}) {
    view = v;
    $('#tree-tabs').querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.k === view));
    const t = TD.build(model, view);
    tv.setTree(t);
    $('#tree-svg').textContent = `DOWNLOAD SVG (~${TD.sizeMB(t)} MB)`;
    if (!keepScroll) tv.scrollTo(sel);
    writeHash();
  }

  function select(i, { scroll = true } = {}) {
    sel = i;
    const l = model.leaves[i];
    if (view !== 'all' && Number(view) !== l.d) setView(String(l.d));
    else if (scroll) tv.scrollTo(i);
    else tv.draw();
    showSel();
    writeHash();
  }

  function boot() {
    model = Theory.compute();
    readHash();
    const n = model.leaves.length;
    $('#tree-sum').innerHTML = `Every possible game, in the order it is played: seed → overworld (${model.overworld.length} values) → fortress → bastion → stronghold (${model.stronghold.length} values) → dragon. 4 × ${model.overworld.length} × 2 × 3 × ${model.stronghold.length} × 5 = <b>${n.toLocaleString()}</b> paths. Each branch shows its probability given everything to its left; the right side gives P(path), the finish time and the tickets (green = good prize). Scroll the tree, jump to a path, or click one.`;
    $('#tree-tabs').innerHTML = [['all', 'ALL'], ...D.map((d, i) => [String(i), d.toUpperCase()])]
      .map(([k, l]) => `<button type="button" class="tab" data-k="${k}">${l}</button>`).join('');
    $('#tree-tabs').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setView(b.dataset.k)));
    $('#tree-jump').max = n;
    $('#tree-jump').addEventListener('change', e => {
      const i = Math.round(Number(e.target.value)) - 1;
      if (i >= 0 && i < n) select(i);
    });
    $('#tree-good').innerHTML = [5, 6, 7, 8, 9, 10].map(k => `<option value="${k}" ${k === good ? 'selected' : ''}>${k === 10 ? '10 tickets' : `${k}+ tickets`}</option>`).join('');
    $('#tree-good').addEventListener('change', e => {
      good = Number(e.target.value);
      try { localStorage.setItem('anyodds.good', String(good)); } catch (err) { /* ignore */ }
      tv.draw(); showSel();
    });
    const name = () => `any-odds-tree-${view === 'all' ? 'all' : D[view].toLowerCase()}`;
    $('#tree-svg').addEventListener('click', () => download(`${name()}.svg`, new Blob(TD.svgParts(model, tv.tree, good), { type: 'image/svg+xml' })));
    $('#tree-png').addEventListener('click', () => { const s = tv.snapshot(); s.canvas.toBlob(b => download(`${name()}-paths-${s.firstPath}.png`, b), 'image/png'); });

    tv = TD.viewer($('#tree-wrap'), { model, getSel: () => sel, getGood: () => good, onPick: i => select(i, { scroll: false }) });
    fit();
    setView(view);
    showSel();
    window.addEventListener('resize', fit);
    window.addEventListener('hashchange', () => { readHash(); setView(view); showSel(); });
  }

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(boot); else boot();
})();
