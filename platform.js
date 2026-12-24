/* Subway platform widget (triple width): your station in pixel art. The board shows live
 * times, and a train pulls in whenever a real one is due (all your lines share one track
 * here). Riders wait, get on and get off; a rat visits between trains.
 * Drawn once; only small images move, in steps, from one timer (AGENTS.md, "Animation").
 * Same rules as app.js: ES2015 without newer syntax, for Chromium 76. */
window.HomePlatform = (function () {
  'use strict';

  var P = window.HomePixels, PX = P.PX;
  var rgb = P.rgb, mix = P.mix, lighten = P.lighten, darken = P.darken;
  var pixelCanvas = P.pixelCanvas, toImg = P.toImg, el = P.el;
  var place = P.place, frame = P.frame, show = P.show, mover = P.mover, swap = P.swap;
  var people = window.HomeStreet.people, FONT = window.HomeStreet.letters;

  var AW = 317, AH = 85, W = 1266;
  var EDGE = 61;                       // first row of the platform
  var TRAIN_Y = 35, CAR = 84, CARS = 4, DOORS = [12, 38, 64], DOOR_W = 9;
  var TICK_MS = 125, ENTER = 5000, DWELL = 13000, LEAVE = 5500;
  var PLAIN = { tint: [1, 1, 1] };

  function between(a, b) { return a + Math.random() * (b - a); }

  // Letters at 1 or 2 times the size. Returns the width.
  function write(set, x, y, text, c, size) {
    text.split('').forEach(function (ch, i) {
      var f = FONT[ch];
      if (!f) return;
      for (var r = 0; r < 5 * size; r++) for (var b = 0; b < 3 * size; b++) {
        if (+f[Math.floor(r / size)] & (4 >> Math.floor(b / size))) set(x + i * 4 * size + b, y + r, c);
      }
    });
    return text.length * 4 * size - size;
  }
  function disc(set, cx, cy, r, c) {
    for (var j = -r; j <= r; j++) for (var i = -r; i <= r; i++) if (i * i + j * j <= r * r + r * 0.6) set(cx + i, cy + j, c);
  }

  // A line's bullet. Q needs five columns to read as a Q.
  function bullet(set, cx, cy, r, route, colors) {
    var c = colors[route] || ['#808183', '#fff'], ink = c[1] === '#111' ? [17, 17, 17] : [255, 255, 255];
    disc(set, cx, cy, r, rgb(c[0]));
    if (route.charAt(0) === 'Q') shape(set, cx - 2, cy - 2, ['.###.', '#...#', '#.#.#', '#..#.', '.##.#'], ink);
    else write(set, cx - 1, cy - 2, route.charAt(0), ink, 1);
  }
  function shape(set, x, y, rows, c) {
    rows.forEach(function (row, j) { for (var i = 0; i < row.length; i++) if (row[i] === '#') set(x + i, y + j, c); });
  }
  var NOW = ['##..##..####..##...##', '###.##.##..##.##...##', '###.##.##..##.##...##', '######.##..##.##.#.##', '######.##..##.##.#.##',
    '##.###.##..##.##.#.##', '##.###.##..##.#######', '##..##.##..##.###.###', '##..##.##..##.##...##', '##..##..####..##...##'];

  /* ---------------- the station ---------------- */

  function drawStation(set, blend, name) {
    function rect(x, y, w, h, c) { if (typeof c === 'string') c = rgb(c); for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) set(x + i, y + j, c); }
    var x, y;
    // Tiled wall, a mosaic band along the top, and a darker course at the foot.
    rect(0, 0, AW, 7, '#262a31'); rect(0, 7, AW, 1, '#15171b');
    var tile = rgb('#e9e0ca'), joint = rgb('#dcd2ba');
    for (y = 8; y < 50; y++) for (x = 0; x < AW; x++) set(x, y, y % 5 === 2 ? joint : tile);
    rect(0, 10, AW, 7, '#2c6b5e'); rect(0, 10, AW, 1, '#c79a45'); rect(0, 16, AW, 1, '#c79a45');
    for (x = 2; x < AW; x += 10) { rect(x, 12, 3, 3, '#c79a45'); set(x + 1, 13, rgb('#8f3b32')); rect(x + 5, 13, 2, 1, '#7fb3a2'); }
    rect(0, 44, AW, 1, '#b98d4a'); rect(0, 45, AW, 5, '#a8543f');
    // The track bed.
    for (y = 50; y < EDGE; y++) for (x = 0; x < AW; x++) set(x, y, y < 52 ? [16, 17, 21] : x % 12 < 5 && y < 59 ? [38, 33, 32] : [25, 26, 31]);
    rect(0, 55, AW, 1, '#7d848d'); rect(0, 58, AW, 1, '#9aa1aa');
    // The platform: a yellow edge, then concrete that darkens towards you.
    rect(0, EDGE, AW, 1, '#f3d469'); rect(0, EDGE + 1, AW, 2, '#d9ab2c');
    for (x = 1; x < AW; x += 3) set(x, EDGE + 1, rgb('#b98d1f'));
    for (y = EDGE + 3; y < AH; y++) for (x = 0; x < AW; x++) set(x, y, mix([150, 147, 142], [104, 102, 104], (y - EDGE - 3) / 21));
    for (x = 26; x < AW; x += 44) for (y = EDGE + 3; y < AH; y++) blend(x, y, [60, 58, 64], 0.22);
    // Ceiling lamps, with light on the wall and the floor.
    [28, 106, 211, 289].forEach(function (cx) {
      rect(cx - 13, 6, 26, 2, '#fffdf0'); rect(cx - 14, 5, 28, 1, '#5d646e');
      glow(cx, 9, 40, 30, [255, 247, 214], 0.5); glow(cx, 74, 34, 11, [255, 247, 214], 0.28);
    });
    for (x = 0; x < AW; x++) for (y = 8; y < 50; y++) blend(x, y, [30, 22, 40], 0.05 + 0.16 * (y - 8) / 42);
    // The station's name in mosaic.
    var w = name.length * 8 - 2;
    [54, 264].forEach(function (cx) {
      var x0 = Math.round(cx - w / 2) - 6;
      rect(x0, 18, w + 12, 16, '#c79a45'); rect(x0 + 1, 19, w + 10, 14, '#1d4c43');
      write(set, x0 + 6, 21, name, rgb('#f4ead0'), 2);
    });
    function glow(cx, cy, rx, ry, c, t) {
      for (var j = Math.max(8 - cy, -ry); j <= ry; j++) for (var i = -rx; i <= rx; i++) {
        var d = Math.sqrt((i * i) / (rx * rx) + (j * j) / (ry * ry));
        if (d < 1 && (cy + j < 50 || cy + j > EDGE + 2)) blend(cx + i, cy + j, c, t * Math.ceil((1 - d) * 5) / 5);
      }
    }
  }

  function columnCanvas(label) {
    return pixelCanvas(13, 72, function (set) {
      for (var y = 0; y < 72; y++) for (var x = 3; x < 10; x++) set(x, y, rgb(x === 3 ? '#4f9380' : x > 7 ? '#1f4f45' : '#2f6f60'));
      for (y = 4; y < 66; y += 5) { set(4, y, rgb('#5fa592')); set(8, y, rgb('#173d35')); }
      for (x = 2; x < 11; x++) for (y = 68; y < 72; y++) set(x, y, rgb(y === 68 ? '#4f9380' : '#1a433a'));
      var w = label.length * 4 - 1, x0 = Math.floor((13 - w) / 2);
      for (y = 40; y < 49; y++) for (x = x0 - 2; x < x0 + w + 2; x++) set(x, y, rgb('#17191c'));
      write(set, x0, 42, label, [245, 245, 240], 1);
    });
  }

  // A bench with the station cat; the tail moves between the two frames.
  function benchCanvas() {
    return pixelCanvas(56, 17, function (set) {
      for (var fr = 0; fr < 2; fr++) {
        var o = fr * 28, wood = rgb('#a8743c'), dark = rgb('#6f4a24'), cat = rgb('#e08a3c'), stripe = rgb('#b9662a');
        for (var x = 0; x < 28; x++) { set(o + x, 9, lighten(wood, 0.2)); set(o + x, 10, wood); set(o + x, 11, dark); }
        [2, 24].forEach(function (lx) { for (var y = 12; y < 17; y++) { set(o + lx, y, dark); set(o + lx + 1, y, dark); } });
        // Curled up asleep.
        for (x = 9; x < 19; x++) for (var y = 5; y < 9; y++) if (!((x === 9 || x === 18) && y === 5)) set(o + x, y, (x - 9) % 3 === 2 && y < 7 ? stripe : cat);
        [[17, 4], [20, 4], [17, 5], [18, 5], [19, 5], [20, 5], [17, 6], [18, 6], [19, 6], [20, 6], [18, 7], [19, 7]].forEach(function (p) { set(o + p[0], p[1], cat); });
        set(o + 18, 6, rgb('#5a2f12')); set(o + 20, 6, rgb('#5a2f12'));
        (fr ? [[8, 7], [7, 6], [7, 5], [6, 4]] : [[8, 8], [7, 8], [6, 7], [5, 7]]).forEach(function (p) { set(o + p[0], p[1], stripe); });
      }
    });
  }

  function ratCanvas() {
    return pixelCanvas(20, 4, function (set) {
      var c = rgb('#8b7f78'), d = rgb('#5e544f');
      for (var fr = 0; fr < 2; fr++) {
        var o = fr * 10;
        [[4, 0], [5, 0], [6, 0], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2]].forEach(function (p) { set(o + p[0], p[1], c); });
        set(o + 7, 0, d); set(o + 8, 1, [20, 20, 20]); set(o + 2, 2, d); set(o + 1, fr ? 1 : 2, d); set(o, 1, d);
        set(o + (fr ? 3 : 4), 3, d); set(o + (fr ? 7 : 6), 3, d);
      }
    });
  }

  /* ---------------- the train ---------------- */

  function trainCanvas(route, colors) {
    return pixelCanvas(CAR * CARS, 25, function (set) {
      var steel = rgb('#bcc3ca'), light = rgb('#dfe4e8'), shade = rgb('#959da6'), black = rgb('#1b1d22');
      for (var n = 0; n < CARS; n++) {
        var o = n * CAR;
        for (var y = 0; y < 22; y++) for (var x = 0; x < CAR - 1; x++) {
          if (y === 0 && (x < 2 || x > CAR - 4)) continue;
          set(o + x, y, y < 2 ? shade : y === 2 ? light : y > 14 && y % 2 ? shade : steel);
        }
        for (x = 3; x < CAR - 4; x++) { set(o + x, 22, black); if (x % 3) set(o + x, 23, black); }
        [9, 15, CAR - 20, CAR - 14].forEach(function (wx) { for (var i = 0; i < 4; i++) { set(o + wx + i, 23, rgb('#4b5058')); set(o + wx + i, 24, black); } });
        // Lit windows with a few heads in them.
        [[3, 7], [23, 13], [49, 13], [75, 6]].forEach(function (win, k) {
          for (y = 5; y < 13; y++) for (x = 0; x < win[1]; x++) set(o + win[0] + x, y, y === 5 ? rgb('#fffbe6') : rgb('#f3e3b4'));
          for (var h = 2; h + 3 < win[1]; h += 5) if ((h + k + n) % 3) {
            for (y = 8; y < 13; y++) for (x = 0; x < 3; x++) if (y > 10 || x < 3) set(o + win[0] + h + x, y, rgb(y > 10 ? ['#4a5a78', '#7a4646', '#46604c'][(k + n + h) % 3] : '#5b4638'));
          }
        });
        DOORS.forEach(function (dx) {
          for (y = 4; y < 22; y++) for (x = 0; x < DOOR_W; x++) set(o + dx + x, y, x === 0 || x === DOOR_W - 1 || x === 4 || y === 4 ? rgb('#7d858e') : y > 5 && y < 13 ? rgb('#f3e3b4') : light);
        });
        // The line's bullet, by the first window of each car.
        bullet(set, o + 29, 17, 4, route, colors);
      }
      // The front: a dark cab window and headlights.
      for (y = 4; y < 13; y++) for (x = 0; x < 4; x++) set(1 + x, y, rgb('#2a3440'));
      set(0, 16, [255, 250, 220]); set(0, 17, [255, 250, 220]); set(1, 16, [255, 250, 220]);
    });
  }

  /* ---------------- the board ---------------- */

  function boardSize(routes) { return { w: 131, h: Math.ceil(Math.min(6, routes.length) / 2) * 14 + 5 }; }

  function boardText(list) {
    var now = Date.now();
    return opts.routes.slice(0, 6).map(function (r) {
      var mins = list.filter(function (t) { return t.route === r; }).map(function (t) { return Math.max(0, Math.floor((t.due - now) / 60000)); })
        .filter(function (m) { return m < 100; }).slice(0, 2);
      return [r].concat(mins);
    });
  }

  function boardCanvas(rows, colors) {
    var size = boardSize(rows);
    return pixelCanvas(size.w, size.h + 4, function (set) {
      for (var y = 0; y < 4; y++) [18, size.w - 19].forEach(function (x) { set(x, y, rgb('#5d646e')); set(x + 1, y, rgb('#3a3f47')); });
      for (y = 4; y < size.h + 4; y++) for (var x = 0; x < size.w; x++) set(x, y, rgb(x === 0 || y === 4 || x === size.w - 1 || y === size.h + 3 ? '#4a515b' : '#0c0e12'));
      rows.forEach(function (row, i) {
        var x0 = 5 + (i % 2) * 65, y0 = 7 + Math.floor(i / 2) * 14, amber = rgb('#ffbe55'), dim = rgb('#a07a3c');
        bullet(set, x0 + 5, y0 + 5, 5, row[0], colors);
        if (row.length < 2) { write(set, x0 + 14, y0 + 3, 'NO TRAINS', dim, 1); return; }
        if (row[1] === 0) shape(set, x0 + 14, y0, NOW, rgb('#8ff08a'));
        else { var w = write(set, x0 + 14, y0, String(row[1]), amber, 2); write(set, x0 + 16 + w, y0 + 5, 'MIN', amber, 1); }
        if (row.length > 2) write(set, x0 + 58 - String(row[2]).length * 4, y0 + 5, String(row[2]), dim, 1);
      });
    });
  }

  /* ---------------- motion ---------------- */

  var scene = null, timer = null, opts = {};

  // Walk a rider towards a spot; true once there.
  function walk(m, dt, t) {
    var dx = m.tx - m.x, dy = m.ty - m.y, d = Math.sqrt(dx * dx + dy * dy), step = m.speed * dt;
    if (d <= step) { m.x = m.tx; m.y = m.ty; place(m); frame(m, 0); return true; }
    m.x += dx / d * step; m.y += dy / d * step;
    if (Math.abs(dx) > 4) m.dir = dx > 0 ? 1 : -1;
    place(m); frame(m, Math.floor(t / 300) % 2);
    return false;
  }
  function goTo(m, x, y) { m.tx = x; m.ty = y; }
  function free() { var f = scene.riders.filter(function (m) { return !m.on; }); return f[Math.floor(Math.random() * f.length)]; }
  function depth() { return Math.floor(between(60, 69)) * PX; }

  // Where the doors are once the train has stopped, in screen pixels.
  function doorSpots() {
    var out = [];
    for (var n = 0; n < CARS; n++) DOORS.forEach(function (d) { var x = (n * CAR + d + scene.stopAt) * PX; if (x > 40 && x < W - 80) out.push(x); });
    return out;
  }

  function startTrain(route, t) {
    scene.train = { route: route, from: t, open: false };
    swap(scene.car.img, trainCanvas(route, opts.colors));
  }

  function moveTrain(t) {
    var tr = scene.train, m = scene.car, stop = scene.stopAt * PX, age = t - tr.from;
    if (age < 400) return; // while the new picture is decoded
    age -= 400;
    if (age < ENTER) { var a = 1 - age / ENTER; m.x = stop + (W + 40) * a * a; }
    else if (age < ENTER + DWELL) {
      m.x = stop;
      var open = age > ENTER + 700 && age < ENTER + DWELL - 900;
      if (open !== tr.open) {
        tr.open = open;
        scene.doors.style.display = open ? 'block' : 'none';
        if (open) openDoors(t);
      }
    } else if (age < ENTER + DWELL + LEAVE) { var b = (age - ENTER - DWELL) / LEAVE; m.x = stop - (CAR * CARS * PX + 60) * b * b; }
    else { show(m, false); scene.train = null; scene.quietUntil = t + 3000; return; }
    place(m); show(m, true);
  }

  function openDoors(t) {
    var spots = doorSpots(), y = (EDGE - 9) * PX;
    // Those waiting get on through the nearest door...
    scene.riders.forEach(function (m) {
      if (!m.on || m.doing === 'leave') return;
      var best = spots.reduce(function (p, q) { return Math.abs(q - m.x) < Math.abs(p - m.x) ? q : p; });
      m.doing = 'board'; m.speed = 90; goTo(m, best, y);
    });
    // ...and one to three people get off and head for the stairs.
    for (var i = Math.floor(between(1, 3.99)); i > 0; i--) {
      var r = free();
      if (!r) return;
      r.x = spots[Math.floor(Math.random() * spots.length)]; r.y = y; r.doing = 'leave'; r.speed = between(55, 75);
      r.after = t + i * 700; r.on = false; r.soon = true;
      goTo(r, Math.random() < 0.5 ? -r.w - 10 : W + 10, depth());
    }
  }

  function tick() {
    if (!scene || !document.body.contains(scene.box)) { clearInterval(timer); timer = null; return; }
    var t = Date.now();
    if (!opts.onScreen || opts.onScreen()) scene.seen = t;
    if (document.hidden || t - scene.seen > 600) { scene.last = t; return; }
    var dt = Math.min(0.4, (t - scene.last) / 1000);
    scene.last = t;

    // Look at the times every couple of seconds: the board, and whether a train is due.
    if (t > scene.nextLook) {
      scene.nextLook = t + 2000;
      var list = opts.trains(), text = boardText(list), key = JSON.stringify(text);
      if (key !== scene.boardKey) { scene.boardKey = key; swap(scene.board, boardCanvas(text, opts.colors)); }
      if (!scene.train && t > scene.quietUntil) {
        for (var i = 0; i < list.length; i++) {
          var tr = list[i];
          if (tr.due - t > ENTER + 1500) break;
          if (scene.done[tr.id]) continue;
          scene.done[tr.id] = t;
          if (t - tr.due < 25000) { startTrain(tr.route, t); break; }
        }
        Object.keys(scene.done).forEach(function (k) { if (t - scene.done[k] > 3600000) delete scene.done[k]; });
      }
      scene.nextDue = list.length ? list[0].due : t + 60000;
    }
    if (scene.train) moveTrain(t);

    // Riders drift in and wait.
    var waiting = 0;
    scene.riders.forEach(function (m) {
      if (m.soon && t > m.after) { m.soon = false; m.tr = ''; place(m); show(m, true); }
      if (!m.on) return;
      if (m.doing === 'wait') waiting++;
      if (m.doing === 'wait' && m.x === m.tx && m.y === m.ty) return;
      if (walk(m, dt, t) && m.doing !== 'wait') show(m, false);
    });
    if (t > scene.nextRider && !(scene.train && scene.train.open)) {
      var r = waiting < 4 && free();
      if (r && !r.soon) {
        r.x = Math.random() < 0.5 ? -r.w : W; r.y = depth(); r.doing = 'wait'; r.speed = between(45, 65);
        goTo(r, Math.round(between(90, W - 330)), r.y); place(r); show(r, true);
      }
      scene.nextRider = t + between(7000, 20000);
    }

    // A rat on the tracks, when nothing is coming.
    var rat = scene.rat;
    if (rat.on) {
      if (scene.train || rat.x < -60 || rat.x > W + 20) { show(rat, false); scene.nextRat = t + between(60000, 180000); }
      else { rat.x += rat.dir * (Math.floor(t / 1300) % 4 === 3 ? 0 : 95) * dt; place(rat); frame(rat, Math.floor(t / 170) % 2); }
    } else if (t > scene.nextRat && !scene.train && scene.nextDue - t > 20000) {
      rat.dir = Math.random() < 0.5 ? -1 : 1; rat.x = rat.dir > 0 ? -40 : W; rat.y = 55 * PX; place(rat); show(rat, true);
    }
    frame(scene.bench, Math.floor(t / 1600) % 3 === 0 ? 1 : 0);
  }

  function still(root, canvas, x, y, z) { // a picture that never moves
    var img = toImg(canvas);
    img.style.cssText = 'left:' + x * PX + 'px;top:' + y * PX + 'px;z-index:' + z;
    root.appendChild(img);
    return img;
  }

  function build(box, o) {
    opts = o || {};
    var t = Date.now(), name = String(opts.station || '86 ST').toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 9);
    box.innerHTML = '';
    var root = el('div', 'pf');
    root.appendChild(toImg(pixelCanvas(AW, AH, function (set, w, h, blend) { drawStation(set, blend, name); })));
    scene = { box: box, last: t, seen: t, nextLook: 0, boardKey: '', train: null, stopAt: -9, quietUntil: 0, done: {}, nextDue: t,
      nextRider: t + 4000, nextRat: t + between(20000, 60000) };

    var rc = ratCanvas(), bc = benchCanvas();
    scene.rat = mover(root, {}, rc, rc.width / 2, true, 1);
    // The train, with its open doors as small boxes on top.
    var tc = trainCanvas(opts.routes[0], opts.colors);
    scene.car = mover(root, {}, tc, tc.width, false, 2);
    scene.car.y = TRAIN_Y * PX;
    scene.doors = el('div', '', 'position:absolute;left:0;top:0;display:none');
    for (var n = 0; n < CARS; n++) DOORS.forEach(function (d) {
      scene.doors.appendChild(el('div', 'pf-door', 'left:' + (n * CAR + d) * PX + 'px;top:' + 4 * PX + 'px;width:' + DOOR_W * PX + 'px;height:' + 18 * PX + 'px'));
    });
    scene.car.box.appendChild(scene.doors);
    var plate = (/\d+/.exec(name) || [name.slice(0, 2)])[0].slice(0, 3);
    [4, 152, 300].forEach(function (x) { still(root, columnCanvas(plate), x, 0, 3); });
    scene.bench = mover(root, {}, bc, bc.width / 2, true, 5);
    scene.bench.x = 262 * PX; scene.bench.y = 66 * PX; place(scene.bench); show(scene.bench, true);

    var kinds = people.kinds.filter(function (k) { return !k.dog && !k.jog; });
    scene.riders = kinds.concat(kinds).map(function (k, i) {
      if (i >= kinds.length) k = Object.assign({}, k, { c: ['#3f6f8f', '#b5803a', '#5a7a4a', '#a34a6a', '#50506a'][i % 5] });
      var c = people.draw(k, PLAIN), m = mover(root, k, c, c.width / 2, true, 4);
      m.speed = 55; m.doing = '';
      return m;
    });
    // Three people already waiting.
    [150, 480, 860].forEach(function (x, i) { var m = scene.riders[i]; m.x = m.tx = x; m.y = m.ty = depth(); m.dir = i % 2 ? -1 : 1; m.doing = 'wait'; place(m); show(m, true); });

    var text = boardText(opts.trains());
    scene.boardKey = JSON.stringify(text);
    scene.board = still(root, boardCanvas(text, opts.colors), Math.round((AW - boardSize(text).w) / 2), 0, 6);
    box.appendChild(root);
    if (!timer) timer = setInterval(tick, TICK_MS);
  }

  return { build: build, update: function () {}, arrive: function (route) { startTrain(route, Date.now()); } }; // arrive: for tests
})();
