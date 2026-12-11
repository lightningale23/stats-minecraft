"""Draw the Part B graphs for the presentation, in the Any% Odds slide style.

    python3 tools/presentation_charts.py

Reads data/class-plays-2026-12-04.csv and writes transparent PNGs to
presentation-charts/, sized for the template's panels at 1:1:

  wide/  8.4 x 2.95 in   the wide panel (template slide 3)
  half/  3.85 x 2.5 in   one of the two half panels (template slide 4)

Colours and fonts come from the template's theme: text F1F1EE, muted 9D9DAA,
gold FFD84A / C98F12; Silkscreen labels, JetBrains Mono numbers.
The fonts are downloaded from Google Fonts into tools/.fonts on the first run.
"""
import csv
import math
import os
import re
import urllib.request

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager, transforms
from matplotlib.patches import Rectangle

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'presentation-charts')
DATA = os.path.join(ROOT, 'data', 'class-plays-2026-12-04.csv')
FONT_DIR = os.path.join(ROOT, 'tools', '.fonts')

TEXT, MUTED, GRID = '#F1F1EE', '#9D9DAA', '#2E2D35'
GOLD, GOLD_DARK, BG = '#FFD84A', '#C98F12', '#0B0B0E'
SIZES = {'wide': (8.4, 2.95), 'half': (3.85, 2.5)}


def load_fonts():
    """Silkscreen / JetBrains Mono / Inter as TTF (Google Fonts serves TTF to old browsers)."""
    os.makedirs(FONT_DIR, exist_ok=True)
    if not any(f.endswith('.ttf') for f in os.listdir(FONT_DIR)):
        url = ('https://fonts.googleapis.com/css2?family=Silkscreen:wght@400;700'
               '&family=JetBrains+Mono:wght@400;700&family=Inter:wght@400;700')
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 6.1)'})
        css = urllib.request.urlopen(req).read().decode()
        for fam, w, src in re.findall(r"font-family: '([^']+)';.*?font-weight: (\d+);.*?url\((\S+?)\)", css, re.S):
            urllib.request.urlretrieve(src, os.path.join(FONT_DIR, f"{fam.replace(' ', '')}-{w}.ttf"))
    for f in os.listdir(FONT_DIR):
        font_manager.fontManager.addfont(os.path.join(FONT_DIR, f))


load_fonts()
PIXEL, MONO = 'Silkscreen', 'JetBrains Mono'
plt.rcParams.update({
    'font.family': MONO, 'text.color': TEXT, 'axes.edgecolor': MUTED, 'axes.labelcolor': MUTED,
    'xtick.color': MUTED, 'ytick.color': MUTED, 'axes.linewidth': 1.0,
    'savefig.dpi': 300, 'savefig.transparent': True,
})

with open(DATA) as f:
    tix = [int(r['tickets']) for r in csv.DictReader(f)]
n = len(tix)
counts = {k: tix.count(k) for k in range(1, 11)}


def five_number(a):
    """Five-number summary, median excluded from the halves (TI-84 / AP method)."""
    s = sorted(a)
    m = len(s)
    med = lambda v: (v[(len(v) - 1) // 2] + v[len(v) // 2]) / 2
    return s[0], med(s[:m // 2]), med(s), med(s[(m + 1) // 2:]), s[-1]


mn, q1, med, q3, mx = five_number(tix)
mean = sum(tix) / n
sd = (sum((t - mean) ** 2 for t in tix) / (n - 1)) ** 0.5
iqr = q3 - q1
fmt = lambda v: f'{v:g}'


def figure(size):
    return plt.figure(figsize=SIZES[size])


def save(fig, size, name):
    d = os.path.join(OUT, size)
    os.makedirs(d, exist_ok=True)
    fig.savefig(os.path.join(d, name))  # fixed canvas: every PNG is exactly its panel's size
    plt.close(fig)


def ticket_axis(ax, fs):
    ax.set_xlim(0.35, 10.65)
    ax.set_xticks(range(1, 11))
    ax.tick_params(axis='x', labelsize=fs, length=0, pad=4)
    for side in ('top', 'right', 'left'):
        ax.spines[side].set_visible(False)
    ax.set_xlabel('tickets won', fontfamily=PIXEL, fontsize=fs, labelpad=4)


def plot_area(fig, small, left=0.04, width=0.92):
    return fig.add_axes([left, 0.2 if small else 0.17, width, 0.75 if small else 0.79])


def histogram(size):
    fig = figure(size)
    small = size == 'half'
    fs = 8 if small else 10
    ax = plot_area(fig, small, left=0.11 if small else 0.065, width=0.86 if small else 0.92)
    for k, c in counts.items():  # gold blocks with a darker pixel border, like the game's UI
        ax.add_patch(Rectangle((k - 0.5, 0), 1, c, facecolor=GOLD, edgecolor=GOLD_DARK,
                               linewidth=1.2 if small else 1.6, joinstyle='miter', zorder=3))
    ticket_axis(ax, fs)
    ax.set_ylim(0, 18)
    ax.set_yticks(range(0, 19, 6 if small else 3))
    ax.tick_params(axis='y', labelsize=fs, length=0, pad=4)
    ax.yaxis.grid(True, color=GRID, linewidth=0.8, zorder=0)
    ax.set_ylabel('games', fontfamily=PIXEL, fontsize=fs, labelpad=4)
    save(fig, size, '1-histogram.png')


def dots(ax, marker_size):
    for k, c in counts.items():  # square "blocks", one per game
        ax.scatter([k] * c, range(1, c + 1), s=marker_size, marker='s', color=GOLD,
                   edgecolor=GOLD_DARK, linewidth=0.9, zorder=3)
    ax.set_ylim(0.3, max(counts.values()) + 0.7)
    ax.yaxis.set_visible(False)


def dotplot(size):
    fig = figure(size)
    small = size == 'half'
    ax = plot_area(fig, small)
    dots(ax, 48 if small else 80)
    ticket_axis(ax, 8 if small else 10)
    save(fig, size, '2-dotplot.png')


def draw_box(ax, y, height, lw):
    for a, b in ((mn, q1), (q3, mx)):
        ax.plot([a, b], [y, y], color=TEXT, linewidth=lw, solid_capstyle='butt', zorder=2)
    for x in (mn, mx):
        ax.plot([x, x], [y - height * 0.3, y + height * 0.3], color=TEXT, linewidth=lw, solid_capstyle='butt')
    ax.add_patch(Rectangle((q1, y - height / 2), q3 - q1, height, facecolor=GOLD, edgecolor=GOLD_DARK,
                           linewidth=lw * 1.2, joinstyle='miter', zorder=3))
    ax.plot([med, med], [y - height / 2, y + height / 2], color=BG, linewidth=lw * 1.6,
            solid_capstyle='butt', zorder=4)


def boxplot(size):
    fig = figure(size)
    small = size == 'half'
    fs = 8 if small else 10
    ax = plot_area(fig, small)
    draw_box(ax, 0, 0.5, 1.5 if small else 2)
    ax.set_ylim(-0.6, 0.95)
    ax.yaxis.set_visible(False)
    ticket_axis(ax, fs)
    for x, name in ((mn, 'MIN'), (q1, 'Q1'), (med, 'MED'), (q3, 'Q3'), (mx, 'MAX')):
        ax.text(x, 0.36, name, ha='center', va='bottom', fontfamily=PIXEL, fontsize=fs - 1, color=MUTED)
        ax.text(x, 0.55, fmt(x), ha='center', va='bottom', fontsize=fs + 2, fontweight='bold',
                color=GOLD if name == 'MED' else TEXT)
    save(fig, size, '3-boxplot.png')


def box_and_dots(size):
    fig = figure(size)
    small = size == 'half'
    top = fig.add_axes([0.04, 0.8, 0.92, 0.17])
    bot = fig.add_axes([0.04, 0.2 if small else 0.17, 0.92, 0.58 if small else 0.61], sharex=top)
    draw_box(top, 0, 0.7, 1.3 if small else 1.8)
    top.set_ylim(-0.5, 0.5)
    top.axis('off')
    dots(bot, 28 if small else 44)
    ticket_axis(bot, 8 if small else 10)
    save(fig, size, '4-boxplot-and-dotplot.png')


def canvas(size='wide'):
    fig = figure(size)
    ax = fig.add_axes([0, 0, 1, 1])
    w, h = SIZES[size]
    ax.set_xlim(0, w)
    ax.set_ylim(0, h)
    ax.axis('off')
    return fig, ax


def stemplot():
    """Split stems (5 per stem): 0|1 means 1 ticket, 1|0 means 10 tickets."""
    rows = [('0', [1]), ('0', [2, 3]), ('0', [4, 5]), ('0', [6, 7]), ('0', [8, 9]), ('1', [0])]
    fig, ax = canvas()
    top, row_h, step, x0 = 2.62, 0.4, 0.235, 0.62
    for i, (stem, ds) in enumerate(rows):
        y = top - i * row_h
        ax.text(0.3, y, stem, ha='center', va='center', fontsize=13, fontweight='bold', color=GOLD)
        x = x0
        for d in ds:
            for _ in range(counts[d if stem == '0' else 10]):
                ax.text(x, y, str(d), ha='center', va='center', fontsize=12, color=TEXT)
                x += step
    ax.plot([0.48, 0.48], [top - 5 * row_h - 0.18, top + 0.18], color=MUTED, linewidth=1.5, solid_capstyle='butt')
    ax.text(8.25, 0.2, 'KEY: 1 | 0 = 10 TICKETS', ha='right', va='center', fontfamily=PIXEL, fontsize=10, color=MUTED)
    save(fig, 'wide', '5-stemplot.png')


def summary():
    """The summary statistics as a row of stat cells: label above, number below."""
    stats = [('n', str(n)), ('MEAN', f'{mean:.3f}'), ('SD', f'{sd:.3f}'), ('MIN', fmt(mn)), ('Q1', fmt(q1)),
             ('MEDIAN', fmt(med)), ('Q3', fmt(q3)), ('MAX', fmt(mx)), ('IQR', fmt(iqr))]
    fig, ax = canvas()
    cw, gap, x, y, h = 0.86, 0.075, 0.12, 1.0, 1.4
    for label, val in stats:
        ax.add_patch(Rectangle((x, y), cw, h, facecolor=BG, edgecolor=GRID, linewidth=1.2, joinstyle='miter'))
        ax.text(x + cw / 2, y + h - 0.3, label, ha='center', va='center', fontfamily=PIXEL, fontsize=9, color=MUTED)
        ax.text(x + cw / 2, y + 0.45, val, ha='center', va='center', fontsize=15 if len(val) < 5 else 13,
                fontweight='bold', color=GOLD if label in ('MEAN', 'SD') else TEXT)
        x += cw + gap
    ax.text(0.12, 0.55, 'Tickets won per game, both devices. SD is the sample standard deviation (n − 1).',
            fontfamily='Inter', fontsize=10, color=MUTED, va='center')
    save(fig, 'wide', '6-summary-statistics.png')


# ---------------------------------------------------------------- Part A explainers
DIFF = [('PEACEFUL', '#63E6E2'), ('EASY', '#6FDC5A'), ('NORMAL', GOLD), ('HARD', '#FF6A5C')]
AQUA, AQUA_DARK = '#63E6E2', '#2A9D99'
Phi = lambda z: 0.5 * (1 + math.erf(z / math.sqrt(2)))
ZS = [-3.25 + 0.25 * i for i in range(27)]


def mmss(minutes):
    s = round(minutes * 60)
    return f'{s // 60}:{s % 60:02d}'


def travel_p(z):
    """P(z) for the 27-value normal: the area within 0.125 of z; the end values also take the tails."""
    lo = -math.inf if z == ZS[0] else z - 0.125
    hi = math.inf if z == ZS[-1] else z + 0.125
    return Phi(hi) - Phi(lo)


def travel_probabilities(size):
    """Probability of each of the 27 travel-time values, with the normal curve they come from."""
    w, h = {'wide': (8.4, 2.95), 'side': (3.4, 2.7)}[size]
    side = size == 'side'
    fs = 7.5 if side else 10
    fig = plt.figure(figsize=(w, h))
    ax = fig.add_axes([0.15 if side else 0.08, 0.3 if side else 0.3, 0.82 if side else 0.9, 0.64 if side else 0.66])
    examples = {0.0: f'O = 3:00\n{travel_p(0):.5f}', -3.0: f'S = 0:18\n{travel_p(-3):.6f}'}
    for z in ZS:
        hit = z in examples
        ax.add_patch(Rectangle((z - 0.107, 0), 0.214, travel_p(z), facecolor=AQUA if hit else GOLD,
                               edgecolor=AQUA_DARK if hit else GOLD_DARK, linewidth=0.8, joinstyle='miter', zorder=3))
    xs = [i / 100 for i in range(-340, 341)]
    ax.plot(xs, [0.25 * math.exp(-x * x / 2) / math.sqrt(2 * math.pi) for x in xs],
            color=TEXT, linewidth=1, alpha=0.55, zorder=4)
    for z, label in examples.items():
        ax.text(z, travel_p(z) + 0.004, label, ha='center', va='bottom', fontsize=fs - 0.5, color=AQUA,
                fontweight='bold', linespacing=1.1, zorder=5)
    ax.set_xlim(-3.5, 3.5)
    ax.set_ylim(0, 0.13)
    ax.set_yticks([0, 0.05, 0.10])
    ax.set_yticklabels(['0', '0.05', '0.10'])
    ax.tick_params(axis='y', labelsize=fs, length=0, pad=3)
    ax.yaxis.grid(True, color=GRID, linewidth=0.8, zorder=0)
    ax.set_ylabel('probability', fontfamily=PIXEL, fontsize=fs, labelpad=4)
    for s in ('top', 'right', 'left'):
        ax.spines[s].set_visible(False)
    # Three label rows under the same tick marks: z, then the overworld and stronghold times it gives
    ticks = list(range(-3, 4))
    ax.set_xticks(ticks)
    ax.set_xticklabels([])
    ax.tick_params(axis='x', length=3, color=MUTED)
    base = transforms.blended_transform_factory(ax.transData, ax.transAxes)
    rows = [('z', lambda z: f'{z:+d}' if z else '0'), ('O', lambda z: mmss(3 + 0.5 * z)), ('S', lambda z: mmss(1.5 + 0.4 * z))]
    step = fs * 1.45
    for r, (name, f) in enumerate(rows):
        tr = transforms.offset_copy(base, fig=fig, y=-(r + 1) * step, units='points')
        ax.text(-3.55, 0, name, transform=tr, ha='right', va='center', fontsize=fs, fontweight='bold', color=MUTED)
        for z in ticks:
            ax.text(z, 0, f(z), transform=tr, ha='center', va='center', fontsize=fs, color=TEXT if r else MUTED)
    save(fig, size, '7-travel-time-probabilities.png')


def bastion_tree():
    """Probability tree for the bastion: found or not, then survive or die (depends on difficulty)."""
    fig = plt.figure(figsize=(8.4, 2.3))
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 8.4)
    ax.set_ylim(0, 2.3)
    ax.axis('off')

    def box(x, y, w, h, edge=GRID):  # y is the box's centre
        ax.add_patch(Rectangle((x, y - h / 2), w, h, facecolor=BG, edgecolor=edge, linewidth=1.4, joinstyle='miter', zorder=3))

    def edge(x0, y0, x1, y1, label):
        mx = (x0 + x1) / 2
        ax.plot([x0, mx, mx, x1], [y0, y0, y1, y1], color=MUTED, linewidth=2, solid_joinstyle='miter', zorder=1)
        ax.text((mx + x1) / 2, y1 + 0.06, label, ha='center', va='bottom', fontsize=10, fontweight='bold', color=TEXT)

    ys = {'survive': 1.94, 'die': 1.16, 'ender': 0.36}
    yf, yn = (ys['survive'] + ys['die']) / 2, ys['ender']
    yr = (yf + yn) / 2
    rx, rw, mxx, mw, lx, lw = 0.1, 1.25, 2.3, 1.5, 4.75, 3.55

    edge(rx + rw, yr, mxx, yf, '0.8')
    edge(rx + rw, yr, mxx, yn, '0.2')
    edge(mxx + mw, yf, lx, ys['survive'], '1 − p')
    edge(mxx + mw, yf, lx, ys['die'], 'p')
    edge(mxx + mw, yn, lx, ys['ender'], '1')

    box(rx, yr, rw, 0.5, edge=GOLD)
    ax.text(rx + rw / 2, yr, 'BASTION', ha='center', va='center', fontfamily=PIXEL, fontsize=10, color=GOLD, zorder=4)
    for y, label, sub in ((yf, 'FOUND', 'raid it'), (yn, 'NOT FOUND', 'hunt endermen')):
        box(mxx, y, mw, 0.5)
        ax.text(mxx + 0.12, y + 0.08, label, va='center', fontfamily=PIXEL, fontsize=10, color=TEXT, zorder=4)
        ax.text(mxx + 0.12, y - 0.12, sub, va='center', fontsize=8, color=MUTED, zorder=4)

    def leaf(y, label, formula, probs, times):
        box(lx, y, lw, 0.66)
        top = y + 0.33
        ax.text(lx + 0.12, top - 0.15, label, va='center', fontfamily=PIXEL, fontsize=10, color=TEXT, zorder=4)
        ax.text(lx + lw - 0.12, top - 0.15, formula, ha='right', va='center', fontsize=9, color=MUTED, zorder=4)
        ax.text(lx + 0.12, top - 0.37, 'P', va='center', fontfamily=PIXEL, fontsize=8, color=MUTED, zorder=4)
        ax.text(lx + 0.12, top - 0.54, 'TIME', va='center', fontfamily=PIXEL, fontsize=8, color=MUTED, zorder=4)
        for i, (_, c) in enumerate(DIFF):
            cx = lx + 0.95 + i * 0.7
            ax.text(cx, top - 0.37, probs[i], ha='center', va='center', fontsize=10, fontweight='bold', color=c, zorder=4)
            ax.text(cx, top - 0.54, times[i], ha='center', va='center', fontsize=9, color=c, zorder=4)

    b = 1.0  # base bastion time, paid on every path
    leaf(ys['survive'], 'SURVIVE', 'P = 0.8 × (1 − p)', [f'{0.8 * (1 - p):.2f}' for p in (0.1, 0.2, 0.3, 0.4)], ['+' + mmss(b)] * 4)
    leaf(ys['die'], 'DIE', 'P = 0.8 × p', [f'{0.8 * p:.2f}' for p in (0.1, 0.2, 0.3, 0.4)], ['+' + mmss(b + d) for d in (3, 4, 5, 6)])
    leaf(ys['ender'], 'ENDERMEN', 'P = 0.2 × 1', ['0.20'] * 4, ['+' + mmss(b + 1.5)] * 4)
    save(fig, 'tree', '8-bastion-tree.png')


if __name__ == '__main__':
    for size in SIZES:
        for draw in (histogram, dotplot, boxplot, box_and_dots):
            draw(size)
    stemplot()
    summary()
    for size in ('wide', 'side'):
        travel_probabilities(size)
    bastion_tree()
    print(f'n={n} mean={mean:.3f} sd={sd:.3f} five={mn},{q1},{med},{q3},{mx} -> {OUT}')
