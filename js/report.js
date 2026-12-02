/*
 * Report helper for the AP Statistics write-up (stats.html).
 * Part A: exact probabilities, full tree, probability model, "good prize".
 * Part B: summary statistics and graphs for the plays recorded on this device,
 *         plus the two-way table / segmented bar chart / mosaic plot.
 */
(function () {
  'use strict';

  const { Sim, Store, Theory } = globalThis;
  const C = Sim.CONFIG;
  const D = Sim.DIFFICULTIES;
  const DKEY = ['peaceful', 'easy', 'normal', 'hard'];
  const $ = s => document.querySelector(s);
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const fmt = Sim.formatTime;
  const fmtM = m => fmt(m).slice(0, -4);     // 12:34
  const fmtS = m => fmt(m).slice(0, -2);     // 12:34.5
  const dp = (x, n = 4) => (Math.abs(x) < 1e-12 ? '0' : x.toFixed(n));
  const pc = (x, n = 1) => `${(x * 100).toFixed(n)}%`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const choose = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
  const K = C.maxTickets;

  // LaTeX via KaTeX (falls back to the raw source if the CDN is unreachable)
  function tex(src, display = false) {
    if (!globalThis.katex) return `<code class="tex-fallback">${esc(src)}</code>`;
    return globalThis.katex.renderToString(src, { throwOnError: false, displayMode: display, output: 'html' });
  }
  const math = src => `<div class="math">${tex(src, true)}</div>`;
  const tt = m => `${fmtM(m).replace(':', '{:}')}`;            // 12:34 for TeX
  const ttS = m => `${fmtS(m).replace(':', '{:}')}`;

  let model = null;
  let good = 8;
  let treeView = 'all';
  let selLeaf = 0;
  let pathFilter = { d: 'all', k: 'all' };
  let pathPage = 0;
  let pathIdx = null;            // leaf indices that pass the filter
  const PER_PAGE = 100;
  try { good = Number(localStorage.getItem('anyodds.good')) || 8; } catch (e) { /* ignore */ }

  // ------------------------------------------------------------ helpers
  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  const downloadCSV = (name, rows) => download(name, new Blob([Store.toCSV(rows)], { type: 'text/csv' }));
  const canvasPNG = (cv, name) => cv.toBlob(b => download(name, b), 'image/png');
  const stamp = () => new Date().toISOString().slice(0, 10);

  function table(head, rows, cls = '') {
    return `<table class="table ${cls}"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
  }

  function setupCanvas(cv, w, h) {
    const dpr = Math.max(2, window.devicePixelRatio || 1);
    cv.width = w * dpr; cv.height = h * dpr;
    cv.style.aspectRatio = `${w} / ${h}`;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#101015';
    ctx.fillRect(0, 0, w, h);
    return ctx;
  }
  const FONT = '"JetBrains Mono", ui-monospace, monospace';

  // Small probabilities: 4 significant figures, scientific notation below 0.0001
  const sig = p => Number(p.toPrecision(4)).toString();
  const sciParts = p => { const [m, e] = p.toExponential(3).split('e'); return [m, Number(e)]; };
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const pTxt = p => { if (p >= 1e-4) return p.toFixed(6); const [m, e] = sciParts(p); return `${m}×10${String(e).replace(/./g, c => SUP[c])}`; };
  const pHTML = p => { if (p >= 1e-4) return p.toFixed(6); const [m, e] = sciParts(p); return `${m}×10<sup>${String(e).replace('-', '−')}</sup>`; };
  const pTeX = p => { if (p >= 1e-4) return p.toFixed(6); const [m, e] = sciParts(p); return `${m} \\times 10^{${e}}`; };
  const travelLabel = v => fmtS(v.time);

  // ------------------------------------------------------------ stats helpers
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const sampleSD = a => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const medianOf = s => { const n = s.length; if (!n) return NaN; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  function fiveNum(a) {
    const s = [...a].sort((x, y) => x - y), n = s.length;
    const lower = s.slice(0, Math.floor(n / 2)), upper = s.slice(Math.ceil(n / 2));
    return { min: s[0], q1: medianOf(lower.length ? lower : s), med: medianOf(s), q3: medianOf(upper.length ? upper : s), max: s[n - 1] };
  }

  // ============================================================ PART A
  function renderRounds() {
    const nv = C.overworld.values;
    $('#rounds').innerHTML = `
      <h2>HOW THE GAME IS PLAYED</h2>
      <div class="mini-grid">
        <div class="mini-card">
          <h3>Round 1 · World seed</h3>
          <p>The game generates a random signed 64-bit integer, like a Minecraft world seed. ${tex('\\text{seed} \\bmod 4')} picks the difficulty: 4 outcomes, each with probability ${tex('\\tfrac14')}.</p>
          <p><b>Round 1 changes how Round 2 is played:</b> the difficulty sets how many blazes there are, the chance of dying in the bastion, the time penalties, and how long the dragon takes.</p>
        </div>
        <div class="mini-card">
          <h3>Round 2 · The speedrun</h3>
          <p>Five randomizers in a row: the overworld travel time (normal, limited to ${nv} values), blaze rods (binomial), the bastion (found or not, then survive or die), the stronghold travel time (normal, ${nv} values) and the dragon's perch time (uniform). Each one adds time.</p>
          <p><b>The finish time decides the tickets</b> (1 to 10). Faster runs win more.</p>
        </div>
      </div>
      <h3>Probability concepts used</h3>
      <div class="chips">
        <span>Discrete uniform</span><span>Binomial</span><span>Conditional probability</span><span>Multiplication rule</span>
        <span>Law of total probability</span><span>Normal distribution</span><span>Normal limited to ${nv} values</span>
        <span>z-scores</span><span>Expected value &amp; SD</span><span>Binomial for 1000 plays</span>
      </div>
      <h3>Is any of it skill?</h3>
      <p>No. Clicking blazes, the map and the wheel is just for fun: every outcome is decided by the randomizers below, whatever the player does. There are no decisions to make, so every game follows exactly the same probability model.</p>
      <p class="cite">AI use: this game and its analysis tools were built with help from Claude (Anthropic).</p>`;
  }

  function renderRandomizers() {
    const f = C.fortress, b = C.bastion;
    const maxN = Math.max(...f.blazes);

    const seed = table(['seed mod 4', 'Difficulty', 'Probability'],
      D.map((d, i) => [i, `<span class="${DKEY[i]}">${d}</span>`, tex('\\dfrac14 = 0.25')]));

    const rodRows = [];
    for (let k = 0; k <= maxN; k++) {
      rodRows.push([k, ...f.blazes.map(n => (k > n ? '' : tex(`\\dfrac{${choose(n, k)}}{${2 ** n}} = ${dp(choose(n, k) / 2 ** n)}`)))]);
    }
    rodRows.push([`<b>${tex('P(R \\ge 2)')}</b>`, ...f.blazes.map(n => {
      const num = 2 ** n - 1 - n;
      return `<b>${tex(`\\dfrac{${num}}{${2 ** n}} = ${dp(num / 2 ** n)}`)}</b>`;
    })]);
    rodRows.push(['Time if fail', ...f.failPenalty.map(t => `+${fmtM(t)}`)]);
    const rods = table(['Rods R', ...D.map((d, i) => `<span class="${DKEY[i]}">${d} (n=${f.blazes[i]})</span>`)], rodRows);

    const cell = (prob, time) => `${tex(String(prob))}<br><span class="dim">${time}</span>`;
    const bastRows = [
      [tex('P(\\text{die} \\mid \\text{found})'), ...b.deathChance.map(p => tex(dp(p, 2)))],
      ['Found, survive', ...D.map((_, d) => cell(`${b.findChance} \\times ${dp(1 - b.deathChance[d], 2)} = ${dp(b.findChance * (1 - b.deathChance[d]), 2)}`, `+${fmtM(b.baseTime)}`))],
      ['Found, die', ...D.map((_, d) => cell(`${b.findChance} \\times ${dp(b.deathChance[d], 2)} = ${dp(b.findChance * b.deathChance[d], 2)}`, `+${fmtM(b.baseTime + b.deathPenalty[d])}`))],
      ['No bastion → endermen', ...D.map(() => cell(dp(1 - b.findChance, 2), `+${fmtM(b.baseTime + b.noBastionPenalty)}`))],
    ];
    const bast = table(['Outcome', ...D.map((d, i) => `<span class="${DKEY[i]}">${d}</span>`)], bastRows);

    const dragon = table(['Difficulty', 'Perch times (minutes)', 'Each'],
      D.map((d, i) => {
        const [lo, hi] = C.dragon.ranges[i];
        const v = []; for (let t = lo; t <= hi + 1e-9; t += C.dragon.step) v.push(fmtM(t));
        return [`<span class="${DKEY[i]}">${d}</span>`, v.join(', '), tex(`\\dfrac{1}{${v.length}} = ${dp(1 / v.length, 2)}`)];
      }));

    // Travel times: normal distributions limited to 27 values
    const o = C.overworld, s = C.stronghold;
    const hz = o.zStep / 2, zMax = (o.values - 1) / 2 * o.zStep;
    const mO = Theory.moments(model.overworld), mS = Theory.moments(model.stronghold);
    const travelRows = model.overworld.map((v, i) => {
      const z = v.z;
      const calc = i === 0 ? `P(Z < ${dp(z + hz, 3)})`
        : i === model.overworld.length - 1 ? `P(Z \\ge ${dp(z - hz, 3)})`
          : `P(${dp(z - hz, 3)} \\le Z < ${dp(z + hz, 3)})`;
      return [i + 1, tex(`${z >= 0 ? '+' : ''}${dp(z, 2)}`), fmtS(v.time), fmtS(model.stronghold[i].time), tex(calc), `<b>${sig(v.p)}</b>`];
    });
    travelRows.push(['', '', `<b>μ = ${dp(mO.mean, 3)}<br>σ = ${dp(mO.sd, 3)}</b>`, `<b>μ = ${dp(mS.mean, 3)}<br>σ = ${dp(mS.sd, 3)}</b>`, 'Sum of P', `<b>${dp(model.overworld.reduce((a, v) => a + v.p, 0), 6)}</b>`]);
    const travel = `
      <p class="note">Overworld time O and stronghold time S (in minutes) come from normal distributions, but each is limited to <b>${o.values} values</b>: the game draws a z-score, rounds it to the nearest ${o.zStep} SD and keeps it between ${tex(`-${zMax}`)} and ${tex(`+${zMax}`)}. A value's probability is the area under the normal curve within ${hz} SD of it; the two end values also take the tails, so the probabilities add up to exactly 1.</p>
      ${math(`\\begin{aligned}
        O &= ${o.mean} + ${o.sd}z \\quad (\\text{${Math.round(o.sd * o.zStep * 600) / 10} s apart}) \\qquad S = ${s.mean} + ${s.sd}z \\quad (\\text{${Math.round(s.sd * s.zStep * 600) / 10} s apart}) \\\\
        z &\\in \\{-${zMax},\\ -${zMax - o.zStep},\\ \\dots,\\ ${zMax}\\} \\qquad P(z) = P(z - ${hz} \\le Z < z + ${hz}) = \\Phi(z + ${hz}) - \\Phi(z - ${hz})
      \\end{aligned}`)}
      <p class="note">O and S use the same 27 z-values, so they have the same probabilities. Each is still centred on its mean (the distribution is symmetric), and its SD is almost the same as the original normal's.</p>
      <div class="scroll-box">${table(['#', 'z', 'Overworld O', 'Stronghold S', 'Area under N(0, 1)', 'P'], travelRows)}</div>`;

    const chart = Sim.ticketChart();
    const ref = C.reference;
    const tixRows = chart.map((r, i) => {
      const lo = i === 0 ? null : chart[i - 1].under;
      const zlo = i === 0 ? '−∞' : dp((lo - ref.mean) / ref.sd, 3);
      const zhi = r.under === Infinity ? '∞' : dp((r.under - ref.mean) / ref.sd, 3);
      const range = r.under === Infinity ? `≥ ${fmtS(lo)}` : i === 0 ? `< ${fmtS(r.under)}` : `${fmtS(lo)} to ${fmtS(r.under)}`;
      return [`<b>${r.tickets}</b>`, range, `${zlo} to ${zhi}`, `${(K - r.tickets) * 10}% to ${(K - r.tickets + 1) * 10}%`];
    });
    const tix = table(['Tickets', 'Finish time', 'z-score', 'Percentile band'], tixRows);

    $('#randomizers').innerHTML = `
      <h2>THE RANDOMIZERS</h2>
      <div class="mini-grid">
        <div class="mini-card"><h3>Round 1 · Seed mod 4 <small>4 outcomes</small></h3>${seed}
          <p class="note">${tex('2^{64}')} is divisible by 4, so every remainder is exactly equally likely.</p></div>
        <div class="mini-card"><h3>Dragon perch <small>5 outcomes · uniform</small></h3>${dragon}</div>
      </div>
      <div class="mini-card wide"><h3>Travel times <small>normal · limited to ${o.values} values each</small></h3>${travel}</div>
      <div class="mini-card wide"><h3>Blaze rods <small>${tex('R \\sim \\text{Binomial}(n,\\ 0.5)')} · n depends on Round 1</small></h3>
        ${math('P(R = k) = \\binom{n}{k}(0.5)^k(0.5)^{n-k} = \\frac{\\binom{n}{k}}{2^n} \\qquad P(R \\ge 2) = 1 - P(R=0) - P(R=1) = 1 - \\frac{1 + n}{2^n}')}
        <div class="scroll-x">${rods}</div></div>
      <div class="mini-card wide"><h3>Bastion <small>conditional probability</small></h3>
        <p class="note">A bastion is found with P = ${b.findChance}. Given one is found, the chance of dying depends on Round 1, so the multiplication rule gives each outcome's probability:</p>
        ${math('P(\\text{found} \\cap \\text{die}) = P(\\text{found}) \\cdot P(\\text{die} \\mid \\text{found})')}
        <p class="note">Each cell shows the probability, with the time it adds underneath.</p>
        <div class="scroll-x">${bast}</div></div>
      <div class="mini-card wide"><h3>Tickets from finish time</h3>
        <p class="note">Finish times t are compared with N(${ref.mean}, ${ref.sd}), fit from simulated runs. The fastest 10% earn 10 tickets, the slowest 10% earn 1.</p>
        ${math(`z = \\frac{t - ${ref.mean}}{${ref.sd}} \\qquad \\text{tickets} = 10 - \\left\\lfloor 10\\,\\Phi(z) \\right\\rfloor`)}
        ${tix}</div>`;
  }

  // ------------------------------------------------------------ tree
  // The full tree has one leaf per path (87,480), far too many to draw at once,
  // so the page draws only the rows on screen onto a canvas as you scroll.
  // The SVG download contains the whole view.
  const TREE = {
    BW: 96, BH: 18, ROW: 20, TOP: 56, HEAD: 44, GAP: 152,
    heads: ['Seed', 'Difficulty', 'Overworld O', 'Fortress', 'Bastion', 'Raid', 'Stronghold S', 'Dragon'],
  };
  TREE.col = TREE.heads.map((_, i) => i * TREE.GAP);
  TREE.right = TREE.col[7] + TREE.BW + 14;
  TREE.W = TREE.right + 250;
  const treeCache = {};

  function buildTree(view) {
    if (treeCache[view]) return treeCache[view];
    const { ROW, TOP, BH } = TREE;
    const ds = view === 'all' ? [0, 1, 2, 3] : [Number(view)];
    const DC = [css('--peaceful'), css('--easy'), css('--normal'), css('--hard')];
    const levels = Array.from({ length: 8 }, () => []);
    let row = 0;
    const node = (level, label, p, color = '#e8e8ee') => { const n = { level, label, p, color, y: 0, first: 0, last: 0 }; levels[level].push(n); return n; };
    const close = (n, kids) => { n.first = kids[0].y; n.last = kids[kids.length - 1].y; n.y = (n.first + n.last) / 2; return n; };
    const b = C.bastion;

    const root = node(0, 'Seed mod 4', '');
    const dNodes = ds.map(d => {
      const info = model.byDiff[d];
      let li = info.first;
      const dn = node(1, D[d], '1/4', DC[d]);
      const oNodes = model.overworld.map(ow => {
        const on = node(2, `O = ${travelLabel(ow)}`, dp(ow.p));
        const fNodes = info.fortress.map(fo => {
          const fn = node(3, fo.label, dp(fo.p));
          const groups = [
            { label: 'Bastion', p: dp(b.findChance, 2), kids: info.bastion.slice(0, 2) },
            { label: 'No bastion', p: dp(1 - b.findChance, 2), kids: info.bastion.slice(2) },
          ];
          const gNodes = groups.map(g => {
            const gn = node(4, g.label, g.p);
            const kNodes = g.kids.map(ba => {
              const kn = node(5, ba.key === 'survive' ? 'Survive' : ba.key === 'die' ? 'Die' : 'Endermen', ba.key === 'ender' ? '1' : dp(ba.cond, 2), ba.key === 'die' ? css('--red') : '#e8e8ee');
              const sNodes = model.stronghold.map(sh => {
                const sn = node(6, `S = ${travelLabel(sh)}`, dp(sh.p));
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
    close(root, dNodes);
    const t = { view, levels, rows: row, H: TOP + row * ROW + 16, firstLeaf: levels[7][0].leaf };
    treeCache[view] = t;
    return t;
  }

  // first index in a level whose extent reaches y
  function lowerBound(arr, y) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid].last < y) lo = mid + 1; else hi = mid; }
    return lo;
  }

  // Draw rows y0..y1 of tree t onto ctx (already translated so tree coordinates work).
  function paintTree(ctx, t, y0, y1, sel) {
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
  function paintTreeHead(ctx, sx, sy, t) {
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

  let treeT = null;
  function drawTreeView() {
    const wrap = $('#tree-wrap'), cv = $('#tree-cv');
    if (!wrap || !treeT) return;
    const dpr = window.devicePixelRatio || 1;
    const vw = wrap.clientWidth, vh = wrap.clientHeight;
    if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(vh * dpr)) {
      cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
      cv.style.width = `${vw}px`; cv.style.height = `${vh}px`;
      $('#tree-space').style.marginTop = `${-vh}px`;
    }
    const sx = wrap.scrollLeft, sy = wrap.scrollTop;
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#101015';
    ctx.fillRect(0, 0, vw, vh);
    ctx.translate(-sx, -sy);
    paintTree(ctx, treeT, sy, sy + vh, selLeaf);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(-sx, 0);
    paintTreeHead(ctx, sx, sy, treeT);
  }

  function treeSVGParts(t) {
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

  function scrollTreeTo(i) {
    const wrap = $('#tree-wrap');
    if (!wrap || !treeT) return;
    const r = i - treeT.firstLeaf;
    if (r < 0 || r >= treeT.rows) return;
    wrap.scrollTop = Math.max(0, TREE.TOP + r * TREE.ROW - wrap.clientHeight / 2);
    drawTreeView();
  }

  function renderTree() {
    treeT = buildTree(treeView);
    const tabs = [['all', 'ALL'], ...D.map((d, i) => [String(i), d.toUpperCase()])];
    const mb = Math.max(1, Math.round(treeT.rows * 0.56 / 1000));
    $('#tree').innerHTML = `
      <h2>FULL TREE DIAGRAM</h2>
      <p>Every possible game, from the seed to the dragon, in the order it is played. The number on each branch is the probability of that branch <b>given everything to its left</b>. Multiply along a path to get the probability of that whole path; it is on the right, with the finish time and the tickets that path wins (green = a good prize). The two travel times each split into ${C.overworld.values} branches, so the tree has <b>${model.leaves.length.toLocaleString()}</b> paths: ${tex(`4 \\times ${model.overworld.length} \\times 2 \\times 3 \\times ${model.stronghold.length} \\times 5 = ${model.leaves.length.toLocaleString().replace(/,/g, '{,}')}`)}. This view has <b>${treeT.rows.toLocaleString()}</b>.</p>
      <p class="note">The tree is far too tall to see at once, so the box draws the part you scroll to. The second header line shows which branch you are in at each level, with its probability. Jump to a path number, or click a path to see its working below. The SVG download is the whole view (about ${mb} MB); the PNG is the part on screen.</p>
      <div class="controls">
        <div class="tabs" id="tree-tabs">${tabs.map(([k, l]) => `<button type="button" class="tab ${treeView === k ? 'active' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
        <label>Path # <input id="tree-jump" class="num-input" type="number" min="1" max="${model.leaves.length}" value="${selLeaf + 1}"></label>
        <button class="btn" id="tree-svg">DOWNLOAD SVG</button>
        <button class="btn" id="tree-png">DOWNLOAD PNG (ON SCREEN)</button>
      </div>
      <div class="tree-wrap" id="tree-wrap" style="height:${Math.min(720, treeT.H)}px"><canvas id="tree-cv"></canvas><div id="tree-space" style="width:${TREE.W}px;height:${treeT.H}px"></div></div>`;
    $('#tree-tabs').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { treeView = b.dataset.k; renderTree(); }));
    const wrap = $('#tree-wrap');
    let raf = 0;
    wrap.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawTreeView(); }); });
    wrap.addEventListener('click', e => {
      const r = wrap.getBoundingClientRect();
      const y = e.clientY - r.top + wrap.scrollTop;
      const row = Math.floor((y - TREE.TOP) / TREE.ROW);
      if (row >= 0 && row < treeT.rows) selectPath(treeT.firstLeaf + row, { tree: false });
    });
    $('#tree-jump').addEventListener('change', e => {
      const i = Math.round(Number(e.target.value)) - 1;
      if (!(i >= 0 && i < model.leaves.length)) return;
      selectPath(i);
    });
    const name = `any-odds-tree-${treeView === 'all' ? 'all' : D[treeView].toLowerCase()}`;
    $('#tree-svg').addEventListener('click', () => download(`${name}.svg`, new Blob(treeSVGParts(treeT), { type: 'image/svg+xml' })));
    $('#tree-png').addEventListener('click', () => {
      const vh = wrap.clientHeight, sy = wrap.scrollTop;
      const cv = document.createElement('canvas');
      cv.width = TREE.W * 2; cv.height = vh * 2;
      const ctx = cv.getContext('2d');
      ctx.scale(2, 2);
      ctx.fillStyle = '#101015';
      ctx.fillRect(0, 0, TREE.W, vh);
      ctx.save(); ctx.translate(0, -sy); paintTree(ctx, treeT, sy, sy + vh, -1); ctx.restore();
      paintTreeHead(ctx, 0, sy, treeT);
      canvasPNG(cv, `${name}-paths-${treeT.firstLeaf + Math.max(0, Math.floor((sy - TREE.TOP) / TREE.ROW)) + 1}.png`);
    });
    drawTreeView();
    scrollTreeTo(selLeaf);
  }
  window.addEventListener('resize', () => drawTreeView());

  // Select a path everywhere: tree highlight, table page, worked example.
  function selectPath(i, { tree = true } = {}) {
    selLeaf = i;
    const l = model.leaves[i];
    if (treeView !== 'all' && Number(treeView) !== l.d) { treeView = String(l.d); renderTree(); } else if (tree) scrollTreeTo(i); else drawTreeView();
    const jump = $('#tree-jump');
    if (jump) jump.value = i + 1;
    if (pathIdx && !pathIdx.includes(i)) { pathFilter = { d: 'all', k: 'all' }; pathIdx = null; }
    const idx = filteredPaths();
    pathPage = Math.floor(idx.indexOf(i) / PER_PAGE);
    renderPathTable();
    renderWorked();
  }

  // ------------------------------------------------------------ every path
  function pathLabel(l) {
    return `${l.difficulty} → overworld ${fmtS(l.overworld.time)} → ${l.fortress.label} → ${l.bastion.label} → stronghold ${fmtS(l.stronghold.time)} → perch ${fmtM(l.dragon)}`;
  }
  function pathCalc(l) {
    const parts = ['\\frac14', sig(l.overworld.p), dp(l.fortress.p)];
    if (l.bastion.key === 'survive' || l.bastion.key === 'die') parts.push(String(C.bastion.findChance), dp(l.bastion.cond, 2));
    else parts.push(dp(l.bastion.p, 2));
    parts.push(sig(l.stronghold.p), `\\frac{1}{${Math.round(1 / l.pDragon)}}`);
    return parts.join(' \\times ');
  }

  function filteredPaths() {
    if (pathIdx) return pathIdx;
    const out = [];
    model.leaves.forEach((l, i) => {
      if (pathFilter.d !== 'all' && l.d !== Number(pathFilter.d)) return;
      if (pathFilter.k !== 'all' && l.tickets !== Number(pathFilter.k)) return;
      out.push(i);
    });
    pathIdx = out;
    return out;
  }

  function renderPaths() {
    const leaves = model.leaves;
    if (selLeaf >= leaves.length) selLeaf = 0;
    $('#paths').innerHTML = `
      <h2>EVERY OUTCOME (${leaves.length.toLocaleString()} PATHS)</h2>
      <p>Each row is one path through the tree. P(path) uses the multiplication rule. Because every randomizer is discrete, each path has one exact finish time, so it always wins the same number of tickets. Click a row to see the full working below.</p>
      <div class="controls">
        <label>Difficulty <select id="pf-d"><option value="all">All</option>${D.map((d, i) => `<option value="${i}" ${pathFilter.d === String(i) ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
        <label>Tickets <select id="pf-k"><option value="all">All</option>${Array.from({ length: K }, (_, j) => K - j).map(k => `<option value="${k}" ${pathFilter.k === String(k) ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <button class="btn" id="paths-csv">DOWNLOAD ALL PATHS (CSV)</button>
        <span class="dim">Sum of all P(path) = ${model.totalP.toFixed(10)}</span>
      </div>
      <div id="paths-body"></div>
      <div id="worked"></div>`;
    const onFilter = () => { pathFilter = { d: $('#pf-d').value, k: $('#pf-k').value }; pathIdx = null; pathPage = 0; renderPathTable(); };
    $('#pf-d').addEventListener('change', onFilter);
    $('#pf-k').addEventListener('change', onFilter);
    $('#paths-csv').addEventListener('click', () => {
      const head = 'path,difficulty,overworld_min,p_overworld,fortress,p_fortress,bastion,p_bastion,stronghold_min,p_stronghold,dragon_min,p_dragon,p_path,finish_time_min,z,tickets';
      const lines = [head];
      leaves.forEach((l, i) => lines.push([i + 1, l.difficulty, l.overworld.time, l.overworld.p, l.fortress.label, l.fortress.p, l.bastion.label, l.bastion.p, l.stronghold.time, l.stronghold.p, l.dragon, l.pDragon, l.p, +l.time.toFixed(4), +l.z.toFixed(4), l.tickets].join(',')));
      download('any-odds-paths.csv', new Blob([lines.join('\n')], { type: 'text/csv' }));
    });
    const idx = filteredPaths();
    const at = idx.indexOf(selLeaf);
    pathPage = at >= 0 ? Math.floor(at / PER_PAGE) : 0;
    renderPathTable();
    renderWorked();
  }

  function renderPathTable() {
    const body = $('#paths-body');
    if (!body) return;
    const leaves = model.leaves;
    const idx = filteredPaths();
    const pages = Math.max(1, Math.ceil(idx.length / PER_PAGE));
    pathPage = Math.min(Math.max(0, pathPage), pages - 1);
    const slice = idx.slice(pathPage * PER_PAGE, (pathPage + 1) * PER_PAGE);
    const sumP = idx.reduce((a, i) => a + leaves[i].p, 0);
    const rows = slice.map(i => {
      const l = leaves[i];
      return `<tr data-i="${i}" class="${i === selLeaf ? 'sel' : ''}">
        <td>${i + 1}</td><td class="${DKEY[l.d]}">${l.difficulty}</td><td>${fmtS(l.overworld.time)}</td><td>${l.fortress.label}</td><td>${l.bastion.label}</td><td>${fmtS(l.stronghold.time)}</td><td>${fmtM(l.dragon)}</td>
        <td>${tex(pathCalc(l))}</td><td><b>${pHTML(l.p)}</b></td><td>${fmtS(l.time)}</td><td>${dp(l.z, 3)}</td><td><b>${l.tickets}</b></td><td>${l.tickets >= good ? 'yes' : 'no'}</td>
      </tr>`;
    }).join('');
    const nav = `<div class="controls pager">
        <button class="btn" data-go="first" ${pathPage === 0 ? 'disabled' : ''}>&laquo;</button>
        <button class="btn" data-go="prev" ${pathPage === 0 ? 'disabled' : ''}>&lsaquo; PREV</button>
        <label>Page <input class="num-input" id="pf-page" type="number" min="1" max="${pages}" value="${pathPage + 1}"> of ${pages.toLocaleString()}</label>
        <button class="btn" data-go="next" ${pathPage >= pages - 1 ? 'disabled' : ''}>NEXT &rsaquo;</button>
        <button class="btn" data-go="last" ${pathPage >= pages - 1 ? 'disabled' : ''}>&raquo;</button>
        <span class="dim">${idx.length.toLocaleString()} path${idx.length === 1 ? '' : 's'} match · their total probability = ${dp(sumP, 6)}</span>
      </div>`;
    body.innerHTML = `${nav}
      <div class="scroll-box">
        <table class="table" id="paths-table">
          <tr><th>#</th><th>Difficulty</th><th>Overworld</th><th>Fortress</th><th>Bastion</th><th>Stronghold</th><th>Dragon</th><th>P(path) =</th><th>P(path)</th><th>Finish time</th><th>z</th><th>Tickets</th><th>Good (≥${good})</th></tr>
          ${rows}
        </table>
      </div>`;
    body.querySelectorAll('[data-go]').forEach(btn => btn.addEventListener('click', () => {
      const g = btn.dataset.go;
      pathPage = g === 'first' ? 0 : g === 'prev' ? pathPage - 1 : g === 'next' ? pathPage + 1 : pages - 1;
      renderPathTable();
    }));
    $('#pf-page').addEventListener('change', e => { pathPage = Math.round(Number(e.target.value)) - 1 || 0; renderPathTable(); });
    $('#paths-table').querySelectorAll('tr[data-i]').forEach(tr => tr.addEventListener('click', () => {
      selLeaf = Number(tr.dataset.i);
      $('#paths-table').querySelectorAll('tr.sel').forEach(x => x.classList.remove('sel'));
      tr.classList.add('sel');
      const l = model.leaves[selLeaf];
      if (treeView !== 'all' && Number(treeView) !== l.d) { treeView = String(l.d); renderTree(); } else scrollTreeTo(selLeaf);
      const jump = $('#tree-jump');
      if (jump) jump.value = selLeaf + 1;
      renderWorked();
    }));
  }

  function travelP(v, last) {
    const hz = C.overworld.zStep / 2;
    if (v.i === 0) return `P(Z < ${dp(v.z + hz, 3)}) = \\Phi(${dp(v.z + hz, 3)})`;
    if (v.i === last) return `P(Z \\ge ${dp(v.z - hz, 3)}) = 1 - \\Phi(${dp(v.z - hz, 3)})`;
    return `P(${dp(v.z - hz, 3)} \\le Z < ${dp(v.z + hz, 3)}) = \\Phi(${dp(v.z + hz, 3)}) - \\Phi(${dp(v.z - hz, 3)})`;
  }

  function renderWorked() {
    const el = $('#worked');
    if (!el) return;
    const l = model.leaves[selLeaf];
    const d = l.d, f = C.fortress, b = C.bastion;
    const last = model.overworld.length - 1;
    const pieces = [['overworld', l.overworld.time], ['fortress', f.baseTime]];
    if (l.fortress.key === 'fail') pieces.push(['rod penalty', f.failPenalty[d]]);
    pieces.push(['bastion', b.baseTime]);
    if (l.bastion.key === 'die') pieces.push(['death', b.deathPenalty[d]]);
    else if (l.bastion.key === 'ender') pieces.push(['endermen', b.noBastionPenalty]);
    pieces.push(['stronghold', l.stronghold.time], ['dragon', l.dragon]);
    const terms = pieces.map(([name, v]) => `\\underbrace{${ttS(v)}}_{\\text{${name}}}`);
    const bastFactor = l.bastion.key === 'survive' || l.bastion.key === 'die'
      ? `P(\\text{bastion}) \\cdot P(\\text{${l.bastion.key}} \\mid \\text{bastion, ${l.difficulty}})`
      : `P(\\text{${l.bastion.label}})`;
    const ref = C.reference;
    const tenPhi = 10 * l.phi;
    el.innerHTML = `
      <h3>Worked example · path ${selLeaf + 1}</h3>
      <p class="note">Path: <b>${pathLabel(l)}</b></p>
      ${math(`\\begin{aligned}
        P(\\text{path}) &= P(\\text{${l.difficulty}}) \\cdot P(O = ${tt(l.overworld.time)}) \\cdot P(\\text{${l.fortress.key === 'pass' ? '$\\ge$2 rods' : '$<$2 rods'}} \\mid \\text{${l.difficulty}}) \\\\
        &\\quad \\cdot ${bastFactor} \\cdot P(S = ${ttS(l.stronghold.time)}) \\cdot P(\\text{perch } ${tt(l.dragon)} \\mid \\text{${l.difficulty}}) \\\\
        &= ${pathCalc(l)} \\\\
        &= ${pTeX(l.p)}
      \\end{aligned}`)}
      <p class="note">The travel-time factors come from the ${C.overworld.values}-value normal distributions (z = ${dp(l.overworld.z, 2)} for O and z = ${dp(l.stronghold.z, 2)} for S):</p>
      ${math(`\\begin{aligned}
        P(O = ${ttS(l.overworld.time)}) &= ${travelP(l.overworld, last)} = ${sig(l.overworld.p)} \\\\
        P(S = ${ttS(l.stronghold.time)}) &= ${travelP(l.stronghold, last)} = ${sig(l.stronghold.p)}
      \\end{aligned}`)}
      <p class="note">Every time on this path is fixed, so the finish time and the tickets are too:</p>
      ${math(`T = ${terms.join(' + ')} = ${ttS(l.time)} = ${dp(l.time, 3)}\\text{ min}`)}
      ${math(`\\begin{aligned}
        z &= \\frac{T - ${ref.mean}}{${ref.sd}} = \\frac{${dp(l.time, 3)} - ${ref.mean}}{${ref.sd}} = ${dp(l.z, 3)} \\qquad \\Phi(${dp(l.z, 3)}) = ${dp(l.phi, 4)} \\\\
        \\text{tickets} &= 10 - \\left\\lfloor 10 \\times ${dp(l.phi, 4)} \\right\\rfloor = 10 - \\lfloor ${dp(tenPhi, 3)} \\rfloor = 10 - ${Math.floor(tenPhi)} = ${l.tickets}
      \\end{aligned}`)}
      <p class="note">${l.tickets >= good ? `${l.tickets} tickets is a good prize (≥ ${good}).` : `${l.tickets} tickets is not a good prize (a good prize is ${good} or more).`}</p>`;
  }

  // ------------------------------------------------------------ probability model
  function barChart(cv, series, { w = 720, h = 280, labels, colors, yMax = null, legend = [] } = {}) {
    const ctx = setupCanvas(cv, w, h);
    const pad = { l: 46, r: 12, t: legend.length ? 30 : 14, b: 30 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const n = labels.length;
    const max = yMax || Math.max(...series.flat()) * 1.15;
    const slot = pw / n, groupW = slot * 0.74, bw = groupW / series.length;
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = '#6a6a78';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = max * i / 4, y = pad.t + ph - v / max * ph;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(pad.l, Math.round(y), pw, 1);
      ctx.fillStyle = '#9d9daa';
      ctx.fillText(v.toFixed(2), pad.l - 6, y + 4);
    }
    series.forEach((s, si) => s.forEach((v, i) => {
      const x = pad.l + slot * i + (slot - groupW) / 2 + si * bw;
      const bh = v / max * ph;
      ctx.fillStyle = colors[si];
      ctx.fillRect(Math.round(x) + 1, Math.round(pad.t + ph - bh), Math.max(1, Math.round(bw) - 2), Math.round(bh));
    }));
    ctx.fillStyle = '#4b4b58';
    ctx.fillRect(pad.l, pad.t + ph, pw, 2);
    ctx.fillStyle = '#e8e8ee';
    ctx.textAlign = 'center';
    labels.forEach((l, i) => ctx.fillText(l, pad.l + slot * (i + 0.5), h - 10));
    ctx.textAlign = 'left';
    let lx = pad.l;
    legend.forEach((lg, i) => {
      ctx.fillStyle = colors[i];
      ctx.fillRect(lx, 10, 12, 12);
      ctx.fillStyle = '#e8e8ee';
      ctx.fillText(lg, lx + 18, 20);
      lx += ctx.measureText(lg).width + 40;
    });
  }

  function renderModel() {
    const pk = model.pk;
    const E = model.E;
    const counts = new Array(K + 1).fill(0);
    model.leaves.forEach(l => { counts[l.tickets]++; });
    const rows = [];
    let sumP = 0, sumKP = 0, sumV = 0;
    for (let k = 1; k <= K; k++) {
      sumP += pk[k]; sumKP += k * pk[k]; sumV += (k - E) ** 2 * pk[k];
      rows.push([`<b>${k}</b>`, counts[k].toLocaleString(), dp(pk[k]), dp(pk.slice(1, k + 1).reduce((a, v) => a + v, 0)), dp(k * pk[k]), dp((k - E) ** 2 * pk[k])]);
    }
    rows.push(['<b>Total</b>', model.leaves.length.toLocaleString(), `<b>${dp(sumP)}</b>`, '', `<b>E = ${dp(sumKP)}</b>`, `<b>Var = ${dp(sumV)}</b>`]);

    const condRows = [];
    for (let k = K; k >= 1; k--) condRows.push([k, ...model.byDiff.map(bd => dp(bd.pk[k]))]);
    condRows.push(['<b>E[tickets]</b>', ...model.byDiff.map(bd => `<b>${dp(bd.E, 3)}</b>`)]);
    condRows.push(['<b>SD</b>', ...model.byDiff.map(bd => `<b>${dp(bd.SD, 3)}</b>`)]);
    condRows.push(['E[finish time]', ...model.byDiff.map(bd => fmtS(bd.eTime))]);

    $('#model').innerHTML = `
      <h2>PROBABILITY MODEL · TICKETS WON IN ONE GAME</h2>
      <p>Law of total probability: each path wins a fixed number of tickets, so the chance of k tickets is the sum of P(path) over every path that wins k tickets.</p>
      ${math(`P(T = k) = \\sum_{\\text{paths that win } k} P(\\text{path}) \\qquad (\\text{all ${model.leaves.length.toLocaleString().replace(/,/g, '{,}')} paths})`)}
      <div class="mini-grid">
        <div>${table(['Tickets k', 'Paths', tex('P(T = k)'), tex('P(T \\le k)'), tex('k \\cdot P'), tex('(k - \\mu)^2 \\cdot P')], rows)}</div>
        <div>
          <div class="stat-tiles">
            <div><span>E[tickets]</span><b>${dp(E, 3)}</b></div>
            <div><span>SD</span><b>${dp(model.SD, 3)}</b></div>
            <div><span>E[finish time]</span><b>${fmtS(model.timeMean)}</b></div>
            <div><span>SD of time</span><b>${dp(model.timeSD, 3)} min</b></div>
          </div>
          <p class="note">Interpretation: over many games, the average number of tickets per game will be about ${dp(E, 2)}. The number of tickets in a single game typically differs from that average by about ${dp(model.SD, 2)} tickets.</p>
        </div>
      </div>
      <h3>Expected value and standard deviation</h3>
      ${math(`\\begin{aligned}
            \\mu_T = E[T] &= \\sum_{k=1}^{10} k \\cdot P(T = k) \\\\
            &= ${Array.from({ length: 5 }, (_, i) => `${i + 1}(${dp(pk[i + 1])})`).join(' + ')} \\\\
            &\\quad + ${Array.from({ length: 5 }, (_, i) => `${i + 6}(${dp(pk[i + 6])})`).join(' + ')} \\\\
            &= ${dp(E)} \\\\[4pt]
            \\sigma_T^2 = \\operatorname{Var}(T) &= \\sum_{k=1}^{10} (k - \\mu_T)^2 \\cdot P(T = k) = ${dp(sumV)} \\\\
            \\sigma_T &= \\sqrt{${dp(sumV)}} = ${dp(model.SD)}
          \\end{aligned}`)}
      <canvas id="model-chart" class="chart-canvas"></canvas>
      <div class="controls"><button class="btn" id="model-png">DOWNLOAD CHART (PNG)</button><button class="btn" id="model-csv">DOWNLOAD TABLE (CSV)</button></div>
      <h3>How Round 1 changes Round 2 · ${tex('P(T = k \\mid \\text{difficulty})')}</h3>
      <div class="scroll-x">${table(['Tickets k', ...D.map((d, i) => `<span class="${DKEY[i]}">${d}</span>`)], condRows)}</div>
      <p class="note">Hard has the best chance at 10 tickets but also the biggest chance of 1–2; Peaceful has the smallest SD, so it is the most predictable.</p>`;
    const cv = $('#model-chart');
    barChart(cv, [pk.slice(1)], { labels: Array.from({ length: K }, (_, i) => String(i + 1)), colors: [css('--gold')], legend: ['P(T = k)  ·  tickets k on the x-axis'] });
    $('#model-png').addEventListener('click', () => canvasPNG(cv, 'any-odds-model.png'));
    $('#model-csv').addEventListener('click', () => downloadCSV('any-odds-model.csv',
      Array.from({ length: K }, (_, i) => ({ tickets: i + 1, paths: counts[i + 1], probability: +pk[i + 1].toFixed(6), ...Object.fromEntries(model.byDiff.map(bd => [`p_given_${D[bd.d].toLowerCase()}`, +bd.pk[i + 1].toFixed(6)])) }))));
  }

  // ------------------------------------------------------------ good prize
  function renderGood() {
    const p = Theory.pGood(model, good);
    const n = 1000, ex = n * p, sd = Math.sqrt(n * p * (1 - p));
    const terms = [];
    for (let k = good; k <= K; k++) terms.push(dp(model.pk[k]));
    $('#good').innerHTML = `
      <h2>"GOOD" PRIZE</h2>
      <div class="controls">
        <label>A good prize is
          <select id="good-k">${[5, 6, 7, 8, 9, 10].map(k => `<option value="${k}" ${k === good ? 'selected' : ''}>${k === 10 ? '10 tickets' : `${k} or more tickets`}</option>`).join('')}</select>
        </label>
      </div>
      <div class="mini-grid">
        <div>
          ${math(`\\begin{aligned}
            P(\\text{good}) = P(T \\ge ${good}) &= ${Array.from({ length: K - good + 1 }, (_, i) => `P(${good + i})`).join(' + ')} \\\\
            &= ${terms.join(' + ')} \\\\
            &= ${dp(p)}
          \\end{aligned}`)}
          ${table(['Difficulty', tex('P(\\text{good} \\mid \\text{difficulty})')], model.byDiff.map(bd => [`<span class="${DKEY[bd.d]}">${D[bd.d]}</span>`, dp(bd.pk.slice(good).reduce((a, v) => a + v, 0))]))}
        </div>
        <div>
          <h3>For 1000 plays</h3>
          <p class="note">Let X be the number of good prizes in 1000 plays. The plays are independent and p is the same every time, so X is binomial:</p>
          ${math(`\\begin{aligned}
            X &\\sim \\text{Binomial}(n = 1000,\\ p = ${dp(p)}) \\\\
            \\mu_X &= np = 1000(${dp(p)}) = ${dp(ex, 1)} \\\\
            \\sigma_X &= \\sqrt{np(1 - p)} = \\sqrt{1000(${dp(p)})(${dp(1 - p)})} = ${dp(sd, 2)}
          \\end{aligned}`)}
          <p class="note">Interpretation: if 1000 people play, we expect about <b>${Math.round(ex)}</b> of them to win a good prize. The actual number will typically vary from ${Math.round(ex)} by about <b>${dp(sd, 1)}</b> players. Most of the time (about 95%) it should land between ${Math.round(ex - 2 * sd)} and ${Math.round(ex + 2 * sd)}.</p>
        </div>
      </div>`;
    $('#good-k').addEventListener('change', e => {
      good = Number(e.target.value);
      try { localStorage.setItem('anyodds.good', String(good)); } catch (err) { /* ignore */ }
      drawTreeView(); renderPathTable(); renderWorked(); renderGood(); renderData(); renderTwoWay();
    });
  }

  // ============================================================ PART B
  function renderData() {
    const runs = Store.runs();
    const tix = runs.map(r => r.tickets);
    const n = tix.length;
    const raids = runs.filter(r => r.bastionChoice === 'raid').length;
    const died = runs.filter(r => r.died === true || r.died === 'true').length;
    const barters = runs.filter(r => r.bastionChoice === 'barter').length;
    const goodCount = tix.filter(t => t >= good).length;

    let statsHTML = '<p class="note">No plays recorded on this device yet. Every finished run is saved automatically, so play the game here (or import a CSV) and this section fills in.</p>';
    if (n) {
      const fn = fiveNum(tix);
      const iqr = fn.q3 - fn.q1;
      const loF = fn.q1 - 1.5 * iqr, hiF = fn.q3 + 1.5 * iqr;
      const outliers = tix.filter(t => t < loF || t > hiF).length;
      const m = mean(tix), s = sampleSD(tix);
      const se = model.SD / Math.sqrt(n);
      const z = (m - model.E) / se;
      statsHTML = `
        <div class="mini-grid">
          <div>${table(['Statistic', 'Your data', 'Theory (Part A)'], [
            ['Number of plays n', n, ''],
            ['Mean', dp(m, 3), dp(model.E, 3)],
            ['Standard deviation', isNaN(s) ? '—' : dp(s, 3), dp(model.SD, 3)],
            ['Minimum', fn.min, '1'],
            ['Q1', fn.q1, ''],
            ['Median', fn.med, ''],
            ['Q3', fn.q3, ''],
            ['Maximum', fn.max, '10'],
            ['IQR', iqr, ''],
            ['Range', fn.max - fn.min, ''],
            ['Outliers (1.5·IQR rule)', `${outliers} (fences ${loF}, ${hiF})`, ''],
            [`Good prizes (≥ ${good})`, `${goodCount} (${pc(goodCount / n)})`, pc(Theory.pGood(model, good))],
          ])}</div>
          <div>
            <h3 style="margin-top:0">Is the difference from theory big?</h3>
            <p class="note">Sample means vary from sample to sample. For n = ${n} plays, the standard deviation of the sample mean is:</p>
            ${math(`\\sigma_{\\bar{x}} = \\frac{\\sigma}{\\sqrt{n}} = \\frac{${dp(model.SD, 3)}}{\\sqrt{${n}}} = ${dp(se, 3)} \\qquad z = \\frac{\\bar{x} - \\mu}{\\sigma_{\\bar{x}}} = \\frac{${dp(m, 3)} - ${dp(model.E, 3)}}{${dp(se, 3)}} = ${dp(z, 2)}`)}
            <p class="note">${Math.abs(z) < 2 ? 'The sample mean is within about 2 standard errors of the theoretical mean, so the data is consistent with the theory.' : 'The sample mean is more than 2 standard errors from the theoretical mean: worth explaining (a small sample, plays from an older version of the game, a mistake in the data?).'}</p>
            <p class="note">Your data: ${raids} bastion${raids === 1 ? '' : 's'} raided (${died} death${died === 1 ? '' : 's'}), ${n - raids - barters} with no bastion.${barters ? ` ${barters} play${barters === 1 ? '' : 's'} bartered in an older version of the game, which the theory does not include.` : ''}</p>
          </div>
        </div>
        <canvas id="data-bars" class="chart-canvas"></canvas>
        <canvas id="data-box" class="chart-canvas"></canvas>
        <div class="controls"><button class="btn" id="bars-png">DOWNLOAD BAR CHART</button><button class="btn" id="box-png">DOWNLOAD BOXPLOT</button></div>`;
    }

    const recent = runs.slice(-200).reverse();
    $('#data').innerHTML = `
      <h2>PART B · YOUR DATA (${n} PLAY${n === 1 ? '' : 'S'})</h2>
      <p>Every run finished on this device is recorded with its outcome at each stage. Download it as a CSV for Google Sheets.</p>
      ${statsHTML}
      <details class="raw" ${n && n <= 40 ? 'open' : ''}>
        <summary>Raw data (${n} plays${n > 200 ? ', newest 200 shown' : ''})</summary>
        <div class="scroll-box">${table(['#', 'Name', 'Difficulty', 'Rods', 'Bastion', 'Died', 'Time', 'Tickets', `Good (≥${good})`],
          recent.map((r, i) => [n - i, esc(r.name || '—'), r.difficulty, r.rods, r.bastionChoice || 'none found', r.died ? 'yes' : 'no', fmtS(r.total), r.tickets, r.tickets >= good ? 'yes' : 'no']))}</div>
      </details>
      <div class="controls">
        <button class="btn" id="export-runs">EXPORT PLAYS (CSV)</button>
        <label class="btn ghost file-btn">IMPORT PLAYS (CSV)<input type="file" id="import-runs" accept=".csv,text/csv" hidden></label>
        <button class="btn" id="export-lb">EXPORT HIGH SCORES (CSV)</button>
        <button class="btn ghost" id="clear-runs">CLEAR PLAYS</button>
        <button class="btn ghost" id="clear-lb">CLEAR HIGH SCORES</button>
      </div>`;

    if (n) {
      const obs = Array.from({ length: K }, (_, i) => tix.filter(t => t === i + 1).length / n);
      const bars = $('#data-bars');
      barChart(bars, [obs, model.pk.slice(1)], {
        labels: Array.from({ length: K }, (_, i) => String(i + 1)),
        colors: [css('--aqua'), css('--gold')],
        legend: [`Observed relative frequency (n = ${n})`, 'Theoretical P(T = k)'],
      });
      drawBoxplot($('#data-box'), tix);
      $('#bars-png').addEventListener('click', () => canvasPNG(bars, 'any-odds-tickets-bar-chart.png'));
      $('#box-png').addEventListener('click', () => canvasPNG($('#data-box'), 'any-odds-tickets-boxplot.png'));
    }
    $('#export-runs').addEventListener('click', () => downloadCSV(`any-odds-plays-${stamp()}.csv`, Store.runs()));
    $('#export-lb').addEventListener('click', () => downloadCSV(`any-odds-high-scores-${stamp()}.csv`, Store.leaderboard()));
    $('#clear-runs').addEventListener('click', () => { if (confirm('Delete every recorded play on this device? Export a CSV first if you need the data.')) { Store.clearRuns(); renderData(); renderTwoWay(); } });
    $('#clear-lb').addEventListener('click', () => { if (confirm('Clear the high score table on this device?')) Store.clearLeaderboard(); });
    $('#import-runs').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      const rows = parseCSV(await file.text());
      const have = new Set(Store.runs().map(r => r.date));
      let added = 0;
      rows.forEach(r => {
        if (!r.date || have.has(r.date) || !r.tickets) return;
        Store.addRun({ ...r, tickets: Number(r.tickets), total: Number(r.total), rods: Number(r.rods), died: r.died === 'true', z: Number(r.z) });
        added++;
      });
      alert(`Imported ${added} new play${added === 1 ? '' : 's'}.`);
      renderData(); renderTwoWay();
    });
  }

  function parseCSV(text) {
    const lines = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); lines.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); lines.push(row); }
    const [head, ...body] = lines.filter(l => l.length > 1);
    return head ? body.map(l => Object.fromEntries(head.map((h, i) => [h, l[i]]))) : [];
  }

  function drawBoxplot(cv, data) {
    const w = 720, h = 150;
    const ctx = setupCanvas(cv, w, h);
    const fn = fiveNum(data), iqr = fn.q3 - fn.q1;
    const loF = fn.q1 - 1.5 * iqr, hiF = fn.q3 + 1.5 * iqr;
    const inside = data.filter(t => t >= loF && t <= hiF);
    const wLo = Math.min(...inside), wHi = Math.max(...inside);
    const pad = { l: 40, r: 30 };
    const x = v => pad.l + (v - 0.5) / 10 * (w - pad.l - pad.r);
    const y = 70, bh = 44;
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = '#e8e8ee';
    ctx.textAlign = 'left';
    ctx.fillText('Tickets per game · boxplot (outliers by the 1.5·IQR rule)', pad.l, 20);
    ctx.fillStyle = '#4b4b58';
    ctx.fillRect(pad.l, 118, w - pad.l - pad.r, 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9d9daa';
    for (let k = 1; k <= 10; k++) { ctx.fillRect(x(k), 118, 1, 6); ctx.fillText(String(k), x(k), 138); }
    ctx.strokeStyle = css('--aqua');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x(wLo), y); ctx.lineTo(x(fn.q1), y);
    ctx.moveTo(x(fn.q3), y); ctx.lineTo(x(wHi), y);
    ctx.moveTo(x(wLo), y - 10); ctx.lineTo(x(wLo), y + 10);
    ctx.moveTo(x(wHi), y - 10); ctx.lineTo(x(wHi), y + 10);
    ctx.stroke();
    ctx.fillStyle = 'rgba(99,230,226,0.18)';
    ctx.fillRect(x(fn.q1), y - bh / 2, Math.max(2, x(fn.q3) - x(fn.q1)), bh);
    ctx.strokeRect(x(fn.q1), y - bh / 2, Math.max(2, x(fn.q3) - x(fn.q1)), bh);
    ctx.strokeStyle = css('--gold');
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x(fn.med), y - bh / 2); ctx.lineTo(x(fn.med), y + bh / 2); ctx.stroke();
    ctx.fillStyle = css('--red');
    data.filter(t => t < loF || t > hiF).forEach(t => ctx.fillRect(x(t) - 3, y - 3, 6, 6));
  }

  // ------------------------------------------------------------ two-way table
  function renderTwoWay() {
    const runs = Store.runs();
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('anyodds.twoway')) || {}; } catch (e) { /* ignore */ }
    const autoG = runs.filter(r => r.tickets >= good).length, autoN = runs.length - autoG;
    const v = {
      myName: saved.myName || 'Any% Odds',
      otherName: saved.otherName || 'Other group',
      myG: saved.useAuto === false ? saved.myG : autoG,
      myN: saved.useAuto === false ? saved.myN : autoN,
      otG: saved.otG ?? 0,
      otN: saved.otN ?? 0,
      useAuto: saved.useAuto !== false,
    };
    $('#twoway').innerHTML = `
      <h2>PART B · "GOOD" PRIZE TWO-WAY TABLE</h2>
      <p>Your counts fill in from the recorded plays (a good prize is ${good}+ tickets). Type in the other group's counts. The charts split by <b>game</b> (the explanatory variable), so each bar shows the distribution of good / not good prizes <b>within</b> one game.</p>
      <div class="twoway-inputs">
        <label>Your game <input id="tw-myName" value="${esc(v.myName)}"></label>
        <label>Good <input id="tw-myG" type="number" min="0" value="${v.myG}"></label>
        <label>Not good <input id="tw-myN" type="number" min="0" value="${v.myN}"></label>
        <label class="check"><input id="tw-auto" type="checkbox" ${v.useAuto ? 'checked' : ''}> from recorded plays</label>
        <label>Other group <input id="tw-otherName" value="${esc(v.otherName)}"></label>
        <label>Good <input id="tw-otG" type="number" min="0" value="${v.otG}"></label>
        <label>Not good <input id="tw-otN" type="number" min="0" value="${v.otN}"></label>
      </div>
      <div id="tw-out"></div>`;
    const ids = ['myName', 'myG', 'myN', 'otherName', 'otG', 'otN'];
    const read = () => {
      const o = Object.fromEntries(ids.map(k => [k, $(`#tw-${k}`).value]));
      ['myG', 'myN', 'otG', 'otN'].forEach(k => { o[k] = Math.max(0, Math.round(Number(o[k]) || 0)); });
      o.useAuto = $('#tw-auto').checked;
      if (o.useAuto) { o.myG = autoG; o.myN = autoN; $('#tw-myG').value = autoG; $('#tw-myN').value = autoN; }
      $('#tw-myG').disabled = $('#tw-myN').disabled = o.useAuto;
      try { localStorage.setItem('anyodds.twoway', JSON.stringify(o)); } catch (e) { /* ignore */ }
      drawTwoWay(o);
    };
    [...ids, 'auto'].forEach(k => $(`#tw-${k}`).addEventListener('input', read));
    read();
  }

  function drawTwoWay(o) {
    const myT = o.myG + o.myN, otT = o.otG + o.otN;
    const colG = o.myG + o.otG, colN = o.myN + o.otN, all = myT + otT;
    const r = (a, b) => (b ? a / b : NaN);
    const f = x => (isNaN(x) ? '—' : pc(x));
    const pMy = r(o.myG, myT), pOt = r(o.otG, otT), pAll = r(colG, all);
    const counts = table(['', esc(o.myName), esc(o.otherName), 'Total'], [
      ['"Good" prize', o.myG, o.otG, colG],
      ['Not a "good" prize', o.myN, o.otN, colN],
      ['<b>Total</b>', myT, otT, all],
    ]);
    const cond = table(['Conditional (column) %', esc(o.myName), esc(o.otherName), 'All plays'], [
      ['"Good" prize', f(pMy), f(pOt), f(pAll)],
      ['Not a "good" prize', f(1 - pMy), f(1 - pOt), f(1 - pAll)],
      ['<b>Total</b>', '100%', '100%', '100%'],
    ]);
    let interp = 'Enter counts for both games to compare them.';
    if (myT && otT) {
      const diff = Math.abs(pMy - pOt) * 100;
      interp = `${pc(pMy)} of ${esc(o.myName)} plays won a good prize, compared with ${pc(pOt)} for ${esc(o.otherName)}: a difference of ${diff.toFixed(1)} percentage points. If winning a good prize were <b>independent</b> of the game played, these two conditional percentages would be about equal (both close to the overall ${pc(pAll)}). ${diff < 5 ? 'They are close, which is consistent with winning a good prize being independent of the game.' : 'They differ, which suggests an association: winning a good prize may <b>not</b> be independent of the game played.'} Keep in mind that with only ${myT} and ${otT} plays, a gap of a few points can happen by chance alone.`;
    }
    $('#tw-out').innerHTML = `
      <div class="mini-grid">${counts}${cond}</div>
      <p class="note">${interp}</p>
      <div class="mini-grid">
        <div><canvas id="seg" class="chart-canvas"></canvas><button class="btn" id="seg-png">DOWNLOAD SEGMENTED BAR CHART</button></div>
        <div><canvas id="mosaic" class="chart-canvas"></canvas><button class="btn" id="mosaic-png">DOWNLOAD MOSAIC PLOT</button></div>
      </div>`;
    const groups = [{ name: o.myName, g: o.myG, n: o.myN }, { name: o.otherName, g: o.otG, n: o.otN }];
    drawStacked($('#seg'), groups, false);
    drawStacked($('#mosaic'), groups, true);
    $('#seg-png').addEventListener('click', () => canvasPNG($('#seg'), 'any-odds-segmented-bar-chart.png'));
    $('#mosaic-png').addEventListener('click', () => canvasPNG($('#mosaic'), 'any-odds-mosaic-plot.png'));
  }

  // Segmented bar chart (equal widths) or mosaic plot (widths ∝ group size)
  function drawStacked(cv, groups, mosaic) {
    const w = 480, h = 340;
    const ctx = setupCanvas(cv, w, h);
    const pad = { l: 48, r: 16, t: 44, b: 40 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const totals = groups.map(g => g.g + g.n);
    const all = totals.reduce((a, b) => a + b, 0);
    const gap = 10;
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = '#e8e8ee';
    ctx.textAlign = 'left';
    ctx.fillText(mosaic ? 'Mosaic plot (bar width ∝ number of plays)' : 'Segmented bar chart', pad.l, 18);
    ctx.fillStyle = css('--gold'); ctx.fillRect(pad.l, 26, 12, 12);
    ctx.fillStyle = '#e8e8ee'; ctx.fillText('"Good" prize', pad.l + 18, 36);
    ctx.fillStyle = '#4b4b58'; ctx.fillRect(pad.l + 140, 26, 12, 12);
    ctx.fillStyle = '#e8e8ee'; ctx.fillText('Not "good"', pad.l + 158, 36);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9d9daa';
    for (let i = 0; i <= 4; i++) {
      const yy = pad.t + ph - ph * i / 4;
      ctx.fillText(`${i * 25}%`, pad.l - 6, yy + 4);
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(pad.l, Math.round(yy), pw, 1); ctx.fillStyle = '#9d9daa';
    }
    let x = pad.l;
    groups.forEach((g, i) => {
      const t = totals[i];
      const bw = mosaic ? (all ? (pw - gap) * t / all : (pw - gap) / 2) : (pw - gap * 3) / 2;
      const bx = mosaic ? x : pad.l + gap + i * (bw + gap);
      const pg = t ? g.g / t : 0;
      const gh = ph * pg;
      ctx.fillStyle = '#4b4b58';
      ctx.fillRect(bx, pad.t, bw, ph - gh);
      ctx.fillStyle = css('--gold');
      ctx.fillRect(bx, pad.t + ph - gh, bw, gh);
      ctx.fillStyle = '#000';
      ctx.fillRect(bx, pad.t + ph - gh - 1, bw, 2);
      ctx.textAlign = 'center';
      if (t && bw > 40) {
        ctx.fillStyle = '#101015';
        if (gh > 18) ctx.fillText(pc(pg, 0), bx + bw / 2, pad.t + ph - gh / 2 + 4);
        ctx.fillStyle = '#e8e8ee';
        if (ph - gh > 18) ctx.fillText(pc(1 - pg, 0), bx + bw / 2, pad.t + (ph - gh) / 2 + 4);
      }
      ctx.fillStyle = '#e8e8ee';
      ctx.fillText(`${g.name} (n=${t})`.slice(0, Math.max(6, Math.floor(bw / 7.5))), bx + bw / 2, h - 16);
      x += bw + gap;
    });
  }

  // ------------------------------------------------------------ boot
  function renderAll() {
    model = Theory.compute();
    renderRounds();
    renderRandomizers();
    renderTree();
    renderPaths();
    renderModel();
    renderGood();
    renderData();
    renderTwoWay();
  }
  const boot = () => renderAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(boot); else boot();
})();
