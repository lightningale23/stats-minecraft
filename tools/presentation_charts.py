"""Draw the Part B graphs for the presentation from the class data.

    python3 tools/presentation_charts.py

Reads data/class-plays-2026-12-04.csv and writes PNGs to presentation-charts/.
Style matches the project document: white background, Arial (Liberation Sans
is the same metrics), #3333FF fills with black outlines.
"""
import csv
import os

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'presentation-charts')
DATA = os.path.join(ROOT, 'data', 'class-plays-2026-12-04.csv')

BLUE = '#3333FF'
INK = '#000000'
GRID = '#d9d9d9'
FONT = next((f for f in ('Arial', 'Liberation Sans', 'DejaVu Sans')
             if any(x.name == f for x in font_manager.fontManager.ttflist)), 'sans-serif')
plt.rcParams.update({
    'font.family': FONT, 'font.size': 15, 'axes.titlesize': 20, 'axes.titleweight': 'bold',
    'axes.labelsize': 16, 'axes.labelweight': 'bold', 'axes.edgecolor': INK, 'axes.linewidth': 1.2,
    'xtick.color': INK, 'ytick.color': INK, 'savefig.dpi': 200, 'savefig.facecolor': 'white',
})

with open(DATA) as f:
    tix = [int(r['tickets']) for r in csv.DictReader(f)]
n = len(tix)
counts = {k: tix.count(k) for k in range(1, 11)}
XLABEL = 'Tickets won'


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


def save(fig, name):
    fig.savefig(os.path.join(OUT, name), bbox_inches='tight', pad_inches=0.25)
    plt.close(fig)


def ticket_axis(ax):
    ax.set_xlim(0.3, 10.7)
    ax.set_xticks(range(1, 11))
    ax.set_xlabel(XLABEL, labelpad=8)
    for side in ('top', 'right'):
        ax.spines[side].set_visible(False)


def histogram():
    fig, ax = plt.subplots(figsize=(10, 5.6))
    ax.bar(list(counts), list(counts.values()), width=1.0, color=BLUE, edgecolor=INK, linewidth=1.2, zorder=3)
    ticket_axis(ax)
    ax.set_ylim(0, 18)
    ax.set_yticks(range(0, 19, 2))
    ax.yaxis.grid(True, color=GRID, zorder=0)
    ax.set_ylabel('Frequency (number of games)', labelpad=8)
    ax.set_title(f'Tickets Won per Game (n = {n})', pad=14)
    save(fig, '1-histogram.png')


def dotplot():
    fig, ax = plt.subplots(figsize=(10, 5.0))
    for k, c in counts.items():
        ax.scatter([k] * c, range(1, c + 1), s=150, color=BLUE, edgecolor=INK, linewidth=1.1, zorder=3)
    ticket_axis(ax)
    ax.set_ylim(0.2, max(counts.values()) + 0.8)
    ax.yaxis.set_visible(False)
    ax.spines['left'].set_visible(False)
    ax.set_title(f'Tickets Won per Game (n = {n}, each dot = 1 game)', pad=14)
    save(fig, '2-dotplot.png')


def boxplot():
    fig, ax = plt.subplots(figsize=(10, 3.2))
    ax.boxplot([tix], orientation='horizontal', widths=0.5, whis=(0, 100), patch_artist=True,
               boxprops=dict(facecolor=BLUE, edgecolor=INK, linewidth=1.4),
               medianprops=dict(color=INK, linewidth=2.2),
               whiskerprops=dict(color=INK, linewidth=1.4), capprops=dict(color=INK, linewidth=1.4))
    ticket_axis(ax)
    ax.set_ylim(0.45, 1.75)
    ax.yaxis.set_visible(False)
    ax.spines['left'].set_visible(False)
    labels = [(mn, f'Min {fmt(mn)}'), (q1, f'Q1 {fmt(q1)}'), (med, f'Median {fmt(med)}'), (q3, f'Q3 {fmt(q3)}'), (mx, f'Max {fmt(mx)}')]
    for x, t in labels:
        ax.text(x, 1.36, t, ha='center', va='bottom', fontsize=13)
    ax.set_title(f'Tickets Won per Game (n = {n})', pad=12)
    save(fig, '3-boxplot.png')


def box_and_dots():
    """The boxplot and dotplot on one shared axis, like the original pair."""
    fig, (top, bot) = plt.subplots(2, 1, figsize=(10, 6.6), sharex=True,
                                   gridspec_kw=dict(height_ratios=[1, 3.2], hspace=0.05))
    top.boxplot([tix], orientation='horizontal', widths=0.6, whis=(0, 100), patch_artist=True,
                boxprops=dict(facecolor=BLUE, edgecolor=INK, linewidth=1.4),
                medianprops=dict(color=INK, linewidth=2.2),
                whiskerprops=dict(color=INK, linewidth=1.4), capprops=dict(color=INK, linewidth=1.4))
    top.axis('off')
    for k, c in counts.items():
        bot.scatter([k] * c, range(1, c + 1), s=130, color=BLUE, edgecolor=INK, linewidth=1.1, zorder=3)
    ticket_axis(bot)
    bot.set_ylim(0.2, max(counts.values()) + 0.8)
    bot.yaxis.set_visible(False)
    bot.spines['left'].set_visible(False)
    top.set_title(f'Tickets Won per Game (n = {n})', pad=10)
    save(fig, '4-boxplot-and-dotplot.png')


def stemplot():
    """Split stems (5 per stem): 0|1 means 1 ticket, 1|0 means 10 tickets."""
    rows = [('0', [1]), ('0', [2, 3]), ('0', [4, 5]), ('0', [6, 7]), ('0', [8, 9]), ('1', [0])]
    step = 0.42
    widest = max(sum(counts[d if s == '0' else 10] for d in ds) for s, ds in rows)
    fig, ax = plt.subplots(figsize=(1.6 + widest * step * 0.62, 4.4))
    for i, (stem, ds) in enumerate(rows):
        y = len(rows) - i
        ax.text(0, y, stem, ha='right', va='center', fontsize=17, fontweight='bold')
        x = 0.55
        for d in ds:
            for _ in range(counts[d if stem == '0' else 10]):
                ax.text(x, y, str(d), ha='center', va='center', fontsize=16)
                x += step
    ax.plot([0.22, 0.22], [0.5, len(rows) + 0.5], color=INK, linewidth=1.6)
    ax.set_xlim(-0.6, 0.55 + widest * step)
    ax.set_ylim(-0.6, len(rows) + 0.9)
    ax.axis('off')
    ax.text(-0.6, len(rows) + 0.85, f'Tickets Won per Game (n = {n})', fontsize=20, fontweight='bold', va='bottom')
    ax.text(-0.6, -0.35, 'Key: 1 | 0 = 10 tickets',
            fontsize=13, va='center')
    save(fig, '5-stemplot.png')


def summary_table():
    head = ['n', 'Mean', 'SD', 'Min', 'Q1', 'Median', 'Q3', 'Max', 'IQR']
    vals = [str(n), f'{mean:.3f}', f'{sd:.3f}', fmt(mn), fmt(q1), fmt(med), fmt(q3), fmt(mx), fmt(iqr)]
    fig, ax = plt.subplots(figsize=(11.5, 1.7))
    ax.axis('off')
    t = ax.table(cellText=[vals], colLabels=head, cellLoc='center', loc='center')
    t.auto_set_font_size(False)
    t.set_fontsize(17)
    t.scale(1, 2.6)
    for (r, _), cell in t.get_celld().items():
        cell.set_edgecolor(INK)
        cell.set_linewidth(1.2)
        if r == 0:
            cell.set_facecolor(BLUE)
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
    ax.set_title('Summary Statistics: Tickets Won per Game', pad=6)
    save(fig, '6-summary-statistics.png')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for draw in (histogram, dotplot, boxplot, box_and_dots, stemplot, summary_table):
        draw()
    print(f'n={n} mean={mean:.3f} sd={sd:.3f} five={mn},{q1},{med},{q3},{mx} -> {OUT}')
