/*
 * Exact (theoretical) probability model of one game, for the report.
 *
 * Round 1: the seed. seed mod 4 picks the difficulty, each with P = 1/4.
 * Round 2: the run. Its discrete randomizers depend on the difficulty:
 *   Fortress   rods ~ Binomial(n_d, 0.5), pass if rods >= 2
 *   Bastion    found (0.8) -> survive / die (death chance depends on d)
 *              not found (0.2) -> hunt endermen
 *   Dragon     uniform over 5 perch times (range depends on d)
 * plus two continuous travel times (overworld, stronghold), both normal.
 *
 * Every leaf of the tree (difficulty x fortress x bastion x dragon) fixes a
 * constant time c. The two normal travel times add up to
 *   O + S ~ N(mu_O + mu_S, sqrt(sd_O^2 + sd_S^2))
 * so the finish time on a leaf is c + N(mu, sigma), and the chance of each
 * ticket count is an area under that normal curve.
 *
 * (The game clamps very short travel times to a minimum. That affects under
 * 1% of runs and is ignored here; the Monte Carlo check shows it is negligible.)
 */
(function (root) {
  'use strict';

  const Sim = root.Sim || (typeof require !== 'undefined' ? require('./sim.js') : null);

  function compute({ strategy = 'raid', cfg = Sim.CONFIG } = {}) {
    const D = Sim.DIFFICULTIES;
    const o = cfg.overworld, s = cfg.stronghold, f = cfg.fortress, b = cfg.bastion;
    const mu = o.mean + s.mean;
    const sigma = Math.sqrt(o.sd ** 2 + s.sd ** 2);

    // Ticket intervals [lo, hi) in minutes, k = 10 ... 1
    const chart = Sim.ticketChart(cfg);
    const intervals = chart.map((r, i) => ({ k: r.tickets, lo: i === 0 ? -Infinity : chart[i - 1].under, hi: r.under }));
    const K = cfg.maxTickets;

    const pTickets = c => {
      const pk = new Array(K + 1).fill(0);
      intervals.forEach(({ k, lo, hi }) => {
        const a = lo === -Infinity ? 0 : Sim.phi((lo - c - mu) / sigma);
        const z = hi === Infinity ? 1 : Sim.phi((hi - c - mu) / sigma);
        pk[k] = Math.max(0, z - a);
      });
      return pk;
    };

    const leaves = [];
    const byDiff = [];
    for (let d = 0; d < 4; d++) {
      const n = f.blazes[d];
      const pPass = Sim.binomAtLeast(n, f.rodChance, f.rodsNeeded);
      const fortress = [
        { key: 'pass', label: `≥${f.rodsNeeded} rods`, p: pPass, time: f.baseTime },
        { key: 'fail', label: `<${f.rodsNeeded} rods`, p: 1 - pPass, time: f.baseTime + f.failPenalty[d] },
      ];
      const pd = b.deathChance[d];
      const bastion = strategy === 'barter'
        ? [
          { key: 'barter', label: 'Barter', p: b.findChance, cond: b.findChance, time: b.baseTime + pd * b.deathPenalty[d] },
          { key: 'ender', label: 'Endermen', p: 1 - b.findChance, cond: 1 - b.findChance, time: b.baseTime + b.noBastionPenalty },
        ]
        : [
          { key: 'survive', label: 'Raid · survive', p: b.findChance * (1 - pd), cond: 1 - pd, time: b.baseTime },
          { key: 'die', label: 'Raid · die', p: b.findChance * pd, cond: pd, time: b.baseTime + b.deathPenalty[d] },
          { key: 'ender', label: 'Endermen', p: 1 - b.findChance, cond: 1 - b.findChance, time: b.baseTime + b.noBastionPenalty },
        ];
      const [lo, hi] = cfg.dragon.ranges[d];
      const dragons = [];
      for (let t = lo; t <= hi + 1e-9; t += cfg.dragon.step) dragons.push(t);
      const pDragon = 1 / dragons.length;

      const dLeaves = [];
      fortress.forEach(fo => bastion.forEach(ba => dragons.forEach(dr => {
        const p = 0.25 * fo.p * ba.p * pDragon;
        const c = fo.time + ba.time + dr;
        const pk = pTickets(c);
        const eTix = pk.reduce((a, v, k) => a + k * v, 0);
        const leaf = {
          d, difficulty: D[d], fortress: fo, bastion: ba, dragon: dr, pDragon,
          p, c, eTime: c + mu, pk, eTix,
        };
        leaves.push(leaf);
        dLeaves.push(leaf);
      })));

      // P(tickets = k | difficulty)
      const pk = new Array(K + 1).fill(0);
      dLeaves.forEach(l => l.pk.forEach((v, k) => { pk[k] += v * l.p / 0.25; }));
      const E = pk.reduce((a, v, k) => a + k * v, 0);
      const SD = Math.sqrt(pk.reduce((a, v, k) => a + v * (k - E) ** 2, 0));
      const eTime = dLeaves.reduce((a, l) => a + l.p / 0.25 * l.eTime, 0);
      byDiff.push({ d, n, pPass, fortress, bastion, dragons, pDragon, pk, E, SD, eTime });
    }

    const pk = new Array(K + 1).fill(0);
    leaves.forEach(l => l.pk.forEach((v, k) => { pk[k] += v * l.p; }));
    const E = pk.reduce((a, v, k) => a + k * v, 0);
    const SD = Math.sqrt(pk.reduce((a, v, k) => a + v * (k - E) ** 2, 0));

    // finish time: law of total variance
    const timeMean = leaves.reduce((a, l) => a + l.p * l.eTime, 0);
    const timeVar = leaves.reduce((a, l) => a + l.p * (sigma ** 2 + l.eTime ** 2), 0) - timeMean ** 2;

    return {
      strategy, mu, sigma, intervals, leaves, byDiff, pk, E, SD,
      timeMean, timeSD: Math.sqrt(timeVar),
      totalP: leaves.reduce((a, l) => a + l.p, 0),
    };
  }

  // P(tickets >= g)
  const pGood = (model, g) => model.pk.reduce((a, v, k) => a + (k >= g ? v : 0), 0);

  const Theory = { compute, pGood };
  if (typeof module !== 'undefined' && module.exports) module.exports = Theory;
  else root.Theory = Theory;
})(typeof globalThis !== 'undefined' ? globalThis : this);
