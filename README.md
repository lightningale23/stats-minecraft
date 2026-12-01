# Any% Odds

*A Minecraft speedrun where every split is a roll of the dice.*

An arcade stats project. A run goes through five random stages, each one a
different probability distribution, and your finish time decides how many
tickets you win. Everything is a static site (plain HTML/CSS/JS, no build
step), so it runs on GitHub Pages.

| Stage | What you do | The math on screen |
|---|---|---|
| World generation | Press and hold to churn seeds, release to lock one in; click the portal to leave | `seed mod 4` picks the difficulty; overworld time ~ Normal |
| Nether fortress | Click the blazes as they drift around the arena (2 hits each) | Binomial PMF, live P(pass \| rods so far) |
| Bastion | Search, then **choose**: raid (risky) or barter (certain) | Probability tree; both choices have the same mean, different variance |
| Stronghold | Click the map to throw, walk, throw again, then click where the lines cross | Triangulation; travel time ~ Normal with z-score |
| The End | Click the spinning perch wheel to stop it | Discrete uniform, E[X], Var(X) |
| Results | Collect tickets, enter your name | Your time on the reference bell curve, z, percentile, luck |

The player's input never changes the odds: aim, timing and where you click are
flavour, and every random outcome still comes from `js/sim.js`. The one real
decision is raid vs barter, and bartering costs exactly the raid's expected
death penalty (death chance × penalty), so the mean is the same either way and
only the spread changes. An objective bar on every screen says what to do next.
Every action has a keyboard equivalent (SPACE / ENTER, or 1 and 2 for the choice).

A LiveSplit-style sidebar tracks each split against its expected value ("par")
for your difficulty, forecasts your final time, and shows the payout table.

## Files

- `index.html`, `js/app.js`: the game
- `js/sim.js`: **the whole probability model and every balancing number** (`CONFIG`)
- `js/charts.js`: pixel-style SVG charts (bell curve, binomial, tree, map)
- `js/sprites.js`: original pixel art and block textures, drawn in code
- `js/sound.js`: chiptune sound effects (Web Audio, no files)
- `js/storage.js`: local leaderboard and run history
- `stats.html`, `js/stats.js`: Monte Carlo simulation, distributions, ticket odds, real-play data, CSV export
- `tools/balance.js`: Node script that simulates 200k runs and prints the balance tables

## The model (all times in minutes)

| Stage | Random variable | Peaceful | Easy | Normal | Hard |
|---|---|---|---|---|---|
| 1. World gen | 64-bit signed seed, `seed mod 4` → difficulty | 0 | 1 | 2 | 3 |
| Overworld | Normal(3.0, 0.5), min 1.5 | same | same | same | same |
| 2. Fortress | Rods ~ Binomial(n, 0.5), need ≥ 2. Base 1.0 | n = 6 | n = 5 | n = 4 | n = 3 |
| | P(pass) | 89.1% | 81.3% | 68.8% | 50.0% |
| | Fail penalty | +1.5 | +2.0 | +2.5 | +3.0 |
| 3. Bastion | Find: Bernoulli(0.8), else endermen +1.5. Base 1.0 | same | same | same | same |
| | Death chance if bastion found | 10% | 20% | 30% | 40% |
| | Death penalty | +3.0 | +4.0 | +5.0 | +6.0 |
| 4. Stronghold | Normal(1.5, 0.4), min 0.5 | same | same | same | same |
| 5. Dragon | Discrete uniform, 0.5 steps | 4–6 | 3–5 | 2–4 | 1–3 |

### Tickets

Finish times are compared against a **reference normal distribution** fit from a
simulation across all difficulties: currently **N(μ = 12.01, σ = 2.37)**.

```
z = (time − μ) / σ
p = Φ(z)                      # share of runs faster than you (normal approximation)
tickets = 10 − floor(10·p)    # fastest 10% → 10 tickets, slowest 10% → 1 ticket
```

The ticket chart (the time you need to beat for each ticket count) is shown in the
game's sidebar and is computed from μ and σ.

### Balance results (200,000 simulated runs)

| | Mean time | SD | E[tickets] | SD tickets | P(10 tickets) | P(≤ 2 tickets) |
|---|---|---|---|---|---|---|
| Peaceful | 12.22 | 1.42 | 5.25 | 2.05 | 0.1% | 11.6% |
| Easy | 11.83 | 1.92 | 5.87 | 2.58 | 2.8% | 14.9% |
| Normal | 11.78 | 2.53 | 5.99 | 3.08 | 11.6% | 20.9% |
| Hard | 12.21 | 3.19 | 5.57 | 3.38 | 17.8% | 28.4% |
| All | 12.01 | 2.37 | 5.67 | | | |

Overall the times run from about 5.5 to 20.6 minutes, with a median of 11.7.

- **Hard** has the fastest good runs (10th percentile 8.25 min) and the best shot
  at 10 tickets, but also the highest chance of 1–2 tickets.
- **Peaceful** is the most consistent (lowest SD) and lands slightly below the median
  ticket count (overall median = 6 tickets) almost every time.

Note: the real distribution is a mixture of four difficulties and is slightly right
skewed (skew ≈ 0.55), so the normal approximation hands out a bit fewer 10s (8%)
and a few more 1s (11%) than the 10% each that a perfect normal would give.

## Report helper (stats.html)

The stats page doubles as a helper for the AP Statistics write-up. Formulas are typeset with KaTeX (LaTeX). Everything is
computed exactly from the model (`js/theory.js`) and checked against a Monte
Carlo simulation:

- Part A: every randomizer's probabilities, a full tree diagram of all 120
  paths (downloadable as SVG/PNG), a table of every path with a worked example,
  the ticket probability model with E and SD, and the "good prize" analysis for
  1000 plays. A switch shows the numbers for the raid or barter strategy.
- Part B: summary statistics, a bar chart and a boxplot for the plays recorded
  on the device, a comparison with theory, CSV export/import, and the two-way
  table with a segmented bar chart and a mosaic plot.

## Rebalancing

1. Edit `CONFIG` in `js/sim.js`.
2. Run `node tools/balance.js`.
3. If it prints `update it to { mean: …, sd: … }`, paste those into `CONFIG.reference`.
4. Check the tables (or open `stats.html`, which re-simulates in the browser).

## Leaderboard and data

GitHub Pages has no server, so the leaderboard and run history are saved in the
browser's `localStorage`. That works well for one arcade computer, but scores
don't sync between devices. Every played run is recorded (seed, difficulty, each
stage's outcome and time, z-score and tickets), and `stats.html` can export them
as CSV to analyze real plays against the simulation.

## Deploying to GitHub Pages

Settings → Pages → *Deploy from a branch* → pick the branch and `/ (root)`.
The site will be at `https://<user>.github.io/stats-minecraft/`.

Fan-made statistics project. Not affiliated with Mojang or Microsoft. All art is original and generated in code.

## Running locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.
