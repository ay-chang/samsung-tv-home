/* Pixel aquarium widget (double width).
 * Everything is drawn once as pixel art into canvases; after that only positions change,
 * in one-pixel steps 8 times a second (see "motion" below for why).
 * Same rules as app.js: ES2015 without newer syntax, for Chromium 76. */
window.HomeAquarium = (function () {
  'use strict';

  var PX = 4;              // one art pixel = 4 screen pixels
  var W = 836, H = 340;    // widget size in screen pixels
  var AW = W / PX, AH = H / PX;
  var SAND_TOP = 70;       // art rows from here down are sand

  var seed = 1;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function between(a, b) { return a + rnd() * (b - a); }

  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(a, b, t) {
    return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
  }
  function lighten(c, amount) { return mix(c, [255, 255, 255], amount); }
  function darken(c, amount) { return mix(c, [0, 0, 0], amount); }

  // Draw a w x h pixel picture with draw(set), then scale it up by PX with hard edges.
  function pixelCanvas(w, h, draw) {
    var small = document.createElement('canvas');
    small.width = w; small.height = h;
    var sctx = small.getContext('2d');
    var img = sctx.createImageData(w, h), d = img.data;
    function set(x, y, c) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= w || y >= h || !c) return;
      var i = (y * w + x) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c.length > 3 ? c[3] : 255;
    }
    draw(set, w, h);
    sctx.putImageData(img, 0, 0);
    var big = document.createElement('canvas');
    big.width = w * PX; big.height = h * PX;
    var ctx = big.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, w * PX, h * PX);
    return big;
  }

  // A plain image of a canvas. Canvases (and 3D transforms) become separate layers that
  // this TV re-combines on every frame, which slowed key presses by ~20 ms; images and
  // 2D transforms are just painted as part of the page.
  function toImg(canvas, cls) {
    var img = new Image();
    img.width = canvas.width; img.height = canvas.height;
    img.src = canvas.toDataURL();
    if (cls) img.className = cls;
    return img;
  }

  // 4x4 ordered dither: true where a pixel should take the next colour band.
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function dither(x, y, t) { return t * 16 > BAYER[(y % 4) * 4 + (x % 4)] + 0.5; }

  /* ---------------- the tank ---------------- */

  var WATER = ['#2a7fb0', '#22699a', '#1b5584', '#15456f', '#10375c', '#0c2b4a'].map(rgb);
  var SAND = rgb('#c9a46a'), SAND_DARK = rgb('#a88651'), SAND_LIGHT = rgb('#e0c48e');

  function sandTop(x) { return SAND_TOP + Math.round(1.6 * Math.sin(x / 9) + Math.sin(x / 3.7 + 1)); }

  function drawTank(set, w, h) {
    // Water: colour bands from light at the top to deep blue, dithered between bands.
    for (var y = 0; y < h; y++) {
      var f = y / (SAND_TOP + 4) * (WATER.length - 1);
      var band = Math.min(WATER.length - 2, Math.floor(f)), t = Math.min(1, f - band);
      for (var x = 0; x < w; x++) set(x, y, dither(x, y, t) ? WATER[band + 1] : WATER[band]);
    }
    // Light rays slanting down from the surface.
    [[30, 9], [92, 6], [150, 11], [186, 5]].forEach(function (ray) {
      for (var y = 0; y < SAND_TOP; y++) {
        var fade = 1 - y / SAND_TOP;
        for (var i = 0; i < ray[1]; i++) {
          var x = Math.round(ray[0] + i - y * 0.45);
          if (dither(x, y, fade * 0.55)) set(x, y, lighten(WATER[Math.min(5, Math.floor(y / 14))], 0.1));
        }
      }
    });
    // Rippling surface line.
    for (var x = 0; x < w; x++) {
      set(x, 0, lighten(WATER[0], 0.35));
      if ((x + 3) % 7 < 3) set(x, 1, lighten(WATER[0], 0.18));
    }
    // Distant rocks, dark against the water.
    var far = rgb('#0d2a45');
    [[18, 22, 13], [62, 14, 8], [170, 26, 15], [205, 12, 9]].forEach(function (r) {
      for (var y = -r[2]; y <= 0; y++) {
        var half = Math.round(r[1] * Math.sqrt(1 - (y * y) / (r[2] * r[2])) / 2 + 0.5);
        for (var x = r[0] - half; x <= r[0] + half; x++) set(x, SAND_TOP + 1 + y, far);
      }
    });
    // Sand with speckles.
    for (x = 0; x < w; x++) {
      var top = sandTop(x);
      for (y = top; y < h; y++) {
        var r = rnd();
        set(x, y, y === top ? SAND_LIGHT : r < 0.12 ? SAND_DARK : r < 0.18 ? SAND_LIGHT : SAND);
      }
    }
    drawRock(set, 40, 7, 4);
    drawRock(set, 48, 4, 3);
    drawRock(set, 118, 6, 4);
    drawChest(set, 140);
    drawCoral(set, 178);
    drawCoral(set, 12, true);
  }

  function drawRock(set, cx, rx, ry) {
    var base = rgb('#5d6879'), hi = rgb('#8792a6'), lo = rgb('#3d4555');
    var by = sandTop(cx) + 1;
    for (var y = -ry; y <= 0; y++) {
      var half = Math.round(rx * Math.sqrt(1 - (y * y) / (ry * ry)));
      for (var x = -half; x <= half; x++) {
        var c = (y < -ry / 2 && x < 0) ? hi : (x > half - 2 || y === 0) ? lo : base;
        set(cx + x, by + y, c);
      }
    }
  }

  // A small open treasure chest; the bubbles rise from it.
  var CHEST_X = 140;
  function drawChest(set, x0) {
    var wood = rgb('#7a4a22'), dark = rgb('#4d2c12'), gold = rgb('#ffcc33'), shine = rgb('#fff1a8');
    var by = sandTop(x0 + 5) + 2;
    for (var y = 0; y < 6; y++) {
      for (var x = 0; x < 12; x++) {
        var c = (y === 0 || x === 0 || x === 11) ? dark : (x === 5 || x === 6) && y < 4 ? gold : wood;
        set(x0 + x, by - 6 + y, c);
      }
    }
    // Lid tipped open, with coins showing.
    for (x = 0; x < 12; x++) {
      set(x0 + x - 1, by - 9 - Math.round(x * 0.15), dark);
      set(x0 + x - 1, by - 8 - Math.round(x * 0.15), wood);
    }
    for (x = 1; x < 11; x++) set(x0 + x, by - 7, x % 3 === 0 ? shine : gold);
  }

  function drawCoral(set, x0, purple) {
    var main = rgb(purple ? '#b86bf0' : '#ff6f91'), tip = lighten(main, 0.35), shade = darken(main, 0.3);
    var by = sandTop(x0) + 1;
    var branches = [[0, 14, 0], [-1, 9, -1], [1, 11, 1], [0, 6, 2], [-2, 6, -2]];
    branches.forEach(function (b, i) {
      var x = x0 + b[0] * 2;
      for (var y = 0; y < b[1]; y++) {
        var bx = x + Math.round(b[2] * y / 4);
        set(bx, by - y, y === b[1] - 1 ? tip : i % 2 ? shade : main);
        set(bx + 1, by - y, y === b[1] - 1 ? tip : main);
      }
    });
  }

  /* ---------------- seaweed: two frames, swapped ---------------- */

  function seaweedStrip(height, color) {
    var c = rgb(color), dark = darken(c, 0.35), light = lighten(c, 0.2);
    var w = 9;
    return pixelCanvas(w * 2, height, function (set) {
      for (var frame = 0; frame < 2; frame++) {
        for (var y = 0; y < height; y++) {
          var up = height - 1 - y; // 0 at the bottom
          var sway = Math.round(Math.sin(up / 5 + frame * 1.6) * Math.min(2.5, up / 7));
          var x = frame * w + 4 + sway;
          set(x, y, c); set(x + 1, y, dark);
          if (up % 6 === 3) { set(x - 1, y, light); set(x - 2, y - 1, light); }
          if (up % 6 === 0 && up > 0) { set(x + 2, y, c); set(x + 3, y - 1, c); }
        }
      }
    });
  }

  /* ---------------- fish: two frames each (tail left and right) ---------------- */

  // Each kind: size in art pixels and colours. Drawn facing right.
  var KINDS = {
    clown:  { w: 15, h: 9,  body: '#ff7a1a', belly: '#ffab5e', fin: '#ff8f3a', line: '#7a2a00', stripes: [0.33, 0.62, 0.86], stripe: '#ffffff' },
    tang:   { w: 17, h: 10, body: '#2f6dff', belly: '#6d98ff', fin: '#1e3fae', line: '#0a1b5c', tail: '#ffd23f', mark: '#0a1b5c' },
    yellow: { w: 13, h: 12, body: '#ffd60a', belly: '#ffe766', fin: '#f5c400', line: '#7d6200' },
    angel:  { w: 13, h: 15, body: '#e7ebf2', belly: '#ffffff', fin: '#cfd6e2', line: '#44495a', stripes: [0.3, 0.55, 0.8], stripe: '#2a2e3a', tall: true },
    puffer: { w: 13, h: 11, body: '#e6c35c', belly: '#fff2c4', fin: '#d3a93a', line: '#6b5114', spots: '#8a6a1c' },
    gold:   { w: 14, h: 9,  body: '#ff9f1c', belly: '#ffc56b', fin: '#ff8400', line: '#7a3d00', longTail: true },
    neon:   { w: 9,  h: 5,  body: '#9ad9ff', belly: '#e9f6ff', fin: '#9ad9ff', line: '#1c3a5c', neon: '#39e6ff', red: '#ff3b5c' }
  };

  function fishStrip(k) {
    var w = k.w, h = k.h;
    var body = rgb(k.body), belly = rgb(k.belly), fin = rgb(k.fin), line = rgb(k.line);
    var tailC = k.tail ? rgb(k.tail) : fin;
    var tl = Math.max(3, Math.round(w * (k.longTail ? 0.34 : 0.26)));     // tail length
    var cx = tl + (w - tl) / 2, cy = (h - 1) / 2;
    var rx = (w - tl) / 2, ry = k.tall ? h * 0.3 : h / 2 - 0.5;
    return pixelCanvas(w * 2, h, function (set) {
      for (var frame = 0; frame < 2; frame++) {
        var ox = frame * w, grid = [];
        function put(x, y, c) { if (x >= 0 && x < w && y >= 0 && y < h) grid[y * w + x] = c; }
        // Body.
        for (var y = 0; y < h; y++) {
          for (var x = tl - 1; x < w; x++) {
            var dx = (x - cx) / rx, dy = (y - cy) / ry;
            if (dx * dx + dy * dy <= 1.05) put(x, y, y > cy + ry * 0.3 ? belly : body);
          }
        }
        // Tall fins for the angelfish, a small top fin for the rest.
        if (k.tall) {
          for (var i = 0; i < Math.round(h * 0.22); i++) {
            for (x = Math.round(cx - 2 + i * 0.6); x < cx + 1; x++) { put(x, Math.round(cy - ry) - 1 - i, fin); put(x, Math.round(cy + ry) + 1 + i, fin); }
          }
        } else {
          for (i = 0; i < 2; i++) for (x = Math.round(cx - 2) + i; x < cx + 2; x++) put(x, Math.round(cy - ry) - i, fin);
        }
        // Tail, flicked up on one frame and down on the other.
        var flick = frame ? 1 : -1;
        for (x = 0; x < tl; x++) {
          var half = Math.round((tl - x) * (h / 2.2) / tl * 0.9) + 1;
          var mid = Math.round(cy + flick * (tl - x) / tl);
          for (y = mid - half; y <= mid + half; y++) put(x, y, tailC);
        }
        // Stripes, spots and markings.
        if (k.stripes) {
          k.stripes.forEach(function (sx) {
            var px = Math.round(tl + (w - tl) * sx);
            for (var yy = 0; yy < h; yy++) if (grid[yy * w + px]) { put(px, yy, rgb(k.stripe)); }
          });
        }
        if (k.spots) {
          [[0.45, 0.3], [0.62, 0.55], [0.75, 0.3], [0.5, 0.62]].forEach(function (p) {
            put(Math.round(tl + (w - tl) * p[0]), Math.round(h * p[1]), rgb(k.spots));
          });
        }
        if (k.mark) {
          for (x = Math.round(tl + 1); x < w - 3; x++) put(x, Math.round(cy - 1 + Math.sin(x / 2)), rgb(k.mark));
        }
        if (k.neon) {
          for (x = tl; x < w - 1; x++) { put(x, Math.round(cy) - 1, rgb(k.neon)); if (x < w * 0.7) put(x, Math.round(cy) + 1, rgb(k.red)); }
        }
        // Outline: any empty pixel touching the fish.
        var out = [];
        for (y = 0; y < h; y++) {
          for (x = 0; x < w; x++) {
            if (grid[y * w + x]) continue;
            if (grid[y * w + x - 1] && x > 0 || grid[y * w + x + 1] && x < w - 1 || grid[(y - 1) * w + x] || grid[(y + 1) * w + x]) out.push([x, y]);
          }
        }
        for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (grid[y * w + x]) set(ox + x, y, grid[y * w + x]);
        out.forEach(function (p) { set(ox + p[0], p[1], line); });
        // Eye.
        var ex = Math.round(cx + rx * 0.55), ey = Math.round(cy - ry * 0.25);
        set(ox + ex, ey, [20, 20, 28]);
        if (w > 10) set(ox + ex, ey - 1, [255, 255, 255]);
      }
    });
  }

  /* ---------------- motion ----------------
   * Smooth CSS motion costs this TV work on every frame (measured: 10 fish took it from
   * 60 to ~30 fps). Instead everything moves together in one-pixel steps, 8 times a
   * second, like an old game. That is cheap enough to keep going while the remote is in
   * use (measured: 5-10 ms per key press). It stops only while the tank is off screen. */

  var TICK_MS = 125;
  var tank = null;          // what's swimming: { box, fish: [], bubbles: [], n }
  var timer = null;
  var onScreen = function () { return true; };

  var TANK = [
    // kind, count, speed (px/s), depth range (px from top)
    ['clown', 1, 44, [30, 250]],
    ['tang', 1, 56, [20, 220]],
    ['yellow', 1, 36, [40, 250]],
    ['angel', 1, 26, [20, 200]],
    ['puffer', 1, 20, [80, 262]],
    ['gold', 1, 40, [30, 240]],
    ['neon', 4, 64, [40, 210]]
  ];

  function snap(v) { return Math.round(v / PX) * PX; }

  // Pick somewhere new to swim to, on the other side of the tank, at a new depth.
  function newTarget(f) {
    var goRight = f.x < W / 2;
    f.tx = goRight ? between(W * 0.55, W - f.w - 8) : between(8, W * 0.35);
    f.ty = between(f.depth[0], f.depth[1] - f.h);
    f.rest = rnd() < 0.3 ? Math.round(between(4, 16)) : 0; // sometimes pause before setting off
  }

  function moveFish(f, dt) {
    if (f.rest > 0) { f.rest--; return; }
    var dx = f.tx - f.x, dy = f.ty - f.y, d = Math.sqrt(dx * dx + dy * dy);
    var step = f.speed * dt;
    if (d <= step) { f.x = f.tx; f.y = f.ty; newTarget(f); return; }
    f.x += dx / d * step;
    f.y += dy / d * step;
    if (Math.abs(dx) > 2) f.face = dx > 0 ? 1 : -1;
  }

  function draw(f, t) {
    var x = snap(f.x + (f.dx || 0)), y = snap(f.y + (f.dy || 0) + Math.sin(t / 900 + f.phase) * 4);
    var tr = 'translate(' + x + 'px,' + y + 'px) scaleX(' + f.face + ')';
    if (tr !== f.tr) { f.el.style.transform = tr; f.tr = tr; }
    var frame = f.rest > 0 ? 0 : Math.floor(t / f.wagMs) % 2;
    if (frame !== f.frame) { f.strip.style.transform = frame ? 'translateX(-50%)' : 'none'; f.frame = frame; }
  }

  function moveBubble(b, dt, t) {
    b.y -= b.speed * dt;
    if (b.y < 6) { b.y = b.y0; b.wait = Math.round(between(0, 24)); }
    if (b.wait > 0) { b.wait--; if (b.shown) { b.el.style.opacity = '0'; b.shown = false; } return; }
    var x = snap(b.x + Math.sin(t / 500 + b.phase) * 6), y = snap(b.y);
    var tr = 'translate(' + x + 'px,' + y + 'px)';
    if (tr !== b.tr) { b.el.style.transform = tr; b.tr = tr; }
    if (!b.shown) { b.el.style.opacity = '0.85'; b.shown = true; }
  }

  function tick() {
    if (!tank || !document.body.contains(tank.box)) { stop(); return; }
    var now = Date.now();
    // Scrolled away (after a moment, so the fish still swim while the page slides) or
    // hidden: hold still, and don't jump ahead afterwards.
    if (onScreen()) tank.seen = now;
    if (document.hidden || now - tank.seen > 600) { tank.last = now; return; }
    var dt = Math.min(0.5, (now - (tank.last || now)) / 1000) || TICK_MS / 1000;
    tank.last = now;
    var t = now;
    // The neon school follows its leader.
    tank.fish.forEach(function (f) {
      if (f.leader) { f.x = f.leader.x; f.y = f.leader.y; f.face = f.leader.face; f.rest = f.leader.rest; }
      else moveFish(f, dt);
      draw(f, t);
    });
    tank.bubbles.forEach(function (b) { moveBubble(b, dt, t); });
    tank.weeds.forEach(function (w) {
      var frame = Math.floor(t / w.ms) % 2;
      if (frame !== w.frame) { w.strip.style.transform = frame ? 'translateX(-50%)' : 'none'; w.frame = frame; }
    });
  }

  function stop() { clearInterval(timer); timer = null; }

  /* ---------------- building the widget ---------------- */

  function el(tag, cls, style) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (style) e.setAttribute('style', style);
    return e;
  }

  // opts.onScreen(): false while the page is scrolled down past the widgets.
  function build(box, opts) {
    var F = window.HOME_FLAGS || {}; // test builds only: switch parts off to measure their cost
    if (opts && opts.onScreen) onScreen = opts.onScreen;
    seed = 20261223;
    box.innerHTML = '';
    var root = el('div', 'aq');
    root.appendChild(toImg(pixelCanvas(AW, AH, drawTank), 'aq-bg'));
    tank = { box: box, fish: [], bubbles: [], weeds: [], last: 0, seen: Date.now() };

    // Seaweed, swaying between two frames.
    [[22, 30, '#2fbf71', 1.4], [30, 22, '#239a5a', 1.7], [100, 34, '#2fbf71', 1.5], [108, 24, '#3fd486', 1.9],
      [160, 28, '#239a5a', 1.6], [196, 32, '#2fbf71', 1.3]].forEach(function (s) {
      if (F.aqNoWeed) return;
      var strip = toImg(seaweedStrip(s[1], s[2]), 'aq-frames');
      var fw = strip.width / 2, x = s[0] * PX - fw / 2, y = (sandTop(s[0]) + 2) * PX - strip.height;
      var clip = el('div', 'aq-clip', 'left:' + Math.round(x) + 'px;top:' + y + 'px;width:' + fw + 'px;height:' + strip.height + 'px');
      clip.appendChild(strip);
      root.appendChild(clip);
      tank.weeds.push({ strip: strip, ms: s[3] * 500, frame: 0 });
    });

    // Fish.
    var leader = null;
    TANK.forEach(function (t) {
      var k = KINDS[t[0]];
      for (var i = 0; i < t[1]; i++) {
        if (F.aqNoFish) return;
        var strip = toImg(fishStrip(k), 'aq-frames');
        var fw = strip.width / 2, fh = strip.height;
        var swim = el('div', 'aq-fish', 'width:' + fw + 'px;height:' + fh + 'px');
        var clip = el('div', 'aq-clip', 'position:relative;width:' + fw + 'px;height:' + fh + 'px');
        clip.appendChild(strip);
        swim.appendChild(clip);
        root.appendChild(swim);
        var f = { el: swim, strip: strip, w: fw, h: fh, speed: t[2] * between(0.85, 1.15), depth: t[3],
          x: between(10, W - fw - 10), y: between(t[3][0], t[3][1] - fh), face: rnd() < 0.5 ? 1 : -1,
          phase: rnd() * 6, wagMs: t[0] === 'neon' ? 250 : 375, rest: 0 };
        if (t[0] === 'neon') {
          // The neon tetras swim as a school, each a little behind and below the first.
          if (!leader) { leader = f; f.depth = [t[3][0], t[3][1] - 30]; }
          else { f.leader = leader; f.dx = -(i % 2) * 24 - i * 6; f.dy = i * 9; }
        }
        if (!f.leader) newTarget(f);
        tank.fish.push(f);
      }
    });

    // Bubbles from the chest and from the plants.
    var bubble = pixelCanvas(3, 3, function (set) {
      var ring = [190, 230, 255], glint = [255, 255, 255];
      set(1, 0, ring); set(0, 1, ring); set(2, 1, ring); set(1, 2, ring); set(0, 0, glint);
    });
    [[CHEST_X + 6, 4], [24, 2], [196, 2]].forEach(function (src) {
      if (F.aqNoBubbles) return;
      for (var i = 0; i < src[1]; i++) {
        var c = toImg(bubble, 'aq-bubble');
        var size = rnd() < 0.5 ? 8 : 12;
        c.style.width = size + 'px'; c.style.height = size + 'px';
        root.appendChild(c);
        var y0 = (sandTop(src[0]) - 4) * PX;
        tank.bubbles.push({ el: c, x: src[0] * PX + between(-6, 6), y: between(20, y0), y0: y0,
          speed: between(40, 70), phase: rnd() * 6, wait: 0, shown: false });
      }
    });

    root.appendChild(el('div', 'aq-night'));
    var name = el('div', 'w-label aq-label');
    name.textContent = 'Aquarium';
    root.appendChild(name);
    box.appendChild(root);

    tank.fish.forEach(function (f) { draw(f, Date.now()); });
    if (!timer) timer = setInterval(tick, TICK_MS);
    update(box);
  }

  // Lights down at night (10 PM to 6 AM).
  function update(box) {
    var h = new Date().getHours();
    box.classList.toggle('night', h >= 22 || h < 6);
  }

  return { build: build, update: update };
})();
