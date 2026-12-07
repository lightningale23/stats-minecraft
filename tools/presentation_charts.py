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
import os
import re
import urllib.request

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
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


if __name__ == '__main__':
    for size in SIZES:
        for draw in (histogram, dotplot, boxplot, box_and_dots):
            draw(size)
    stemplot()
    summary()
    print(f'n={n} mean={mean:.3f} sd={sd:.3f} five={mn},{q1},{med},{q3},{mx} -> {OUT}')
