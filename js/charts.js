/*
 * SVG chart builders. Every chart is drawn "pixelated": bars snap to a 4-unit
 * grid so curves read as stacked blocks rather than smooth vectors.
 */
(function (root) {
  'use strict';

  const Q = 4; // pixel quantum (SVG units)
  const snap = v => Math.round(v / Q) * Q;
  const f1 = n => n.toFixed(1);

  function svg(w, h, inner, cls = '') {
    return `<svg class="chart ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" role="img">${inner}</svg>`;
  }

  // --------------------------------------------------------------- normal curve
  // opts: mean, sd, lo, hi, value, cols, w, h, ticks, tickFmt, colorFor(t), bands, label,
  //       points ([{ time, p }]: draw one bar per discrete value instead of the curve)
  function normal(opts) {
    const {
      mean, sd, lo, hi, value = null, cols = 60, w = 640, h = 220, ticks = 1,
      tickFmt = t => `${t}`, colorFor = null, bands = null, label = '', points = null,
    } = opts;
    const pad = { l: 8, r: 8, t: bands ? 40 : 14, b: 30 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const x = t => pad.l + (t - lo) / (hi - lo) * pw;
    const cw = pw / cols;
    const base = pad.t + ph;
    let out = '';

    // Ticket bands: separators + labels along the top
    if (bands) {
      let prev = lo;
      bands.forEach(b => {
        const end = Math.min(hi, b.under);
        if (end <= lo) { prev = end; return; }
        const x0 = x(Math.max(lo, prev)), x1 = x(end);
        if (x1 - x0 > 14) {
          out += `<text class="band-label" x="${f1((x0 + x1) / 2)}" y="${pad.t - 16}" text-anchor="middle" style="--c:${b.color}">${b.tickets}</text>`;
        }
        if (end < hi) out += `<line class="band-sep" x1="${f1(x1)}" x2="${f1(x1)}" y1="${pad.t - 10}" y2="${base}"/>`;
        prev = end;
      });
    }

    if (points) {
      const maxP = Math.max(...points.map(pt => pt.p));
      const step = points.length > 1 ? points[1].time - points[0].time : 1;
      const bw = step / (hi - lo) * pw;
      points.forEach(pt => {
        const bh = Math.max(pt.p > 0 ? 2 : 0, snap(pt.p / maxP * (ph - 8)));
        if (bh <= 0) return;
        const side = value === null ? '' : (Math.abs(pt.time - value) < 1e-9 ? 'is-hit' : pt.time < value ? 'is-faster' : 'is-slower');
        const c = colorFor ? ` style="--c:${colorFor(pt.time)}"` : '';
        out += `<rect class="bar ${side}" x="${f1(x(pt.time) - bw / 2 + 1)}" y="${base - bh}" width="${f1(Math.max(1, bw - 2))}" height="${bh}"${c}/>`;
      });
    }
    const peak = 1;
    for (let i = 0; i < (points ? 0 : cols); i++) {
      const t = lo + (i + 0.5) * (hi - lo) / cols;
      const dens = Math.exp(-0.5 * ((t - mean) / sd) ** 2) / peak;
      const bh = snap(dens * (ph - 8));
      if (bh <= 0) continue;
      const side = value === null ? '' : (t < value ? 'is-faster' : 'is-slower');
      const c = colorFor ? `style="--c:${colorFor(t)}"` : '';
      out += `<rect class="bar ${side}" x="${f1(pad.l + i * cw + 1)}" y="${base - bh}" width="${f1(cw - 2)}" height="${bh}" ${c}/>`;
    }

    // Axis
    out += `<rect class="axis" x="${pad.l}" y="${base}" width="${pw}" height="2"/>`;
    const first = Math.ceil(lo / ticks) * ticks;
    for (let t = first; t <= hi + 1e-9; t += ticks) {
      out += `<rect class="axis" x="${f1(x(t) - 1)}" y="${base}" width="2" height="6"/>`;
      out += `<text class="tick" x="${f1(x(t))}" y="${base + 22}" text-anchor="middle">${tickFmt(t)}</text>`;
    }

    // Marker
    if (value !== null) {
      const vx = x(Math.min(hi, Math.max(lo, value)));
      const flagW = Math.max(54, label.length * 9 + 20);
      const flip = vx + flagW > w - 4;
      const fx = flip ? vx - flagW : vx;
      out += `<g class="marker">
        <rect class="marker-line" x="${f1(vx - 1)}" y="${pad.t - 4}" width="3" height="${base - pad.t + 4}"/>
        <rect class="marker-flag" x="${f1(fx)}" y="${pad.t - 4}" width="${flagW}" height="22"/>
        <text class="marker-text" x="${f1(fx + flagW / 2)}" y="${pad.t + 11}" text-anchor="middle">${label}</text>
      </g>`;
    }
    return svg(w, h, out, 'chart-normal');
  }

  // --------------------------------------------------------------- binomial PMF
  function binomial({ n, p, need, pmf }) {
    const w = 360, h = 200;
    const pad = { l: 8, r: 8, t: 46, b: 32 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const slot = pw / (n + 1);
    const bw = Math.min(44, slot - 10);
    const max = Math.max(...Array.from({ length: n + 1 }, (_, k) => pmf(k)));
    const base = pad.t + ph;
    let out = '';
    for (let k = 0; k <= n; k++) {
      const pk = pmf(k);
      const bh = Math.max(Q, snap(pk / max * ph));
      const cx = pad.l + slot * (k + 0.5);
      const pass = k >= need ? 'pass' : 'fail';
      out += `<g class="bk ${pass}" data-k="${k}">
        <rect class="bar" x="${f1(cx - bw / 2)}" y="${base - bh}" width="${f1(bw)}" height="${bh}"/>
        <text class="bar-val" x="${f1(cx)}" y="${base - bh - 8}" text-anchor="middle">${(pk * 100).toFixed(pk < 0.1 ? 1 : 0)}%</text>
        <text class="tick" x="${f1(cx)}" y="${base + 22}" text-anchor="middle">${k}</text>
      </g>`;
    }
    out += `<rect class="axis" x="${pad.l}" y="${base}" width="${pw}" height="2"/>`;
    // pass threshold
    const tx = pad.l + slot * need;
    out += `<rect class="threshold" x="${f1(tx - 1)}" y="4" width="2" height="${base - 4}"/>`;
    out += `<text class="threshold-label" x="${f1(tx + 8)}" y="15">PASS &rarr;</text>`;
    out += `<text class="threshold-label" x="${f1(tx - 8)}" y="15" text-anchor="end">&larr; FAIL</text>`;
    return svg(w, h, out, 'chart-binom');
  }

  // --------------------------------------------------------------- probability tree
  // nodes: { id: {x, y, label, sub, icon} }, edges: [{ id, from, to, p }]
  function tree({ nodes, edges, w = 680, h = 250, nodeW = 168, nodeH = 54 }) {
    let out = '';
    const cy = n => n.y + nodeH / 2;
    edges.forEach(e => {
      const a = nodes[e.from], b = nodes[e.to];
      const x0 = a.x + nodeW, y0 = cy(a), x1 = b.x, y1 = cy(b);
      const mx = snap((x0 + x1) / 2);
      out += `<g class="edge" id="${e.id}">
        <path d="M${x0} ${y0} H${mx} V${y1} H${x1}"/>
        <text class="edge-p" x="${(mx + x1) / 2}" y="${y1 - 8}" text-anchor="middle">${e.p}</text>
      </g>`;
    });
    Object.entries(nodes).forEach(([id, n]) => {
      const icon = n.icon ? `<image href="${root.Sprites.url(n.icon)}" x="${n.x + 12}" y="${n.y + 11}" width="32" height="32" class="px-img"/>` : '';
      const tx = n.x + (n.icon ? 54 : 14);
      out += `<g class="node" id="${id}">
        <rect class="node-box" x="${n.x}" y="${n.y}" width="${nodeW}" height="${nodeH}"/>
        ${icon}
        <text class="node-label" x="${tx}" y="${n.y + 23}">${n.label}</text>
        <text class="node-sub" x="${tx}" y="${n.y + 42}">${n.sub || ''}</text>
      </g>`;
    });
    return svg(w, h, out, 'chart-tree');
  }

  // --------------------------------------------------------------- triangulation map
  function triMap({ p1, p2, s, w = 360, h = 220 }) {
    let grid = '';
    for (let gx = 0; gx <= w; gx += 24) grid += `<rect class="grid" x="${gx}" y="0" width="1" height="${h}"/>`;
    for (let gy = 0; gy <= h; gy += 24) grid += `<rect class="grid" x="0" y="${gy}" width="${w}" height="1"/>`;
    const ray = (a, id) => {
      const dx = s.x - a.x, dy = s.y - a.y, L = Math.hypot(dx, dy);
      const ex = a.x + dx / L * 600, ey = a.y + dy / L * 600;
      return `<line class="ray" id="${id}" x1="${a.x}" y1="${a.y}" x2="${f1(ex)}" y2="${f1(ey)}" pathLength="100"/>`;
    };
    const pt = (a, id, label) => `<g class="pt" id="${id}"><rect x="${a.x - 5}" y="${a.y - 5}" width="10" height="10"/><text x="${a.x}" y="${a.y + 24}" text-anchor="middle">${label}</text></g>`;
    const inner = `
      <defs><clipPath id="map-clip"><rect x="0" y="0" width="${w}" height="${h}"/></clipPath></defs>
      <g clip-path="url(#map-clip)">
        ${grid}
        ${ray(p1, 'ray1')}
        ${ray(p2, 'ray2')}
        <line class="walk" id="walk" x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" pathLength="100"/>
        <line class="travel" id="travel" x1="${p2.x}" y1="${p2.y}" x2="${s.x}" y2="${s.y}" pathLength="100"/>
        ${pt(p1, 'pt1', 'THROW 1')}
        ${pt(p2, 'pt2', 'THROW 2')}
        <g class="target" id="target">
          <rect class="target-ring" x="${s.x - 14}" y="${s.y - 14}" width="28" height="28"/>
          <image href="${root.Sprites.url('eye')}" x="${s.x - 12}" y="${s.y - 12}" width="24" height="24" class="px-img"/>
        </g>
      </g>`;
    return svg(w, h, inner, 'chart-map');
  }

  // One colour per ticket count, red (1) to green (10)
  const TICKET_COLORS = ['#ff5a4e', '#ff7a45', '#ff9a3c', '#ffb938', '#ffd84a', '#d6e04a', '#a8e04e', '#7fdc57', '#5fd86a', '#3fd48a'];
  const ticketColor = k => TICKET_COLORS[k - 1];

  root.Charts = { normal, binomial, tree, triMap, ticketColor };
})(globalThis);
