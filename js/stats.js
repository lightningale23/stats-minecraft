(function () {
  'use strict';

  const { Sim, Store } = globalThis;
  const D = Sim.DIFFICULTIES;
  const $ = s => document.querySelector(s);
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const COLORS = () => [css('--peaceful'), css('--easy'), css('--normal'), css('--hard')];

  const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  const sd = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const f2 = x => x.toFixed(2);
  const p1 = x => `${(x * 100).toFixed(1)}%`;

  function simulate(n) {
    const runs = new Array(n);
    for (let i = 0; i < n; i++) {
      const r = Sim.simulateRun(Math.random);
      runs[i] = { d: r.difficulty, t: r.total, tix: r.tickets, fort: r.stages.fortress.success, found: r.stages.bastion.found, died: r.stages.bastion.died };
    }
    return runs;
  }

  function render(runs) {
    const times = runs.map(r => r.t);
    const sorted = [...times].sort((a, b) => a - b);
    const m = mean(times), s = sd(times);
    const ref = Sim.CONFIG.reference;
    const off = Math.abs(m - ref.mean) > 0.1 || Math.abs(s - ref.sd) > 0.1;
    $('#fit').innerHTML = `
      <p>Simulated: mean <b>${f2(m)}</b> min, SD <b>${f2(s)}</b> min &middot;
      min ${f2(sorted[0])}, median ${f2(q(sorted, .5))}, max ${f2(sorted.at(-1))}<br>
      Ticket reference in config: N(${ref.mean}, ${ref.sd}&sup2;)
      ${off ? '<b class="bad"> &larr; out of date: update CONFIG.reference</b>' : '<span class="good"> &check; matches</span>'}</p>`;

    drawHistogram(runs, ref);

    // By difficulty
    const head = ['Difficulty', 'Share', 'Mean', 'SD', 'p10', 'Median', 'p90', 'E[tickets]', 'SD tickets', 'P(10 tix)', 'P(≤2 tix)', 'Fortress fail', 'No bastion', 'Died'];
    let rows = '';
    for (let d = 0; d < 4; d++) {
      const rs = runs.filter(r => r.d === d);
      const t = rs.map(r => r.t).sort((a, b) => a - b);
      const tk = rs.map(r => r.tix);
      rows += `<tr><td class="${D[d].toLowerCase()}">${D[d]}</td><td>${p1(rs.length / runs.length)}</td>
        <td>${f2(mean(t))}</td><td>${f2(sd(t))}</td><td>${f2(q(t, .1))}</td><td>${f2(q(t, .5))}</td><td>${f2(q(t, .9))}</td>
        <td>${f2(mean(tk))}</td><td>${f2(sd(tk))}</td>
        <td>${p1(tk.filter(x => x === 10).length / tk.length)}</td><td>${p1(tk.filter(x => x <= 2).length / tk.length)}</td>
        <td>${p1(rs.filter(r => !r.fort).length / rs.length)}</td><td>${p1(rs.filter(r => !r.found).length / rs.length)}</td>
        <td>${p1(rs.filter(r => r.died).length / rs.length)}</td></tr>`;
    }
    const allTk = runs.map(r => r.tix);
    rows += `<tr><td><b>All</b></td><td>100%</td><td>${f2(m)}</td><td>${f2(s)}</td><td>${f2(q(sorted, .1))}</td><td>${f2(q(sorted, .5))}</td><td>${f2(q(sorted, .9))}</td>
      <td>${f2(mean(allTk))}</td><td>${f2(sd(allTk))}</td><td>${p1(allTk.filter(x => x === 10).length / allTk.length)}</td><td>${p1(allTk.filter(x => x <= 2).length / allTk.length)}</td><td></td><td></td><td></td></tr>`;
    $('#by-diff').innerHTML = `<tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows}`;

    // Ticket distribution
    let tix = `<tr><th>Tickets</th>${D.map(d => `<th>${d}</th>`).join('')}<th>All</th></tr>`;
    for (let k = 10; k >= 1; k--) {
      tix += `<tr><td>${k}</td>${[0, 1, 2, 3].map(d => {
        const rs = runs.filter(r => r.d === d);
        return `<td>${p1(rs.filter(r => r.tix === k).length / rs.length)}</td>`;
      }).join('')}<td>${p1(allTk.filter(x => x === k).length / allTk.length)}</td></tr>`;
    }
    $('#tix').innerHTML = tix;
  }

  function drawHistogram(runs, ref) {
    const cv = $('#hist');
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const bin = 0.25, lo = 4, hi = 22;
    const nb = Math.round((hi - lo) / bin);
    const pad = { l: 40, r: 10, t: 10, b: 28 };
    const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
    const x = t => pad.l + (t - lo) / (hi - lo) * pw;

    const counts = [0, 1, 2, 3].map(() => new Array(nb).fill(0));
    for (const r of runs) {
      const b = Math.floor((r.t - lo) / bin);
      if (b >= 0 && b < nb) counts[r.d][b]++;
    }
    // Density (per minute) of the overall distribution, stacked by difficulty.
    const dens = c => c / runs.length / bin;
    let maxY = 0;
    for (let b = 0; b < nb; b++) maxY = Math.max(maxY, dens(counts[0][b] + counts[1][b] + counts[2][b] + counts[3][b]));
    maxY = Math.max(maxY, 1 / (ref.sd * Math.sqrt(2 * Math.PI))) * 1.1;
    const y = v => pad.t + ph - v / maxY * ph;

    // Ticket bands
    const chart = Sim.ticketChart();
    ctx.font = '10px ui-monospace, monospace';
    let prev = lo;
    chart.forEach((row, i) => {
      const end = Math.min(hi, row.under);
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(x(prev), pad.t, x(end) - x(prev), ph);
      ctx.fillStyle = css('--muted');
      ctx.fillText(String(row.tickets), (x(prev) + x(end)) / 2 - 4, pad.t + 12);
      prev = end;
    });

    // Stacked bars
    const colors = COLORS();
    for (let b = 0; b < nb; b++) {
      let base = 0;
      for (let d = 0; d < 4; d++) {
        const v = dens(counts[d][b]);
        if (!v) continue;
        ctx.fillStyle = colors[d];
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x(lo + b * bin) + 0.5, y(base + v), Math.max(1, x(lo + (b + 1) * bin) - x(lo + b * bin) - 1), y(base) - y(base + v));
        base += v;
      }
    }
    ctx.globalAlpha = 1;

    // Reference normal curve
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let t = lo; t <= hi; t += 0.05) {
      const v = Math.exp(-0.5 * ((t - ref.mean) / ref.sd) ** 2) / (ref.sd * Math.sqrt(2 * Math.PI));
      t === lo ? ctx.moveTo(x(t), y(v)) : ctx.lineTo(x(t), y(v));
    }
    ctx.stroke();

    // Axis
    ctx.fillStyle = css('--muted');
    ctx.strokeStyle = css('--line');
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.l, pad.t + ph); ctx.lineTo(pad.l + pw, pad.t + ph); ctx.stroke();
    for (let t = lo; t <= hi; t += 2) ctx.fillText(`${t}m`, x(t) - 8, H - 8);

    $('#legend').innerHTML = D.map((d, i) => `<span style="color:${colors[i]}">${d}</span>`).join('') +
      '<span style="color:#fff">Reference normal (tickets)</span><span class="dim">Bands = ticket count</span>';
  }

  function renderReal() {
    const runs = Store.runs();
    const head = '<tr><th>Difficulty</th><th>Runs</th><th>Mean time</th><th>SD</th><th>Best</th><th>E[tickets]</th></tr>';
    const row = (label, rs) => {
      const t = rs.map(r => r.total);
      return `<tr><td>${label}</td><td>${rs.length}</td><td>${rs.length ? f2(mean(t)) : '-'}</td><td>${rs.length > 1 ? f2(sd(t)) : '-'}</td>
        <td>${rs.length ? Sim.formatTime(Math.min(...t)) : '-'}</td><td>${rs.length ? f2(mean(rs.map(r => r.tickets))) : '-'}</td></tr>`;
    };
    $('#real').innerHTML = head + D.map(d => row(d, runs.filter(r => r.difficulty === d))).join('') + row('<b>All</b>', runs);
  }

  const replacer = (k, v) => (v === Infinity ? 'Infinity' : v);
  // Pretty-print, but keep short arrays like [0.1, 0.2, 0.3, 0.4] on one line.
  $('#config').textContent = JSON.stringify(Sim.CONFIG, replacer, 2)
    .replace(/\[\s+([^\[\]{}]*?)\s+\]/g, (_, inner) => `[${inner.split(/,\s*/).join(', ')}]`);

  $('#go').addEventListener('click', () => {
    const n = Number($('#n').value);
    $('#status').textContent = 'Simulating…';
    setTimeout(() => {
      const t0 = performance.now();
      const runs = simulate(n);
      render(runs);
      $('#status').textContent = `${n.toLocaleString()} runs in ${((performance.now() - t0) / 1000).toFixed(1)}s`;
    }, 20);
  });

  const stamp = () => new Date().toISOString().slice(0, 10);
  $('#export-runs').addEventListener('click', () => Store.download(`speedrun-runs-${stamp()}.csv`, Store.toCSV(Store.runs())));
  $('#export-lb').addEventListener('click', () => Store.download(`speedrun-leaderboard-${stamp()}.csv`, Store.toCSV(Store.leaderboard())));
  $('#clear-lb').addEventListener('click', () => { if (confirm('Clear the leaderboard on this device?')) { Store.clearLeaderboard(); } });
  $('#clear-runs').addEventListener('click', () => { if (confirm('Clear all recorded runs on this device?')) { Store.clearRuns(); renderReal(); } });

  renderReal();
  $('#go').click();
})();
