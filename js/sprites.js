/*
 * Original pixel art, drawn in code: 16x16 sprites from character maps and
 * procedurally generated block textures. Everything renders to small canvases
 * that the CSS scales up with `image-rendering: pixelated`.
 */
(function (root) {
  'use strict';

  // Small deterministic PRNG so textures look the same on every load.
  function prng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function fromMap(map, palette) {
    const h = map.length, w = map[0].length;
    const c = canvas(w, h), ctx = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const col = palette[map[y][x]];
        if (col) { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); }
      }
    }
    return c;
  }

  function fromFn(w, h, fn) {
    const c = canvas(w, h), ctx = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const col = fn(x, y);
        if (col) { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); }
      }
    }
    return c;
  }

  // ------------------------------------------------------------------ sprites
  const SWORD = [
    '................',
    '.............oo.',
    '............owo.',
    '...........owbo.',
    '..........owbo..',
    '.........owbo...',
    '........owbo....',
    '..ogo..owbo.....',
    '...ogoowbo......',
    '....oggbo.......',
    '...ohggo........',
    '..oho.ogo.......',
    '.oho...oo.......',
    'opo.............',
    'oo..............',
    '................',
  ];

  const BLAZE = [
    '................',
    '................',
    '.r..yyyyyyyy..r.',
    '.R..yYYYYYYy..R.',
    '....yYYYYYYy....',
    '....yYkYYkYy....',
    '.r..yYkYYkYy..r.',
    '.R..yYYYYYYy..R.',
    '....yYddddYy....',
    '....yyyyyyyy....',
    '..r..r....r..r..',
    '..R..R....R..R..',
    '......r..r......',
    '.r....R..R....r.',
    '.R............R.',
    '................',
  ];

  const ROD = [
    '................',
    '............oo..',
    '...........oYyo.',
    '..........oYyo..',
    '.........oYyo...',
    '........oYyo....',
    '.......oYyo.....',
    '......oYyo......',
    '.....oYyo.......',
    '....oYyo........',
    '...oYyo.........',
    '..oYyo..........',
    '.oYyo...........',
    '.oyo............',
    '..o.............',
    '................',
  ];

  const SKULL = [
    '................',
    '................',
    '....oooooooo....',
    '...owwwwwwwwo...',
    '..owwwwwwwwwso..',
    '..owwwwwwwwwso..',
    '..owkkwwwwkkso..',
    '..owkkwwwwkkso..',
    '..owwwwkkwwwso..',
    '...owwwwwwwso...',
    '....owkwkwko....',
    '....owwwwwso....',
    '.....oooooo.....',
    '................',
    '................',
    '................',
  ];

  const TICKET = [
    '................',
    '................',
    '................',
    '.oooooooooooooo.',
    'oYYYYdYYYYYYYYYo',
    'oYyyyYYYYYsYYYYo',
    'oYYYYdYYYsssYYYo',
    '.YyyyYYYsssssYY.',
    '.YYYYdYYYsssYYY.',
    'oYyyyYYYYsYsYYYo',
    'oYYYYdYYYYYYYYYo',
    '.oooooooooooooo.',
    '................',
    '................',
    '................',
    '................',
  ];

  const INGOT = [
    '................',
    '................',
    '................',
    '................',
    '................',
    '....oooooooo....',
    '...oWYYYYYYyo...',
    '..oWYYYYYYYYyo..',
    '.oYYYYYYYYYYyyo.',
    '.oyyyyyyyyyyyyo.',
    '..oooooooooooo..',
    '................',
    '................',
    '................',
    '................',
    '................',
  ];

  // Round things are easier as functions.
  function orb(fill, { outline, shade, hi, core, pupil } = {}) {
    return fromFn(16, 16, (x, y) => {
      const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy);
      if (r > 6.2) return null;
      if (r > 5.2) return outline;
      if (pupil && Math.abs(dx) < 1 && Math.abs(dy) < 3.2) return pupil;
      if (hi && dx < -1 && dy < -1 && r > 2.2 && r < 4.2 && dx + dy < -3.5) return hi;
      if (core && r < 2.2) return core;
      if (shade && dx + dy > 3.5) return shade;
      return fill;
    });
  }

  function egg() {
    return fromFn(16, 16, (x, y) => {
      const dx = (x - 7.5) / 5.2, dy = (y - 8.5) / (y < 8.5 ? 7 : 5.6);
      const r = dx * dx + dy * dy;
      if (r > 1) return null;
      if (r > 0.78) return '#05020a';
      const h = (x * 7 + y * 13) % 11;
      if (h === 0 || h === 5 && y % 3 === 0) return '#a76bf0';
      return dx + dy > 0.3 ? '#140a20' : '#21122f';
    });
  }

  const DRAGON = [
    '........ddddd........',
    '#.......dEdEd.......#',
    '##.......ddd.......##',
    '###.....ddddd.....###',
    '.####..ddddddd..####.',
    '..#################..',
    '...######ddd######...',
    '.....###.ddd.###.....',
    '.........ddd.........',
    '..........d..........',
    '..........d..........',
  ];

  const DIFF_SWORDS = [
    { w: '#c9f6ff', b: '#55d6f0' },  // Peaceful
    { w: '#c6ffc6', b: '#4fcf5f' },  // Easy
    { w: '#fff1b0', b: '#e9b730' },  // Normal
    { w: '#ffc4c4', b: '#e04848' },  // Hard
  ];

  // ------------------------------------------------------------------ textures
  function tex(seed, fn, size = 16) {
    const rnd = prng(seed);
    return fromFn(size, size, (x, y) => fn(x, y, rnd));
  }
  const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)];

  const TEXTURES = {
    grass: () => {
      const rnd = prng(7);
      const drip = Array.from({ length: 16 }, () => 3 + Math.floor(rnd() * 3));
      return tex(8, (x, y, r) => y < drip[x]
        ? pick(r, ['#5d9e3f', '#4f8a34', '#6aae47', '#57963a'])
        : pick(r, ['#866043', '#79553a', '#6b4a30', '#966c4a', '#7f5a3e']));
    },
    dirt: () => tex(9, (x, y, r) => pick(r, ['#866043', '#79553a', '#6b4a30', '#966c4a', '#7f5a3e'])),
    stone: () => tex(11, (x, y, r) => pick(r, ['#7d7d7d', '#747474', '#868686', '#6b6b6b', '#7a7a7a'])),
    netherBrick: () => tex(12, (x, y, r) => {
      const row = Math.floor(y / 4), off = row % 2 ? 4 : 0;
      if (y % 4 === 3 || (x + off) % 8 === 7) return '#1a080b';
      if (y % 4 === 0) return pick(r, ['#5a222a', '#61262e']);
      return pick(r, ['#47191f', '#3f151b', '#4e1c23']);
    }),
    blackstone: () => tex(13, (x, y, r) => {
      const v = r();
      if (v < 0.04) return pick(r, ['#e3b52f', '#c9971c']);
      return pick(r, ['#2b2630', '#25202a', '#322c37', '#1f1b23', '#2e2833']);
    }),
    stoneBrick: () => tex(14, (x, y, r) => {
      const row = Math.floor(y / 8), off = row % 2 ? 8 : 0;
      if (y % 8 === 7 || (x + off) % 16 === 15) return '#474747';
      if (y % 8 === 0 || (x + off) % 16 === 0) return '#8f8f8f';
      if (x < 6 && y > 9 && r() < 0.35) return pick(r, ['#5d7a43', '#4c6a36']); // moss
      return pick(r, ['#787878', '#717171', '#7f7f7f', '#6d6d6d']);
    }),
    endStone: () => tex(15, (x, y, r) => {
      const v = r();
      if (v < 0.08) return '#b8b979';
      return pick(r, ['#dddea0', '#d3d493', '#e6e7ad', '#cfd08c']);
    }),
    gold: () => tex(17, (x, y, r) => {
      const v = r();
      if (v < 0.06) return '#fff3b0';
      return pick(r, ['#ffd84a', '#f5c935', '#ffe27a', '#ecbd2c']);
    }),
    obsidian: () => tex(18, (x, y, r) => {
      if (r() < 0.05) return '#3d2b5a';
      return pick(r, ['#14101c', '#1b1526', '#100c16', '#201a2c']);
    }),
    portal: () => tex(19, (x, y, r) => {
      const v = (Math.sin((x + y) * 0.9) + Math.sin((x - y) * 0.55) + r() * 1.2) | 0;
      return ['#4e1aa8', '#6a2bd1', '#8445f0', '#a66bff'][(v + 4) % 4];
    }),
    void: () => tex(16, (x, y, r) => {
      const v = r();
      if (v < 0.0035) return '#f1e8ff';
      if (v < 0.009) return 'rgba(160,130,220,0.7)';
      return null;
    }, 64),
  };

  // ------------------------------------------------------------------ logo
  // A 5x7 block font, only the letters the name needs.
  const GLYPHS = {
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
    Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
    '%': ['##...', '##..#', '...#.', '..#..', '.#...', '#..##', '...##'],
    O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  };

  // Each pixel of the font is drawn as a little textured block with a bevel,
  // then the whole word gets an extruded shadow.
  function logo({ block = 16, layout = 'stack', scale = 1 } = {}) {
    const b = Math.round(block * scale);
    const words = [['ANY%', 'stone'], ['ODDS', 'gold']];
    const wordCols = w => w.length * 6 - 1;
    const placed = [];
    if (layout === 'stack') {
      words.forEach(([w, t], i) => placed.push({ w, t, col: 0, row: i * 9 }));
    } else {
      placed.push({ w: words[0][0], t: words[0][1], col: 0, row: 0 });
      placed.push({ w: words[1][0], t: words[1][1], col: wordCols(words[0][0]) + 3, row: 0 });
    }
    const cols = Math.max(...placed.map(p => p.col + wordCols(p.w)));
    const rows = Math.max(...placed.map(p => p.row + 7));
    const depth = Math.max(1, Math.round(b * 0.45));
    const c = canvas(cols * b + depth, rows * b + depth);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    const cells = [];
    placed.forEach(p => [...p.w].forEach((ch, gi) => GLYPHS[ch].forEach((line, y) => [...line].forEach((v, x) => {
      if (v === '#') cells.push({ x: (p.col + gi * 6 + x) * b, y: (p.row + y) * b, t: p.t });
    }))));

    // extrusion
    for (let k = depth; k >= 1; k--) {
      ctx.fillStyle = k === depth ? '#000' : '#141418';
      cells.forEach(cl => ctx.fillRect(cl.x + k, cl.y + k, b, b));
    }
    // faces
    const textures = { stone: get('stone').canvas, gold: get('gold').canvas };
    const edge = Math.max(1, Math.round(b / 8));
    const bevel = b >= 8 * scale;
    cells.forEach(cl => {
      ctx.drawImage(textures[cl.t], cl.x, cl.y, b, b);
      if (!bevel) return;
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(cl.x, cl.y, b, edge);
      ctx.fillRect(cl.x, cl.y, edge, b);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(cl.x, cl.y + b - edge, b, edge);
      ctx.fillRect(cl.x + b - edge, cl.y, edge, b);
    });
    return c;
  }

  // Draw every <canvas data-logo="stack|line" data-block="n"> on the page.
  function mountLogos(rootEl = document) {
    const dpr = Math.min(3, Math.ceil(root.devicePixelRatio || 1));
    rootEl.querySelectorAll('canvas[data-logo]').forEach(cv => {
      const block = Number(cv.dataset.block) || 8;
      const src = logo({ block, layout: cv.dataset.logo, scale: dpr });
      cv.width = src.width; cv.height = src.height;
      cv.getContext('2d').drawImage(src, 0, 0);
      cv.style.width = `${src.width / dpr}px`;
      cv.style.aspectRatio = `${src.width} / ${src.height}`;
      cv.style.height = 'auto';
    });
  }

  // ------------------------------------------------------------------ registry
  const cache = {};
  function get(name) {
    if (cache[name]) return cache[name];
    let c;
    const m = name.match(/^sword-(\d)$/);
    if (m) {
      const p = DIFF_SWORDS[+m[1]];
      c = fromMap(SWORD, { o: '#16161c', w: p.w, b: p.b, g: '#3b3b44', h: '#7a5230', p: '#3b3b44' });
    } else if (name === 'blaze') {
      c = fromMap(BLAZE, { r: '#ffb22e', R: '#c45f00', y: '#e5951c', Y: '#ffd54a', k: '#2b1300', d: '#9b4a00' });
    } else if (name === 'blaze-dim') {
      c = fromMap(BLAZE, { r: '#5a4a3a', R: '#3a2e24', y: '#4c4338', Y: '#6a5d4c', k: '#1a1510', d: '#3a3128' });
    } else if (name === 'rod') {
      c = fromMap(ROD, { o: '#5a2d00', Y: '#fff0a0', y: '#ffb22e' });
    } else if (name === 'skull') {
      c = fromMap(SKULL, { o: '#141414', w: '#e9e9e2', s: '#b9b9b0', k: '#141414' });
    } else if (name === 'ticket') {
      c = fromMap(TICKET, { o: '#7a3b0c', Y: '#ffcc33', y: '#d9932a', d: '#b8741f', s: '#fff6cf' });
    } else if (name === 'ingot') {
      c = fromMap(INGOT, { o: '#6b4a00', W: '#fffbe0', Y: '#ffd83d', y: '#d19a12' });
    } else if (name === 'pearl') {
      c = orb('#1f6f62', { outline: '#0b2b27', shade: '#155247', hi: '#8ff0d8', core: '#0f3f39' });
    } else if (name === 'eye') {
      c = orb('#3e9a4a', { outline: '#0f2a14', shade: '#2c7a37', hi: '#b6f07a', pupil: '#0b1f0e' });
    } else if (name === 'dragon') {
      c = fromMap(DRAGON, { '#': '#2b1f3d', d: '#110c16', E: '#e08cff' });
    } else if (name === 'egg') {
      c = egg();
    } else if (TEXTURES[name]) {
      c = TEXTURES[name]();
    } else {
      throw new Error(`unknown sprite ${name}`);
    }
    cache[name] = { canvas: c, url: c.toDataURL() };
    return cache[name];
  }

  const Sprites = {
    get,
    logo,
    mountLogos,
    url: name => get(name).url,
    canvas: name => get(name).canvas,
    img: (name, cls = '', alt = '') => `<img class="px ${cls}" src="${get(name).url}" alt="${alt}" draggable="false">`,
    // Expose textures to CSS as custom properties: --tex-grass, --tex-stone, ...
    installCSS() {
      const rootStyle = document.documentElement.style;
      Object.keys(TEXTURES).forEach(k => rootStyle.setProperty(`--tex-${k}`, `url(${get(k).url})`));
    },
  };

  root.Sprites = Sprites;
})(globalThis);
