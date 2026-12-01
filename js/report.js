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

  let strategy = 'raid';
  let model = null;
  let good = 8;
  let treeView = 'all';
  let selLeaf = 0;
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
          <p>Four randomizers in a row: blaze rods (binomial), the bastion (found or not, then survive or die), two travel times (normal) and the dragon's perch time (uniform). Each one adds time.</p>
          <p><b>The finish time decides the tickets</b> (1 to 10). Faster runs win more.</p>
        </div>
      </div>
      <h3>Probability concepts used</h3>
      <div class="chips">
        <span>Discrete uniform</span><span>Binomial</span><span>Conditional probability</span><span>Multiplication rule</span>
        <span>Law of total probability</span><span>Normal distribution</span><span>Sum of independent normals</span>
        <span>z-scores</span><span>Expected value &amp; SD</span><span>Binomial for 1000 plays</span>
      </div>
      <h3>Is any of it skill?</h3>
      <p>No. Clicking blazes, the map and the wheel is just for fun: every outcome is decided by the randomizers below, whatever the player does. The only decision is <b>raid or barter</b> at the bastion. Bartering costs exactly the raid's expected death penalty, so the average time is the same either way; only the spread changes. Use the switch at the top to see the numbers for either strategy.</p>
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
    const bastRows = strategy === 'barter'
      ? [
        ['Bastion found → barter', ...D.map((_, d) => cell(b.findChance, `+${fmtS(b.baseTime + b.deathChance[d] * b.deathPenalty[d])}`))],
        ['No bastion → endermen', ...D.map(() => cell(dp(1 - b.findChance, 2), `+${fmtM(b.baseTime + b.noBastionPenalty)}`))],
      ]
      : [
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

    const o = C.overworld, s = C.stronghold;
    const sig = Math.sqrt(o.sd ** 2 + s.sd ** 2);
    const travel = `
      <p class="note">Overworld time O and stronghold time S (in minutes) are independent normals, so their means add and their variances add:</p>
      ${math(`\\begin{aligned}
        O &\\sim N(\\mu = ${o.mean},\\ \\sigma = ${o.sd}) \\\\
        S &\\sim N(\\mu = ${s.mean},\\ \\sigma = ${s.sd}) \\\\
        O + S &\\sim N\\!\\left(${o.mean} + ${s.mean},\\ \\sqrt{${o.sd}^2 + ${s.sd}^2}\\right) = N(${o.mean + s.mean},\\ ${dp(sig)})
      \\end{aligned}`)}`;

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
      <div class="mini-card wide"><h3>Blaze rods <small>${tex('R \\sim \\text{Binomial}(n,\\ 0.5)')} · n depends on Round 1</small></h3>
        ${math('P(R = k) = \\binom{n}{k}(0.5)^k(0.5)^{n-k} = \\frac{\\binom{n}{k}}{2^n} \\qquad P(R \\ge 2) = 1 - P(R=0) - P(R=1) = 1 - \\frac{1 + n}{2^n}')}
        <div class="scroll-x">${rods}</div></div>
      <div class="mini-card wide"><h3>Bastion <small>${strategy === 'barter' ? 'barter strategy' : 'raid strategy · conditional probability'}</small></h3>
        <p class="note">${strategy === 'barter'
          ? `A bastion is found with P = ${b.findChance}. Bartering costs the raid's expected death penalty: P(die) × penalty.`
          : `A bastion is found with P = ${b.findChance}. Given one is found, the chance of dying depends on Round 1, so the multiplication rule gives each outcome's probability:`}</p>
        ${strategy === 'barter' ? math(`P(\\text{barter}) = ${b.findChance}, \\qquad \\text{cost} = P(\\text{die} \\mid \\text{found}) \\times \\text{penalty}`) : math('P(\\text{found} \\cap \\text{die}) = P(\\text{found}) \\cdot P(\\text{die} \\mid \\text{found})')}
        <p class="note">Each cell shows the probability, with the time it adds underneath.</p>
        <div class="scroll-x">${bast}</div></div>
      <div class="mini-grid">
        <div class="mini-card"><h3>Travel times <small>normal</small></h3>${travel}</div>
        <div class="mini-card"><h3>Tickets from finish time</h3>
          <p class="note">Finish times t are compared with N(${ref.mean}, ${ref.sd}), fit from simulated runs. The fastest 10% earn 10 tickets, the slowest 10% earn 1.</p>
          ${math(`z = \\frac{t - ${ref.mean}}{${ref.sd}} \\qquad \\text{tickets} = 10 - \\left\\lfloor 10\\,\\Phi(z) \\right\\rfloor`)}
          ${tix}</div>
      </div>`;
  }

  // ------------------------------------------------------------ tree
  function treeSVG(view) {
    const ds = view === 'all' ? [0, 1, 2, 3] : [Number(view)];
    const col = [0, 132, 264, 396, 528, 660];
    const BW = 92, BH = 18, ROW = 21, PAD = 16;
    const nodes = [], edges = [];
    let row = 0;
    const leafText = [];
    const DC = [css('--peaceful'), css('--easy'), css('--normal'), css('--hard')];

    function add(level, label, color = '#e8e8ee') {
      const n = { level, label, color, children: [], y: 0 };
      nodes.push(n);
      return n;
    }
    const root = add(0, 'Seed mod 4');
    ds.forEach(d => {
      const info = model.byDiff[d];
      const dn = add(1, D[d], DC[d]);
      edges.push({ from: root, to: dn, p: '1/4' });
      info.fortress.forEach(fo => {
        const fn = add(2, fo.label);
        edges.push({ from: dn, to: fn, p: dp(fo.p) });
        const branches = strategy === 'barter'
          ? [{ mid: 'Bastion', midP: C.bastion.findChance, kids: [{ key: 'barter', label: 'Barter', p: '1' }] },
            { mid: 'No bastion', midP: 1 - C.bastion.findChance, kids: [{ key: 'ender', label: 'Endermen', p: '1' }] }]
          : [{ mid: 'Bastion', midP: C.bastion.findChance, kids: [
              { key: 'survive', label: 'Survive', p: dp(1 - C.bastion.deathChance[d], 2) },
              { key: 'die', label: 'Die', p: dp(C.bastion.deathChance[d], 2) }] },
            { mid: 'No bastion', midP: 1 - C.bastion.findChance, kids: [{ key: 'ender', label: 'Endermen', p: '1' }] }];
        branches.forEach(br => {
          const bn = add(3, br.mid);
          edges.push({ from: fn, to: bn, p: dp(br.midP, 2) });
          br.kids.forEach(k => {
            const kn = add(4, k.label, k.key === 'die' ? css('--red') : '#e8e8ee');
            edges.push({ from: bn, to: kn, p: k.p });
            info.dragons.forEach(t => {
              const leaf = model.leaves.find(l => l.d === d && l.fortress.key === fo.key && l.bastion.key === k.key && Math.abs(l.dragon - t) < 1e-9);
              const ln = add(5, fmtM(t));
              ln.y = PAD + row * ROW + BH / 2;
              ln.leaf = leaf;
              row++;
              edges.push({ from: kn, to: ln, p: `1/${info.dragons.length}` });
              leafText.push(ln);
            });
          });
        });
      });
    });
    // parent y = middle of children
    for (let lv = 4; lv >= 0; lv--) {
      nodes.filter(n => n.level === lv).forEach(n => {
        const kids = edges.filter(e => e.from === n).map(e => e.to);
        n.y = (Math.min(...kids.map(k => k.y)) + Math.max(...kids.map(k => k.y))) / 2;
      });
    }
    const W = col[5] + BW + 300, H = PAD * 2 + row * ROW + 20;
    let out = `<rect width="${W}" height="${H}" fill="#101015"/>`;
    out += `<g font-family="ui-monospace, Menlo, Consolas, monospace" font-size="11">`;
    edges.forEach(e => {
      const x0 = col[e.from.level] + BW, x1 = col[e.to.level], mx = x0 + 14;
      out += `<path d="M${x0} ${e.from.y} H${mx} V${e.to.y} H${x1}" fill="none" stroke="#4b4b58" stroke-width="1.5"/>`;
      out += `<text x="${x1 - 4}" y="${e.to.y - 4}" text-anchor="end" fill="#ffd84a">${e.p}</text>`;
    });
    nodes.forEach(n => {
      out += `<rect x="${col[n.level]}" y="${n.y - BH / 2}" width="${BW}" height="${BH}" fill="#1b1b22" stroke="${n.level === 1 ? n.color : '#3a3a46'}" stroke-width="1.5"/>`;
      out += `<text x="${col[n.level] + 6}" y="${n.y + 4}" fill="${n.color}">${esc(n.label)}</text>`;
    });
    out += `<text x="${col[5] + BW + 12}" y="${PAD - 4}" fill="#9d9daa">P(path)       E[tickets]</text>`;
    leafText.forEach(n => {
      out += `<text x="${col[5] + BW + 12}" y="${n.y + 4}" fill="#e8e8ee">${n.leaf.p.toFixed(6)}    <tspan fill="#6fdc5a">${n.leaf.eTix.toFixed(2)}</tspan></text>`;
    });
    out += '</g>';
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${out}</svg>`, W, H, leaves: row };
  }

  function renderTree() {
    const t = treeSVG(treeView);
    const tabs = [['all', 'ALL'], ...D.map((d, i) => [String(i), d.toUpperCase()])];
    $('#tree').innerHTML = `
      <h2>FULL TREE DIAGRAM</h2>
      <p>Every possible game, from the seed to the dragon. The number on each branch is the probability of that branch <b>given everything to its left</b>. Multiply along a path to get the probability of that whole path (it's on the right, with the expected tickets for that path). ${strategy === 'barter' ? 'Barter strategy' : 'Raid strategy'}: <b>${t.leaves}</b> paths in this view, <b>${model.leaves.length}</b> in total.</p>
      <div class="controls">
        <div class="tabs" id="tree-tabs">${tabs.map(([k, l]) => `<button type="button" class="tab ${treeView === k ? 'active' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
        <button class="btn" id="tree-svg">DOWNLOAD SVG</button>
        <button class="btn" id="tree-png">DOWNLOAD PNG</button>
      </div>
      <div class="tree-wrap">${t.svg}</div>`;
    $('#tree-tabs').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { treeView = b.dataset.k; renderTree(); }));
    const name = `any-odds-tree-${strategy}-${treeView === 'all' ? 'all' : D[treeView].toLowerCase()}`;
    $('#tree-svg').addEventListener('click', () => download(`${name}.svg`, new Blob([t.svg], { type: 'image/svg+xml' })));
    $('#tree-png').addEventListener('click', () => {
      const im = new Image();
      im.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = t.W * 2; cv.height = t.H * 2;
        const ctx = cv.getContext('2d');
        ctx.scale(2, 2);
        ctx.drawImage(im, 0, 0);
        canvasPNG(cv, `${name}.png`);
      };
      im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(t.svg)}`;
    });
  }

  // ------------------------------------------------------------ every path
  function pathLabel(l) {
    return `${l.difficulty} → ${l.fortress.label} → ${l.bastion.label} → perch ${fmtM(l.dragon)}`;
  }
  function pathCalc(l) {
    const parts = ['\\frac14', dp(l.fortress.p)];
    if (l.bastion.key === 'survive' || l.bastion.key === 'die') parts.push(String(C.bastion.findChance), dp(l.bastion.cond, 2));
    else parts.push(dp(l.bastion.p, 2));
    parts.push(`\\frac{1}{${Math.round(1 / l.pDragon)}}`);
    return parts.join(' \\times ');
  }

  function renderPaths() {
    const leaves = model.leaves;
    if (selLeaf >= leaves.length) selLeaf = 0;
    const rows = leaves.map((l, i) => `
      <tr data-i="${i}" class="${i === selLeaf ? 'sel' : ''}">
        <td>${i + 1}</td><td class="${DKEY[l.d]}">${l.difficulty}</td><td>${l.fortress.label}</td><td>${l.bastion.label}</td><td>${fmtM(l.dragon)}</td>
        <td>${tex(pathCalc(l))}</td><td><b>${l.p.toFixed(6)}</b></td><td>${fmtS(l.c)}</td><td>${fmtS(l.eTime)}</td>
        <td>${dp(l.pk.slice(good).reduce((a, v) => a + v, 0))}</td><td>${l.eTix.toFixed(3)}</td>
      </tr>`).join('');
    $('#paths').innerHTML = `
      <h2>EVERY OUTCOME (${leaves.length} PATHS)</h2>
      <p>Each row is one path through the tree. P(path) uses the multiplication rule. <b>c</b> is the time the randomizers add on that path; the two travel times add ${tex(`N(${model.mu},\\ ${dp(model.sigma)})`)} on top, so the finish time on a path is ${tex(`T \\sim N(c + ${model.mu},\\ ${dp(model.sigma)})`)}. Click a row to see the full working below.</p>
      <div class="controls"><button class="btn" id="paths-csv">DOWNLOAD TABLE (CSV)</button><span class="dim">Sum of all P(path) = ${model.totalP.toFixed(10)}</span></div>
      <div class="scroll-box">
        <table class="table" id="paths-table">
          <tr><th>#</th><th>Difficulty</th><th>Fortress</th><th>Bastion</th><th>Dragon</th><th>P(path) =</th><th>P(path)</th><th>c</th><th>E[time]</th><th>P(≥${good} tix)</th><th>E[tickets]</th></tr>
          ${rows}
        </table>
      </div>
      <div id="worked"></div>`;
    $('#paths-table').querySelectorAll('tr[data-i]').forEach(tr => tr.addEventListener('click', () => {
      selLeaf = Number(tr.dataset.i);
      $('#paths-table').querySelectorAll('tr.sel').forEach(x => x.classList.remove('sel'));
      tr.classList.add('sel');
      renderWorked();
    }));
    $('#paths-csv').addEventListener('click', () => downloadCSV(`any-odds-paths-${strategy}.csv`, leaves.map((l, i) => ({
      path: i + 1, difficulty: l.difficulty, fortress: l.fortress.label, bastion: l.bastion.label, dragon_min: l.dragon,
      p_path: l.p, fixed_time_min: +l.c.toFixed(4), expected_time_min: +l.eTime.toFixed(4),
      ...Object.fromEntries(Array.from({ length: K }, (_, j) => [`p_${j + 1}_tickets`, +l.pk[j + 1].toFixed(6)])),
      expected_tickets: +l.eTix.toFixed(4),
    }))));
    renderWorked();
  }

  function renderWorked() {
    const l = model.leaves[selLeaf];
    const d = l.d, f = C.fortress, b = C.bastion;
    const pieces = [`fortress ${fmtM(f.baseTime)}`];
    if (l.fortress.key === 'fail') pieces.push(`rod penalty ${fmtM(f.failPenalty[d])}`);
    if (l.bastion.key === 'die') pieces.push(`bastion ${fmtM(b.baseTime)}`, `death ${fmtM(b.deathPenalty[d])}`);
    else if (l.bastion.key === 'ender') pieces.push(`bastion ${fmtM(b.baseTime)}`, `endermen ${fmtM(b.noBastionPenalty)}`);
    else if (l.bastion.key === 'barter') pieces.push(`bastion ${fmtM(b.baseTime)}`, `barter ${fmtS(b.deathChance[d] * b.deathPenalty[d])}`);
    else pieces.push(`bastion ${fmtM(b.baseTime)}`);
    pieces.push(`dragon ${fmtM(l.dragon)}`);
    const mu = l.c + model.mu, sg = model.sigma;
    const zt = v => (v === -Infinity ? '-\\infty' : v === Infinity ? '\\infty' : dp(v, 2));
    const rows = model.intervals.map(({ k, lo, hi }) => {
      const zl = zt(lo === -Infinity ? lo : (lo - mu) / sg), zh = zt(hi === Infinity ? hi : (hi - mu) / sg);
      const range = lo === -Infinity ? `T < ${ttS(hi)}` : hi === Infinity ? `T \\ge ${ttS(lo)}` : `${ttS(lo)} \\le T < ${ttS(hi)}`;
      return [k, tex(range), tex(`P(${zl} < Z < ${zh})`), dp(l.pk[k], 5), dp(k * l.pk[k], 4)];
    }).reverse();
    const bastFactor = l.bastion.key === 'survive' || l.bastion.key === 'die'
      ? `P(\\text{bastion}) \\cdot P(\\text{${l.bastion.key}} \\mid \\text{bastion, ${l.difficulty}})`
      : `P(\\text{${l.bastion.label}})`;
    const terms = pieces.map(pc2 => { const [name, val] = pc2.split(' ').length > 2 ? [pc2.split(' ').slice(0, -1).join(' '), pc2.split(' ').at(-1)] : pc2.split(' '); return `\\underbrace{${val.replace(':', '{:}')}}_{\\text{${name}}}`; });
    $('#worked').innerHTML = `
      <h3>Worked example · path ${selLeaf + 1}</h3>
      <p class="note">Path: <b>${pathLabel(l)}</b></p>
      ${math(`\\begin{aligned}
        P(\\text{path}) &= P(\\text{${l.difficulty}}) \\cdot P(\\text{${l.fortress.key === 'pass' ? '$\\ge$2 rods' : '$<$2 rods'}} \\mid \\text{${l.difficulty}}) \\cdot ${bastFactor} \\cdot P(\\text{perch } ${tt(l.dragon)} \\mid \\text{${l.difficulty}}) \\\\
        &= ${pathCalc(l)} \\\\
        &= ${l.p.toFixed(6)}
      \\end{aligned}`)}
      ${math(`c = ${terms.join(' + ')} = ${ttS(l.c)}`)}
      ${math(`T = c + (O + S) \\sim N(${dp(l.c, 3)} + ${model.mu},\\ ${dp(sg)}) = N(${dp(mu, 3)},\\ ${dp(sg)})`)}
      ${math(`P(k \\mid \\text{path}) = P(a \\le T < b) = P\\!\\left(\\frac{a - ${dp(mu, 3)}}{${dp(sg)}} < Z < \\frac{b - ${dp(mu, 3)}}{${dp(sg)}}\\right)`)}
      <div class="scroll-x">${table(['Tickets k', 'Finish time', 'Standardized', tex('P(k \\mid \\text{path})'), tex('k \\cdot P')], rows)}</div>
      ${math(`E[\\text{tickets} \\mid \\text{path}] = \\sum_{k=1}^{10} k \\cdot P(k \\mid \\text{path}) = ${l.eTix.toFixed(4)}`)}`;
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
    const rows = [];
    let sumP = 0, sumKP = 0, sumV = 0;
    for (let k = 1; k <= K; k++) {
      sumP += pk[k]; sumKP += k * pk[k]; sumV += (k - E) ** 2 * pk[k];
      rows.push([`<b>${k}</b>`, dp(pk[k]), dp(pk.slice(1, k + 1).reduce((a, v) => a + v, 0)), dp(k * pk[k]), dp((k - E) ** 2 * pk[k])]);
    }
    rows.push(['<b>Total</b>', `<b>${dp(sumP)}</b>`, '', `<b>E = ${dp(sumKP)}</b>`, `<b>Var = ${dp(sumV)}</b>`]);

    const condRows = [];
    for (let k = K; k >= 1; k--) condRows.push([k, ...model.byDiff.map(bd => dp(bd.pk[k]))]);
    condRows.push(['<b>E[tickets]</b>', ...model.byDiff.map(bd => `<b>${dp(bd.E, 3)}</b>`)]);
    condRows.push(['<b>SD</b>', ...model.byDiff.map(bd => `<b>${dp(bd.SD, 3)}</b>`)]);
    condRows.push(['E[finish time]', ...model.byDiff.map(bd => fmtS(bd.eTime))]);

    $('#model').innerHTML = `
      <h2>PROBABILITY MODEL · TICKETS WON IN ONE GAME</h2>
      <p>Law of total probability: add up the chance of k tickets over every path, weighted by the chance of that path.</p>
      ${math(`P(T = k) = \\sum_{\\text{all ${model.leaves.length} paths}} P(\\text{path}) \\cdot P(k \\mid \\text{path})`)}
      <div class="mini-grid">
        <div>${table(['Tickets k', tex('P(T = k)'), tex('P(T \\le k)'), tex('k \\cdot P'), tex('(k - \\mu)^2 \\cdot P')], rows)}</div>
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
    $('#model-png').addEventListener('click', () => canvasPNG(cv, `any-odds-model-${strategy}.png`));
    $('#model-csv').addEventListener('click', () => downloadCSV(`any-odds-model-${strategy}.csv`,
      Array.from({ length: K }, (_, i) => ({ tickets: i + 1, probability: +pk[i + 1].toFixed(6), ...Object.fromEntries(model.byDiff.map(bd => [`p_given_${D[bd.d].toLowerCase()}`, +bd.pk[i + 1].toFixed(6)])) }))));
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
      renderPaths(); renderGood(); renderData(); renderTwoWay();
    });
  }

  // ============================================================ PART B
  function renderData() {
    const runs = Store.runs();
    const tix = runs.map(r => r.tickets);
    const n = tix.length;
    const raids = runs.filter(r => r.bastionChoice === 'raid').length;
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
            <p class="note">${Math.abs(z) < 2 ? 'The sample mean is within about 2 standard errors of the theoretical mean, so the data is consistent with the theory.' : 'The sample mean is more than 2 standard errors from the theoretical mean: worth explaining (small sample, a mix of raid and barter, a mistake in the data?).'}</p>
            <p class="note">Your data: ${raids} raid${raids === 1 ? '' : 's'}, ${barters} barter${barters === 1 ? '' : 's'}, ${n - raids - barters} with no bastion. The theory column assumes always ${strategy}.</p>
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
    model = Theory.compute({ strategy });
    renderRounds();
    renderRandomizers();
    renderTree();
    renderPaths();
    renderModel();
    renderGood();
    renderData();
    renderTwoWay();
  }
  $('#strategy').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
    strategy = b.dataset.s;
    $('#strategy').querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    selLeaf = 0;
    renderAll();
  }));
  const boot = () => renderAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(boot); else boot();
})();
