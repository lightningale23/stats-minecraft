/*
 * Any% Odds — game flow and presentation.
 * The probability model lives in sim.js; this file only stages it.
 */
(function () {
  'use strict';

  const { Sim, Store, Sprites, Sound, Charts } = globalThis;
  const C = Sim.CONFIG;
  const D = Sim.DIFFICULTIES;
  const DKEY = ['peaceful', 'easy', 'normal', 'hard'];
  const SPLITS = [
    { key: 'overworld', name: 'Overworld', icon: 'grass' },
    { key: 'fortress', name: 'Fortress', icon: 'rod' },
    { key: 'bastion', name: 'Bastion', icon: 'ingot' },
    { key: 'stronghold', name: 'Stronghold', icon: 'eye' },
    { key: 'dragon', name: 'Dragon', icon: 'egg' },
  ];
  const SPLASHES = [
    'Now with 64-bit seeds!', 'σ = 2.37!', 'Binomially distributed!', 'Also try Peaceful!',
    'Normal approximation!', 'mod 4!', 'Regression to the mean!', 'One-cycle or bust!',
    'p < 0.05!', 'Independent trials!', 'Fan-made!', 'Z-scores included!',
  ];

  Sprites.installCSS();
  Sprites.mountLogos();

  // ---------------------------------------------------------------- utilities
  const $ = sel => document.querySelector(sel);
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TOUCH = matchMedia('(hover: none)').matches;
  const orKey = k => (TOUCH ? '' : ` (or ${k})`);
  const reveal = el => { if (el) el.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'nearest' }); };
  const sleep = ms => new Promise(r => setTimeout(r, RM ? ms * 0.3 : ms));
  const fmt = Sim.formatTime;
  const fmtS = m => fmt(m).slice(0, -2);                     // 12:34.5
  const fmtM = m => fmt(m).slice(0, -4);                     // 12:34
  const pct = (p, dp = 1) => `${(p * 100).toFixed(dp)}%`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const img = Sprites.img;
  function fmtDelta(min) {
    const sign = min < 0 ? '−' : '+';
    const s = Math.abs(min) * 60;
    if (s < 60) return `${sign}${s.toFixed(1)}`;
    return `${sign}${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  }
  const TICKET_COLORS = ['#ff5a4e', '#ff7a45', '#ff9a3c', '#ffb938', '#ffd84a', '#d6e04a', '#a8e04e', '#7fdc57', '#5fd86a', '#3fd48a'];
  const ticketColor = k => TICKET_COLORS[k - 1];
  const CHART = Sim.ticketChart();
  const ticketAt = t => Sim.ticketsFor(t).tickets;

  // Pre-simulate each difficulty so we can say how lucky a run was.
  const PRE = [0, 1, 2, 3].map(d => {
    const a = [];
    for (let i = 0; i < 6000; i++) a.push(Sim.runForDifficulty(d).total);
    return a.sort((x, y) => x - y);
  });
  const shareBelow = (sorted, v) => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
    return lo / sorted.length;
  };

  // ---------------------------------------------------------------- elements
  const sceneEl = $('#scene');
  const content = $('#scene-content');
  const hudTime = $('#hud-time');
  const hudDiff = $('#hud-diff');
  const soundBtn = $('#sound');

  // ---------------------------------------------------------------- state
  let run = null;
  let shown = 0;
  let boardFilter = 'all';

  // ---------------------------------------------------------------- input
  // `keyCtl` is whatever SPACE / ENTER does right now. A visible button can own
  // it (press), or an in-scene interaction can (down/up for holds, press for taps).
  let keyCtl = null;
  const setKey = ctl => { keyCtl = ctl; };
  function clearActions() {
    keyCtl = null;
    const a = $('#actions');
    if (a) a.innerHTML = '';
  }
  function setPrimary(label, handler, { variant = 'primary', big = false, hint = 'SPACE' } = {}) {
    const a = $('#actions');
    a.innerHTML = '';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${variant}${big ? ' big' : ''}`;
    b.innerHTML = `<span>${label}</span>${hint ? `<kbd>${hint}</kbd>` : ''}`;
    b.addEventListener('click', () => { if (!b.disabled) { Sound.click(); handler(); } });
    a.appendChild(b);
    keyCtl = { press: handler, btn: b, click: true };
    b.focus({ preventScroll: true });
    reveal(b);
    return b;
  }
  function action(label, opts) {
    return new Promise(resolve => {
      setPrimary(label, () => { clearActions(); objective(null); resolve(); }, opts);
    });
  }
  document.addEventListener('keydown', e => {
    Sound.unlock();
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (!(e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') || !keyCtl) return;
    if (keyCtl.btn && keyCtl.btn.disabled) return;
    e.preventDefault();
    if (e.repeat) return;
    if (keyCtl.down) keyCtl.down();
    else if (keyCtl.press) { if (keyCtl.click) Sound.click(); keyCtl.press(); }
  });
  document.addEventListener('keyup', e => {
    if (!(e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') || !keyCtl || !keyCtl.up) return;
    e.preventDefault();
    keyCtl.up();
  });
  document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });

  // The objective bar tells the player exactly what to do next.
  function objective(text, icon = null) {
    const el = $('#objective');
    if (!el) return;
    if (!text) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `${icon ? img(icon) : ''}<span class="obj-label">NEXT</span><span class="obj-text">${text}</span>`;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  function renderSoundBtn() {
    soundBtn.setAttribute('aria-pressed', String(Sound.muted));
    soundBtn.textContent = Sound.muted ? 'SOUND OFF' : 'SOUND ON';
  }
  soundBtn.addEventListener('click', () => { Sound.toggle(); renderSoundBtn(); });
  renderSoundBtn();

  // ---------------------------------------------------------------- particles
  const Particles = (() => {
    const cv = $('#particles');
    const ctx = cv.getContext('2d');
    const THEMES = {
      title: { colors: ['#ffffff', '#b9c6ff'], n: 22, vx: 0.02, vy: -0.03, size: [1, 2], twinkle: true },
      overworld: { colors: ['#e8ff8a', '#b6f07a'], n: 16, vx: 0.05, vy: -0.05, size: [2, 3], twinkle: true },
      nether: { colors: ['#ff8a3d', '#ffb347', '#ff5c2e'], n: 42, vx: 0.08, vy: -0.4, size: [2, 4] },
      bastion: { colors: ['#ffd84a', '#f2b134'], n: 16, vx: 0.02, vy: -0.08, size: [2, 3], twinkle: true },
      stronghold: { colors: ['#9aa39a', '#c9d0c9'], n: 24, vx: 0.03, vy: 0.06, size: [1, 2] },
      end: { colors: ['#c79bff', '#8f5ae0', '#ecdfff'], n: 44, vx: 0.02, vy: -0.22, size: [2, 3] },
      results: { colors: ['#ffd84a', '#fff3b0'], n: 30, vx: 0.04, vy: -0.18, size: [2, 3], twinkle: true },
    };
    let parts = [], cfg = null, W = 0, H = 0, dpr = 1, raf = 0;
    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    function spawn(randomY) {
      const s = cfg.size[0] + Math.floor(Math.random() * (cfg.size[1] - cfg.size[0] + 1));
      return {
        x: Math.random() * W,
        y: randomY ? Math.random() * H : (cfg.vy < 0 ? H + 10 : -10),
        s, c: cfg.colors[Math.floor(Math.random() * cfg.colors.length)],
        vx: (Math.random() - 0.5) * 0.3 + cfg.vx, vy: cfg.vy * (0.5 + Math.random()),
        ph: Math.random() * Math.PI * 2,
      };
    }
    function frame(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy;
        if (p.y < -12 || p.y > H + 12 || p.x < -12 || p.x > W + 12) Object.assign(p, spawn(false));
        const a = cfg.twinkle ? 0.35 + 0.65 * Math.abs(Math.sin(t / 900 + p.ph)) : 0.85;
        ctx.globalAlpha = a;
        ctx.fillStyle = p.c;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
      }
      raf = requestAnimationFrame(frame);
    }
    function set(theme) {
      cancelAnimationFrame(raf);
      cfg = THEMES[theme];
      resize();
      if (!cfg || RM) { ctx.clearRect(0, 0, cv.width, cv.height); return; }
      parts = Array.from({ length: cfg.n }, () => spawn(true));
      raf = requestAnimationFrame(frame);
    }
    window.addEventListener('resize', () => { if (cfg) resize(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else if (cfg && !RM) raf = requestAnimationFrame(frame);
    });
    return { set };
  })();

  // ---------------------------------------------------------------- scene
  function pips(n) {
    return `<span class="pips">${SPLITS.map((_, i) => `<i class="${i < n - 1 ? 'done' : i === n - 1 ? 'now' : ''}"></i>`).join('')}</span>`;
  }
  function scene({ theme, stage, kicker, title, lede, body }) {
    sceneEl.dataset.theme = theme;
    Particles.set(theme);
    const k = stage ? `<div class="kicker">STAGE ${stage} OF 5 ${pips(stage)}</div>` : kicker ? `<div class="kicker">${kicker}</div>` : '';
    content.innerHTML = `
      ${title !== undefined ? `<header class="scene-head">${k}<h1 class="scene-title">${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ''}</header>` : ''}
      <div class="objective" id="objective" hidden></div>
      <div class="scene-body">${body || ''}</div>
      <footer class="scene-actions" id="actions"></footer>`;
    content.classList.remove('enter');
    void content.offsetWidth;
    content.classList.add('enter');
    keyCtl = null;
    if (sceneEl.getBoundingClientRect().top < 0) sceneEl.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
  }

  // ---------------------------------------------------------------- HUD + sidebar
  function setDifficulty(d) {
    if (d === null) { hudDiff.innerHTML = ''; hudDiff.className = 'hud-diff'; return; }
    hudDiff.innerHTML = `${img(`sword-${d}`)}<span class="c-${DKEY[d]}">${D[d].toUpperCase()}</span>`;
    hudDiff.className = 'hud-diff reveal';
  }

  function animateTimer(to, ms = 700) {
    const from = shown;
    return new Promise(resolve => {
      const start = performance.now();
      let lastTick = 0;
      const step = now => {
        const t = Math.min(1, (now - start) / (RM ? 1 : ms));
        shown = from + (to - from) * (1 - (1 - t) ** 3);
        hudTime.textContent = fmt(shown);
        if (now - lastTick > 70 && t < 1) { Sound.roll(); lastTick = now; }
        if (t < 1) requestAnimationFrame(step);
        else { shown = to; hudTime.textContent = fmt(to); resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  const par = () => (run && run.difficulty !== null ? Sim.expectedSplits(run.difficulty) : null);

  async function split(key, minutes) {
    run.splits[key] = (run.splits[key] || 0) + minutes;
    run.total += minutes;
    await animateTimer(run.total);
    renderSide();
  }

  function renderSide() {
    const p = par();
    const done = SPLITS.filter(s => run && run.done.includes(s.key)).length;
    let cumActual = 0, cumPar = 0;
    const rows = SPLITS.map((s, i) => {
      const isDone = run && run.done.includes(s.key);
      const isNow = run && !isDone && i === done && run.active;
      if (p) cumPar += p[s.key];
      let d = '', t = '';
      if (isDone) {
        cumActual += run.splits[s.key];
        const delta = cumActual - cumPar;
        d = `<span class="d ${delta <= 0 ? 'ahead' : 'behind'}">${fmtDelta(delta)}</span>`;
        t = `<span class="t">${fmtS(cumActual)}</span>`;
      } else {
        d = '<span class="d"></span>';
        t = `<span class="t">${p ? fmtS(cumPar) : '—'}</span>`;
      }
      return `<li class="${isDone ? 'done' : ''} ${isNow ? 'now' : ''}">${img(s.icon)}<span>${s.name}</span>${d}${t}</li>`;
    });
    const total = run ? run.total : 0;
    rows.push(`<li class="total"><span></span><span>TOTAL</span><span></span><span class="t">${fmtS(total)}</span></li>`);
    $('#splits').innerHTML = rows.join('');
    $('#par-total').textContent = p ? `PAR ${fmtS(Object.values(p).reduce((a, b) => a + b, 0))}` : 'PAR —';

    // Forecast: elapsed + expected remaining
    let forecast, note;
    if (p) {
      const remaining = SPLITS.filter(s => !run.done.includes(s.key)).reduce((a, s) => a + p[s.key], 0);
      forecast = run.total + remaining;
      note = done === 5 ? 'Final.' : `Elapsed ${fmtS(run.total)} + expected remaining ${fmtS(remaining)}.`;
    } else {
      forecast = C.reference.mean;
      note = 'Difficulty unknown: using the overall mean.';
    }
    const projTix = ticketAt(forecast);
    $('#forecast').innerHTML = `
      <div class="row"><span>Finish</span><b>${fmtS(forecast)}</b></div>
      <div class="row"><span>Payout</span><b class="tix">${projTix} tickets</b></div>
      <div class="note">${note}</div>`;

    const won = run && run.finished ? run.tickets : null;
    $('#payout').innerHTML = CHART.map((r, i) => {
      const lo = i === 0 ? null : CHART[i - 1].under;
      const range = r.under === Infinity ? `≥ ${fmtM(lo)}` : `< ${fmtM(r.under)}`;
      const cls = won !== null ? (r.tickets === won ? 'won' : '') : (r.tickets === projTix ? 'proj' : '');
      return `<li class="${cls}" style="--c:${ticketColor(r.tickets)};--w:${r.tickets / 10}"><span class="n">${r.tickets}</span><span class="bar"></span><span>${range}</span></li>`;
    }).join('');

    // Timer colour vs par
    hudTime.classList.remove('ahead', 'behind', 'final');
    if (run && run.finished) hudTime.classList.add('final');
    else if (p && done > 0) {
      const parSoFar = SPLITS.filter(s => run.done.includes(s.key)).reduce((a, s) => a + p[s.key], 0);
      hudTime.classList.add(run.total <= parSoFar ? 'ahead' : 'behind');
    }
  }

  function finishSplit(key) {
    run.done.push(key);
    renderSide();
  }

  // ================================================================= TITLE
  async function title() {
    document.body.classList.add('is-title');
    run = null; shown = 0;
    hudTime.textContent = fmt(0);
    hudTime.className = 'hud-timer';
    setDifficulty(null);

    const splash = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];
    scene({
      theme: 'title',
      body: `
        <div class="title-grid">
          <div>
            <div class="logo-wrap">
              <h1 class="logo"><canvas data-logo="stack" data-block="16" aria-hidden="true"></canvas><span class="visually-hidden">Any% Odds</span></h1>
              <span class="splash">${splash}</span>
            </div>
            <p class="tagline">A Minecraft speedrun where every split is a roll of the dice.</p>
            <ol class="route">
              <li>${img('grass')}<b>SEED</b><span>Hold to roll a seed. mod 4 sets the difficulty</span></li>
              <li>${img('rod')}<b>FORTRESS</b><span>Click the blazes. Each rod is a coin flip</span></li>
              <li>${img('ingot')}<b>BASTION</b><span>Raid or barter: same mean, different risk</span></li>
              <li>${img('eye')}<b>STRONGHOLD</b><span>Triangulate the portal on the map</span></li>
              <li>${img('egg')}<b>THE END</b><span>Stop the perch wheel and hope</span></li>
            </ol>
            <div class="title-cta" id="actions"></div>
          </div>
          <div class="title-side">
            <section class="board-panel card" aria-label="High scores">
              <div class="card-head"><span>HIGH SCORES</span><b class="mono" id="board-count"></b></div>
              <div class="tabs" id="tabs"></div>
              <ol class="board" id="board"></ol>
            </section>
            <figure class="card title-hist">
              <div class="card-head"><span>THE ODDS</span><b class="mono">μ ${fmtS(C.reference.mean)} · σ ${fmtS(C.reference.sd)}</b></div>
              <canvas id="hist" aria-label="Histogram of simulated finish times"></canvas>
              <figcaption>Each block is about 1% of 24,000 simulated runs. The numbers on top are tickets: finish left of the crowd to win more.</figcaption>
            </figure>
          </div>
        </div>`,
    });
    // scene() appends its own #actions footer; on the title screen we use the inline one
    content.querySelector('.scene-actions').remove();
    Sprites.mountLogos(content);
    renderBoard();
    drawBlockHistogram($('#hist'));
    const cta = $('#actions');
    const b = setPrimary('START RUN', () => { keyCtl = null; play(); }, { big: true });
    cta.insertAdjacentHTML('beforeend', '<span class="hint blink">INSERT COIN · PRESS SPACE</span>');
    void b;
  }

  function renderBoard(highlightDate) {
    const tabs = [['all', 'ALL'], ...D.map((d, i) => [d, img(`sword-${i}`, '', d)])];
    $('#tabs').innerHTML = tabs.map(([k, label]) =>
      `<button type="button" class="tab ${boardFilter === k ? 'active' : ''}" data-k="${k}" title="${k === 'all' ? 'All difficulties' : k}">${label}</button>`).join('');
    $('#tabs').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
      boardFilter = b.dataset.k; Sound.tick(); renderBoard(highlightDate);
    }));
    const all = Store.leaderboard();
    const rows = all.filter(r => boardFilter === 'all' || r.difficulty === boardFilter).slice(0, 8);
    const count = $('#board-count');
    if (count) count.textContent = all.length ? `${all.length} RUN${all.length === 1 ? '' : 'S'}` : '';
    $('#board').innerHTML = rows.length
      ? rows.map(r => {
        const d = D.indexOf(r.difficulty);
        return `<li class="${r.date === highlightDate ? 'me' : ''}">${img(`sword-${d}`, '', r.difficulty)}<span class="nm">${esc(r.name)}</span><span class="tm">${fmtS(r.total)}</span><span class="tx">${r.tickets}T</span></li>`;
      }).join('')
      : '<li class="empty">No runs yet. Be the first.</li>';
  }

  function drawBlockHistogram(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.scale(dpr, dpr);

    const lo = 5, hi = 21, bin = 0.5;
    const nb = Math.round((hi - lo) / bin);
    const counts = new Array(nb).fill(0);
    let total = 0;
    PRE.forEach(arr => arr.forEach(t => { const b = Math.floor((t - lo) / bin); if (b >= 0 && b < nb) counts[b]++; total++; }));
    const blocks = counts.map(c => Math.round(c / total * 100));
    const labelH = 24, axisH = 18;
    const bs = Math.max(6, Math.min(Math.floor(W / nb), Math.floor((H - labelH - axisH) / Math.max(...blocks))));
    const ox = Math.floor((W - bs * nb) / 2);
    const base = H - axisH;
    const grass = Sprites.canvas('grass'), dirt = Sprites.canvas('dirt');
    ctx.font = '12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#9d9daa';
    ctx.textAlign = 'center';
    for (let m = 6; m <= 20; m += 2) ctx.fillText(`${m}m`, ox + (m - lo) / bin * bs, H - 3);

    // ticket band labels
    ctx.font = `700 ${Math.max(10, Math.round(bs * 0.5))}px Silkscreen, monospace`;
    ctx.textAlign = 'center';
    let prev = lo;
    CHART.forEach(r => {
      const end = Math.min(hi, r.under);
      if (end > lo) {
        const x0 = ox + (Math.max(lo, prev) - lo) / bin * bs, x1 = ox + (end - lo) / bin * bs;
        if (x1 - x0 > bs * 0.8) { ctx.fillStyle = ticketColor(r.tickets); ctx.fillText(`${r.tickets}`, (x0 + x1) / 2, 14); }
      }
      prev = end;
    });

    const draw = progress => {
      ctx.clearRect(0, labelH - 2, W, base - labelH + 2);
      blocks.forEach((n, i) => {
        const shown = Math.min(n, Math.ceil(n * progress - i * 0.15 * (1 - progress)));
        for (let j = 0; j < shown; j++) {
          const x = ox + i * bs, y = base - (j + 1) * bs;
          ctx.drawImage(j === shown - 1 ? grass : dirt, x, y, bs, bs);
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.fillRect(x + bs - 1, y, 1, bs);
          ctx.fillRect(x, y + bs - 1, bs, 1);
        }
      });
    };
    if (RM) { draw(1); return; }
    const start = performance.now();
    const tick = now => {
      const p = Math.min(1, (now - start) / 900);
      draw(1 - (1 - p) ** 2);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ================================================================= RUN
  async function play() {
    document.body.classList.remove('is-title');
    run = { seed: null, difficulty: null, stages: {}, splits: {}, done: [], total: 0, active: true, finished: false };
    shown = 0;
    hudTime.textContent = fmt(0);
    renderSide();
    await stageWorld();
    await stageFortress();
    await stageBastion();
    await stageStronghold();
    await stageEnd();
    await results();
  }

  // ---------------------------------------------------------------- 1. world
  async function stageWorld() {
    const cards = D.map((name, d) => `
      <div class="diff-card" data-d="${d}" style="--c:var(--${DKEY[d]})">
        <span class="r">r = ${d}</span>
        ${img(`sword-${d}`)}
        <h3>${name.toUpperCase()}</h3>
        <dl>
          <dt>Blazes</dt><dd>${C.fortress.blazes[d]}</dd>
          <dt>Death</dt><dd>${pct(C.bastion.deathChance[d], 0)}</dd>
          <dt>Dragon</dt><dd>${C.dragon.ranges[d][0]}–${C.dragon.ranges[d][1]}m</dd>
        </dl>
      </div>`).join('');
    scene({
      theme: 'overworld',
      stage: 1,
      title: 'World Generation',
      lede: 'Every world starts from a signed 64-bit seed. Its remainder mod 4 sets the difficulty, and the difficulty sets the odds for everything after it.',
      body: `
        <div class="seed-field">
          <label for="seed-out">Seed for the world generator</label>
          <button type="button" class="seed-input seed-hold" id="seed-out">
            <span class="seed-digits" id="seed-digits">PRESS AND HOLD TO ROLL</span>
          </button>
          <div class="mod-line" id="mod-line"></div>
        </div>
        <div class="diff-cards" id="diff-cards">${cards}</div>
        <div class="overworld-row" id="overworld-row"></div>`,
    });
    renderSide();
    objective(`Press and hold the seed box${orKey('hold SPACE')}. Let go to lock in your world.`, 'grass');

    // Hold to churn random seeds; release to keep the last one.
    const box = $('#seed-out'), digits = $('#seed-digits');
    const seed = await new Promise(resolve => {
      let rolling = false, timer = 0, last = null;
      const start = () => {
        if (rolling || box.disabled) return;
        rolling = true;
        box.classList.add('rolling');
        objective('Rolling… let go to lock it in.', 'grass');
        const loop = () => {
          last = Sim.randomSeed();
          digits.textContent = last.toString();
          Sound.roll();
          timer = setTimeout(loop, 40);
        };
        loop();
      };
      const stop = () => {
        if (!rolling) return;
        rolling = false;
        clearTimeout(timer);
        box.classList.remove('rolling');
        box.classList.add('locked');
        box.disabled = true;
        setKey(null);
        resolve(last);
      };
      box.addEventListener('pointerdown', e => { e.preventDefault(); try { box.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } start(); });
      box.addEventListener('pointerup', stop);
      box.addEventListener('pointercancel', stop);
      setKey({ down: start, up: stop });
    });
    objective(null);
    const d = Sim.difficultyFromSeed(seed);
    run.seed = seed;
    digits.textContent = seed.toString();
    Sound.tick();

    await sleep(250);
    const q = (seed - BigInt(d)) / 4n;
    $('#mod-line').innerHTML = `<span class="c-muted">seed</span> = 4 × ${q} + <b>${d}</b> &nbsp;&rArr;&nbsp; seed mod 4 = <b>${d}</b>`;

    const cardEls = [...document.querySelectorAll('.diff-card')];
    const hops = 8 + d;
    for (let i = 0; i <= hops; i++) {
      cardEls.forEach(c => c.classList.remove('scan'));
      cardEls[i % 4].classList.add('scan');
      Sound.tick();
      await sleep(60 + 9 * i);
    }
    cardEls.forEach(c => c.classList.remove('scan'));
    $('#diff-cards').classList.add('decided');
    cardEls[d].classList.add('chosen');
    run.difficulty = d;
    setDifficulty(d);
    Sound.good();
    renderSide();
    await sleep(450);

    // Overworld split + the portal you click to leave
    const ow = Sim.stageOverworld(Math.random);
    run.stages.overworld = ow;
    const o = C.overworld;
    const z = (ow.time - o.mean) / o.sd;
    const frame = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) {
      const inner = x > 0 && x < 3 && y > 0 && y < 4;
      frame.push(`<i class="${inner ? 'pin' : 'obs'}"></i>`);
    }
    $('#overworld-row').innerHTML = `
      <div class="card grid-2">
        <div>
          <div class="card-head"><span>OVERWORLD → PORTAL</span><b class="mono">${fmtS(ow.time)}</b></div>
          ${Charts.normal({ mean: o.mean, sd: o.sd, lo: o.mean - 3.2 * o.sd, hi: o.mean + 3.2 * o.sd, value: ow.time, cols: 48, w: 520, h: 170, ticks: 0.5, tickFmt: t => fmtM(t), label: fmtS(ow.time) })}
        </div>
        <div class="formula">
          <span class="k">Travel time</span><br>
          X ~ N(μ = ${fmtM(o.mean)}, σ = ${Math.round(o.sd * 60)}s)<br>
          x = <b>${fmtS(ow.time)}</b><br>
          z = (x − μ) / σ = <b>${z >= 0 ? '+' : ''}${z.toFixed(2)}</b><br>
          <span class="k">Faster than ${pct(1 - Sim.phi(z), 0)} of overworlds</span>
        </div>
      </div>
      <button type="button" class="portal" id="portal" aria-label="Light the nether portal">
        <span class="portal-frame">${frame.join('')}</span>
        <span class="portal-cap">CLICK TO LIGHT</span>
      </button>`;
    await sleep(80);
    document.querySelector('#overworld-row .chart').classList.add('revealed');
    await split('overworld', ow.time);
    finishSplit('overworld');

    const portal = $('#portal');
    portal.classList.add('ready');
    objective(`${TOUCH ? 'Tap' : 'Click'} the portal${orKey('press SPACE')} to light it and enter the Nether.`, 'obsidian');
    reveal(portal);
    await new Promise(resolve => {
      const light = () => {
        if (portal.classList.contains('lit')) return;
        setKey(null);
        portal.classList.add('lit');
        portal.querySelector('.portal-cap').textContent = 'WHOOOSH';
        Sound.whoosh();
        Sound.ping();
        setTimeout(resolve, RM ? 100 : 900);
      };
      portal.addEventListener('click', light);
      setKey({ press: light });
    });
    objective(null);
  }

  // ---------------------------------------------------------------- 2. fortress
  const BLAZE_HP = 2;
  async function stageFortress() {
    const d = run.difficulty, f = C.fortress;
    const n = f.blazes[d], p = f.rodChance, need = f.rodsNeeded;
    const pPass = Sim.binomAtLeast(n, p, need);
    const res = Sim.stageFortress(d, Math.random);
    run.stages.fortress = res;

    scene({
      theme: 'nether',
      stage: 2,
      title: 'Nether Fortress',
      lede: `${n} blazes guard the fortress. Each one drops a rod with probability ½, and you need ${need}.`,
      body: `
        <div class="grid-2">
          <div>
            <div class="arena" id="arena" aria-label="Blaze arena">
              ${Array.from({ length: n }, (_, i) => `
                <button type="button" class="mob" data-i="${i}" aria-label="Blaze ${i + 1}">
                  ${img('blaze')}
                  <span class="hp">${'<i></i>'.repeat(BLAZE_HP)}</span>
                </button>`).join('')}
            </div>
            <div class="rod-count" id="rods">${Array.from({ length: n }, () => '<span class="slot"></span>').join('')}<span class="rod-note" id="rod-note">0 / ${need} rods</span></div>
          </div>
          <div class="card">
            <div class="live-p"><span class="lbl">P(PASS | SO FAR)</span><span class="big c-good" id="ppass">${pct(pPass)}</span></div>
            <div class="meter"><i id="pmeter" style="--v:${pPass};--c:var(--green)"></i></div>
            <div style="height:14px"></div>
            ${Charts.binomial({ n, p, need, pmf: k => Sim.binomPmf(n, p, k) })}
            <div class="formula">R ~ Binomial(n = ${n}, p = ${p})<br>P(R ≥ ${need}) = <b>${pct(pPass)}</b><br>
            <span class="k">Under ${need} rods: +${fmtS(f.failPenalty[d])} hunting more blazes.<br>Your aim doesn't change the odds: every rod is still a coin flip.</span></div>
          </div>
        </div>
        <div id="fortress-result"></div>`,
    });
    renderSide();
    objective(`${TOUCH ? 'Tap' : 'Click'} the blazes to fight them. Each takes ${BLAZE_HP} hits.${TOUCH ? '' : ' SPACE hits the nearest one.'}`, 'blaze');
    reveal($('#arena'));

    const arena = $('#arena');
    const mobs = [...arena.querySelectorAll('.mob')].map((el, i) => ({
      el, i, hp: BLAZE_HP, alive: true,
      x: 0, y: 0, vx: (Math.random() - 0.5) * 1.6, vy: (Math.random() - 0.5) * 1.2, ph: Math.random() * 6,
    }));
    const rodSlots = [...document.querySelectorAll('#rods .slot')];
    const bars = [...document.querySelectorAll('.chart-binom .bk')];

    // Lay them out, then let them drift around the arena.
    const size = 76;
    const place = () => {
      const W = arena.clientWidth - size, H = arena.clientHeight - size;
      mobs.forEach((m, i) => {
        m.x = (W / Math.max(1, n - 1)) * i * 0.9 + W * 0.05;
        m.y = H * (0.2 + 0.6 * Math.random());
      });
    };
    place();
    let raf = 0;
    const speed = RM ? 0.25 : 1;
    const tick = t => {
      const W = arena.clientWidth - size, H = arena.clientHeight - size;
      mobs.forEach(m => {
        if (!m.alive) return;
        m.x += m.vx * speed; m.y += m.vy * speed;
        if (m.x < 0 || m.x > W) { m.vx *= -1; m.x = Math.max(0, Math.min(W, m.x)); }
        if (m.y < 0 || m.y > H) { m.vy *= -1; m.y = Math.max(0, Math.min(H, m.y)); }
        m.vx += (Math.random() - 0.5) * 0.08; m.vy += (Math.random() - 0.5) * 0.08;
        m.vx = Math.max(-1.8, Math.min(1.8, m.vx)); m.vy = Math.max(-1.4, Math.min(1.4, m.vy));
        const bob = Math.sin(t / 300 + m.ph) * 4;
        m.el.style.transform = `translate(${m.x.toFixed(1)}px, ${(m.y + bob).toFixed(1)}px)`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    let killed = 0, rods = 0;
    await new Promise(resolve => {
      const hit = m => {
        if (!m || !m.alive) return;
        m.hp--;
        m.el.querySelectorAll('.hp i')[m.hp].classList.add('lost');
        m.el.classList.remove('hurt'); void m.el.offsetWidth; m.el.classList.add('hurt');
        m.vx = -m.vx * 1.4; m.vy = -m.vy * 1.4;
        Sound.hit();
        if (m.hp > 0) return;

        // dead: reveal the next pre-rolled drop
        m.alive = false;
        const drop = res.drops[killed];
        killed++;
        m.el.disabled = true;
        m.el.classList.add('dead', drop ? 'drop' : 'nodrop');
        m.el.innerHTML = drop ? `${img('rod', 'loot')}<span class="tag">+1 ROD</span>` : `<span class="puff"></span><span class="tag">NOTHING</span>`;
        if (drop) { rodSlots[rods].innerHTML = img('rod'); rods++; Sound.rod(); } else Sound.miss();
        $('#rod-note').textContent = `${rods} / ${need} rods`;

        const remaining = n - killed;
        const pNow = Sim.binomAtLeast(remaining, p, need - rods);
        const el2 = $('#ppass');
        el2.textContent = pct(pNow);
        el2.className = `big ${pNow >= 0.5 ? 'c-good' : 'c-bad'}`;
        $('#pmeter').style.setProperty('--v', pNow);
        $('#pmeter').style.setProperty('--c', pNow >= 0.5 ? 'var(--green)' : 'var(--red)');
        bars.forEach(b => b.classList.toggle('impossible', +b.dataset.k < rods || +b.dataset.k > rods + remaining));
        if (remaining > 0) {
          objective(remaining === 1 ? 'One blaze left.' : `${remaining} blazes left. P(pass) is now ${pct(pNow)}.`, 'blaze');
        }
        if (killed >= n) {
          bars.forEach(b => b.classList.toggle('picked', +b.dataset.k === rods));
          setKey(null);
          resolve();
        }
      };
      mobs.forEach(m => m.el.addEventListener('pointerdown', e => { e.preventDefault(); hit(m); }));
      // keyboard: hit the blaze nearest the arena's centre
      setKey({
        press: () => {
          const cx = arena.clientWidth / 2, cy = arena.clientHeight / 2;
          const alive = mobs.filter(m => m.alive).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
          hit(alive[0]);
        },
      });
    });
    await sleep(500);
    cancelAnimationFrame(raf);
    objective(null);

    const out = $('#fortress-result');
    if (res.success) {
      out.innerHTML = `<div class="banner c-good">${img('rod')} ${rods} RODS · PASSED <span class="num">+${fmtS(f.baseTime)}</span></div>`;
      Sound.good();
      await split('fortress', res.time);
    } else {
      out.innerHTML = `<div class="banner c-bad">${img('blaze-dim')} ${rods} ROD${rods === 1 ? '' : 'S'} · MORE BLAZES <span class="num">+${fmtS(res.time)}</span></div>`;
      Sound.bad();
      await split('fortress', f.baseTime);
      await split('fortress', res.penalty);
    }
    finishSplit('fortress');
    await action('HEAD TO THE BASTION');
  }

  // ---------------------------------------------------------------- 3. bastion
  async function stageBastion() {
    const d = run.difficulty, b = C.bastion;
    const pf = b.findChance, pd = b.deathChance[d], D_ = b.deathPenalty[d];
    const barter = Sim.barterCost(d);
    let res = Sim.stageBastion(d, Math.random);
    const nodes = {
      root: { x: 4, y: 99, label: 'SEARCH', sub: `base +${fmtM(b.baseTime)}` },
      found: { x: 256, y: 40, label: 'BASTION', sub: `p = ${pf.toFixed(2)}`, icon: 'ingot' },
      none: { x: 256, y: 172, label: 'NOTHING', sub: `p = ${(1 - pf).toFixed(2)}`, icon: 'blaze-dim' },
      live: { x: 508, y: 4, label: 'SURVIVE', sub: `${(pf * (1 - pd)).toFixed(2)} · +0:00`, icon: 'pearl' },
      die: { x: 508, y: 76, label: 'DIE', sub: `${(pf * pd).toFixed(2)} · +${fmtM(D_)}`, icon: 'skull' },
      ender: { x: 508, y: 172, label: 'ENDERMEN', sub: `${(1 - pf).toFixed(2)} · +${fmtM(b.noBastionPenalty)}`, icon: 'pearl' },
    };
    const edges = [
      { id: 'e-found', from: 'root', to: 'found', p: pf.toFixed(2) },
      { id: 'e-none', from: 'root', to: 'none', p: (1 - pf).toFixed(2) },
      { id: 'e-live', from: 'found', to: 'live', p: (1 - pd).toFixed(2) },
      { id: 'e-die', from: 'found', to: 'die', p: pd.toFixed(2) },
      { id: 'e-ender', from: 'none', to: 'ender', p: '1' },
    ];
    const eTime = Sim.expectedSplits(d).bastion;
    const sdRaid = D_ * Math.sqrt(pd * (1 - pd));

    scene({
      theme: 'bastion',
      stage: 3,
      title: 'Bastion Remnant',
      lede: `You need ender pearls. A bastion is the fastest source, if there is one nearby. On ${D[d]}, ${pct(pd, 0)} of raids end in a respawn.`,
      body: `
        <div class="card">
          <div class="card-head"><span>PROBABILITY TREE</span><b class="mono">E[time] = ${fmtS(eTime)}</b></div>
          <div class="scroll-x">${Charts.tree({ nodes, edges, w: 680, h: 230 })}</div>
        </div>
        <div id="bastion-choice"></div>
        <div id="bastion-result"></div>`,
    });
    renderSide();
    const node = id => document.getElementById(id);
    const on = (...ids) => ids.forEach(id => node(id).classList.add('on'));
    const off = (...ids) => ids.forEach(id => node(id).classList.add('off'));
    on('root');

    objective(`Scout the basalt deltas for a bastion. There's an ${pct(pf, 0)} chance one is nearby.`, 'ingot');
    await action('SEARCH THE WASTES');
    node('found').classList.add('thinking');
    node('none').classList.add('thinking');
    for (let i = 0; i < 8; i++) { Sound.tick(); await sleep(90); }
    node('found').classList.remove('thinking');
    node('none').classList.remove('thinking');

    const out = $('#bastion-result');
    if (!res.found) {
      run.stages.bastion = res;
      on('e-none', 'none', 'e-ender', 'ender');
      node('ender').classList.add('bad');
      off('e-found', 'found', 'e-live', 'live', 'e-die', 'die');
      Sound.bad();
      out.innerHTML = `<div class="banner c-bad">${img('pearl')} NO BASTION · HUNT ENDERMEN <span class="num">+${fmtS(res.time)}</span></div>`;
      await split('bastion', b.baseTime);
      await split('bastion', res.penalty);
      finishSplit('bastion');
      await action('FOLLOW THE EYES');
      return;
    }
    on('e-found', 'found');
    off('e-none', 'none', 'e-ender', 'ender');
    Sound.ping();

    // The decision: same expected value, different variance.
    const distRow = (p, label, cls) => `<div class="dist-row ${cls}"><span class="dist-bar" style="--v:${p}"></span><span class="dist-p">${pct(p, 0)}</span><span class="dist-l">${label}</span></div>`;
    $('#bastion-choice').innerHTML = `
      <div class="choices">
        <button type="button" class="choice" data-c="raid">
          <span class="choice-key">1</span>
          <span class="choice-head">${img('skull')}<b>RAID IT</b></span>
          <span class="choice-sub">Fast if you live. Brutal if you don't.</span>
          ${distRow(1 - pd, '+0:00', 'good')}
          ${distRow(pd, `+${fmtM(D_)} respawn`, 'bad')}
          <span class="choice-stats mono">E = +${fmtS(pd * D_)} &nbsp; SD = ${fmtS(sdRaid)}</span>
        </button>
        <button type="button" class="choice" data-c="barter">
          <span class="choice-key">2</span>
          <span class="choice-head">${img('ingot')}<b>BARTER</b></span>
          <span class="choice-sub">Trade gold with piglins. Slow, but certain.</span>
          ${distRow(1, `+${fmtS(barter)} guaranteed`, 'gold')}
          <span class="choice-stats mono">E = +${fmtS(barter)} &nbsp; SD = 0:00.0</span>
        </button>
      </div>`;
    objective(`Your call: both cost the same on average. Raiding is a gamble, bartering is a sure thing. Pick one${orKey('press 1 or 2')}.`, 'ingot');
    reveal($('#bastion-choice'));

    const choice = await new Promise(resolve => {
      const btns = [...document.querySelectorAll('.choice')];
      const pick = c => {
        document.removeEventListener('keydown', onKey);
        btns.forEach(x => { x.disabled = true; x.classList.toggle('picked', x.dataset.c === c); x.classList.toggle('passed', x.dataset.c !== c); });
        Sound.click();
        resolve(c);
      };
      const onKey = e => {
        if (e.key === '1' || e.code === 'ArrowLeft') pick('raid');
        if (e.key === '2' || e.code === 'ArrowRight') pick('barter');
      };
      btns.forEach(x => x.addEventListener('click', () => pick(x.dataset.c)));
      document.addEventListener('keydown', onKey);
      setKey(null);
    });
    objective(null);

    if (choice === 'barter') {
      res = Sim.applyBarter(res, d);
      run.stages.bastion = res;
      node('found').querySelector('.node-sub').textContent = 'bartered';
      off('e-live', 'live', 'e-die', 'die');
      Sound.coin();
      out.innerHTML = `<div class="banner c-gold">${img('ingot')} BARTERED FOR PEARLS <span class="num">+${fmtS(res.time)}</span></div>`;
      await split('bastion', res.time);
      finishSplit('bastion');
      await action('FOLLOW THE EYES');
      return;
    }

    run.stages.bastion = res;
    node('live').classList.add('thinking');
    node('die').classList.add('thinking');
    for (let i = 0; i < 10; i++) { Sound.tick(); await sleep(95); }
    node('live').classList.remove('thinking');
    node('die').classList.remove('thinking');
    if (res.died) {
      on('e-die', 'die');
      node('die').classList.add('bad');
      off('e-live', 'live');
      Sound.death();
      out.innerHTML = `<div class="banner c-bad">${img('skull')} YOU DIED · RUN IT BACK <span class="num">+${fmtS(res.time)}</span></div>`;
      await split('bastion', b.baseTime);
      await split('bastion', res.penalty);
    } else {
      on('e-live', 'live');
      node('live').classList.add('good');
      off('e-die', 'die');
      Sound.good();
      out.innerHTML = `<div class="banner c-good">${img('pearl')} RAIDED AND SURVIVED <span class="num">+${fmtS(res.time)}</span></div>`;
      await split('bastion', res.time);
    }
    finishSplit('bastion');
    await action('FOLLOW THE EYES');
  }

  // ---------------------------------------------------------------- 4. stronghold
  async function stageStronghold() {
    const s = C.stronghold;
    const res = Sim.stageStronghold(Math.random);
    run.stages.stronghold = res;
    const z = (res.time - s.mean) / s.sd;

    // Map geometry: farther strongholds mean longer travel.
    const W = 360, H = 220;
    const p1 = { x: 48, y: 190 };
    const frac = Math.min(1, Math.max(0, (res.time - (s.mean - 3 * s.sd)) / (6 * s.sd)));
    const ang = -Math.PI / 2 + (Math.random() * 0.9 - 0.15);
    const dist = 90 + frac * 110;
    const S = {
      x: Math.round(Math.min(W - 30, Math.max(60, p1.x + 60 + Math.cos(ang) * dist))),
      y: Math.round(Math.min(H - 70, Math.max(26, p1.y + Math.sin(ang) * dist))),
    };
    const defaultP2 = { x: Math.min(W - 20, p1.x + 130), y: 196 };

    scene({
      theme: 'stronghold',
      stage: 4,
      title: 'Stronghold',
      lede: 'Throw an eye of ender, walk somewhere else, and throw another. The portal room is where the two lines cross.',
      body: `
        <div class="grid-2 even">
          <div class="card">
            <div class="card-head"><span>TRIANGULATION</span><span class="eye-tray" id="eyes">${img('eye')}${img('eye')}</span></div>
            <div class="map-wrap" id="map-wrap">${Charts.triMap({ p1, p2: defaultP2, s: S, w: W, h: H })}</div>
            <div class="map-msg" id="map-msg"></div>
          </div>
          <div class="card" id="sh-stats">
            <div class="card-head"><span>TRAVEL TIME</span><b class="mono" id="sh-time">?</b></div>
            ${Charts.normal({ mean: s.mean, sd: s.sd, lo: s.mean - 3.2 * s.sd, hi: s.mean + 3.2 * s.sd, value: res.time, cols: 40, w: 420, h: 170, ticks: 0.5, tickFmt: t => fmtM(t), label: fmtS(res.time) })}
            <div class="formula" id="sh-formula">T ~ N(μ = ${fmtM(s.mean)}, σ = ${Math.round(s.sd * 60)}s)<br><span class="k">How far away it is depends on the world, not on your throws.</span></div>
          </div>
        </div>`,
    });
    renderSide();
    const svg = document.querySelector('.chart-map');
    const eyes = [...document.querySelectorAll('#eyes img')];
    const el = id => document.getElementById(id);
    const setLine = (id, a, b2) => { const l = el(id); l.setAttribute('x1', a.x); l.setAttribute('y1', a.y); l.setAttribute('x2', b2.x); l.setAttribute('y2', b2.y); };
    const rayEnd = a => { const dx = S.x - a.x, dy = S.y - a.y, L = Math.hypot(dx, dy); return { x: a.x + dx / L * 600, y: a.y + dy / L * 600 }; };
    const toSvg = e => {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      const r = pt.matrixTransform(svg.getScreenCTM().inverse());
      return { x: Math.max(8, Math.min(W - 8, r.x)), y: Math.max(8, Math.min(H - 8, r.y)) };
    };
    // one-shot map click (or SPACE for a sensible default)
    const mapClick = (msg, fallback) => new Promise(resolve => {
      svg.classList.add('clickable');
      objective(msg, 'eye');
      const done = pt => { svg.removeEventListener('pointerdown', onDown); svg.classList.remove('clickable'); setKey(null); resolve(pt); };
      const onDown = e => { e.preventDefault(); done(toSvg(e)); };
      svg.addEventListener('pointerdown', onDown);
      setKey({ press: () => done(fallback()) });
    });

    el('pt1').classList.add('on');
    await mapClick(`${TOUCH ? 'Tap' : 'Click'} the map${orKey('press SPACE')} to throw your first eye from where you stand.`, () => p1);
    eyes[0].classList.add('thrown'); Sound.whoosh();
    el('ray1').classList.add('on');
    await sleep(700);

    let p2 = await mapClick(`Now walk: ${TOUCH ? 'tap' : 'click'} a spot on the map to throw the second eye from there. Farther apart is more accurate.`, () => defaultP2);
    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 30) p2 = defaultP2;
    if (Math.hypot(p2.x - S.x, p2.y - S.y) < 24) p2 = { x: Math.max(8, S.x - 60), y: Math.min(H - 8, S.y + 60) };
    setLine('walk', p1, p2);
    setLine('ray2', p2, rayEnd(p2));
    setLine('travel', p2, S);
    const pt2 = el('pt2');
    pt2.querySelector('rect').setAttribute('x', p2.x - 5);
    pt2.querySelector('rect').setAttribute('y', p2.y - 5);
    pt2.querySelector('text').setAttribute('x', p2.x);
    pt2.querySelector('text').setAttribute('y', Math.min(H - 4, p2.y + 20));
    el('walk').classList.add('on');
    await sleep(250);
    eyes[1].classList.add('thrown'); Sound.whoosh();
    pt2.classList.add('on');
    el('ray2').classList.add('on');
    await sleep(750);

    const guess = await mapClick(`${TOUCH ? 'Tap' : 'Click'} where the two lines cross to dig down to the portal room.`, () => S);
    const off = Math.hypot(guess.x - S.x, guess.y - S.y);
    svg.insertAdjacentHTML('beforeend', `<g class="guess"><rect x="${guess.x - 7}" y="${guess.y - 1.5}" width="14" height="3"/><rect x="${guess.x - 1.5}" y="${guess.y - 7}" width="3" height="14"/></g>`);
    el('target').classList.add('on');
    Sound.ping();
    const blocks = Math.round(off / 2);
    $('#map-msg').innerHTML = off < 18
      ? '<span class="c-good">Dead on. Perfect triangulation.</span>'
      : `<span class="c-muted">Off by about ${blocks} blocks. The eyes lead you the rest of the way.</span>`;
    await sleep(300);
    el('travel').classList.add('on');
    await sleep(500);
    objective(null);

    $('#sh-time').textContent = fmtS(res.time);
    document.querySelector('#sh-stats .chart').classList.add('revealed');
    $('#sh-formula').innerHTML = `T ~ N(μ = ${fmtM(s.mean)}, σ = ${Math.round(s.sd * 60)}s) &nbsp; t = <b>${fmtS(res.time)}</b><br>
      z = <b>${z >= 0 ? '+' : ''}${z.toFixed(2)}</b> <span class="k">· faster than ${pct(1 - Sim.phi(z), 0)} of journeys</span>`;
    await split('stronghold', res.time);
    finishSplit('stronghold');
    await action('JUMP INTO THE PORTAL');
  }

  // ---------------------------------------------------------------- 5. the end
  async function stageEnd() {
    const d = run.difficulty;
    const [lo, hi] = C.dragon.ranges[d];
    const step = C.dragon.step;
    const opts = [];
    for (let t = lo; t <= hi + 1e-9; t += step) opts.push(t);
    const res = Sim.stageDragon(d, Math.random);
    run.stages.dragon = res;
    const target = opts.findIndex(o => Math.abs(o - res.time) < 1e-9);
    const mean = (lo + hi) / 2;
    const variance = opts.reduce((a, o) => a + (o - mean) ** 2, 0) / opts.length;

    scene({
      theme: 'end',
      stage: 5,
      title: 'The End',
      lede: 'The dragon circles the pillars and perches whenever it wants. Every perch time below is equally likely.',
      body: `
        <div class="end-sky" id="end-sky">${img('dragon', 'dragon')}</div>
        <div class="card">
          <div class="card-head"><span>PERCH TIME</span><b class="mono">U{${opts.map(o => o.toFixed(1)).join(', ')}}</b></div>
          <button type="button" class="wheel" id="wheel" aria-label="Perch wheel: click to stop">${opts.map(o => `
            <span class="slot"><span class="bar"></span><span class="t">${fmtM(o)}</span><span class="p">1/${opts.length}</span></span>`).join('')}
          </button>
          <div style="height:14px"></div>
          <div class="formula">P(X = x) = 1/${opts.length} = <b>${pct(1 / opts.length, 0)}</b> each &nbsp;·&nbsp; E[X] = <b>${fmtM(mean)}</b> &nbsp;·&nbsp; Var(X) = <b>${variance.toFixed(2)}</b> min²</div>
        </div>
        <div class="end-result" id="end-result"></div>`,
    });
    renderSide();
    const wheel = $('#wheel');
    const slots = [...wheel.querySelectorAll('.slot')];
    objective(`The wheel is spinning. ${TOUCH ? 'Tap' : 'Click'} it${orKey('press SPACE')} to call the perch. Timing won't help: it's still uniform.`, 'egg');
    reveal(wheel);

    let i = 0, stopping = false, delay = 60;
    await new Promise(resolve => {
      const spin = () => {
        slots.forEach(s => s.classList.remove('lit'));
        slots[i % opts.length].classList.add('lit');
        Sound.tick();
        if (stopping) {
          const remaining = ((target - (i % opts.length)) + opts.length) % opts.length;
          if (remaining === 0 && delay > 200) { resolve(); return; }
          delay = Math.min(320, delay * 1.18);
        }
        i++;
        setTimeout(spin, delay);
      };
      const stop = () => {
        if (stopping) return;
        stopping = true;
        setKey(null);
        wheel.classList.add('stopping');
        $('#end-sky').classList.add('diving');
        objective('Slowing down…', 'egg');
      };
      wheel.addEventListener('click', stop);
      setKey({ press: stop });
      setTimeout(spin, 300);
    });
    objective(null);
    wheel.disabled = true;
    slots.forEach(s => s.classList.remove('lit'));
    slots[target].classList.add('picked');
    $('#end-sky').classList.add('perched');
    Sound.fanfare();
    $('#end-result').innerHTML = `<div class="banner c-gold">DRAGON PERCHED · ONE-CYCLE <span class="num">+${fmtS(res.time)}</span></div>`;
    await split('dragon', res.time);
    finishSplit('dragon');
    run.active = false;
    await action('STOP THE TIMER', { variant: 'gold', big: true });
  }

  // ================================================================= RESULTS
  async function results() {
    const t = Sim.ticketsFor(run.total);
    Object.assign(run, t, { finished: true });
    hudTime.textContent = fmt(run.total);
    renderSide();
    const row = Store.runToRow(run);
    Store.addRun(row);

    const d = run.difficulty;
    const p = Sim.expectedSplits(d);
    const parTotal = Object.values(p).reduce((a, b) => a + b, 0);
    const vsPar = run.total - parTotal;
    const luck = 1 - shareBelow(PRE[d], run.total);
    const fasterAll = 1 - t.percentileFaster;
    const ref = C.reference;
    const lo = 5, hi = 20;

    scene({
      theme: 'results',
      kicker: `RUN COMPLETE · <span class="c-${DKEY[d]}">${D[d].toUpperCase()}</span> · SEED ${run.seed}`,
      title: `<span class="final-time">${fmt(run.total)}</span>`,
      body: `
        <div class="results-grid">
          <div class="card">
            <div class="card-head"><span>WHERE YOU LANDED</span><b class="mono">N(${ref.mean}, ${ref.sd}²)</b></div>
            ${Charts.normal({
              mean: ref.mean, sd: ref.sd, lo, hi, value: run.total, cols: 60, w: 640, h: 230, ticks: 1,
              tickFmt: v => (v % 2 ? '' : `${v}m`), colorFor: v => ticketColor(ticketAt(v)),
              bands: CHART.map(r => ({ ...r, color: ticketColor(r.tickets) })), label: 'YOU',
            })}
          </div>
          <div class="card ticket-card">
            <div class="card-head"><span>PAYOUT</span></div>
            <div class="ticket-total"><span class="n" id="tix-n">0</span><span class="l">TICKETS</span></div>
            <div class="ticket-pile" id="pile"></div>
          </div>
        </div>
        <div class="readouts">
          <div class="readout"><span class="lbl">Z-SCORE</span><span class="val">${t.z >= 0 ? '+' : ''}${t.z.toFixed(2)}</span></div>
          <div class="readout"><span class="lbl">FASTER THAN</span><span class="val">${pct(fasterAll, 0)}<small>of all runs</small></span></div>
          <div class="readout"><span class="lbl">VS ${D[d].toUpperCase()} PAR</span><span class="val ${vsPar <= 0 ? 'c-good' : 'c-bad'}">${fmtDelta(vsPar)}</span></div>
          <div class="readout"><span class="lbl">BEAT ${D[d].toUpperCase()} RUNS</span><span class="val">${pct(luck, 0)}<small>luck</small></span></div>
        </div>
        <div class="card" id="save-card">
          <form class="name-form" id="name-form" autocomplete="off">
            <label for="name">Name for the high score table</label>
            <div class="name-row">
              <input class="name-input" id="name" maxlength="12" placeholder="STEVE" spellcheck="false" autocapitalize="characters">
              <button class="btn primary" type="submit">SAVE<kbd>ENTER</kbd></button>
              <button class="btn ghost" type="button" id="skip">SKIP</button>
            </div>
          </form>
        </div>`,
    });

    await sleep(250);
    document.querySelector('.results-grid .chart').classList.add('revealed');
    await sleep(500);

    // dispense tickets
    const pile = $('#pile'), nEl = $('#tix-n');
    for (let k = 1; k <= t.tickets; k++) {
      pile.insertAdjacentHTML('beforeend', img('ticket'));
      nEl.textContent = k;
      Sound.coin();
      await sleep(140);
    }
    if (t.tickets >= 8) Sound.fanfare();

    const input = $('#name');
    input.focus({ preventScroll: true });
    await new Promise(resolve => {
      $('#name-form').addEventListener('submit', e => {
        e.preventDefault();
        const name = input.value.trim().toUpperCase().slice(0, 12);
        if (!name) { input.focus(); return; }
        Store.addScore({ ...row, name });
        Store.nameRun(row.date, name);
        const rank = Store.leaderboard().findIndex(r => r.date === row.date) + 1;
        boardFilter = 'all';
        $('#save-card').innerHTML = `
          <div class="card-head"><span>HIGH SCORES</span><b class="mono">YOU PLACED #${rank}</b></div>
          <div class="tabs" id="tabs"></div>
          <ol class="board" id="board"></ol>`;
        renderBoard(row.date);
        Sound.good();
        resolve();
      });
      $('#skip').addEventListener('click', () => { Sound.click(); $('#save-card').remove(); resolve(); });
    });
    await action('NEXT PLAYER', { big: true });
    title();
  }

  // ---------------------------------------------------------------- boot
  renderSide();
  const boot = () => title();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(boot); else boot();
})();
