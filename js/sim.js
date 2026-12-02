/*
 * Minecraft Speedrun Simulator — core probability model.
 *
 * Everything that affects balance lives in CONFIG below. This file is shared by
 * the web app (index.html, stats.html) and the Node balancing script
 * (tools/balance.js), so the game and the analysis always use the same model.
 *
 * All times are in MINUTES.
 */
(function (root) {
  'use strict';

  const DIFFICULTIES = ['Peaceful', 'Easy', 'Normal', 'Hard'];

  const CONFIG = {
    // ---- Stage 0: Overworld (spawn -> nether portal). Execution noise only. ----
    // A normal distribution limited to 27 discrete values: z is rounded to the
    // nearest 0.25 SD and kept within ±3.25 SD (the tails fold into the end values).
    overworld: { mean: 3.0, sd: 0.5, zStep: 0.25, values: 27 },

    // ---- Stage 1: Fortress. Kill N blazes, each drops a rod with p = 0.5. ----
    // Need at least `rodsNeeded` rods. Rods ~ Binomial(blazes, rodChance).
    fortress: {
      blazes: [6, 5, 4, 3],           // Peaceful, Easy, Normal, Hard
      rodChance: 0.5,
      rodsNeeded: 2,
      baseTime: 1.0,                  // time to find fortress + fight
      failPenalty: [1.5, 2.0, 2.5, 3.0], // extra time hunting more blazes if < 2 rods
    },

    // ---- Stage 2: Bastion (pearls). ----
    bastion: {
      findChance: 0.8,                // same for every difficulty
      baseTime: 1.0,                  // trading/looting time (also paid when hunting endermen)
      noBastionPenalty: 1.5,          // extra time killing endermen for pearls instead
      deathChance: [0.10, 0.20, 0.30, 0.40],
      deathPenalty: [3.0, 4.0, 5.0, 6.0], // run back from spawn + re-gear
    },

    // ---- Stage 3: Stronghold travel (blind travel + triangulation). ----
    // Same 27-value discrete normal as the overworld.
    stronghold: { mean: 1.5, sd: 0.4, zStep: 0.25, values: 27 },

    // ---- Stage 4: Dragon. Uniform over {min, min+0.5, ..., max}. ----
    dragon: {
      ranges: [[4, 6], [3, 5], [2, 4], [1, 3]],
      step: 0.5,
    },

    // ---- Tickets ----
    // Reference normal distribution of finish times, fit from a large simulation
    // across all four difficulties (each 25% likely, since seed mod 4 is uniform).
    // Re-run `node tools/balance.js` after changing anything above and paste the
    // printed values here.
    reference: { mean: 12.01, sd: 2.37 },
    maxTickets: 10,
    minTickets: 1,
  };

  // ------------------------------------------------------------------------
  // Random helpers. `rng` is any function returning a float in [0, 1).
  // ------------------------------------------------------------------------
  function normal(rng) {
    // Box–Muller
    let u = 0;
    while (u === 0) u = rng();
    const v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // Normal distribution limited to `values` discrete times. Value i has
  // z_i = (i - half) * zStep and covers z in [z_i - zStep/2, z_i + zStep/2);
  // the two end values also take the tails, so the probabilities sum to 1.
  const tidy = x => Math.round(x * 1e9) / 1e9;
  function discreteNormal({ mean, sd, zStep, values }) {
    const half = (values - 1) / 2;
    const out = [];
    for (let i = 0; i < values; i++) {
      const z = (i - half) * zStep;
      const a = i === 0 ? 0 : phi(z - zStep / 2);
      const b = i === values - 1 ? 1 : phi(z + zStep / 2);
      out.push({ i, z, time: tidy(mean + sd * z), p: b - a });
    }
    return out;
  }

  // Sample: draw a continuous z and round it to the nearest allowed value.
  function sampleDiscreteNormal(rng, cfg) {
    const half = (cfg.values - 1) / 2;
    const i = Math.min(half, Math.max(-half, Math.round(normal(rng) / cfg.zStep))) + half;
    const z = (i - half) * cfg.zStep;
    return { index: i, z, time: tidy(cfg.mean + cfg.sd * z) };
  }

  // Standard normal CDF (Abramowitz & Stegun 7.1.26, |error| < 1.5e-7).
  function phi(z) {
    const sign = z < 0 ? -1 : 1;
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return 0.5 * (1 + sign * y);
  }

  // ------------------------------------------------------------------------
  // Seed: a signed 64-bit integer, like a Minecraft world seed.
  // ------------------------------------------------------------------------
  function randomSeed() {
    const c = root.crypto || (typeof require !== 'undefined' ? require('crypto').webcrypto : null);
    if (c && c.getRandomValues) {
      const a = new BigInt64Array(1);
      c.getRandomValues(a);
      return a[0];
    }
    // Fallback (shouldn't be needed): build from Math.random.
    let x = 0n;
    for (let i = 0; i < 4; i++) x = (x << 16n) | BigInt(Math.floor(Math.random() * 65536));
    return BigInt.asIntN(64, x);
  }

  // Mathematical mod (always 0..3), so negative seeds map evenly too.
  function difficultyFromSeed(seed) {
    return Number(((seed % 4n) + 4n) % 4n);
  }

  // ------------------------------------------------------------------------
  // Stages. Each returns { time, ...details } so the UI can show what happened.
  // ------------------------------------------------------------------------
  function stageOverworld(rng, cfg = CONFIG) {
    return sampleDiscreteNormal(rng, cfg.overworld);
  }

  function stageFortress(d, rng, cfg = CONFIG) {
    const f = cfg.fortress;
    const n = f.blazes[d];
    const drops = [];
    for (let i = 0; i < n; i++) drops.push(rng() < f.rodChance);
    const rods = drops.filter(Boolean).length;
    const success = rods >= f.rodsNeeded;
    return {
      blazes: n, drops, rods, success,
      penalty: success ? 0 : f.failPenalty[d],
      time: f.baseTime + (success ? 0 : f.failPenalty[d]),
    };
  }

  function stageBastion(d, rng, cfg = CONFIG) {
    const b = cfg.bastion;
    const found = rng() < b.findChance;
    if (!found) {
      return { found, died: false, penalty: b.noBastionPenalty, time: b.baseTime + b.noBastionPenalty };
    }
    const died = rng() < b.deathChance[d];
    return { found, died, penalty: died ? b.deathPenalty[d] : 0, time: b.baseTime + (died ? b.deathPenalty[d] : 0) };
  }

  function stageStronghold(rng, cfg = CONFIG) {
    return sampleDiscreteNormal(rng, cfg.stronghold);
  }

  function stageDragon(d, rng, cfg = CONFIG) {
    const [lo, hi] = cfg.dragon.ranges[d];
    const steps = Math.round((hi - lo) / cfg.dragon.step) + 1;
    const k = Math.floor(rng() * steps);
    return { options: steps, time: lo + k * cfg.dragon.step };
  }

  function ticketsFor(time, cfg = CONFIG) {
    const z = (time - cfg.reference.mean) / cfg.reference.sd;
    const p = phi(z); // share of runs (normal approx) that are FASTER than this one
    const raw = cfg.maxTickets - Math.floor(p * cfg.maxTickets);
    const tickets = Math.min(cfg.maxTickets, Math.max(cfg.minTickets, raw));
    return { z, percentileFaster: p, tickets };
  }

  // Inverse of phi by bisection (plenty accurate for display purposes).
  function invPhi(p) {
    let lo = -10, hi = 10;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (phi(mid) < p) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  // Ticket chart: for each ticket count, the finish time you must beat.
  // Returns [{ tickets: 10, under: 9.0 }, ..., { tickets: 1, under: Infinity }].
  function ticketChart(cfg = CONFIG) {
    const { mean, sd } = cfg.reference;
    const n = cfg.maxTickets;
    const rows = [];
    for (let k = n; k >= cfg.minTickets; k--) {
      const p = (n + 1 - k) / n; // phi(z) must be below this to earn k tickets
      rows.push({ tickets: k, under: k === cfg.minTickets ? Infinity : mean + sd * invPhi(p) });
    }
    return rows;
  }

  // P(X >= k) for X ~ Binomial(n, p)
  function binomAtLeast(n, p, k) {
    if (k <= 0) return 1;
    if (k > n) return 0;
    let below = 0;
    for (let i = 0; i < k; i++) below += binomPmf(n, p, i);
    return 1 - below;
  }
  function binomPmf(n, p, k) {
    let c = 1;
    for (let i = 1; i <= k; i++) c = c * (n - k + i) / i;
    return c * p ** k * (1 - p) ** (n - k);
  }

  // Expected time of each stage for a difficulty ("par" for the splits).
  function expectedSplits(d, cfg = CONFIG) {
    const f = cfg.fortress, b = cfg.bastion;
    const pPass = binomAtLeast(f.blazes[d], f.rodChance, f.rodsNeeded);
    const [lo, hi] = cfg.dragon.ranges[d];
    return {
      overworld: cfg.overworld.mean,
      fortress: f.baseTime + (1 - pPass) * f.failPenalty[d],
      bastion: b.baseTime + (1 - b.findChance) * b.noBastionPenalty + b.findChance * b.deathChance[d] * b.deathPenalty[d],
      stronghold: cfg.stronghold.mean,
      dragon: (lo + hi) / 2,
    };
  }

  // One run at a fixed difficulty.
  function runForDifficulty(d, rng = Math.random, cfg = CONFIG) {
    const stages = {
      overworld: stageOverworld(rng, cfg),
      fortress: stageFortress(d, rng, cfg),
      bastion: stageBastion(d, rng, cfg),
      stronghold: stageStronghold(rng, cfg),
      dragon: stageDragon(d, rng, cfg),
    };
    const total = Object.values(stages).reduce((t, st) => t + st.time, 0);
    return { difficulty: d, stages, total, ...ticketsFor(total, cfg) };
  }

  // Full run in one call (used by simulations).
  function simulateRun(rng = Math.random, cfg = CONFIG, seed = null) {
    const s = seed === null ? randomSeed() : seed;
    return { seed: s, ...runForDifficulty(difficultyFromSeed(s), rng, cfg) };
  }

  function formatTime(min) {
    const totalMs = Math.round(min * 60000);
    const m = Math.floor(totalMs / 60000);
    const s = Math.floor((totalMs % 60000) / 1000);
    const ms = totalMs % 1000;
    return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  const Sim = {
    DIFFICULTIES, CONFIG, normal, phi, randomSeed, difficultyFromSeed, discreteNormal,
    stageOverworld, stageFortress, stageBastion, stageStronghold, stageDragon,
    invPhi, ticketsFor, ticketChart, binomAtLeast, binomPmf, expectedSplits,
    runForDifficulty, simulateRun, formatTime,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.Sim = Sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
