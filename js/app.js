/*
 * Game flow / UI for the arcade speedrun simulator.
 * Probability model lives in sim.js; this file only presents it stage by stage.
 */
(function () {
  'use strict';

  const { Sim, Store } = globalThis;
  const C = Sim.CONFIG;
  const D = Sim.DIFFICULTIES;
  const DIFF_CLASS = ['peaceful', 'easy', 'normal', 'hard'];

  const $ = sel => document.querySelector(sel);
  const screen = $('#screen');
  const hudTime = $('#hud-time');
  const hudDiff = $('#hud-diff');
  const logEl = $('#log');

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pct = x => `${(x * 100).toFixed(x < 0.1 && x > 0 ? 1 : 0)}%`;
  const fmt = Sim.formatTime;
  const plus = m => `+${fmt(m)}`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // P(X >= k) for X ~ Binomial(n, p)
  function binomAtLeast(n, p, k) {
    let below = 0;
    for (let i = 0; i < k; i++) below += choose(n, i) * p ** i * (1 - p) ** (n - i);
    return 1 - below;
  }
  function choose(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }

  // ---------------------------------------------------------------- state
  let run = null;        // { seed, difficulty, stages, total }
  let shownTime = 0;
  let lbFilter = 'all';

  // ---------------------------------------------------------------- input
  // A single "primary" button per screen; SPACE / ENTER presses it.
  let primaryResolve = null;
  function waitPrimary(label, { cls = '' } = {}) {
    const btn = document.createElement('button');
    btn.className = `btn primary ${cls}`;
    btn.textContent = label;
    const slot = screen.querySelector('.actions') || screen.appendChild(Object.assign(document.createElement('div'), { className: 'actions' }));
    slot.innerHTML = '';
    slot.appendChild(btn);
    btn.focus({ preventScroll: true });
    return new Promise(resolve => {
      primaryResolve = () => {
        primaryResolve = null;
        btn.disabled = true;
        slot.innerHTML = '';
        resolve();
      };
      btn.addEventListener('click', () => primaryResolve && primaryResolve(), { once: true });
    });
  }
  document.addEventListener('keydown', e => {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if ((e.code === 'Space' || e.code === 'Enter') && primaryResolve) {
      e.preventDefault();
      primaryResolve();
    }
  });

  // ---------------------------------------------------------------- helpers
  function setScreen(html) {
    screen.innerHTML = html + '<div class="actions"></div>';
  }
  function addLine(html, cls = '') {
    const p = document.createElement('p');
    p.className = `line ${cls}`;
    p.innerHTML = html;
    screen.querySelector('.body').appendChild(p);
    return p;
  }
  function stageHeader(n, title, odds) {
    return `
      <div class="stage-tag">STAGE ${n}/5</div>
      <h1>${title}</h1>
      ${odds ? `<div class="odds">${odds}</div>` : ''}
      <div class="body"></div>`;
  }

  async function addTime(label, minutes, cls = '') {
    run.total += minutes;
    const li = document.createElement('li');
    li.className = cls;
    li.innerHTML = `<span>${label}</span><span>${plus(minutes)}</span>`;
    logEl.appendChild(li);
    await animateTimer(shownTime, run.total, 600);
  }

  function animateTimer(from, to, ms) {
    return new Promise(resolve => {
      const start = performance.now();
      hudTime.classList.add('ticking');
      const step = now => {
        const t = Math.min(1, (now - start) / ms);
        shownTime = from + (to - from) * (1 - (1 - t) ** 3);
        hudTime.textContent = fmt(shownTime);
        if (t < 1) requestAnimationFrame(step);
        else { shownTime = to; hudTime.textContent = fmt(to); hudTime.classList.remove('ticking'); resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  function setDifficulty(d) {
    hudDiff.textContent = d === null ? '---' : D[d].toUpperCase();
    hudDiff.className = `value ${d === null ? '' : DIFF_CLASS[d]}`;
  }

  // ---------------------------------------------------------------- screens
  async function title() {
    run = null;
    shownTime = 0;
    hudTime.textContent = fmt(0);
    setDifficulty(null);
    logEl.innerHTML = '';
    setScreen(`
      <div class="title">
        <h1 class="big">MINECRAFT<br>SPEEDRUN<br>SIMULATOR</h1>
        <p class="sub">Five stages. Every one is a roll of the dice.<br>Beat the clock, win tickets.</p>
        <ul class="howto">
          <li><b>1</b> World gen: seed mod 4 picks your difficulty</li>
          <li><b>2</b> Fortress: get 2 blaze rods</li>
          <li><b>3</b> Bastion: find pearls without dying</li>
          <li><b>4</b> Stronghold: find the portal</li>
          <li><b>5</b> Dragon: hope for a fast perch</li>
        </ul>
        <p class="blink">PRESS SPACE OR CLICK START</p>
      </div>`);
    await waitPrimary('START', { cls: 'start' });
    play();
  }

  async function play() {
    run = { seed: null, difficulty: null, stages: {}, total: 0 };
    logEl.innerHTML = '';

    await stageSeed();
    await stageFortress();
    await stageBastion();
    await stageStronghold();
    await stageDragon();
    await finish();
  }

  // ---- Stage 1: world generation
  async function stageSeed() {
    setScreen(stageHeader(1, 'WORLD GENERATION',
      'A random signed 64-bit seed is generated.<br>seed mod 4 &rarr; 0 Peaceful &middot; 1 Easy &middot; 2 Normal &middot; 3 Hard'));
    await waitPrimary('GENERATE SEED');

    const seedLine = addLine('<span class="mono seed">&nbsp;</span>');
    const seedEl = seedLine.querySelector('.seed');
    const t0 = performance.now();
    while (performance.now() - t0 < 900) {
      seedEl.textContent = Sim.randomSeed().toString();
      await sleep(45);
    }
    const seed = Sim.randomSeed();
    const d = Sim.difficultyFromSeed(seed);
    run.seed = seed;
    run.difficulty = d;
    seedEl.textContent = seed.toString();
    await sleep(300);
    addLine(`seed mod 4 = <b>${d}</b> &rarr; <span class="diff ${DIFF_CLASS[d]}">${D[d].toUpperCase()}</span>`, 'big-line');
    setDifficulty(d);
    await sleep(400);

    const fb = C.fortress, bb = C.bastion;
    addLine(`<span class="dim">This run: ${fb.blazes[d]} blazes &middot; ${pct(bb.deathChance[d])} bastion death risk &middot; dragon ${C.dragon.ranges[d][0]}&ndash;${C.dragon.ranges[d][1]} min</span>`, 'small');

    const ow = Sim.stageOverworld(Math.random);
    run.stages.overworld = ow;
    addLine(`Overworld &rarr; nether portal: <b>${plus(ow.time)}</b>`);
    await addTime('Overworld', ow.time);
    await waitPrimary('NEXT ▶');
  }

  // ---- Stage 2: fortress / blazes
  async function stageFortress() {
    const d = run.difficulty, f = C.fortress;
    const n = f.blazes[d];
    const pPass = binomAtLeast(n, f.rodChance, f.rodsNeeded);
    setScreen(stageHeader(2, 'NETHER FORTRESS',
      `Kill ${n} blazes. Each drops a rod ${pct(f.rodChance)} of the time.<br>Need ${f.rodsNeeded}+ rods. Rods ~ Binomial(${n}, ${f.rodChance}) &rarr; P(pass) = ${pct(pPass)}<br>
       Fail: +${fmt(f.failPenalty[d])} hunting more blazes`));
    await waitPrimary('FIGHT BLAZES');

    const res = Sim.stageFortress(d, Math.random);
    run.stages.fortress = res;
    const row = addLine('', 'blazes');
    for (let i = 0; i < n; i++) {
      const cell = document.createElement('span');
      cell.className = 'blaze pending';
      cell.textContent = '?';
      row.appendChild(cell);
    }
    const cells = row.querySelectorAll('.blaze');
    for (let i = 0; i < n; i++) {
      await sleep(350);
      cells[i].className = `blaze ${res.drops[i] ? 'rod' : 'miss'}`;
      cells[i].textContent = res.drops[i] ? 'ROD' : '✕';
    }
    await sleep(300);
    addLine(`Rods: <b>${res.rods}</b> / ${f.rodsNeeded} needed`);
    if (res.success) {
      addLine('PASSED', 'good big-line');
      await addTime('Fortress', res.time);
    } else {
      addLine(`NOT ENOUGH RODS &mdash; penalty ${plus(res.penalty)}`, 'bad big-line');
      await addTime('Fortress', f.baseTime);
      await addTime('&nbsp;&nbsp;more blazes', res.penalty, 'penalty');
    }
    await waitPrimary('NEXT ▶');
  }

  // ---- Stage 3: bastion
  async function stageBastion() {
    const d = run.difficulty, b = C.bastion;
    setScreen(stageHeader(3, 'BASTION',
      `Find a bastion: ${pct(b.findChance)}. Otherwise hunt endermen: +${fmt(b.noBastionPenalty)}<br>
       If you loot a bastion, death chance: ${pct(b.deathChance[d])} &rarr; +${fmt(b.deathPenalty[d])} to run back`));
    await waitPrimary('SEARCH');

    const res = Sim.stageBastion(d, Math.random);
    run.stages.bastion = res;
    const search = addLine('Searching<span class="dots"></span>');
    await sleep(900);
    search.innerHTML = res.found ? 'Bastion <b class="good">FOUND</b>' : 'No bastion in sight&hellip; <b class="bad">ENDERMEN TIME</b>';
    if (!res.found) {
      await addTime('Bastion', b.baseTime);
      await addTime('&nbsp;&nbsp;endermen', res.penalty, 'penalty');
      await waitPrimary('NEXT ▶');
      return;
    }
    await sleep(400);
    const loot = addLine('Looting<span class="dots"></span>');
    await sleep(1000);
    if (res.died) {
      loot.innerHTML = '<b class="bad">YOU DIED!</b> Piglin brutes don&rsquo;t mess around.';
      addLine(`Run back penalty ${plus(res.penalty)}`, 'bad');
      await addTime('Bastion', b.baseTime);
      await addTime('&nbsp;&nbsp;death', res.penalty, 'penalty');
    } else {
      loot.innerHTML = 'Got the pearls and <b class="good">SURVIVED</b>';
      await addTime('Bastion', res.time);
    }
    await waitPrimary('NEXT ▶');
  }

  // ---- Stage 4: stronghold
  async function stageStronghold() {
    const s = C.stronghold;
    setScreen(stageHeader(4, 'STRONGHOLD',
      `Blind travel + eye triangulation.<br>Travel time ~ Normal(&mu; = ${fmt(s.mean)}, &sigma; = ${s.sd * 60}s)`));
    await waitPrimary('THROW EYES');
    const res = Sim.stageStronghold(Math.random);
    run.stages.stronghold = res;
    const l = addLine('Following the eyes<span class="dots"></span>');
    await sleep(900);
    const z = (res.time - s.mean) / s.sd;
    l.innerHTML = `Portal room found: <b>${plus(res.time)}</b> <span class="dim">(z = ${z >= 0 ? '+' : ''}${z.toFixed(2)})</span>`;
    await addTime('Stronghold', res.time);
    await waitPrimary('NEXT ▶');
  }

  // ---- Stage 5: dragon
  async function stageDragon() {
    const d = run.difficulty;
    const [lo, hi] = C.dragon.ranges[d];
    const step = C.dragon.step;
    const opts = [];
    for (let t = lo; t <= hi + 1e-9; t += step) opts.push(t);
    setScreen(stageHeader(5, 'THE END',
      `The dragon perches at a random time.<br>Uniform over {${opts.map(o => o.toFixed(1)).join(', ')}} min &rarr; each ${pct(1 / opts.length)}`));
    await waitPrimary('FIGHT DRAGON');

    const res = Sim.stageDragon(d, Math.random);
    run.stages.dragon = res;
    const row = addLine('', 'wheel');
    const cells = opts.map(o => {
      const c = document.createElement('span');
      c.className = 'slot';
      c.textContent = fmt(o).slice(0, -4);
      row.appendChild(c);
      return c;
    });
    const target = opts.findIndex(o => Math.abs(o - res.time) < 1e-9);
    // Roulette: spin a few laps, slowing down, land on the result.
    const total = opts.length * 3 + target;
    for (let i = 0; i <= total; i++) {
      cells.forEach(c => c.classList.remove('lit'));
      cells[i % opts.length].classList.add('lit');
      await sleep(40 + 220 * (i / total) ** 3);
    }
    cells[target].classList.add('picked');
    addLine(`Dragon perched! One-cycled in <b>${plus(res.time)}</b>`);
    await addTime('Dragon', res.time);
    await waitPrimary('FINISH ▶');
  }

  // ---- Results + leaderboard entry
  async function finish() {
    const t = Sim.ticketsFor(run.total);
    Object.assign(run, t);
    const row = Store.runToRow(run);
    Store.addRun(row);

    const lb = Store.leaderboard();
    const rankAll = lb.filter(r => r.total < run.total).length + 1;
    const z = t.z;

    setScreen(`
      <div class="stage-tag">RUN COMPLETE</div>
      <h1>FINAL TIME</h1>
      <div class="final-time">${fmt(run.total)}</div>
      <div class="stats-grid">
        <div><span class="label">DIFFICULTY</span><span class="diff ${DIFF_CLASS[run.difficulty]}">${D[run.difficulty].toUpperCase()}</span></div>
        <div><span class="label">Z-SCORE</span><span>${z >= 0 ? '+' : ''}${z.toFixed(2)}</span></div>
        <div><span class="label">FASTER THAN</span><span>${pct(1 - t.percentileFaster)}</span></div>
        <div><span class="label">BOARD RANK</span><span>#${rankAll}</span></div>
      </div>
      <div class="tickets">
        <div class="ticket-count">${t.tickets}</div>
        <div class="ticket-label">TICKET${t.tickets === 1 ? '' : 'S'}</div>
      </div>
      <form id="name-form" class="name-form" autocomplete="off">
        <label for="name">ENTER YOUR NAME</label>
        <input id="name" maxlength="12" required pattern=".*\\S.*" placeholder="AAA">
        <div class="row">
          <button class="btn primary" type="submit">SAVE SCORE</button>
          <button class="btn ghost" type="button" id="skip">SKIP</button>
        </div>
      </form>
      <div class="body"></div>`);

    const input = $('#name');
    input.focus();
    await new Promise(resolve => {
      $('#name-form').addEventListener('submit', e => {
        e.preventDefault();
        const name = input.value.trim().toUpperCase().slice(0, 12);
        if (!name) return;
        Store.addScore({ ...row, name });
        Store.nameRun(row.date, name);
        lbFilter = 'all';
        renderLeaderboard(row.date);
        resolve();
      });
      $('#skip').addEventListener('click', resolve);
    });
    $('#name-form').remove();
    await waitPrimary('PLAY AGAIN');
    title();
  }

  // ---------------------------------------------------------------- sidebar
  function renderTicketChart() {
    const rows = Sim.ticketChart();
    $('#ticket-chart').innerHTML =
      '<tr><th>TIME</th><th>TIX</th></tr>' +
      rows.map((r, i) => {
        const prev = i === 0 ? null : rows[i - 1].under;
        const range = r.under === Infinity ? `&ge; ${fmt(prev).slice(0, -4)}` : `&lt; ${fmt(r.under).slice(0, -4)}`;
        return `<tr><td>${range}</td><td>${r.tickets}</td></tr>`;
      }).join('');
  }

  function renderLeaderboard(highlightDate) {
    const tabs = [['all', 'ALL'], ...D.map(d => [d, d[0]])];
    $('#lb-tabs').innerHTML = tabs.map(([k, l]) =>
      `<button class="tab ${lbFilter === k ? 'active' : ''}" data-k="${k}" title="${k}">${l}</button>`).join('');
    $('#lb-tabs').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
      lbFilter = b.dataset.k;
      renderLeaderboard(highlightDate);
    }));

    const rows = Store.leaderboard().filter(r => lbFilter === 'all' || r.difficulty === lbFilter).slice(0, 10);
    $('#leaderboard').innerHTML = rows.length
      ? rows.map(r => `
          <li class="${r.date === highlightDate ? 'me' : ''}">
            <span class="name">${esc(r.name)}</span>
            <span class="d ${DIFF_CLASS[D.indexOf(r.difficulty)]}">${r.difficulty[0]}</span>
            <span class="t">${fmt(r.total)}</span>
          </li>`).join('')
      : '<li class="empty">NO SCORES YET</li>';
  }

  renderTicketChart();
  renderLeaderboard();
  title();
})();
