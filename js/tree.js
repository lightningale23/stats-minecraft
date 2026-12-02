/*
 * The complete tree diagram (every path of the game), shared by the stats page
 * (stats.html) and the full-page tree (tree.html).
 *
 * The tree has one leaf per path (87,480), far too many to draw at once, so a
 * viewer draws only the rows on screen onto a canvas as you scroll. The SVG
 * export contains the whole view.
 */
(function (root) {
  'use strict';

  const { Sim } = root;
  const C = Sim.CONFIG;
  const D = Sim.DIFFICULTIES;
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const fmt = Sim.formatTime;
  const fmtM = m => fmt(m).slice(0, -4);     // 12:34
  const fmtS = m => fmt(m).slice(0, -2);     // 12:34.5
  const dp = (x, n = 4) => (Math.abs(x) < 1e-12 ? '0' : x.toFixed(n));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const FONT = '"JetBrains Mono", ui-monospace, monospace';

  // Small probabilities in scientific notation with superscript exponents
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const pTxt = p => {
    if (p >= 1e-4) return p.toFixed(6);
    const [m, e] = p.toExponential(3).split('e');
    return `${m}×10${String(Number(e)).replace(/./g, c => SUP[c])}`;
  };

  const TREE = {
    BW: 96, BH: 18, ROW: 20, TOP: 56, HEAD: 44, GAP: 152,
    heads: ['Seed', 'Difficulty', 'Overworld O', 'Fortress', 'Bastion', 'Raid', 'Stronghold S', 'Dragon'],
  };
  TREE.col = TREE.heads.map((_, i) => i * TREE.GAP);
  TREE.right = TREE.col[7] + TREE.BW + 14;
  TREE.W = TREE.right + 250;

  const caches = new WeakMap();

  // Lay out every node of one view ('all' or a difficulty index as a string).
  function build(model, view) {
    view = String(view);
    if (!caches.has(model)) caches.set(model, {});
    const cache = caches.get(model);
    if (cache[view]) return cache[view];
    const { ROW, TOP, BH } = TREE;
    const ds = view === 'all' ? [0, 1, 2, 3] : [Number(view)];
    const DC = [css('--peaceful'), css('--easy'), css('--normal'), css('--hard')];
    const red = css('--red');
    const levels = Array.from({ length: 8 }, () => []);
    let row = 0;
    const node = (level, label, p, color = '#e8e8ee') => { const n = { level, label, p, color, y: 0, first: 0, last: 0 }; levels[level].push(n); return n; };
    const close = (n, kids) => { n.first = kids[0].y; n.last = kids[kids.length - 1].y; n.y = (n.first + n.last) / 2; return n; };
    const b = C.bastion;

    const rootNode = node(0, 'Seed mod 4', '');
    const dNodes = ds.map(d => {
      const info = model.byDiff[d];
      let li = info.first;
      const dn = node(1, D[d], '1/4', DC[d]);
      const oNodes = model.overworld.map(ow => {
        const on = node(2, `O = ${fmtS(ow.time)}`, dp(ow.p));
        const fNodes = info.fortress.map(fo => {
          const fn = node(3, fo.label, dp(fo.p));
          const groups = [
            { label: 'Bastion', p: dp(b.findChance, 2), kids: info.bastion.slice(0, 2) },
            { label: 'No bastion', p: dp(1 - b.findChance, 2), kids: info.bastion.slice(2) },
          ];
          const gNodes = groups.map(g => {
            const gn = node(4, g.label, g.p);
            const kNodes = g.kids.map(ba => {
              const kn = node(5, ba.key === 'survive' ? 'Survive' : ba.key === 'die' ? 'Die' : 'Endermen', ba.key === 'ender' ? '1' : dp(ba.cond, 2), ba.key === 'die' ? red : '#e8e8ee');
              const sNodes = model.stronghold.map(sh => {
                const sn = node(6, `S = ${fmtS(sh.time)}`, dp(sh.p));
                const lNodes = info.dragons.map(t => {
                  const ln = node(7, fmtM(t), `1/${info.dragons.length}`);
                  ln.y = ln.first = ln.last = TOP + row * ROW + BH / 2;
                  ln.leaf = li++;
                  row++;
                  return ln;
                });
                return close(sn, lNodes);
              });
              return close(kn, sNodes);
            });
            return close(gn, kNodes);
          });
          return close(fn, gNodes);
        });
        return close(on, fNodes);
      });
      return close(dn, oNodes);
    });
    close(rootNode, dNodes);
    const t = { view, levels, rows: row, H: TOP + row * ROW + 16, firstLeaf: levels[7][0].leaf };
    cache[view] = t;
    return t;
  }

  // Approximate size of the SVG export in MB
  const sizeMB = t => Math.max(1, Math.round(t.rows * 0.56 / 1000));

  // first index in a level whose extent reaches y
  function lowerBound(arr, y) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid].last < y) lo = mid + 1; else hi = mid; }
    return lo;
  }

  // Draw rows y0..y1 of tree t onto ctx (already translated so tree coordinates work).
  function paint(ctx, model, t, y0, y1, sel, good) {
    const { BW, BH, col, right } = TREE;
    ctx.font = `11px ${FONT}`;
    ctx.textBaseline = 'alphabetic';
    const leaves = model.leaves;
    t.levels.forEach((arr, L) => {
      for (let i = lowerBound(arr, y0 - 30); i < arr.length && arr[i].first <= y1 + 30; i++) {
        const n = arr[i];
        // connector down to the children
        if (L < 7) {
          const x0 = col[L] + BW, mx = x0 + 14;
          ctx.fillStyle = '#4b4b58';
          ctx.fillRect(x0, n.y - 0.75, mx - x0, 1.5);
          ctx.fillRect(mx - 0.75, n.first, 1.5, n.last - n.first);
        }
        if (n.y < y0 - 20 || n.y > y1 + 20) continue;
        if (L === 7 && n.leaf === sel) {
          ctx.fillStyle = 'rgba(255, 216, 74, 0.16)';
          ctx.fillRect(col[7] - 40, n.y - TREE.ROW / 2, TREE.W - col[7] + 40, TREE.ROW);
        }
        // incoming edge + its probability
        if (L > 0) {
          const mx = col[L - 1] + BW + 14;
          ctx.fillStyle = '#4b4b58';
          ctx.fillRect(mx, n.y - 0.75, col[L] - mx, 1.5);
          ctx.fillStyle = '#ffd84a';
          ctx.textAlign = 'right';
          ctx.fillText(n.p, col[L] - 3, n.y - 3);
        }
        ctx.fillStyle = '#1b1b22';
        ctx.fillRect(col[L], n.y - BH / 2, BW, BH);
        ctx.strokeStyle = L === 1 ? n.color : '#3a3a46';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(col[L] + 0.75, n.y - BH / 2 + 0.75, BW - 1.5, BH - 1.5);
        ctx.fillStyle = n.color;
        ctx.textAlign = 'left';
        ctx.fillText(n.label, col[L] + 6, n.y + 4);
        if (L === 7) {
          const l = leaves[n.leaf];
          ctx.fillStyle = '#e8e8ee';
          ctx.fillText(pTxt(l.p), right, n.y + 4);
          ctx.fillText(fmtS(l.time), right + 112, n.y + 4);
          ctx.fillStyle = l.tickets >= good ? '#6fdc5a' : '#9d9daa';
          ctx.textAlign = 'right';
          ctx.fillText(String(l.tickets), right + 232, n.y + 4);
        }
      }
    });
  }

  // Column names, plus the branch the top row of the view belongs to at each level.
  function paintHead(ctx, sx, sy, t) {
    const { col, right, HEAD } = TREE;
    ctx.fillStyle = '#16161c';
    ctx.fillRect(sx, 0, TREE.W, HEAD);
    ctx.fillStyle = '#2a2a33';
    ctx.fillRect(sx, HEAD - 1, TREE.W, 1);
    const y = sy + HEAD + TREE.ROW / 2;
    ctx.font = `11px ${FONT}`;
    ctx.textAlign = 'left';
    for (let L = 1; L <= 6; L++) {
      const arr = t.levels[L];
      const n = arr[Math.min(arr.length - 1, lowerBound(arr, y))];
      if (!n) continue;
      ctx.fillStyle = L === 1 ? n.color : '#ffd84a';
      ctx.fillText(`${n.label}${L > 1 ? `  (${n.p})` : ''}`, col[L] + 2, 35);
    }
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = '#9d9daa';
    ctx.textAlign = 'left';
    TREE.heads.forEach((h, i) => ctx.fillText(h, col[i] + 2, 16));
    ctx.fillText('P(path)', right, 16);
    ctx.fillText('Time', right + 112, 16);
    ctx.textAlign = 'right';
    ctx.fillText('Tix', right + 232, 16);
  }

  // The whole view as SVG, in pieces (pass them straight to a Blob).
  function svgParts(model, t, good) {
    const { BW, BH, col, right, W } = TREE;
    const leaves = model.leaves;
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${t.H}" width="${W}" height="${t.H}"><rect width="${W}" height="${t.H}" fill="#101015"/><g font-family="ui-monospace, Menlo, Consolas, monospace" font-size="11">`];
    parts.push(...TREE.heads.map((h, i) => `<text x="${col[i] + 2}" y="16" fill="#9d9daa">${h}</text>`),
      `<text x="${right}" y="16" fill="#9d9daa">P(path)</text><text x="${right + 112}" y="16" fill="#9d9daa">Time</text><text x="${right + 232}" y="16" text-anchor="end" fill="#9d9daa">Tix</text>`);
    t.levels.forEach((arr, L) => arr.forEach(n => {
      let s = '';
      if (L < 7) s += `<path d="M${col[L] + BW} ${n.y}h14M${col[L] + BW + 14} ${n.first}V${n.last}" stroke="#4b4b58" stroke-width="1.5"/>`;
      if (L > 0) s += `<path d="M${col[L - 1] + BW + 14} ${n.y}H${col[L]}" stroke="#4b4b58" stroke-width="1.5"/><text x="${col[L] - 3}" y="${n.y - 3}" text-anchor="end" fill="#ffd84a">${n.p}</text>`;
      s += `<rect x="${col[L]}" y="${n.y - BH / 2}" width="${BW}" height="${BH}" fill="#1b1b22" stroke="${L === 1 ? n.color : '#3a3a46'}" stroke-width="1.5"/><text x="${col[L] + 6}" y="${n.y + 4}" fill="${n.color}">${esc(n.label)}</text>`;
      if (L === 7) {
        const l = leaves[n.leaf];
        s += `<text x="${right}" y="${n.y + 4}" fill="#e8e8ee">${pTxt(l.p)}</text><text x="${right + 112}" y="${n.y + 4}" fill="#e8e8ee">${fmtS(l.time)}</text><text x="${right + 232}" y="${n.y + 4}" text-anchor="end" fill="${l.tickets >= good ? '#6fdc5a' : '#9d9daa'}">${l.tickets}</text>`;
      }
      parts.push(s);
    }));
    parts.push('</g></svg>');
    return parts;
  }

  // A scrolling viewer inside `wrap` (an element with overflow: auto and a height).
  // opts: model, getSel() -> selected leaf index, getGood() -> good-prize threshold,
  //       onPick(leafIndex) when a path is clicked
  function viewer(wrap, { model, getSel = () => -1, getGood = () => 8, onPick = null }) {
    wrap.classList.add('tree-wrap');
    wrap.innerHTML = '<canvas></canvas><div class="tree-space"></div>';
    const cv = wrap.querySelector('canvas'), space = wrap.querySelector('.tree-space');
    let t = null;

    function draw() {
      if (!t || !wrap.isConnected) return;
      const dpr = window.devicePixelRatio || 1;
      const vw = wrap.clientWidth, vh = wrap.clientHeight;
      if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(vh * dpr)) {
        cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
        cv.style.width = `${vw}px`; cv.style.height = `${vh}px`;
        space.style.marginTop = `${-vh}px`;
      }
      const sx = wrap.scrollLeft, sy = wrap.scrollTop;
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#101015';
      ctx.fillRect(0, 0, vw, vh);
      ctx.translate(-sx, -sy);
      paint(ctx, model, t, sy, sy + vh, getSel(), getGood());
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(-sx, 0);
      paintHead(ctx, sx, sy, t);
    }

    let raf = 0;
    wrap.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); });
    const onResize = () => { if (!wrap.isConnected) window.removeEventListener('resize', onResize); else draw(); };
    window.addEventListener('resize', onResize);
    wrap.addEventListener('click', e => {
      if (!t || !onPick) return;
      const r = wrap.getBoundingClientRect();
      const row = Math.floor((e.clientY - r.top + wrap.scrollTop - TREE.TOP) / TREE.ROW);
      if (row >= 0 && row < t.rows) onPick(t.firstLeaf + row);
    });

    return {
      get tree() { return t; },
      setTree(tree) {
        t = tree;
        space.style.width = `${TREE.W}px`;
        space.style.height = `${t.H}px`;
        draw();
      },
      draw,
      // Centre leaf i in the view (if it is in this view).
      scrollTo(i) {
        if (!t) return;
        const r = i - t.firstLeaf;
        if (r < 0 || r >= t.rows) return;
        wrap.scrollTop = Math.max(0, TREE.TOP + r * TREE.ROW - wrap.clientHeight / 2);
        draw();
      },
      // The part on screen, full width, at 2x, as a canvas.
      snapshot() {
        const vh = wrap.clientHeight, sy = wrap.scrollTop;
        const out = document.createElement('canvas');
        out.width = TREE.W * 2; out.height = vh * 2;
        const ctx = out.getContext('2d');
        ctx.scale(2, 2);
        ctx.fillStyle = '#101015';
        ctx.fillRect(0, 0, TREE.W, vh);
        ctx.save(); ctx.translate(0, -sy); paint(ctx, model, t, sy, sy + vh, -1, getGood()); ctx.restore();
        paintHead(ctx, 0, sy, t);
        return { canvas: out, firstPath: t.firstLeaf + Math.max(0, Math.floor((sy - TREE.TOP) / TREE.ROW)) + 1 };
      },
    };
  }

  root.TreeDiagram = { TREE, build, sizeMB, paint, paintHead, svgParts, viewer, pTxt };
})(globalThis);
