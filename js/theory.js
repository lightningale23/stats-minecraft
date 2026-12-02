/*
 * Exact (theoretical) probability model of one game, for the report.
 *
 * Round 1: the seed. seed mod 4 picks the difficulty, each with P = 1/4.
 * Round 2: the run, in the order it is played:
 *   Overworld  travel time, a normal distribution limited to 27 values
 *   Fortress   rods ~ Binomial(n_d, 0.5), pass if rods >= 2
 *   Bastion    found (0.8) -> survive / die (death chance depends on d)
 *              not found (0.2) -> hunt endermen
 *   Stronghold travel time, a normal distribution limited to 27 values
 *   Dragon     uniform over 5 perch times (range depends on d)
 *
 * Every randomizer is discrete, so the game has a finite number of paths:
 *   4 x 27 x 2 x 3 x 27 x 5 = 87,480
 * Each path fixes the finish time exactly, and so the number of tickets.
 * P(path) comes from the multiplication rule, and P(tickets = k) is the sum of
 * P(path) over the paths that win k tickets.
 */
(function (root) {
  'use strict';

  const Sim = root.Sim || (typeof require !== 'undefined' ? require('./sim.js') : null);

  function compute({ cfg = Sim.CONFIG } = {}) {
    const D = Sim.DIFFICULTIES;
    const f = cfg.fortress, b = cfg.bastion;
    const K = cfg.maxTickets;
    const overworld = Sim.discreteNormal(cfg.overworld);
    const stronghold = Sim.discreteNormal(cfg.stronghold);

    // Ticket intervals [lo, hi) in minutes, k = 10 ... 1
    const chart = Sim.ticketChart(cfg);
    const intervals = chart.map((r, i) => ({ k: r.tickets, lo: i === 0 ? -Infinity : chart[i - 1].under, hi: r.under }));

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
      const bastion = [
        { key: 'survive', label: 'Raid · survive', p: b.findChance * (1 - pd), cond: 1 - pd, time: b.baseTime },
        { key: 'die', label: 'Raid · die', p: b.findChance * pd, cond: pd, time: b.baseTime + b.deathPenalty[d] },
        { key: 'ender', label: 'Endermen', p: 1 - b.findChance, cond: 1, time: b.baseTime + b.noBastionPenalty },
      ];
      const [lo, hi] = cfg.dragon.ranges[d];
      const dragons = [];
      for (let t = lo; t <= hi + 1e-9; t += cfg.dragon.step) dragons.push(t);
      const pDragon = 1 / dragons.length;

      const pk = new Array(K + 1).fill(0);
      let eTime = 0;
      const first = leaves.length;
      overworld.forEach(ow => fortress.forEach(fo => bastion.forEach(ba => stronghold.forEach(sh => dragons.forEach(dr => {
        const p = 0.25 * ow.p * fo.p * ba.p * sh.p * pDragon;
        const time = ow.time + fo.time + ba.time + sh.time + dr;
        const t = Sim.ticketsFor(time, cfg);
        leaves.push({ d, difficulty: D[d], overworld: ow, fortress: fo, bastion: ba, stronghold: sh, dragon: dr, pDragon, p, time, z: t.z, phi: t.percentileFaster, tickets: t.tickets });
        pk[t.tickets] += p / 0.25;
        eTime += p / 0.25 * time;
      })))));

      // P(tickets = k | difficulty)
      const E = pk.reduce((a, v, k) => a + k * v, 0);
      const SD = Math.sqrt(pk.reduce((a, v, k) => a + v * (k - E) ** 2, 0));
      byDiff.push({ d, n, pPass, fortress, bastion, dragons, pDragon, pk, E, SD, eTime, first, count: leaves.length - first });
    }

    const pk = new Array(K + 1).fill(0);
    let timeMean = 0, timeSq = 0, totalP = 0;
    for (const l of leaves) {
      pk[l.tickets] += l.p;
      timeMean += l.p * l.time;
      timeSq += l.p * l.time ** 2;
      totalP += l.p;
    }
    const E = pk.reduce((a, v, k) => a + k * v, 0);
    const SD = Math.sqrt(pk.reduce((a, v, k) => a + v * (k - E) ** 2, 0));

    return {
      overworld, stronghold, intervals, leaves, byDiff, pk, E, SD,
      timeMean, timeSD: Math.sqrt(timeSq - timeMean ** 2), totalP,
    };
  }

  // Mean and SD of one discrete travel-time distribution
  function moments(values) {
    const m = values.reduce((a, v) => a + v.p * v.time, 0);
    return { mean: m, sd: Math.sqrt(values.reduce((a, v) => a + v.p * (v.time - m) ** 2, 0)) };
  }

  // P(tickets >= g)
  const pGood = (model, g) => model.pk.reduce((a, v, k) => a + (k >= g ? v : 0), 0);

  const Theory = { compute, pGood, moments };
  if (typeof module !== 'undefined' && module.exports) module.exports = Theory;
  else root.Theory = Theory;
})(typeof globalThis !== 'undefined' ? globalThis : this);
