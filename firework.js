'use strict';
/* ASCII firework overlay.
   Firework.launch({ x, y }) plays one shell above the page, on a transparent layer
   that ignores touches. x and y are the burst point in CSS pixels.
   Every mark is a text glyph, and each show is a pure function of its age. */
(function () {
  const BREAK = 1.8;            // seconds from launch to burst
  const LENGTH = BREAK + 14.5;  // seconds until the last branch is gone
  const SPREAD = 335;           // chrysanthemum radius, in design units
  const DRAG = 2.0;             // how fast the stars slow down
  const SINK = 30;              // terminal fall speed of the willow
  const MAX_SHOWS = 1000;       // effectively no cap on shells in the air at once
  const SIZE = window.FIREWORK_SIZE || 1;      // 1 fills a phone screen; the desktop overlay uses less
  const GLYPH = window.FIREWORK_GLYPH || 1;    // glyph size, kept legible when the burst is small
  const OUTLINE = !!window.FIREWORK_OUTLINE;   // dark edge so glyphs survive bright windows
  const WATER = window.FIREWORK_WATER || 0;    // share of the screen height that is water, 0 for none
  const SKYLINE = !!window.FIREWORK_SKYLINE && WATER > 0;   // a city along the waterline

  // ---------- deterministic randomness ----------
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(i, j) {
    let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const ease = a => 1 - Math.exp(-DRAG * a);
  const sink = a => SINK * (a - ease(a) / DRAG);

  // ---------- glyphs and colours ----------
  const GLYPHS = "|/\\-*+xo.:!'#~=";
  const GI = {}; for (let i = 0; i < GLYPHS.length; i++) GI[GLYPHS[i]] = i;
  const HEAT_STEPS = 20;
  const HEAT_STOPS = [[1, 255, 252, 240], [0.75, 255, 232, 170], [0.5, 255, 196, 96], [0.28, 244, 138, 52], [0, 140, 52, 28]];
  const HUES = [[255, 84, 96], [255, 112, 190], [172, 124, 255], [92, 152, 255], [70, 220, 230], [70, 230, 140], [255, 220, 70], [255, 150, 60]];
  const PALETTE = [];
  for (let i = 0; i < HEAT_STEPS; i++) {
    const h = 1 - i / (HEAT_STEPS - 1);
    let k = 0; while (HEAT_STOPS[k + 1][0] > h) k++;
    const [h0, r0, g0, b0] = HEAT_STOPS[k], [h1, r1, g1, b1] = HEAT_STOPS[k + 1];
    const f = (h0 - h) / (h0 - h1);
    PALETTE.push([r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f]);
  }
  const HUE0 = PALETTE.length; HUES.forEach(c => PALETTE.push(c));
  const STEEL = PALETTE.length; PALETTE.push([120, 146, 190]);   // unlit building edges
  const LAMP = 9;                                                // a warm window, from the heat ramp
  const heatRow = h => Math.round((1 - clamp01(h)) * (HEAT_STEPS - 1));

  // ---------- the kinds of shell ----------
  // row: colour of the star trails (null = white-hot cooling to gold, 'any' = a random hue).
  // tail: seconds the shell lasts after it opens.  from: when its willow branches appear.
  const KINDS = [
    { name: 'willow', scale: 1,    stars: 430, row: null,     sats: 9, satRow: null,     crackles: 46, willow: 300, speed: [0.55, 0.5],  from: 1.5, tail: 14.5 },
    { name: 'rose',   scale: 1,    stars: 430, row: HUE0 + 1, sats: 9, satRow: null,     crackles: 0,  willow: 0,   speed: [0, 0],       from: 0,   tail: 4.4 },
    { name: 'small',  scale: 0.5,  stars: 170, row: 'any',    sats: 0, satRow: null,     crackles: 0,  willow: 0,   speed: [0, 0],       from: 0,   tail: 3.8 },
    { name: 'blue',   scale: 0.9,  stars: 380, row: HUE0 + 3, sats: 5, satRow: HUE0 + 4, crackles: 0,  willow: 0,   speed: [0, 0],       from: 0,   tail: 4.4 },
    { name: 'crown',  scale: 0.95, stars: 0,   row: null,     sats: 6, satRow: null,     crackles: 0,  willow: 260, speed: [0.9, 0.16],  from: 0,   tail: 13 },
    { name: 'small',  scale: 0.55, stars: 190, row: null,     sats: 0, satRow: null,     crackles: 0,  willow: 0,   speed: [0, 0],       from: 0,   tail: 3.8 },
  ];

  // ---------- the cast of one shell ----------
  function onSphere(r) {
    const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    return [Math.cos(a) * s, Math.sin(a) * s];
  }
  function buildShow(seed, kind) {
    const r = rng(seed);
    const stars = [];
    for (let i = 0; i < kind.stars; i++) {
      const [dx, dy] = onSphere(r), inner = r() < 0.22;
      stars.push({ dx, dy, speed: inner ? 0.42 + r() * 0.3 : 0.88 + r() * 0.12, life: 1.9 + r() * 0.65,
                   head: '*x+*'[i % 4], splits: !inner && i % 5 === 0 });
    }
    const satellites = [];
    for (let i = 0; i < kind.sats; i++) {
      const a = i / kind.sats * Math.PI * 2 + r() * 0.5, f = 0.13 + r() * 0.3, sparks = [];
      for (let j = 0; j < 46; j++) { const [dx, dy] = onSphere(r); sparks.push({ dx, dy, glyph: 'oo*+'[j % 4] }); }
      satellites.push({ dx: Math.cos(a) * f, dy: Math.sin(a) * f, delay: 0.45 + r() * 0.9, life: 1.9, hue: kind.satRow !== null ? kind.satRow : HUE0 + (i + seed) % HUES.length, sparks });
    }
    const crackles = [];
    for (let i = 0; i < kind.crackles; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 300, dirs = [];
      for (let j = 0; j < 16; j++) dirs.push(r() * Math.PI * 2);
      crackles.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, at: 2.9 + r() * 2.4, dirs });
    }
    const willow = [];
    for (let i = 0; i < kind.willow; i++) {
      const [dx, dy] = onSphere(r);
      willow.push({ dx, dy, speed: kind.speed[0] + r() * kind.speed[1], life: 7 + r() * 6.5, glitter: r() < 0.4, head: '*+x'[i % 3] });
    }
    const row = kind.row === 'any' ? HUE0 + Math.floor(r() * HUES.length) : kind.row;
    return { stars, satellites, crackles, willow, sway: r() * 6.28, row, scale: kind.scale, from: kind.from, length: BREAK + kind.tail };
  }

  // ---------- layers ----------
  let canvas, out, dim, mounted = false, running = false;
  const scene = document.createElement('canvas'), ctx = scene.getContext('2d');
  const haloA = document.createElement('canvas'), ctxA = haloA.getContext('2d');
  const haloB = document.createElement('canvas'), ctxB = haloB.getContext('2d');
  const atlas = document.createElement('canvas');
  const ripples = document.createElement('canvas'), ctxR = ripples.getContext('2d');   // which glyphs the water shows
  const water = document.createElement('canvas'), ctxW = water.getContext('2d');       // the light those glyphs carry
  let horizon = 0, rippleTick = -1;
  const city = document.createElement('canvas'), ctxC = city.getContext('2d');
  let cityCells = [], cityTick = -1, cityCol = 8, cityRow = 9;
  let S = 1, K = 1, DPR = 1, CW = 12, CH = 18, OX = 0, OY = 0;   // scale, current shell's own scale, glyph cell, current shell origin
  const shows = [];
  let seed = (Date.now() & 0xffff) + 1;
  let launched = 1 + Math.floor(Math.random() * 4);   // each launch takes the next kind of shell; start on a coloured one

  function mount() {
    if (mounted) return; mounted = true;
    dim = document.createElement('div');
    canvas = document.createElement('canvas');
    const pin = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000;';
    dim.style.cssText = pin + 'background:#05060a;opacity:0;';
    canvas.style.cssText = pin + 'z-index:2147483001;display:none;';
    canvas.setAttribute('aria-hidden', 'true'); dim.setAttribute('aria-hidden', 'true');
    document.body.append(dim, canvas);
    out = canvas.getContext('2d');
    window.addEventListener('resize', resize);
    resize();
  }
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(window.innerWidth * DPR)), h = Math.max(1, Math.round(window.innerHeight * DPR));
    canvas.width = scene.width = w; canvas.height = scene.height = h;
    haloA.width = Math.ceil(w / 4); haloA.height = Math.ceil(h / 4);
    haloB.width = Math.ceil(w / 14); haloB.height = Math.ceil(h / 14);
    S = Math.min(w, h) / 820 * SIZE;
    horizon = Math.round(h * (1 - WATER));
    ripples.width = water.width = w; ripples.height = water.height = Math.max(1, h - horizon); rippleTick = -1;
    if (SKYLINE) buildCity(w);
    if (WATER) buildStars(w);
    CW = Math.ceil(12 * S * GLYPH) + 4; CH = Math.ceil(18 * S * GLYPH) + 4;
    atlas.width = CW * GLYPHS.length; atlas.height = CH * PALETTE.length;
    const a = atlas.getContext('2d');
    a.font = `600 ${13 * S * GLYPH}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    a.textAlign = 'center'; a.textBaseline = 'middle';
    a.lineJoin = 'round'; a.lineWidth = 2.2 * S * GLYPH; a.strokeStyle = 'rgba(0,0,0,0.5)';
    PALETTE.forEach((c, row) => {
      a.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
      for (let g = 0; g < GLYPHS.length; g++) {
        if (OUTLINE) a.strokeText(GLYPHS[g], g * CW + CW / 2, row * CH + CH / 2);
        a.fillText(GLYPHS[g], g * CW + CW / 2, row * CH + CH / 2);
      }
    });
  }

  // one glyph, placed relative to the current shell's burst point
  function put(glyph, x, y, row, alpha) {
    if (alpha < 0.03) return;
    ctx.globalAlpha = alpha > 1 ? 1 : alpha;
    ctx.drawImage(atlas, GI[glyph] * CW, row * CH, CW, CH, x * S * K + OX - CW / 2, y * S * K + OY - CH / 2, CW, CH);
  }
  function stroke(dx, dy) {
    const len = Math.hypot(dx, dy) || 1, c = Math.abs(dx) / len;
    if (c > 0.92) return '-';
    if (c < 0.38) return '|';
    return dx * dy > 0 ? '\\' : '/';
  }

  // ---------- skyline ----------
  // Marina Bay on a fine character grid: the Flyer, the Supertrees, the ArtScience lotus,
  // Marina Bay Sands and the business district, in front of a dimmer row of far towers.
  // Each cell is { c: column, r: rows above the shore, g: glyph, row: colour, a: alpha, tw: twinkles }.
  const CITY_GLYPH = 0.78;        // city glyphs are drawn smaller than firework glyphs, for more detail
  function buildCity(w) {
    cityCol = (CW - 4) * 0.82 * CITY_GLYPH; cityRow = (CH - 4) * 0.6 * CITY_GLYPH;
    const cols = Math.ceil(w / cityCol), u = cols / 120, r = rng(65), cells = [];
    const W = n => Math.max(2, Math.round(n * u));
    const add = (c, rw, g, row, a, tw) => { if (c >= 0 && c < cols && rw >= 0) cells.push({ c, r: rw, g, row, a, tw: !!tw }); };
    const aspect = cityRow / cityCol;                       // rows are taller than columns are wide
    // a lit tower: edges, a roof line and window lights
    const tower = (c0, wid, hgt, lit, k) => {
      for (let y = 1; y <= hgt; y++) {
        add(c0, y, '|', STEEL, 0.5 * k); add(c0 + wid - 1, y, '|', STEEL, 0.5 * k);
        for (let c = c0 + 1; c < c0 + wid - 1; c++) if (r() < lit) add(c, y, r() < 0.5 ? ':' : '.', r() < 0.55 ? LAMP : STEEL, (0.35 + r() * 0.35) * k, r() < 0.25);
      }
      for (let c = c0; c < c0 + wid; c++) add(c, hgt + 1, '-', STEEL, 0.5 * k);
    };

    // far towers: dim outlines, kept low behind the landmarks so those stay readable
    for (let c = 0; c < cols;) {
      const x = c / cols, wid = W(3 + r() * 4);
      const cap = x > 0.07 && x < 0.25 ? 5 : x > 0.36 && x < 0.67 ? 6 : x > 0.67 ? 24 : 12;
      tower(c, wid, Math.round(4 + r() * cap), 0.28, 0.42);
      c += wid + (r() < 0.5 ? 1 : 0);
    }

    // Singapore Flyer: rim, capsules, spokes and legs
    const fc = Math.round(cols * 0.15), fr = 9, fy = fr + 3;
    for (let i = 0; i < 64; i++) {
      const a = i / 64 * Math.PI * 2;
      add(fc + Math.round(Math.cos(a) * fr * aspect), Math.round(fy + Math.sin(a) * fr), 'o', HUE0 + 4, i % 4 ? 0.6 : 1, i % 4 === 0);
    }
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      for (const f of [0.3, 0.55, 0.8]) add(fc + Math.round(Math.cos(a) * fr * f * aspect), Math.round(fy + Math.sin(a) * fr * f), '.', STEEL, 0.4);
    }
    add(fc, fy, '+', 0, 0.9);
    for (let y = 1; y < fy; y++) { const off = Math.round((1 - y / fy) * 5 * u) + 1; add(fc - off, y, '/', STEEL, 0.55); add(fc + off, y, '\\', STEEL, 0.55); }

    // Supertrees: a trunk that flares into a lit canopy
    [[0.255, 7], [0.29, 10], [0.322, 8], [0.35, 6]].forEach(([x, h]) => {
      const c = Math.round(cols * x);
      for (let y = 1; y <= h; y++) add(c, y, '|', HUE0 + 2, 0.6);
      add(c - 1, h + 1, '\\', HUE0 + 2, 0.8); add(c, h + 1, '|', HUE0 + 2, 0.8); add(c + 1, h + 1, '/', HUE0 + 2, 0.8);
      add(c - 2, h + 2, '\\', HUE0 + 2, 0.8); add(c + 2, h + 2, '/', HUE0 + 2, 0.8);
      add(c - 1, h + 2, '.', HUE0 + 1, 0.9, true); add(c, h + 2, '*', HUE0 + 1, 1, true); add(c + 1, h + 2, '.', HUE0 + 1, 0.9, true);
    });

    // ArtScience Museum: a lotus of white petals opening upward
    const lc = Math.round(cols * 0.395);
    for (let p = -3; p <= 3; p++) {
      const len = 7 - Math.abs(p);
      for (let y = 2; y <= len; y++) add(lc + p + Math.sign(p) * Math.floor((y - 1) / 2), y, p < 0 ? '\\' : p > 0 ? '/' : '|', 0, 0.55);
      add(lc + p + Math.sign(p) * Math.floor(len / 2), len + 1, 'o', 0, 0.8, true);
    }
    for (let c = lc - 3; c <= lc + 3; c++) add(c, 1, '-', 0, 0.5);

    // Marina Bay Sands: three towers that flare at the foot, under a boat-shaped deck
    const tw = W(5), gap = W(4), th = 17, m0 = Math.round(cols * 0.455);
    for (let i = 0; i < 3; i++) {
      const c0 = m0 + i * (tw + gap);
      for (let y = 1; y <= th; y++) {
        const flare = y <= 4 ? 1 : 0;
        add(c0 - flare, y, flare ? '/' : '|', STEEL, 0.7); add(c0 + tw - 1, y, '|', STEEL, 0.7);
        for (let c = c0 + 1 - flare; c < c0 + tw - 1; c++) add(c, y, y % 2 ? ':' : '.', LAMP, 0.3 + r() * 0.35, r() < 0.2);
      }
    }
    const d0 = m0 - 2, d1 = m0 + 3 * tw + 2 * gap + W(5);
    for (let c = d0; c <= d1; c++) add(c, th + 1, c === d0 ? '\\' : c === d1 ? '/' : '=', LAMP - 3, 1);
    for (let c = d0 - 1; c <= d1 + 1; c++) add(c, th + 2, '-', LAMP - 2, 0.85);
    for (let c = d0 + 1; c < d1; c += 2) add(c, th + 3, "'", HUE0 + 5, 0.55, true);

    // business district: tall lit towers, some stepped, the tallest with a mast and beacon
    for (let c = 1; c < Math.round(cols * 0.06);) { const wid = W(4 + r() * 2); tower(c, wid, Math.round(6 + r() * 6), 0.6, 1); c += wid + 1; }
    for (let c = Math.round(cols * 0.69); c < cols - 2;) {
      const wid = W(4 + r() * 4), hgt = Math.round(11 + r() * 16);
      tower(c, wid, hgt, 0.62, 1);
      let top = hgt + 1;
      if (wid >= 4 && r() < 0.55) { const inset = wid >= 6 ? 2 : 1, extra = 2 + Math.floor(r() * 3); tower(c + inset, wid - 2 * inset, hgt + extra, 0.5, 1); top = hgt + extra + 1; }
      if (hgt > 21) { add(c + (wid >> 1), top + 1, '!', STEEL, 0.7); add(c + (wid >> 1), top + 2, '*', HUE0, 1, true); }
      c += wid + (r() < 0.35 ? 1 : 0);
    }

    // waterfront: low roofs and trees, then the promenade with a lamp every few columns
    for (let c = 0; c < cols; c++) {
      if (r() < 0.75) add(c, 1, r() < 0.3 ? "'" : r() < 0.6 ? ':' : '.', r() < 0.3 ? HUE0 + 5 : r() < 0.5 ? LAMP : STEEL, 0.5, r() < 0.2);
      const lamp = c % 6 === 2;
      add(c, 0, lamp ? '+' : '=', lamp ? LAMP - 3 : STEEL, lamp ? 1 : 0.7, lamp);
    }
    cityCells = cells; cityTick = -1;
    city.width = w; city.height = Math.ceil(34 * cityRow);
  }
  function drawCity(tick) {       // redrawn about once a second so the windows twinkle slowly
    ctxC.clearRect(0, 0, city.width, city.height);
    const dw = CW * CITY_GLYPH, dh = CH * CITY_GLYPH;
    cityCells.forEach((cell, i) => {
      ctxC.globalAlpha = Math.min(1, cell.a * (cell.tw ? 0.45 + 0.55 * hash(i, tick) : 1));
      ctxC.drawImage(atlas, GI[cell.g] * CW, cell.row * CH, CW, CH,
        cell.c * cityCol + cityCol / 2 - dw / 2, city.height - (cell.r + 0.5) * cityRow - dh / 2, dw, dh);
    });
  }

  // ---------- night sky ----------
  let skyStars = [];
  function buildStars(w) {
    const r = rng(11), n = Math.round(Math.min(220, w * horizon / (DPR * DPR) / 2600));
    skyStars = [];
    for (let i = 0; i < n; i++) skyStars.push({ x: r() * w, y: r() * r() * horizon * 0.86, g: r() < 0.1 ? '+' : '.', a: 0.12 + r() * 0.4, p: r() * 6.28 });
  }
  function drawStars(now) {
    const dw = CW * 0.8, dh = CH * 0.8;
    for (const st of skyStars) {
      ctx.globalAlpha = st.a * (0.65 + 0.35 * Math.sin(now * 0.0011 + st.p));
      ctx.drawImage(atlas, GI[st.g] * CW, STEEL * CH, CW, CH, st.x - dw / 2, st.y - dh / 2, dw, dh);
    }
  }

  // ---------- water ----------
  // The surface is rows of dashes and tildes that reshuffle a few times a second.
  function drawRipples(tick) {
    ctxR.clearRect(0, 0, ripples.width, ripples.height);
    const colW = (CW - 4) * 0.82, rowH = (CH - 4) * 0.4, rows = Math.ceil(ripples.height / rowH), cols = Math.ceil(ripples.width / colW) + 1;
    for (let r = 0; r < rows; r++) {
      const shift = hash(r, 5) * colW, near = 0.55 + 0.45 * r / rows;      // rows closer to the viewer are a little brighter
      for (let c = 0; c < cols; c++) {
        const h = hash(c * 131 + r, tick + r * 7);
        if (h < 0.3) continue;
        ctxR.globalAlpha = (0.3 + 0.7 * hash(c + r * 57, tick * 3 + 1)) * near;
        ctxR.drawImage(atlas, GI['--~=-.'[(h * 997 | 0) % 6]] * CW, 0, CW, CH, c * colW - shift, r * rowH - CH * 0.3, CW, CH);
      }
    }
  }
  // Light on the water: the sky mirrored strip by strip. Strips near the shore stretch what stands on it
  // into long streaks, and each strip slides sideways on two slow waves so the image wavers.
  function drawWater(now) {
    const tick = Math.floor(now / 170);
    if (tick !== rippleTick) { rippleTick = tick; drawRipples(tick); }
    const w = water.width, h = water.height, strip = Math.max(3, Math.round(4 * DPR));
    ctxW.setTransform(1, 0, 0, 1, 0, 0);
    ctxW.globalCompositeOperation = 'source-over'; ctxW.globalAlpha = 1;
    ctxW.clearRect(0, 0, w, h);
    ctxW.globalCompositeOperation = 'lighter';
    const ka = haloA.height / scene.height, kb = haloB.height / scene.height;
    for (let y = 0; y < h; y += strip) {
      const d = y / h, d2 = Math.min(1, (y + strip) / h);
      const top = horizon * (1 - Math.pow(d2, 1.5)), span = Math.max(1, horizon * (Math.pow(d2, 1.5) - Math.pow(d, 1.5)));
      const slide = (Math.sin(y * 0.05 / DPR + now * 0.0016) * (1.5 + 9 * d) + Math.sin(y * 0.13 / DPR - now * 0.0023) * (1 + 4 * d)) * DPR;
      ctxW.globalAlpha = 1;
      ctxW.drawImage(haloA, 0, top * ka, haloA.width, Math.max(0.5, span * ka), slide, y, w, strip);
      ctxW.drawImage(haloA, 0, top * ka, haloA.width, Math.max(0.5, span * ka), slide, y, w, strip);
      ctxW.globalAlpha = 0.9 - 0.3 * d;
      for (let i = 0; i < 3; i++) ctxW.drawImage(haloB, 0, top * kb, haloB.width, Math.max(0.3, span * kb), slide, y, w, strip);
    }
    out.globalAlpha = 0.3; out.drawImage(water, 0, horizon);               // a soft sheen under the ripples
    ctxW.globalAlpha = 1;
    ctxW.fillStyle = 'rgba(72, 92, 132, 0.4)'; ctxW.fillRect(0, 0, w, h);  // the water's own faint night tint
    ctxW.globalCompositeOperation = 'destination-in';
    ctxW.drawImage(ripples, 0, 0);
    out.globalAlpha = 1; out.drawImage(water, 0, horizon);
  }

  // ---------- the acts ----------
  function ascent(show, t) {
    const u = clamp01(t / BREAK), rise = 1 - Math.pow(1 - u, 2.3);
    return [9 * Math.sin(u * 5 + show.sway) * (1 - u), show.climb * (1 - rise)];
  }
  function drawFuse(show, t) {
    const tail = "||!!::..++''", n = 22;
    for (let k = n; k >= 0; k--) {
      const tk = t - k * 0.02; if (tk < 0) continue;
      const [x, y] = ascent(show, tk), jitter = (hash(k, Math.floor(t * 30)) - 0.5) * k * 0.45;
      put(tail[Math.min(tail.length - 1, k >> 1)], x + jitter, y, heatRow(1 - k / n * 0.85), (1 - k / n) * (k ? 0.9 : 1));
    }
  }
  function drawFlash(age) {
    if (age > 0.9) return;
    const reach = 150 * (1 - Math.exp(-9 * age)), glow = Math.exp(-age * 3.6);
    for (let d = 13; d < reach; d += 13) { const a = glow * (1 - d / (reach + 30)); put('-', d, 0, 0, a); put('-', -d, 0, 0, a); }
    for (let d = 20; d < reach; d += 20) { const a = glow * (1 - d / (reach + 30)); put('|', 0, d, 0, a); put('|', 0, -d, 0, a); }
    for (let d = 26; d < reach * 0.62; d += 17) {
      const a = glow * 0.9, ox = d * 0.5, oy = d * 0.87;
      put('/', ox, -oy, 0, a); put('/', -ox, oy, 0, a); put('\\', -ox, -oy, 0, a); put('\\', ox, oy, 0, a);
    }
    for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put('+', sx * reach, sy * reach, 0, glow);
    for (let i = 0; i < 18; i++) {
      const a = hash(i, 7) * 6.28, d = 8 + hash(i, 11) * 38;
      put('*#x:'[i % 4], Math.cos(a) * d, Math.sin(a) * d, 0, glow);
    }
    put('#', 0, 0, 0, glow);
  }
  function starAt(s, a) {
    const e = SPREAD * s.speed * ease(a);
    return [s.dx * e, s.dy * e + 6 * a * a];
  }
  function drawChrysanthemum(show, age) {
    if (age > 3.4) return;
    const heat = 1 - 0.4 * clamp01(age / 2.2), open = clamp01(age / 0.4);
    show.stars.forEach((s, i) => {
      const fade = clamp01((s.life - age) / 0.45) * open;
      if (fade > 0) {
        let [px, py] = starAt(s, age), lx = px, ly = py;
        for (let k = 1; k <= 13; k++) {
          const ak = age - k * 0.03; if (ak < 0.02) break;
          const [x, y] = starAt(s, ak);
          if (Math.hypot(x - lx, y - ly) < 9 / K) continue;
          put(stroke(px - x, py - y), x, y, show.row !== null ? show.row : heatRow(heat - k * 0.03), fade * (1 - k / 14) * 0.85);
          lx = x; ly = y;
        }
        // coloured shells keep their colour at the tip, with every third star left white-hot for sparkle
        put(s.head, px, py, show.row !== null && i % 3 ? show.row : heatRow(1), fade * (0.75 + 0.25 * hash(i, Math.floor(age * 6))));
      }
      if (s.splits) drawCrackle(starAt(s, s.life), age - s.life, i, 12, 30);
    });
  }
  function drawCrackle([x, y], m, id, count, radius, dirs) {
    if (m < 0 || m > 0.95) return;
    const r = radius * (1 - Math.exp(-5 * m)), fade = clamp01((0.95 - m) / 0.5), drop = 14 * m * m;
    put('+', x, y + drop, 0, Math.exp(-m * 7) * 1.6); put('*', x, y + drop, 0, Math.exp(-m * 7));
    for (let j = 0; j < count; j++) {
      const a = dirs ? dirs[j] : hash(id, j) * 6.28, cx = Math.cos(a), cy = Math.sin(a);
      put('*+x.'[j % 4], x + cx * r, y + cy * r + drop, heatRow(1 - m * 0.3), fade);
      if (r > 14) put(stroke(cx, cy), x + cx * r * 0.55, y + cy * r * 0.55 + drop, heatRow(0.8), fade * 0.6);
    }
  }
  function drawCrackles(show, age) {
    show.crackles.forEach((c, i) => drawCrackle([c.x, c.y + sink(c.at)], age - c.at, i, 16, 36, c.dirs));
  }
  function drawSatellites(show, age) {
    show.satellites.forEach((shell, i) => {
      const dt = age - shell.delay;
      if (dt < 0 || dt > shell.life) return;
      const e = SPREAD * ease(age), cx = shell.dx * e, cy = shell.dy * e + 6 * age * age;
      const r = 46 * (1 - Math.exp(-3.2 * dt)) + 13 * dt, fade = clamp01((shell.life - dt) / 0.6) * clamp01(r / 26);
      shell.sparks.forEach((p, j) => {
        const tw = 0.65 + 0.35 * hash(i * 97 + j, Math.floor(age * 5));
        put(p.glyph, cx + p.dx * r, cy + p.dy * r + 10 * dt * dt, shell.hue, fade * tw);
        if (dt < 0.5) put(stroke(p.dx, p.dy), cx + p.dx * r * 0.6, cy + p.dy * r * 0.6, shell.hue, fade * 0.5 * (1 - dt * 2));
      });
    });
  }
  function branchAt(b, a) {
    const e = SPREAD * 1.06 * b.speed * ease(a);
    return [b.dx * e, b.dy * e + sink(a)];
  }
  function drawWillow(show, age, t) {
    const rise = clamp01((age - show.from) / 1.1); if (rise <= 0) return;
    const tick = Math.floor(t * 7), N = 20;
    show.willow.forEach((b, i) => {
      const fade = clamp01((b.life - age) / 1.6) * rise; if (fade <= 0) return;
      let [px, py] = branchAt(b, age), lx = px, ly = py;
      for (let k = 1; k <= N; k++) {
        const ak = age - k * 0.3; if (ak < 0.25) break;
        const [x, y] = branchAt(b, ak);
        if (Math.hypot(x - lx, y - ly) < 8.5 / K) continue;
        const steep = Math.abs(lx - x) < Math.abs(ly - y) * 0.45;
        const glyph = steep ? '|!:|.:'[(i + k) % 6] : stroke(lx - x, ly - y);
        put(glyph, x, y, heatRow(0.74 - k / N * 0.7), fade * (1 - k / (N + 3)) * (0.5 + 0.5 * hash(i * 31 + k, tick)));
        lx = x; ly = y;
      }
      put('|', px, py, heatRow(0.85), fade * 0.9);
      if (b.glitter) {
        const loose = Math.max(0, age - 7) * 11 * (0.5 + hash(i, 3));
        put(b.head, px, py + 10 + loose, 0, fade * (0.35 + 0.65 * hash(i, Math.floor(t * 5))));
      }
    });
  }
  function drawShow(show, t) {
    OX = show.x * DPR; OY = show.y * DPR; K = show.scale;
    if (t < BREAK) return drawFuse(show, t);
    const age = t - BREAK;
    drawFlash(age); drawWillow(show, age, t); drawChrysanthemum(show, age); drawSatellites(show, age); drawCrackles(show, age);
  }

  // ---------- running ----------
  function frame(now) {
    const tick = Math.floor(now / 170);
    if (!shows.length && WATER && tick === rippleTick) return requestAnimationFrame(frame);   // idle: redraw only when the ripples move
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, scene.width, scene.height);
    ctx.globalCompositeOperation = 'lighter';
    if (WATER) drawStars(now);
    if (SKYLINE) {                // drawn into the scene, so it glows and mirrors in the water like everything else
      const slow = Math.floor(now / 1100);
      if (slow !== cityTick) { cityTick = slow; drawCity(slow); }
      ctx.globalAlpha = 1; ctx.drawImage(city, 0, horizon - city.height + cityRow / 2);
    }
    let veil = 0;
    for (let i = shows.length - 1; i >= 0; i--) {
      const show = shows[i], t = show.hold !== undefined ? show.hold : (now - show.t0) / 1000;
      if (t >= show.length) { shows.splice(i, 1); continue; }
      if (!show.burst && t >= BREAK) { show.burst = true; if (show.onBurst) show.onBurst(); }
      drawShow(show, t);
      // the backdrop darkens as the shell climbs and lifts as the willow fades
      veil = Math.max(veil, show.dim * clamp01(t / 0.9) * clamp01((show.length - 1.5 - t) / 4));
    }
    const w = canvas.width, h = canvas.height;
    ctxA.clearRect(0, 0, haloA.width, haloA.height); ctxA.drawImage(scene, 0, 0, haloA.width, haloA.height);
    ctxB.clearRect(0, 0, haloB.width, haloB.height); ctxB.drawImage(haloA, 0, 0, haloB.width, haloB.height);
    out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1;
    out.clearRect(0, 0, w, h);
    out.drawImage(scene, 0, 0);
    out.globalCompositeOperation = 'lighter'; out.imageSmoothingQuality = 'high';
    out.globalAlpha = 0.6; out.drawImage(haloA, 0, 0, w, h);
    out.globalAlpha = 0.75; out.drawImage(haloB, 0, 0, w, h);
    if (WATER) drawWater(now);
    dim.style.opacity = veil.toFixed(3);
    if (shows.length || WATER) return requestAnimationFrame(frame);
    running = false; canvas.style.display = 'none'; dim.style.opacity = '0';
  }

  /* options: x, y (burst point in CSS px; default upper middle), dim (0..1 backdrop darkness, default 0.88),
     onBurst (called when the shell opens), hold (freeze at this many seconds, for inspection) */
  function launch(options) {
    const o = options || {};
    mount();
    if (shows.length >= MAX_SHOWS) shows.shift();
    const show = buildShow(seed, KINDS[launched++ % KINDS.length]); seed++;
    show.x = o.x !== undefined ? o.x : window.innerWidth / 2;
    show.y = o.y !== undefined ? o.y : window.innerHeight * 0.4;
    // the rocket starts just below the screen, or from the waterline when there is water
    show.climb = WATER ? Math.max(40, (horizon - show.y * DPR) / (S * show.scale)) : (window.innerHeight - show.y) * DPR / (S * show.scale) + 30;
    show.dim = o.dim !== undefined ? o.dim : 0.88;
    show.onBurst = o.onBurst; show.hold = o.hold; show.t0 = performance.now();
    shows.push(show);
    canvas.style.display = 'block';
    if (!running) { running = true; requestAnimationFrame(frame); }
  }

  function start() { mount(); canvas.style.display = 'block'; if (!running) { running = true; requestAnimationFrame(frame); } }
  if (WATER) { if (document.body) start(); else document.addEventListener('DOMContentLoaded', start); }

  window.Firework = { launch, BREAK, LENGTH };
})();
