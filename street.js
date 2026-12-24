/* City street widget (double width): a pixel-art block of prewar apartment houses and
 * brownstones. The light follows the real sun at your weather location: its height is
 * worked out from the clock and coordinates, so dawn, dusk and night come when they do
 * outside. Residents switch their lights on in the evening and off at bedtime, trees
 * follow the seasons, and the moon has its real phase. Nothing is fetched.
 *
 * The street is one picture, redrawn every few minutes as the light changes and only
 * during a pause in key presses. Cars and people are small images moved in one-pixel
 * steps by one timer (AGENTS.md, "Animation", says why).
 * To draw your own block instead, define window.HOME_BLOCK in block.js (not in git); see
 * "Your own block" in AGENTS.md.
 * Same rules as app.js: ES2015 without newer syntax, for Chromium 76. */
window.HomeStreet = (function () {
  'use strict';

  var P = window.HomePixels, PX = P.PX;
  var rgb = P.rgb, mix = P.mix, lighten = P.lighten, darken = P.darken;
  var pixelCanvas = P.pixelCanvas, toImg = P.toImg, el = P.el;

  var AW = 209, AH = 85;        // scene size in art pixels
  var WALK = 66, ROAD = 73;     // first rows of the sidewalk and the road
  var DOOR_X = 98;              // middle of the doorman building's entrance
  var TICK_MS = 125;

  // What differs from block to block. block.js can replace any of it.
  var BLOCK = {
    draw: null,                 // function (tools): the buildings and everything on the sidewalk
    oneWay: false,              // true: one lane, traffic to the right
    doorman: true,
    mailbox: 28,                // its column
    arrow: false,               // a one-way arrow under the street sign
    parked: [],                 // [[vehicle index, x, bottom row]]
    stopX: 340, stopDir: -1,    // where cabs sometimes pull up (screen pixels), and in which direction
    sun: [60, 148],             // columns where the sun rises and sets
    clouds: [[52, 11, 12], [142, 15, 10]],
    pools: [[60, 11], [152, 11], [DOOR_X, 10], [130, 9]], // light on the sidewalk: [column, half width]
    skyline: [[32, 9, 27], [42, 6, 23], [49, 10, 29], [60, 7, 20], [68, 9, 26], [120, 8, 25], [129, 6, 19], [136, 9, 28], [146, 7, 22], [154, 10, 27]]
  };
  Object.keys(window.HOME_BLOCK || {}).forEach(function (k) { BLOCK[k] = window.HOME_BLOCK[k]; });

  // A steady pseudo-random number for a spot, so every redraw looks the same.
  function hash(x, y, k) {
    var n = Math.sin(x * 127.1 + y * 311.7 + (k || 0) * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function between(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* ---------------- sun and moon ---------------- */

  var RAD = Math.PI / 180;

  // Height of the sun in degrees, and its hour angle (negative before noon).
  function sunAt(ms, place) {
    var d = ms / 86400000 - 10957.5; // days since noon on 1 January 2000 (UTC)
    var g = (357.529 + 0.98560028 * d) * RAD;
    var L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    var tilt = 23.439 * RAD, lat = place.lat * RAD;
    var ra = Math.atan2(Math.cos(tilt) * Math.sin(L), Math.cos(L)) / RAD;
    var dec = Math.asin(Math.sin(tilt) * Math.sin(L));
    var H = (18.697374558 + 24.06570982441908 * d) * 15 + place.lon - ra;
    H = ((H + 180) % 360 + 360) % 360 - 180;
    var alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H * RAD)) / RAD;
    var half = Math.acos(clamp(-Math.tan(lat) * Math.tan(dec), -1, 1)) / RAD; // hour angle at sunset
    return { alt: alt, H: H, half: half };
  }

  // 0 = new moon, 0.5 = full.
  function moonPhase(ms) { return (((ms - 947182440000) / 86400000 / 29.530588853) % 1 + 1) % 1; }

  /* ---------------- light ----------------
   * Sky colours (top to horizon) and the tint on the buildings, by height of the sun.
   * am/pm: sunrise is pink and gold, sunset orange and violet. */

  var LIGHT = [
    { alt: -18, sky: ['#070a1c', '#0b1030', '#121a42', '#1d2657'], tint: [0.34, 0.37, 0.60] },
    { alt: -10, sky: ['#0c1233', '#17204f', '#27336c', '#434a85'], tint: [0.40, 0.42, 0.66] },
    { alt: -5, am: ['#1c2a5e', '#3c4484', '#7a6299', '#d08a8c'], pm: ['#1e2558', '#473f82', '#935a92', '#e07f6a'], tint: [0.54, 0.52, 0.74] },
    { alt: -0.5, am: ['#4a6aa8', '#8f93c2', '#e5a8b0', '#ffcf9e'], pm: ['#37488f', '#8a5f9e', '#e8786b', '#ffb15a'], tint: [0.82, 0.70, 0.74] },
    { alt: 5, am: ['#5f9bd6', '#93bde3', '#cfd6df', '#ffe6bd'], pm: ['#4f86c6', '#8fb0d6', '#f0c49a', '#ffce7a'], tint: [1.03, 0.90, 0.76] },
    { alt: 14, sky: ['#4a94dc', '#74b0e8', '#a3cdf0', '#cfe6f5'], tint: [1, 0.98, 0.94] },
    { alt: 40, sky: ['#3a86d6', '#63a5e6', '#93c5f0', '#c3e0f5'], tint: [1.03, 1.03, 1.01] }
  ];

  function lightAt(ms, place) {
    var sun = sunAt(ms, place), am = sun.H < 0, i = 0;
    while (i < LIGHT.length - 2 && sun.alt > LIGHT[i + 1].alt) i++;
    var a = LIGHT[i], b = LIGHT[i + 1], t = clamp((sun.alt - a.alt) / (b.alt - a.alt), 0, 1);
    function colors(k) { return (k.sky || (am ? k.am : k.pm)).map(rgb); }
    var ca = colors(a), cb = colors(b), d = new Date(ms);
    return {
      ms: ms, sun: sun, am: am, alt: sun.alt, dark: sun.alt < 3, lamps: sun.alt < -1,
      hour: d.getHours() + d.getMinutes() / 60, month: d.getMonth(),
      sky: ca.map(function (c, n) { return mix(c, cb[n], t); }),
      tint: a.tint.map(function (v, n) { return v + (b.tint[n] - v) * t; })
    };
  }

  function shade(c, L) {
    var t = L.tint;
    return [Math.min(255, Math.round(c[0] * t[0])), Math.min(255, Math.round(c[1] * t[1])), Math.min(255, Math.round(c[2] * t[2])), c.length > 3 ? c[3] : 255];
  }

  /* ---------------- who's home ----------------
   * Each window has its own evening, bedtime and wake-up time. */

  function windowLit(id, L) {
    if (!L.dark || hash(id, 4) < 0.3) return false;
    var late = L.hour < 12 ? L.hour + 24 : L.hour;
    var home = 16.3 + 3 * hash(id, 1), bed = hash(id, 3) > 0.94 ? 28 : 21.8 + 3.4 * hash(id, 2);
    if (late >= home && late < bed) return true;
    return L.hour >= 5.6 + 2.4 * hash(id, 5) && L.hour < 11;
  }

  var WINDOWS = 170; // ids given out while drawing; used to notice when a light changes
  function signature(L) {
    var s = Math.round(clamp(L.alt, -18, 15)) + (L.am ? 'a' : 'p') + L.month + '|';
    if (L.alt > 0) s += Math.round(sunSpot(L)[0] / 2);
    for (var i = 0; i < WINDOWS; i++) s += windowLit(i, L) ? '1' : '0';
    return s;
  }

  /* ---------------- lettering ---------------- */

  // 3x5 letters, one digit per row (4 = left dot, 2 = middle, 1 = right).
  var FONT = { A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755',
    I: '72227', J: '11152', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644', Q: '25563',
    R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247',
    0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71122', 8: '75757', 9: '75717' };

  function write(set, x, y, text, c) {
    text.split('').forEach(function (ch, i) {
      var f = FONT[ch];
      if (!f) return;
      for (var r = 0; r < 5; r++) for (var b = 0; b < 3; b++) if (+f[r] & (4 >> b)) set(x + i * 4 + b, y + r, c);
    });
  }

  /* ---------------- the picture ---------------- */

  function sunSpot(L) {
    var mid = (BLOCK.sun[0] + BLOCK.sun[1]) / 2, reach = (BLOCK.sun[1] - BLOCK.sun[0]) / 2;
    return [mid + clamp(L.sun.H / L.sun.half, -1.2, 1.2) * reach, Math.max(6, 40 - L.alt * 1.3)];
  }

  function drawScene(set, L, sign, blend) {
    function put(x, y, hex) { set(x, y, shade(typeof hex === 'string' ? rgb(hex) : hex, L)); }
    function rect(x, y, w, h, hex) {
      var c = shade(typeof hex === 'string' ? rgb(hex) : hex, L);
      for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) set(x + i, y + j, c);
    }
    function glowRect(x, y, w, h, hex) { // light sources aren't dimmed at night
      var c = rgb(hex);
      for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) set(x + i, y + j, c);
    }

    drawSky(set, L, blend);

    var winId = 0;

    // One sash window, 3 wide and 4 tall, with a lintel and a sill.
    function sash(x, y, trim) {
      var id = winId++, on = windowLit(id, L), kind = hash(id, 7);
      rect(x, y - 1, 3, 1, trim);
      rect(x - (kind > 0.5 ? 1 : 0), y + 4, 3 + (kind > 0.5 ? 2 : 0), 1, lighten(rgb(trim), 0.12));
      if (on) {
        var warm = ['#ffd98a', '#ffc766', '#ffe6b0', '#f7b45a'][Math.floor(hash(id, 8) * 4)];
        glowRect(x, y, 3, 4, warm);
        if (kind < 0.25) glowRect(x, y, 3, 2, '#d99a4e');                 // shade half down
      } else {
        var glass = mix(rgb('#27374d'), L.sky[2], L.dark ? 0.12 : 0.34);
        var c = L.dark ? shade(glass, L) : glass;
        for (var j = 0; j < 4; j++) for (var i = 0; i < 3; i++) set(x + i, y + j, j === 2 ? darken(c, 0.35) : i === 0 && j < 2 && !L.dark ? lighten(c, 0.25) : c);
      }
      if (hash(id, 9) > 0.96) { rect(x, y + 3, 3, 2, '#a9adb0'); rect(x, y + 4, 3, 1, '#75797d'); } // air conditioner
    }

    // Brick or stone between x0 and x1, from row y to the sidewalk.
    function wall(x0, x1, y, hex, brick) {
      var raw = rgb(hex), base = shade(raw, L), line = shade(darken(raw, 0.07), L), edge = shade(darken(raw, 0.28), L);
      for (var yy = y; yy < WALK; yy++) {
        for (var x = x0; x <= x1; x++) {
          var c = base;
          if (brick) {
            if (yy % 2 === 0 && (x + (yy % 4 ? 2 : 0)) % 4 === 0) c = line;
          } else if (yy % 4 === 0) c = line;
          set(x, yy, x === x1 ? edge : c);
        }
      }
    }
    function cornice(x0, x1, y, hex) {
      rect(x0 - 1, y, x1 - x0 + 3, 1, lighten(rgb(hex), 0.18));
      rect(x0 - 1, y + 1, x1 - x0 + 3, 1, hex);
      for (var x = x0; x <= x1; x++) put(x, y + 2, x % 2 ? darken(rgb(hex), 0.15) : darken(rgb(hex), 0.5));
    }
    function waterTower(x, roof) {
      rect(x + 1, roof - 3, 1, 3, '#3b3531'); rect(x + 7, roof - 3, 1, 3, '#3b3531'); rect(x + 4, roof - 3, 1, 3, '#3b3531');
      rect(x, roof - 4, 9, 1, '#3b3531');
      for (var i = 0; i < 9; i++) rect(x + i, roof - 10, 1, 6, i % 2 ? '#7d5b3e' : i > 6 ? '#523a27' : '#8c6848');
      rect(x, roof - 6, 9, 1, '#4d382a'); rect(x, roof - 9, 9, 1, '#4d382a');
      rect(x, roof - 11, 9, 1, '#4a4340'); rect(x + 1, roof - 12, 7, 1, '#5a524e'); rect(x + 3, roof - 13, 3, 1, '#6a615c');
    }

    // A tall prewar apartment house: stone base, brick shaft, belt courses and a cornice.
    function prewar(x0, x1, top, hex, trim, cols) {
      wall(x0, x1, top, hex, true);
      cornice(x0, x1, top, trim);
      var step = (x1 - x0 - 3) / cols;
      for (var y = top + 6, floor = 0; y + 5 < 54; y += 7, floor++) {
        for (var c = 0; c < cols; c++) sash(Math.round(x0 + 2 + step * (c + 0.5) - 1), y, trim);
        if (floor === 0) rect(x0, y + 5, x1 - x0 + 1, 1, trim);
      }
      // Rusticated stone base.
      rect(x0, 54, x1 - x0 + 1, WALK - 54, trim);
      rect(x0, 54, x1 - x0 + 1, 1, lighten(rgb(trim), 0.2));
      for (var yy = 57; yy < WALK; yy += 3) rect(x0, yy, x1 - x0 + 1, 1, darken(rgb(trim), 0.1));
    }

    // A narrow row house with a stoop up to the parlour floor.
    function townhouse(x0, x1, top, hex, trim, door, stoopLeft) {
      wall(x0, x1, top, hex, false);
      cornice(x0, x1, top, trim);
      var w = x1 - x0 + 1, gap = (w - 9) / 4;
      for (var y = top + 5; y + 5 < 53; y += 7) for (var c = 0; c < 3; c++) sash(Math.round(x0 + gap + c * (3 + gap)), y, trim);
      var dx = stoopLeft ? x0 + 3 : x1 - 7;
      sash(stoopLeft ? x1 - 6 : x0 + 3, 55, trim);
      sash(stoopLeft ? x1 - 11 : x0 + 8, 55, trim);
      rect(dx - 1, 51, 7, 1, lighten(rgb(trim), 0.2));
      rect(dx - 1, 52, 7, 9, trim);
      rect(dx, 53, 5, 8, door);
      if (L.lamps) glowRect(dx + 1, 53, 3, 1, '#ffdf9a'); else rect(dx + 1, 53, 3, 1, '#8fa6b8');
      put(dx + 3, 57, '#e0b84a');
      if (L.month === 11) { put(dx + 1, 55, '#2f8f4e'); put(dx + 2, 54, '#2f8f4e'); put(dx + 3, 55, '#2f8f4e'); put(dx + 2, 56, '#d8343c'); }
      for (var s = 0; s < 5; s++) rect(dx - 1 - (s >> 1), 61 + s, 7 + (s >> 1) * 2, 1, s % 2 ? darken(rgb(trim), 0.25) : lighten(rgb(trim), 0.1));
      rect(dx - 3, 59, 1, 7, '#24221f'); rect(dx + 7, 59, 1, 7, '#24221f');
    }

    // A window of any size: panes = columns of dividers, arch = rounded top.
    function pane(x, y, w, h, o) {
      o = o || {};
      var id = winId++, on = windowLit(id, L), frame = o.frame || '#3a3d40';
      rect(x - 1, y - 1, w + 2, h + 2, frame);
      if (o.arch) { put(x - 1, y - 1, o.arch); put(x + w, y - 1, o.arch); }
      var warm = ['#ffd98a', '#ffc766', '#ffe6b0', '#f7b45a'][Math.floor(hash(id, 8) * 4)];
      var glass = mix(rgb('#2c3b48'), L.sky[2], L.dark ? 0.12 : 0.38), c = on ? rgb(warm) : L.dark ? shade(glass, L) : glass;
      for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) set(x + i, y + j, !on && !L.dark && i + j < h / 2 ? lighten(c, 0.2) : c);
      if (on && hash(id, 7) < 0.3) glowRect(x, y, w, Math.floor(h / 2), '#d99a4e');
      var bar = on ? '#a8743a' : frame;
      (on ? glowRect : rect)(x, y + Math.floor(h / 2), w, 1, bar);
      (o.panes || []).forEach(function (p) { (on ? glowRect : rect)(x + p, y, 1, h, bar); });
      if (o.arch) { put(x, y, frame); put(x + w - 1, y, frame); }
      if (o.sill) rect(x - 1, y + h + 1, w + 2, 1, o.sill);
      if (on && L.lamps) halo(blend, x + (w >> 1), y + (h >> 1), w / 2 + 4, h / 2 + 4, [255, 190, 100], 0.16);
      return on;
    }
    function acUnit(x, y, w) { rect(x, y, w || 4, 2, '#c3c5c2'); rect(x, y + 1, w || 4, 1, '#8b8e8d'); }
    // Iron fire escape: a platform at each row in ys (top to bottom), joined by stairs.
    function fireEscape(x0, x1, ys, leanRight) {
      var iron = '#23272b';
      ys.forEach(function (y, n) {
        rect(x0, y, x1 - x0 + 1, 1, iron);
        rect(x0, y - 3, x1 - x0 + 1, 1, iron);
        for (var x = x0; x <= x1; x += 4) rect(x, y - 2, 1, 2, iron);
        rect(x1, y - 2, 1, 2, iron);
        if (!n) return;
        var run = y - ys[n - 1];
        for (var i = 1; i < run; i++) rect(leanRight ? x0 + 4 + i : x1 - 5 - i, y - i, 2, 1, iron);
      });
      var last = ys[ys.length - 1];
      for (var j = 2; j < 9; j++) { put(x1 - 3, last + j, iron); put(x1 - 1, last + j, iron); if (j % 2) put(x1 - 2, last + j, iron); }
    }
    function fence(x0, x1, y) {
      rect(x0, y, x1 - x0 + 1, 1, '#24221f');
      for (var x = x0; x <= x1; x += 2) rect(x, y + 1, 1, WALK - y - 1, '#24221f');
      rect(x0, WALK - 1, x1 - x0 + 1, 1, '#24221f');
    }
    function stoop(x0, x1, y, hex) { // steps widening down to the sidewalk
      for (var s = 0; y + s < WALK + 1; s++) rect(x0 - (s >> 1), y + s, x1 - x0 + 1 + (s >> 1) * 2, 1, s % 2 ? darken(rgb(hex), 0.28) : lighten(rgb(hex), 0.1));
    }
    // A street tree with real limbs. limbs: [x0, y0, x1, y1, thickness]; leaves: [x, y, half width, half height].
    function bigTree(limbs, leaves) {
      var bulbs = [], m = L.month, bark = shade(rgb('#54463a'), L), pale = shade(rgb('#6f5f4e'), L);
      limbs.forEach(function (b) {
        var n = Math.max(Math.abs(b[2] - b[0]), Math.abs(b[3] - b[1]));
        for (var i = 0; i <= n; i++) {
          var x = Math.round(b[0] + (b[2] - b[0]) * i / n), y = Math.round(b[1] + (b[3] - b[1]) * i / n);
          for (var w = 0; w < b[4]; w++) set(x + w, y, w === 0 && b[4] > 1 ? pale : bark);
          if (m === 11 && L.dark && i % 4 === 2) bulbs.push([x, y]);
        }
      });
      bulbs.forEach(function (p) { halo(blend, p[0], p[1], 3, 3, [255, 206, 124], 0.3); });
      bulbs.forEach(function (p) { set(p[0], p[1], [255, 238, 190]); });
      if (m === 11 || m <= 2) return;
      var leaf = (m === 3 ? ['#9cc661', '#c3e088', '#79a549', '#5d873b'] : m === 9 ? ['#c9a93a', '#e6c95c', '#a0862f', '#776a2a'] : m === 10 ? ['#dda52e', '#f6cd5a', '#b57f22', '#8a5f1c'] : ['#5f9d45', '#8fc25c', '#447c38', '#2f5f31'])
        .map(function (c) { return shade(rgb(c), L); });
      leaves.forEach(function (c) {
        for (var j = -c[3]; j <= c[3]; j++) for (var i = -c[2]; i <= c[2]; i++) {
          var x = c[0] + i, y = c[1] + j, d = (i * i) / (c[2] * c[2]) + (j * j) / (c[3] * c[3]);
          if (d + hash(x >> 1, y >> 1, 6) * 0.4 > 1.12) continue; // clumpy edges
          // Lit from the upper left, in clumps.
          var v = i / c[2] * 0.45 + j / c[3] + (hash(x >> 1, y, 2) - 0.5) * 0.7;
          set(x, y, leaf[v < -0.6 ? 1 : v < 0.2 ? 0 : v < 0.75 ? 2 : 3]);
        }
      });
    }

    var tools = { L: L, WALK: WALK, ROAD: ROAD, AW: AW, rgb: rgb, lighten: lighten, darken: darken, put: put, rect: rect, glowRect: glowRect,
      wall: wall, cornice: cornice, waterTower: waterTower, sash: sash, pane: pane, acUnit: acUnit, fireEscape: fireEscape, fence: fence, halo: function (x, y, rx, ry, c, t) { halo(blend, x, y, rx, ry, c, t); }, blend: blend,
      stoop: stoop, bigTree: bigTree, drawStreet: drawStreet, lampPost: lampPost, drawSign: drawSign };
    if (BLOCK.draw) { BLOCK.draw(tools); return; }

    // The built-in block, left to right.
    waterTower(9, 18);
    prewar(0, 33, 18, '#9c4a38', '#cdbb9b', 5);
    rect(13, 57, 7, 9, '#3d2a20'); rect(14, 58, 5, 8, L.lamps ? '#6b4a2c' : '#54382a');
    if (L.lamps) { glowRect(14, 58, 2, 5, '#ffd27a'); glowRect(17, 58, 2, 5, '#ffd27a'); } else { rect(14, 58, 2, 5, '#6d8596'); rect(17, 58, 2, 5, '#6d8596'); }
    rect(11, 55, 11, 2, '#7c2433'); for (var a = 11; a < 22; a += 2) put(a, 57, '#7c2433');
    townhouse(34, 54, 33, '#7a4a3a', '#95604a', '#2c2320', true);
    townhouse(55, 75, 31, '#cfc3aa', '#e2d8c2', '#234a3a', false);

    // The doorman building, with a penthouse set back on the roof.
    rect(84, 6, 24, 6, '#b7a88b'); rect(83, 5, 26, 1, '#d6c9ad');
    [87, 93, 99, 104].forEach(function (x) { sash(x, 8, '#d6c9ad'); });
    rect(112, 5, 4, 7, '#8d5a45'); rect(111, 4, 6, 1, '#b98a6a');
    prewar(76, 121, 12, '#b59a76', '#ddd0b4', 7);
    drawEntrance();

    // Walk-up over a flower shop.
    wall(122, 142, 36, '#a85b3f', true);
    cornice(122, 142, 36, '#5f7a6b');
    [[41, 0], [48, 1]].forEach(function (r) { for (var c = 0; c < 3; c++) sash(125 + c * 6, r[0], '#d9c3a0'); });
    drawShop();

    townhouse(143, 162, 32, '#8d5140', '#c9b79a', '#7b1f2b', true);
    waterTower(188, 21);
    prewar(163, 208, 21, '#7f4437', '#c2ad8c', 6);
    [168, 180, 194].forEach(function (x) { sash(x, 58, '#c2ad8c'); });

    drawStreet();
    drawTree(43); drawTree(72); drawTree(128); drawTree(164);
    lampPost(55); lampPost(147);
    drawSign();

    function drawEntrance() {
      var x = DOOR_X;
      rect(x - 6, 55, 13, 11, '#efe5cd'); rect(x - 4, 57, 9, 9, '#4a3420');
      if (L.dark) { glowRect(x - 3, 58, 3, 7, '#ffdc8f'); glowRect(x + 1, 58, 3, 7, '#ffdc8f'); }
      else { rect(x - 3, 58, 3, 7, '#7e97a8'); rect(x + 1, 58, 3, 7, '#7e97a8'); }
      put(x - 1, 62, '#e8c35a'); put(x + 1, 62, '#e8c35a');
      // Lanterns, bushes in planters, and the long green awning on brass poles.
      [x - 8, x + 8].forEach(function (lx) {
        rect(lx, 56, 1, 3, '#2a2622'); if (L.lamps) glowRect(lx, 57, 1, 1, '#fff0b8');
        rect(lx - 1, 62, 3, 2, '#2f7a45'); put(lx, 61, '#3c9656'); rect(lx - 1, 64, 3, 2, '#7d6a55');
        if (L.month === 11) { put(lx - 1, 62, '#ff5a4f'); put(lx + 1, 63, '#ffd75e'); }
      });
      rect(x - 7, 52, 15, 1, '#2c7a55'); rect(x - 8, 53, 17, 2, '#1f6044');
      for (var i = x - 8; i <= x + 8; i++) if (i % 2) put(i, 55, '#1f6044');
      rect(x - 5, 53, 11, 1, '#e9dfc0');
      rect(x - 8, 56, 1, 14, '#c9a24a'); rect(x + 8, 56, 1, 14, '#c9a24a');
    }

    function drawShop() {
      rect(122, 55, 21, 11, '#2d3a36');
      if (L.lamps && L.hour > 6 && L.hour < 23) glowRect(124, 59, 11, 6, '#ffe3a0'); else rect(124, 59, 11, 6, L.dark ? '#33424c' : '#7f9cab');
      rect(137, 58, 4, 8, '#1d2624'); if (L.lamps && L.hour > 6 && L.hour < 23) glowRect(138, 59, 2, 5, '#ffe3a0'); else rect(138, 59, 2, 5, '#5e7682');
      for (var i = 122; i < 143; i++) { rect(i, 55, 1, 3, '#a8483f'); if (i % 2) put(i, 58, '#a8483f'); }
      // Buckets of flowers out front.
      ['#ff8fb0', '#ffd24a', '#f4f0ff'].forEach(function (c, i) {
        put(124 + i * 2, 63, c); put(125 + i * 2, 62, c); put(124 + i * 2, 64, '#3f8f4d'); put(125 + i * 2, 64, '#3f8f4d'); rect(124 + i * 2, 65, 2, 1, '#6e7a80');
      });
    }

    function drawStreet() {
      var walk = shade(rgb('#b1aea6'), L), seam = shade(rgb('#9f9c95'), L), curb = shade(rgb('#c6c2b8'), L);
      var road = shade(rgb('#3f4249'), L), gutter = shade(rgb('#2f3137'), L), line = shade(rgb('#b0954a'), L);
      for (var x = 0; x < AW; x++) {
        for (var y = WALK; y < ROAD - 1; y++) set(x, y, x % 14 === 0 ? seam : walk);
        set(x, ROAD - 1, curb);
        for (y = ROAD; y < AH; y++) set(x, y, y === ROAD ? gutter : road);
        if (x % 14 < 6 && !BLOCK.oneWay) set(x, 79, line);
      }
      // Hydrant and mailbox.
      rect(116, 67, 3, 4, '#33363b'); rect(116, 66, 3, 1, '#c9ccd0'); rect(115, 68, 5, 1, '#c9ccd0');
      var mb = BLOCK.mailbox;
      rect(mb, 64, 4, 5, '#2a5db0'); rect(mb, 63, 4, 1, '#4a7fd2'); put(mb, 69, '#1c2a44'); put(mb + 3, 69, '#1c2a44');
      if (!L.lamps) return;
      // Pools of light under the lamps, the awning and the shop.
      BLOCK.pools.forEach(function (p) {
        for (var y = WALK; y < ROAD + 5; y++) for (var x = p[0] - 14; x <= p[0] + 14; x++) {
          var dx = (x - p[0]) / (p[1] + 3), dy = (y - 70) / 7, d = dx * dx + dy * dy;
          if (d < 1) blend(x, y, [255, 196, 112], Math.ceil((1 - d) * 5) / 5 * 0.42);
        }
        for (y = ROAD + 2; y < AH; y++) for (x = p[0] - 4; x <= p[0] + 4; x++) blend(x, y, [255, 196, 112], 0.1 * (1 - (y - ROAD) / 14)); // sheen on the road
      });
    }

    function lampPost(x) {
      rect(x, 45, 1, 26, '#1d2422'); rect(x - 1, 67, 3, 4, '#1d2422');
      rect(x + 1, 44, 3, 1, '#1d2422'); put(x + 4, 45, '#1d2422'); put(x + 5, 46, '#1d2422');
      rect(x + 4, 47, 3, 1, '#1d2422');
      if (!L.lamps) { rect(x + 4, 48, 3, 1, '#d9dccf'); return; }
      halo(blend, x + 5, 49, 11, 11, [255, 206, 124], 0.5);
      glowRect(x + 4, 48, 3, 2, '#fff3c4');
    }

    // Street trees: bare with string lights in December, blossom in April, gold in November.
    function drawTree(x) {
      var m = L.month, bare = m === 11 || m <= 2;
      rect(x, 55, 1, 16, '#4b3a2e'); rect(x + 1, 58, 1, 13, '#3a2c23');
      rect(x - 3, 68, 1, 3, '#23262a'); rect(x + 4, 68, 1, 3, '#23262a'); rect(x - 3, 68, 8, 1, '#23262a');
      if (bare) {
        [[-1, -1, 7], [1, -1, 7], [-1, -2, 5], [1, -2, 6], [0, -1, 10]].forEach(function (b, n) {
          for (var i = 0; i < b[2]; i++) {
            var bx = x + Math.round(b[0] * i * (b[1] === -2 ? 0.6 : 0.95)), by = 57 - n % 3 - i;
            put(bx, by, '#54433a');
            if (i % 3 === 2 && b[0]) put(bx + b[0], by, '#54433a');
            if (m === 11 && i % 4 === 1 && L.dark) set(bx, by, [[255, 226, 150], [255, 244, 210]][(i >> 1) % 2]);
          }
        });
        return;
      }
      var leaf = m === 3 ? ['#f3c6d6', '#ffe3ec', '#d99ab3'] : m === 10 ? ['#e8b92e', '#ffd95c', '#b98a1c'] :
        m === 9 ? ['#b5862f', '#d8a63c', '#7f7a2e'] : ['#3f8f45', '#63b257', '#2b6a36'];
      for (var j = -8; j <= 7; j++) for (var i = -8; i <= 8; i++) {
        var d = (i * i) / 60 + (j * j) / 50 + hash(x + i, j) * 0.35;
        if (d < 1.05) put(x + i, 50 + j, hash(x + i, j, 2) > 0.72 ? leaf[1] : i + j > 4 || hash(x + i, j, 3) > 0.8 ? leaf[2] : leaf[0]);
      }
    }

    // The green street sign on its pole.
    function drawSign(pole, y) {
      pole = pole || 204; y = y || 45;
      var text = String(sign || 'E 72 ST').toUpperCase().slice(0, 10), w = text.length * 4 + 3;
      rect(pole, y - 2, 1, 73 - y, '#7d8288');
      rect(pole + 1 - w, y, w - 1, 7, '#12704a');
      if (BLOCK.arrow) { // a black one-way arrow underneath
        rect(pole - 16, y + 8, 16, 5, '#1b1c1e'); rect(pole - 14, y + 10, 11, 1, '#f2f2ee'); rect(pole - 5, y + 9, 1, 3, '#f2f2ee'); rect(pole - 6, y + 8, 1, 5, '#f2f2ee');
      }
      write(function (x, y, c) { set(x, y, L.lamps ? mix(shade(c, L), c, 0.6) : shade(c, L)); }, pole + 2 - w, y + 1, text, [255, 255, 255]);
    }
  }

  // A round, soft glow in a few clear steps.
  function halo(blend, cx, cy, rx, ry, color, strength) {
    for (var j = -Math.ceil(ry); j <= ry; j++) for (var i = -Math.ceil(rx); i <= rx; i++) {
      var d = Math.sqrt((i * i) / (rx * rx) + (j * j) / (ry * ry));
      if (d < 1) blend(cx + i, cy + j, color, strength * Math.ceil((1 - d) * 5) / 5);
    }
  }

  function drawSky(set, L, blend) {
    var x, y, i, night = L.alt < -6;
    for (y = 0; y < 60; y++) {
      var f = Math.min(2.999, Math.floor(y / 2) / 22 * 3), n = Math.floor(f), row = mix(L.sky[n], L.sky[n + 1], f - n);
      for (x = 0; x < AW; x++) set(x, y, row);
    }
    if (night) {
      for (i = 0; i < 46; i++) if (hash(i, 40) < (-L.alt - 5) / 9) set(hash(i, 41) * AW, hash(i, 42) * 34, mix(L.sky[0], [255, 255, 255], 0.35 + hash(i, 43) * 0.6));
    }
    if (L.alt > -3) {
      var s = sunSpot(L), sun = L.alt > 12 ? [255, 246, 205] : L.am ? [255, 224, 160] : [255, 190, 104];
      var low = L.alt < 12, sx = Math.round(s[0]), sy = Math.round(s[1]);
      halo(blend, sx, sy, low ? 30 : 13, low ? 22 : 13, sun, low ? 0.5 : 0.4);
      for (var j = -4; j <= 4; j++) for (i = -4; i <= 4; i++) if (i * i + j * j < 18.5) set(sx + i, sy + j, sun);
    } else if (L.alt < -4) {
      // The moon crosses during the night, with its real phase.
      var phase = moonPhase(L.ms), H = L.sun.H, half = L.sun.half;
      var p = ((H > 0 ? H : H + 360) - half) / (360 - 2 * half), mx = Math.round(BLOCK.sun[0] - 4 + (BLOCK.sun[1] - BLOCK.sun[0] + 4) * p), my = Math.round(20 - 13 * Math.sin(Math.PI * clamp(p, 0, 1)));
      halo(blend, mx, my, 10, 10, [200, 214, 255], 0.22 * (1 - Math.cos(phase * 2 * Math.PI)) / 2);
      var edge = Math.cos(phase * 2 * Math.PI); // 1 at new moon, -1 at full
      for (j = -3; j <= 3; j++) {
        var w = Math.sqrt(12.5 - j * j);
        for (i = -3; i <= 3; i++) {
          if (Math.abs(i) > w) continue;
          var lit = phase < 0.5 ? i > edge * w - 0.3 : i < -edge * w + 0.3;
          if (Math.abs(edge) < 0.985 || edge < 0) { if (lit) set(mx + i, my + j, (i + 2 * j) % 5 === 3 ? [214, 214, 206] : [246, 243, 226]); }
        }
      }
    }
    // Soft clouds by day, and the far skyline.
    if (L.alt > -4) {
      BLOCK.clouds.forEach(function (c, n) {
        var cx = c[0] + (L.ms / 240000 + n * 7) % 14 - 7, white = mix(L.sky[3], [255, 255, 255], L.alt > 8 ? 0.75 : 0.25);
        // Three puffs on a flat base.
        var puffs = [[-0.45, 0.24], [0, 0.4], [0.48, 0.28]], low = mix(white, L.sky[1], 0.3);
        for (var i = -c[2]; i <= c[2]; i++) {
          var tall = Math.abs(i) < c[2] - 1 ? 1 : 0;
          puffs.forEach(function (p) { var r = p[1] * c[2], dx = i - p[0] * c[2]; if (Math.abs(dx) < r) tall = Math.max(tall, Math.round(Math.sqrt(r * r - dx * dx)) + 1); });
          for (var j = 0; j <= tall; j++) set(cx + i, c[1] + 1 - j, j === 0 ? low : white);
        }
      });
    }
    var far = mix(L.sky[3], shade(rgb('#5a6480'), L), 0.62);
    BLOCK.skyline.forEach(function (b, n) {
      for (y = b[2]; y < 50; y++) for (x = b[0]; x < b[0] + b[1]; x++) {
        set(x, y, L.dark && y % 3 === 1 && x % 2 && hash(x, y, 5) > (L.hour > 5 && L.hour < 24 ? 0.82 : 0.93) ? mix(far, [255, 214, 140], 0.6) : far);
      }
      if (n % 3 === 0) for (y = b[2] - 4; y < b[2]; y++) set(b[0] + (b[1] >> 1), y, far);
    });
  }

  /* ---------------- things that move ----------------
   * Drawn facing right. '.' is empty; the other letters are looked up in the colours. */

  var CAR = [
    '........BBBBBBBB........',
    '.......BGGGBGGGGB.......',
    '......BGGGGBGGGGGB......',
    'TBBBBBBBBBBBBBBBBBBBBBH.',
    'BBBBBBBBBBBBBBBBBBBBBBBB',
    'DBBKKKBBBBBBBBBBBKKKBBDD',
    '..KKWKK.........KKWKK...',
    '...KKK...........KKK....'
  ];
  var CAB = ['...........LLL..........'].concat(CAR.map(function (r, i) { return i === 4 ? 'BBBBBBBKBKBKBKBKBBBBBBBB' : r; }));
  var BUS = [
    '.BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBLLLLLLLLLB',
    'BGGGGGBGGGGGBGGGGGBGGGGGBGGGGGBGGGBGGGGB',
    'BGGGGGBGGGGGBGGGGGBGGGGGBGGGGGBGGGBGGGGB',
    'BGGGGGBGGGGGBGGGGGBGGGGGBGGGGGBGGGBGGGGB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBGGGBBBBBB',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSGGGSSSSSS',
    'TBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBGGGBBBBBH',
    'BBBBBKKKBBBBBBBBBBBBBBBBBBBBBBBKKKBBBBBB',
    'DDDDKKWKKDDDDDDDDDDDDDDDDDDDDDKKWKKDDDDD',
    '.....KKK......................KKK.......'
  ];
  var BIKE = [
    '....RR......',
    '....FF......',
    '.OO.CCC.....',
    '.OOCCCCC....',
    '.OOCCC.CK...',
    '....PPP.K...',
    '..KKKPKKKK..',
    '.K..KP..K.K.',
    '.K..KK..K.H.',
    '..KK.....K..'
  ];

  var GLASS = '#6f8ea3', TIRE = '#17181b';
  var VEHICLES = [
    { art: CAB, B: '#f6c12c', D: '#b98812', speed: 92, share: 5, cab: true },
    { art: CAR, B: '#24272e', D: '#121419', speed: 84, share: 2 },
    { art: CAR, B: '#b9c0c8', D: '#7e858d', speed: 88, share: 2 },
    { art: BUS, B: '#eef1f4', D: '#5d6670', S: '#2b62b8', speed: 60, share: 0.8 },
    { art: BIKE, B: '#000000', speed: 56, share: 1, C: '#e8733a', O: '#2f8fd0', P: '#2c3347', R: '#d8d8d8', F: '#c98f6b', bike: true }
  ];
  var BEAM = 13; // room ahead of each vehicle for its headlight beam

  function vehicleCanvas(v, L, parked) {
    if (parked && L.lamps) { L = Object.assign({}, L); L.lamps = false; } // lights off
    var w = v.art[0].length, h = v.art.length;
    return pixelCanvas(w + BEAM, h, function (set) {
      v.art.forEach(function (row, y) {
        for (var x = 0; x < w; x++) {
          var k = row[x];
          if (k === '.') continue;
          if (k === 'H') { set(x, y, L.lamps ? [255, 248, 210] : shade(rgb('#e8e6d8'), L)); continue; }
          if (k === 'T') { set(x, y, L.lamps ? [255, 60, 48] : shade(rgb('#a8242a'), L)); continue; }
          if (k === 'L') { set(x, y, L.lamps ? [255, 214, 120] : shade(rgb('#fff2c0'), L)); continue; }
          if (k === 'G') { set(x, y, L.lamps && v.art === BUS ? [255, 236, 178] : shade(rgb(L.dark ? '#46586a' : GLASS), L)); continue; }
          var c = k === 'K' ? TIRE : k === 'W' ? '#a7abb0' : v[k];
          set(x, y, shade(y === 3 && k === 'B' ? lighten(rgb(c), 0.18) : rgb(c), L));
        }
      });
      if (!L.lamps) return;
      var hy = v.bike ? 8 : h - 5;
      for (var i = 0; i < BEAM; i++) for (var j = -1; j <= 1 + i / 4; j++) {
        if (hy + j < h) set(w + i, hy + j, [255, 236, 170, Math.round(110 * (1 - i / BEAM))]);
      }
    });
  }

  // People, 9 wide and 11 tall, two walking frames. h hair or hat, f face, c coat, l legs, b bag, x extra.
  var BODY = ['...hhh...', '...hff...', '...fff...', '..cccc...', '..ccccc..', '..cccc.f.', '..cccc...', '...ccc...'];
  var LEGS = [['...l.l...', '..l...l..', '..l...l..'], ['...ll....', '...ll....', '...ll....']];
  var WALKERS = [
    { h: '#3a2418', f: '#e8b48e', c: '#c4343c', l: '#25242c', speed: 15 },
    { h: '#1c1a1d', f: '#8d5a3c', c: '#46505f', l: '#23262e', speed: 17 },
    { h: '#c9c4bb', f: '#f0c6a4', c: '#8a6f4e', l: '#3a3530', speed: 9, hat: '#4b4238' },
    { h: '#d8a94c', f: '#f2c9a8', c: '#2f7f86', l: '#e4e0d6', speed: 13, dog: '#8a5a34' },
    { h: '#241b16', f: '#c98f6b', c: '#6b4a9a', l: '#2c2d3a', speed: 14, bag: '#d9a441' },
    { h: '#5a3620', f: '#efc09a', c: '#f08a3c', l: '#20222a', speed: 34, jog: true }
  ];
  var DOG = [['.....dd', 'd....ddd', '.ddddd..', '.dddd...', '.d..d...'], ['.....dd', '.d...ddd', '.ddddd..', '.dddd...', '..dd....']];

  function walkerCanvas(p, L) {
    var w = p.dog ? 20 : 9, h = 11;
    return pixelCanvas(w * 2, h, function (set) {
      for (var fr = 0; fr < 2; fr++) {
        BODY.concat(LEGS[fr]).forEach(function (row, y) {
          for (var x = 0; x < 9; x++) {
            var k = row[x];
            if (k === '.') continue;
            var c = rgb(p[k]);
            if (k === 'c' && x === 2) c = darken(c, 0.2);
            set(fr * w + x, y, shade(c, L));
          }
        });
        var ink = function (x, y, hex) { set(fr * w + x, y, shade(rgb(hex), L)); };
        if (p.hat) for (var i = 2; i < 7; i++) ink(i, 0, p.hat);
        if (p.bag) { ink(1, 5, p.bag); ink(1, 6, p.bag); ink(2, 5, p.bag); ink(2, 6, p.bag); ink(2, 4, p.bag); }
        if (p.dog) {
          DOG[fr].forEach(function (row, y) { for (var x = 0; x < row.length; x++) if (row[x] === 'd') ink(12 + x, 6 + y, p.dog); });
          [[8, 5], [9, 6], [10, 6], [11, 7], [12, 7], [13, 7]].forEach(function (q) { ink(q[0], q[1], '#d04a4a'); });
        }
      }
    });
  }

  // The doorman: long green coat and cap. Second frame: arm up, waving a cab over.
  function doormanCanvas(L) {
    var look = { h: '#174a35', f: '#c98f6b', c: '#1f6a4a', l: '#1b1d22' };
    return pixelCanvas(18, 11, function (set) {
      for (var fr = 0; fr < 2; fr++) {
        ['...hhh...', '..hhhhh..', '...fff...', '..ccccc..', '..ccccc..', '..ccccc..', '..ccccc..', '..ccccc..', '..ccccc..', '...l.l...', '...l.l...'].forEach(function (row, y) {
          for (var x = 0; x < 9; x++) if (row[x] !== '.') set(fr * 9 + x, y, shade(rgb(look[row[x]]), L));
        });
        var gold = shade(rgb('#e8c35a'), L), coat = shade(rgb(look.c), L);
        set(fr * 9 + 4, 4, gold); set(fr * 9 + 4, 6, gold); set(fr * 9 + 4, 0, gold);
        if (fr) { set(16, 3, coat); set(16, 2, coat); set(17, 1, coat); set(17, 0, shade(rgb(look.f), L)); }
        else { set(1, 4, coat); set(1, 5, coat); set(7, 4, coat); set(7, 5, coat); }
      }
    });
  }

  // Overhead: birds by day, a blinking plane by night.
  function flyerCanvas(L) {
    return pixelCanvas(26, 6, function (set) {
      if (L.alt < -5) {
        set(5, 2, [255, 255, 255]); set(4, 2, [150, 160, 190]); set(3, 2, [150, 160, 190]);
        set(18, 2, [255, 80, 70]); set(17, 2, [150, 160, 190]); set(16, 2, [150, 160, 190]);
        return;
      }
      var c = shade(rgb('#39414f'), L);
      [[2, 1], [7, 3], [10, 0]].forEach(function (b) {
        set(b[0], b[1], c); set(b[0] - 1, b[1] + 1, c); set(b[0] + 1, b[1] + 1, c);
        set(13 + b[0], b[1] + 1, c); set(12 + b[0], b[1], c); set(14 + b[0], b[1], c);
      });
    });
  }

  /* ---------------- motion ---------------- */

  var scene = null, timer = null, now = function () { return Date.now(); };
  var opts = {};

  function place(m) {
    var tr = 'translate(' + Math.round(m.x / PX) * PX + 'px,' + Math.round(m.y / PX) * PX + 'px)' + (m.dir < 0 ? ' scaleX(-1)' : '');
    if (tr !== m.tr) { m.box.style.transform = tr; m.tr = tr; }
  }
  function frame(m, f) {
    if (f !== m.f) { m.img.style.transform = f ? 'translateX(-50%)' : 'none'; m.f = f; }
  }
  function show(m, on) { if (on !== m.on) { m.box.style.display = on ? 'block' : 'none'; m.on = on; } }

  // How busy the block is at this hour, 0 to 1.
  function busy(h) { return h < 5.5 ? 0.15 : h < 7 ? 0.45 : h < 20 ? 1 : h < 23 ? 0.65 : 0.35; }

  function pick(list) { // a free one, by its share
    var free = list.filter(function (m) { return !m.on; }), total = 0;
    free.forEach(function (m) { total += m.kind.share || 1; });
    var r = Math.random() * total;
    for (var i = 0; i < free.length; i++) { r -= free[i].kind.share || 1; if (r <= 0) return free[i]; }
    return free[0];
  }

  function tick() {
    if (!scene || !document.body.contains(scene.box)) { clearInterval(timer); timer = null; return; }
    var t = Date.now();
    if (!opts.onScreen || opts.onScreen()) scene.seen = t;
    if (document.hidden || t - scene.seen > 600) { scene.last = t; return; }
    var dt = Math.min(0.4, (t - scene.last) / 1000), rush = busy(scene.L.hour);
    scene.last = t;

    // Traffic: the far lane goes left, the near lane right.
    var wave = 0;
    scene.lanes.forEach(function (lane) {
      if (!lane.car) {
        if (t < lane.next || scene.lanes.some(function (l) { return l.car; })) return; // one vehicle at a time
        var c = lane.car = pick(scene.cars);
        c.dir = lane.dir;
        c.speed = c.kind.speed * between(0.9, 1.15);
        c.x = c.dir > 0 ? -c.w : 836;
        c.y = lane.bottom - c.h;
        c.box.style.zIndex = lane.z;
        c.stop = c.kind.cab && c.dir === BLOCK.stopDir && Math.random() < 0.45 ? 1 : 0;
        place(c); show(c, true);
      }
      var m = lane.car;
      var ahead = (BLOCK.stopX - m.x) * m.dir; // distance left to the stop
      if (m.stop && ahead > 130 && ahead < 360) wave = 1;
      if (m.stop === 1 && ahead <= 0) { m.stop = 2; m.wait = t + between(3000, 5500); }
      if (m.stop === 2) { if (t < m.wait) return; m.stop = 0; }
      m.x += m.dir * m.speed * dt * (m.stop === 1 && ahead < 130 ? 0.55 : 1);
      if (m.x < -m.w || m.x > 836) { show(m, false); lane.car = null; scene.lanes.forEach(function (l) { l.next = t + between(4000, 18000) / rush; }); }
      else place(m);
    });
    if (scene.doorman) frame(scene.doorman, wave && Math.floor(t / 250) % 2 ? 1 : 0);

    // People on the sidewalk.
    if (t > scene.nextWalker) {
      if (scene.walkers.filter(function (m) { return m.on; }).length < Math.ceil(2 * rush)) {
        var p = pick(scene.walkers);
        p.dir = Math.random() < 0.5 ? -1 : 1;
        p.speed = p.kind.speed * 2.2 * between(0.85, 1.15);
        p.x = p.dir > 0 ? -p.w : 836;
        p.y = (57 + Math.floor(between(1, 4))) * PX;
        place(p); show(p, true);
      }
      scene.nextWalker = t + between(7000, 18000) / rush;
    }
    scene.walkers.forEach(function (m) {
      if (!m.on) return;
      m.x += m.dir * m.speed * dt;
      if (m.x < -m.w || m.x > 836) { show(m, false); return; }
      place(m); frame(m, Math.floor(t / (m.kind.jog ? 190 : 330)) % 2);
    });

    // Something crossing the sky now and then.
    var fl = scene.flyer;
    if (!fl.on && t > scene.nextFlyer) { fl.dir = Math.random() < 0.5 ? -1 : 1; fl.x = fl.dir > 0 ? -fl.w : 836; fl.y = Math.floor(between(0, 2)) * PX; show(fl, true); }
    if (fl.on) {
      fl.x += fl.dir * 30 * dt;
      if (fl.x < -fl.w || fl.x > 836) { show(fl, false); scene.nextFlyer = t + between(60000, 180000); }
      else { place(fl); frame(fl, Math.floor(t / 500) % 2); }
    }
  }

  /* ---------------- building and relighting ---------------- */

  function mover(root, kind, canvas, w, twoFrames, z) {
    var box = el('div', '', 'position:absolute;left:0;top:0;display:none;overflow:hidden;z-index:' + z + ';width:' + w + 'px;height:' + canvas.height + 'px');
    var img = toImg(canvas);
    box.appendChild(img); root.appendChild(box);
    return { kind: kind, box: box, img: img, w: w, h: canvas.height, x: 0, y: 0, dir: 1, on: false, f: 0, two: twoFrames };
  }

  // Swap a picture without a blank moment: only once the new one is decoded.
  function swap(img, canvas) {
    canvas.toBlob(function (blob) { // encodes in the background, unlike toDataURL
      var url = URL.createObjectURL(blob), next = new Image();
      next.onload = function () {
        if (/^blob:/.test(img.src)) URL.revokeObjectURL(img.src);
        img.src = url;
      };
      next.src = url;
    });
  }

  function build(box, o) {
    opts = o || {};
    var at = opts.at || (window.HOME_FLAGS || {}).streetAt; // preview and test builds: a fixed time of day
    now = at ? function () { return at; } : function () { return Date.now(); };
    var where = opts.place || { lat: 40.758, lon: -73.985 }, L = lightAt(now(), where), t = Date.now();
    box.innerHTML = '';
    var root = el('div', 'st');
    var bg = toImg(pixelCanvas(AW, AH, function (set, w, h, blend) { drawScene(set, L, opts.sign, blend); }));
    root.appendChild(bg);
    scene = { box: box, where: where, L: L, sig: signature(L), drawn: t, bg: bg, last: t, seen: t,
      nextWalker: t + 6000, nextFlyer: t + 30000,
      lanes: BLOCK.oneWay ? [{ dir: 1, bottom: 84 * PX, z: 5, next: t + 2000, car: null }] : [{ dir: -1, bottom: 79 * PX, z: 3, next: t + 2000, car: null }, { dir: 1, bottom: 85 * PX, z: 5, next: t + 9000, car: null }] };
    var fc = flyerCanvas(L);
    scene.flyer = mover(root, {}, fc, fc.width / 2, true, 1);
    if (BLOCK.doorman) {
      var dc = doormanCanvas(L), dm = scene.doorman = mover(root, {}, dc, dc.width / 2, true, 2);
      dm.x = (DOOR_X + 9) * PX; dm.y = 58 * PX; place(dm); show(dm, true);
    }
    scene.parked = BLOCK.parked.map(function (p) {
      var k = VEHICLES[p[0]], c = vehicleCanvas(k, L, true), m = mover(root, k, c, c.width, false, 3);
      m.x = p[1]; m.y = p[2] * PX - m.h; place(m); show(m, true);
      return m;
    });
    scene.walkers = WALKERS.map(function (k) { var c = walkerCanvas(k, L); return mover(root, k, c, c.width / 2, true, 2); });
    scene.cars = VEHICLES.map(function (k) { var c = vehicleCanvas(k, L); return mover(root, k, c, c.width, false, 3); });
    // Start with the dog walker already on the block.
    var first = scene.walkers[3];
    first.dir = -1; first.speed = first.kind.speed * 2.2; first.x = 620; first.y = 58 * PX;
    place(first); show(first, true);
    box.appendChild(root);
    if (!timer) timer = setInterval(tick, TICK_MS);
    clearInterval(build.clock);
    build.clock = setInterval(function () { if (scene && scene.box === box) update(box); }, 60000);
  }

  // Follow the light: redraw when the sky or a window has changed, at most every 4 minutes
  // (straight away after the TV was off or in another app).
  function update(box) {
    if (!scene || scene.box !== box || scene.waiting || !document.body.contains(box)) return;
    var L = lightAt(now(), scene.where);
    if (signature(L) === scene.sig || Date.now() - scene.drawn < 4 * 60000) return;
    scene.waiting = true;
    (opts.whenIdle || function (fn) { fn(); })(function () {
      scene.waiting = false;
      if (scene.box === box) relight();
    });
  }

  function relight() {
    var t0 = performance.now(), L = lightAt(now(), scene.where), old = scene.L;
    scene.L = L; scene.sig = signature(L); scene.drawn = Date.now();
    swap(scene.bg, pixelCanvas(AW, AH, function (set, w, h, blend) { drawScene(set, L, opts.sign, blend); }));
    var ms = [Math.round(performance.now() - t0)];
    // The small pictures only change while the light on them does; do them a moment later.
    var moved = L.lamps !== old.lamps || L.tint.some(function (v, i) { return Math.abs(v - old.tint[i]) > 0.005; });
    if (moved) setTimeout(function () {
      t0 = performance.now();
      swap(scene.flyer.img, flyerCanvas(L));
      if (scene.doorman) swap(scene.doorman.img, doormanCanvas(L));
      scene.parked.forEach(function (m) { swap(m.img, vehicleCanvas(m.kind, L, true)); });
      scene.walkers.forEach(function (m) { swap(m.img, walkerCanvas(m.kind, L)); });
      scene.cars.forEach(function (m) { swap(m.img, vehicleCanvas(m.kind, L)); });
      ms.push(Math.round(performance.now() - t0));
    }, 200);
    return ms;
  }

  return { build: build, update: update, relight: relight, sunAt: sunAt };
})();
