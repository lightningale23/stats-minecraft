/*
 * Local persistence. GitHub Pages is static hosting (no server), so the
 * leaderboard and run history live in this browser's localStorage. On an
 * arcade booth running on one computer that's exactly what you want.
 */
(function (root) {
  'use strict';

  const LB_KEY = 'mcsr-sim.leaderboard.v1';
  const RUNS_KEY = 'mcsr-sim.runs.v1';

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)) || []; } catch (e) { return []; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  // Flatten a simulated run into a plain row (BigInt seed -> string).
  function runToRow(run, extra = {}) {
    const s = run.stages;
    return {
      date: new Date().toISOString(),
      seed: run.seed.toString(),
      difficulty: root.Sim.DIFFICULTIES[run.difficulty],
      overworld: +s.overworld.time.toFixed(3),
      blazes: s.fortress.blazes,
      rods: s.fortress.rods,
      fortressPass: s.fortress.success,
      fortress: +s.fortress.time.toFixed(3),
      bastionFound: s.bastion.found,
      bastionChoice: !s.bastion.found ? '' : s.bastion.bartered ? 'barter' : 'raid',
      died: s.bastion.died,
      bastion: +s.bastion.time.toFixed(3),
      stronghold: +s.stronghold.time.toFixed(3),
      dragon: +s.dragon.time.toFixed(3),
      total: +run.total.toFixed(3),
      z: +run.z.toFixed(3),
      tickets: run.tickets,
      ...extra,
    };
  }

  const Store = {
    leaderboard() { return load(LB_KEY).sort((a, b) => a.total - b.total); },
    addScore(row) { const lb = load(LB_KEY); lb.push(row); save(LB_KEY, lb); },
    clearLeaderboard() { save(LB_KEY, []); },

    runs() { return load(RUNS_KEY); },
    addRun(row) { const r = load(RUNS_KEY); r.push(row); save(RUNS_KEY, r); },
    nameRun(date, name) {
      const r = load(RUNS_KEY);
      const row = r.find(x => x.date === date);
      if (row) { row.name = name; save(RUNS_KEY, r); }
    },
    clearRuns() { save(RUNS_KEY, []); },

    runToRow,

    toCSV(rows) {
      if (!rows.length) return '';
      const cols = Array.from(rows.reduce((set, r) => { Object.keys(r).forEach(k => set.add(k)); return set; }, new Set()));
      const esc = v => {
        const s = v === undefined || v === null ? '' : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n');
    },

    download(filename, text) {
      const blob = new Blob([text], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    },
  };

  root.Store = Store;
})(globalThis);
