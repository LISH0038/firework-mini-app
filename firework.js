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
  const MAX_SHOWS = 3;          // shells in the air at once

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
  const GLYPHS = "|/\\-*+xo.:!'#";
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
  const heatRow = h => Math.round((1 - clamp01(h)) * (HEAT_STEPS - 1));

  // ---------- the cast of one shell ----------
  function onSphere(r) {
    const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    return [Math.cos(a) * s, Math.sin(a) * s];
  }
  function buildShow(seed) {
    const r = rng(seed);
    const stars = [];
    for (let i = 0; i < 430; i++) {
      const [dx, dy] = onSphere(r), inner = r() < 0.22;
      stars.push({ dx, dy, speed: inner ? 0.42 + r() * 0.3 : 0.88 + r() * 0.12, life: 1.9 + r() * 0.65,
                   head: '*x+*'[i % 4], splits: !inner && i % 5 === 0 });
    }
    const satellites = [];
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + r() * 0.5, f = 0.13 + r() * 0.3, sparks = [];
      for (let j = 0; j < 46; j++) { const [dx, dy] = onSphere(r); sparks.push({ dx, dy, glyph: 'oo*+'[j % 4] }); }
      satellites.push({ dx: Math.cos(a) * f, dy: Math.sin(a) * f, delay: 0.45 + r() * 0.9, life: 1.9, hue: HUE0 + i % HUES.length, sparks });
    }
    const crackles = [];
    for (let i = 0; i < 46; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 300, dirs = [];
      for (let j = 0; j < 16; j++) dirs.push(r() * Math.PI * 2);
      crackles.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, at: 2.9 + r() * 2.4, dirs });
    }
    const willow = [];
    for (let i = 0; i < 300; i++) {
      const [dx, dy] = onSphere(r);
      willow.push({ dx, dy, speed: 0.55 + r() * 0.5, life: 7 + r() * 6.5, glitter: r() < 0.4, head: '*+x'[i % 3] });
    }
    return { stars, satellites, crackles, willow, sway: r() * 6.28 };
  }

  // ---------- layers ----------
  let canvas, out, dim, mounted = false, running = false;
  const scene = document.createElement('canvas'), ctx = scene.getContext('2d');
  const haloA = document.createElement('canvas'), ctxA = haloA.getContext('2d');
  const haloB = document.createElement('canvas'), ctxB = haloB.getContext('2d');
  const atlas = document.createElement('canvas');
  let S = 1, DPR = 1, CW = 12, CH = 18, OX = 0, OY = 0;   // scale, glyph cell, current shell origin
  const shows = [];
  let seed = (Date.now() & 0xffff) + 1;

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
    S = Math.min(w, h) / 820;
    CW = Math.ceil(12 * S) + 2; CH = Math.ceil(18 * S) + 2;
    atlas.width = CW * GLYPHS.length; atlas.height = CH * PALETTE.length;
    const a = atlas.getContext('2d');
    a.font = `600 ${13 * S}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    a.textAlign = 'center'; a.textBaseline = 'middle';
    PALETTE.forEach((c, row) => {
      a.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
      for (let g = 0; g < GLYPHS.length; g++) a.fillText(GLYPHS[g], g * CW + CW / 2, row * CH + CH / 2);
    });
  }

  // one glyph, placed relative to the current shell's burst point
  function put(glyph, x, y, row, alpha) {
    if (alpha < 0.03) return;
    ctx.globalAlpha = alpha > 1 ? 1 : alpha;
    ctx.drawImage(atlas, GI[glyph] * CW, row * CH, CW, CH, x * S + OX - CW / 2, y * S + OY - CH / 2, CW, CH);
  }
  function stroke(dx, dy) {
    const len = Math.hypot(dx, dy) || 1, c = Math.abs(dx) / len;
    if (c > 0.92) return '-';
    if (c < 0.38) return '|';
    return dx * dy > 0 ? '\\' : '/';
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
          if (Math.hypot(x - lx, y - ly) < 9) continue;
          put(stroke(px - x, py - y), x, y, heatRow(heat - k * 0.03), fade * (1 - k / 14) * 0.85);
          lx = x; ly = y;
        }
        put(s.head, px, py, heatRow(1), fade * (0.75 + 0.25 * hash(i, Math.floor(age * 6))));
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
    const rise = clamp01((age - 1.5) / 1.1); if (rise <= 0) return;
    const tick = Math.floor(t * 7), N = 20;
    show.willow.forEach((b, i) => {
      const fade = clamp01((b.life - age) / 1.6) * rise; if (fade <= 0) return;
      let [px, py] = branchAt(b, age), lx = px, ly = py;
      for (let k = 1; k <= N; k++) {
        const ak = age - k * 0.3; if (ak < 0.25) break;
        const [x, y] = branchAt(b, ak);
        if (Math.hypot(x - lx, y - ly) < 8.5) continue;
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
    OX = show.x * DPR; OY = show.y * DPR;
    if (t < BREAK) return drawFuse(show, t);
    const age = t - BREAK;
    drawFlash(age); drawWillow(show, age, t); drawChrysanthemum(show, age); drawSatellites(show, age); drawCrackles(show, age);
  }

  // ---------- running ----------
  function frame(now) {
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, scene.width, scene.height);
    ctx.globalCompositeOperation = 'lighter';
    let veil = 0;
    for (let i = shows.length - 1; i >= 0; i--) {
      const show = shows[i], t = show.hold !== undefined ? show.hold : (now - show.t0) / 1000;
      if (t >= LENGTH) { shows.splice(i, 1); continue; }
      if (!show.burst && t >= BREAK) { show.burst = true; if (show.onBurst) show.onBurst(); }
      drawShow(show, t);
      // the backdrop darkens as the shell climbs and lifts as the willow fades
      veil = Math.max(veil, show.dim * clamp01(t / 0.9) * clamp01((LENGTH - 1.5 - t) / 4));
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
    dim.style.opacity = veil.toFixed(3);
    if (shows.length) return requestAnimationFrame(frame);
    running = false; canvas.style.display = 'none'; dim.style.opacity = '0';
  }

  /* options: x, y (burst point in CSS px; default upper middle), dim (0..1 backdrop darkness, default 0.88),
     onBurst (called when the shell opens), hold (freeze at this many seconds, for inspection) */
  function launch(options) {
    const o = options || {};
    mount();
    if (shows.length >= MAX_SHOWS) shows.shift();
    const show = buildShow(seed++);
    show.x = o.x !== undefined ? o.x : window.innerWidth / 2;
    show.y = o.y !== undefined ? o.y : window.innerHeight * 0.36;
    show.climb = (window.innerHeight - show.y) * DPR / S + 30;   // rocket starts just below the screen
    show.dim = o.dim !== undefined ? o.dim : 0.88;
    show.onBurst = o.onBurst; show.hold = o.hold; show.t0 = performance.now();
    shows.push(show);
    canvas.style.display = 'block';
    if (!running) { running = true; requestAnimationFrame(frame); }
  }

  window.Firework = { launch, BREAK, LENGTH };
})();
