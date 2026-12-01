#!/usr/bin/env node
/*
 * Balancing script: simulates many runs with the model in js/sim.js and prints
 * the reference normal distribution (mean, sd) plus per-difficulty outcomes.
 *
 *   node tools/balance.js            # 200,000 runs
 *   node tools/balance.js 1000000    # more runs
 */
const Sim = require('../js/sim.js');

const N = Number(process.argv[2]) || 200000;

// Reproducible PRNG (mulberry32) so results don't jump around between runs.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(12345);

// Uniform 64-bit seed from the same PRNG.
function seedFrom(rng) {
  let x = 0n;
  for (let i = 0; i < 4; i++) x = (x << 16n) | BigInt(Math.floor(rng() * 65536));
  return BigInt.asIntN(64, x);
}

const runs = [];
for (let i = 0; i < N; i++) runs.push(Sim.simulateRun(rng, Sim.CONFIG, seedFrom(rng)));

const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const skew = a => { const m = mean(a), s = sd(a); return mean(a.map(x => ((x - m) / s) ** 3)); };

const times = runs.map(r => r.total);
const sorted = [...times].sort((a, b) => a - b);
const fit = { mean: mean(times), sd: sd(times) };

console.log(`\nRuns: ${N}`);
console.log(`Fitted reference normal:  mean = ${fit.mean.toFixed(3)} min,  sd = ${fit.sd.toFixed(3)} min,  skew = ${skew(times).toFixed(3)}`);
console.log(`Overall: min ${sorted[0].toFixed(2)}  p1 ${q(sorted, .01).toFixed(2)}  p10 ${q(sorted, .1).toFixed(2)}  median ${q(sorted, .5).toFixed(2)}  p90 ${q(sorted, .9).toFixed(2)}  p99 ${q(sorted, .99).toFixed(2)}  max ${sorted.at(-1).toFixed(2)}`);
const cur = Sim.CONFIG.reference;
if (Math.abs(cur.mean - fit.mean) > 0.05 || Math.abs(cur.sd - fit.sd) > 0.05) {
  console.log(`!! CONFIG.reference is { mean: ${cur.mean}, sd: ${cur.sd} } — update it to { mean: ${fit.mean.toFixed(2)}, sd: ${fit.sd.toFixed(2)} }`);
}

// Score tickets against the FITTED reference so the table reflects a balanced config.
const cfg = { ...Sim.CONFIG, reference: { mean: +fit.mean.toFixed(2), sd: +fit.sd.toFixed(2) } };
for (const r of runs) Object.assign(r, Sim.ticketsFor(r.total, cfg));

const allTickets = runs.map(r => r.tickets);
const medianTickets = [...allTickets].sort((a, b) => a - b)[Math.floor(allTickets.length / 2)];

const rows = [];
for (let d = 0; d < 4; d++) {
  const rs = runs.filter(r => r.difficulty === d);
  const t = rs.map(r => r.total), tk = rs.map(r => r.tickets);
  const ts = [...t].sort((a, b) => a - b);
  const dist = Array.from({ length: 10 }, (_, i) => rs.filter(r => r.tickets === i + 1).length / rs.length);
  rows.push({
    Difficulty: Sim.DIFFICULTIES[d],
    share: (rs.length / N).toFixed(3),
    'mean t': mean(t).toFixed(2),
    'sd t': sd(t).toFixed(2),
    'p10 t': q(ts, .1).toFixed(2),
    'p90 t': q(ts, .9).toFixed(2),
    'E[tix]': mean(tk).toFixed(2),
    'SD tix': sd(tk).toFixed(2),
    'P(10)': dist[9].toFixed(3),
    'P(>=8)': (dist[7] + dist[8] + dist[9]).toFixed(3),
    'P(<=2)': (dist[0] + dist[1]).toFixed(3),
    'P(4-7)': (dist[3] + dist[4] + dist[5] + dist[6]).toFixed(3),
    'fort fail': (rs.filter(r => !r.stages.fortress.success).length / rs.length).toFixed(3),
    'no bastion': (rs.filter(r => !r.stages.bastion.found).length / rs.length).toFixed(3),
    death: (rs.filter(r => r.stages.bastion.died).length / rs.length).toFixed(3),
  });
}
console.log(`\nOverall E[tickets] = ${mean(allTickets).toFixed(2)}, median tickets = ${medianTickets}`);
console.table(rows);

// Text histogram of finish times by difficulty (1-minute bins).
console.log('\nFinish-time histogram (share of runs per 1-min bin):');
const lo = Math.floor(sorted[0]), hi = Math.ceil(sorted.at(-1));
console.log('min   ' + Sim.DIFFICULTIES.map(s => s.padEnd(9)).join(' ') + 'All');
for (let b = lo; b < hi; b++) {
  const cells = [0, 1, 2, 3].map(d => {
    const rs = runs.filter(r => r.difficulty === d);
    return (rs.filter(r => r.total >= b && r.total < b + 1).length / rs.length * 100).toFixed(1).padStart(5) + '%   ';
  });
  const all = (runs.filter(r => r.total >= b && r.total < b + 1).length / N * 100).toFixed(1).padStart(5) + '%';
  console.log(String(b).padStart(3) + '   ' + cells.join(' ') + all);
}
