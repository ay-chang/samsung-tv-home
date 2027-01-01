/* Spotify: the song playing on your account right now, on any device, or your recent songs
 * when nothing is. The TV asks Spotify directly, using a sign-in made once on your computer
 * with tools/spotify_login.py. That writes spotify-key.js, which is never committed to git.
 * Same rules as app.js: ES2015 without newer syntax, for Chromium 76. */
window.HomeSpotify = function (kit) {
  'use strict';

  var KEY = window.HOME_SPOTIFY || null; // { clientId, refreshToken, made } from spotify-key.js
  var AUTH = 'home.spotify.auth.v1';
  var API = 'https://api.spotify.com/v1/me/player', TOKENS = 'https://accounts.spotify.com/api/token';

  /* ---------------- sign-in ----------------
   * Spotify swaps the refresh token for a new one from time to time, so the TV keeps the
   * latest. The one in spotify-key.js is only used when that file is new. */
  var auth = kit.load(AUTH, null);
  if (KEY && (!auth || auth.made !== KEY.made)) auth = { made: KEY.made, refresh: KEY.refreshToken, access: '', until: 0, over: false };

  // Never fetch as you in a desktop preview: that would use up the TV's token. Show samples instead.
  var demo = !kit.onTV ? (/[?&]spotify=(\w+)/.exec(location.search) || [0, 'playing'])[1] : window.HOME_SPOTIFY_DEMO || '';

  function request(method, url, headers, body, cb) {
    var x = new XMLHttpRequest(), done = false;
    function finish(status) {
      if (done) return;
      done = true;
      var data = null;
      try { data = JSON.parse(x.responseText); } catch (e) { /* empty or not JSON */ }
      cb(status, data, x);
    }
    x.open(method, url, true);
    x.timeout = 15000;
    Object.keys(headers).forEach(function (h) { x.setRequestHeader(h, headers[h]); });
    x.onload = function () { finish(x.status); };
    x.onerror = x.ontimeout = function () { finish(0); };
    x.send(body);
  }

  function token(cb) {
    if (auth.access && Date.now() < auth.until) { cb(null, auth.access); return; }
    request('POST', TOKENS, { 'Content-Type': 'application/x-www-form-urlencoded' },
      'grant_type=refresh_token&refresh_token=' + encodeURIComponent(auth.refresh) + '&client_id=' + encodeURIComponent(KEY.clientId),
      function (status, d) {
        if (status === 200 && d && d.access_token) {
          auth.access = d.access_token;
          auth.until = Date.now() + (d.expires_in - 60) * 1000;
          if (d.refresh_token) auth.refresh = d.refresh_token; // the old one stops working
          kit.save(AUTH, auth);
          cb(null, auth.access);
        } else if (d && d.error === 'invalid_grant') { // ran out (after 6 months), or access was removed
          auth.over = true;
          kit.save(AUTH, auth);
          cb('signed out');
        } else cb('sign-in: HTTP ' + status);
      });
  }

  var waitUntil = 0; // Spotify asked for a pause
  function ask(path, cb, again) {
    token(function (err, access) {
      if (err) { cb(err); return; }
      request('GET', API + path, { Authorization: 'Bearer ' + access }, null, function (status, d, x) {
        if (status === 200) cb(null, d);
        else if (status === 204) cb(null, null); // nothing is playing anywhere
        else if (status === 401 && !again) { auth.until = 0; ask(path, cb, true); }
        else {
          if (status === 429) {
            var quota = d && JSON.stringify(d).indexOf('QUOTA_EXCEEDED') !== -1;
            waitUntil = Date.now() + (quota ? 3600 : Math.max(30, +x.getResponseHeader('Retry-After') || 0)) * 1000;
          }
          cb('HTTP ' + status);
        }
      });
    });
  }

  /* ---------------- what is playing ---------------- */

  function picture(images, size) { // the smallest one that is big enough
    var best = '';
    (images || []).forEach(function (i) { if (!best || !i.width || i.width >= size) best = i.url; });
    return best;
  }
  function song(t, size) { // a track or a podcast episode
    return { id: t.id || t.uri || t.name, title: t.name || '',
      by: t.show ? t.show.name : (t.artists || []).map(function (a) { return a.name; }).join(', '),
      art: picture(t.images || (t.album && t.album.images) || (t.show && t.show.images), size) };
  }

  var recent = [], recentAt = 0;
  function fetch(done) {
    if (demo) { done(null, sample(demo)); return; }
    if (!KEY || auth.over) { done(null, { signIn: KEY ? 'again' : 'first' }); return; }
    if (Date.now() < waitUntil) { done('waiting for Spotify'); return; }
    var asked = Date.now();
    function fail(err) { if (auth.over) done(null, { signIn: 'again' }); else done(err); }
    ask('?additional_types=track,episode', function (err, p) {
      if (err) { fail(err); return; }
      if (p && p.is_playing && p.item) {
        var now = song(p.item, 180);
        now.where = p.device ? p.device.name : '';
        now.length = p.item.duration_ms;
        now.pos = p.progress_ms || 0;
        now.t = (asked + Date.now()) / 2; // when that position was true
        recentAt = 0; // the list will have changed by the time this stops
        done(null, { now: now, recent: recent });
        return;
      }
      if (Date.now() - recentAt < 5 * 60000) { done(null, { recent: recent }); return; }
      ask('/recently-played?limit=12', function (err2, r) {
        if (err2) { fail(err2); return; }
        var seen = {};
        recent = ((r && r.items) || []).map(function (i) { return song(i.track, 64); })
          .filter(function (s) { return seen[s.id] ? false : (seen[s.id] = true); }).slice(0, 3);
        recentAt = Date.now();
        done(null, { recent: recent });
      });
    });
  }

  // Ask again when the song should be over, or in 10 s in case it was paused or skipped.
  function every(d) {
    if (!d || d.signIn) return 5 * 60000;
    if (d.now) return Math.max(1500, Math.min(10000, d.now.length - position(d.now) + 1000));
    return 20000;
  }

  function position(n) { return n.pos + Date.now() - n.t; }

  /* ---------------- drawing ----------------
   * The box is only redrawn when the song changes. In between, the bar and time move once a
   * second and the picture beside the cover changes up to eight times a second, as a small image
   * in steps, which is cheap on the TV (see aquarium.js). Covers are shown whole, with nothing over them. */

  var P = window.HomePixels;
  var LOGO = '<img class="sp-logo" src="art/spotify.svg" width="87" height="26">';
  // spotify: { header: false } in settings.js leaves out the logo and device name, for a bigger cover.
  var PLAIN = ((window.HOME_SETTINGS || {}).spotify || {}).header === false;
  var COVER = PLAIN ? { big: 180, small: 152 } : { big: 140, small: 112 }; // small: two-line titles
  var TUCK = 16;     // how much of the record stays behind the cover
  var TURN = 16;     // pictures in one turn of the label: 2 seconds
  var data = null, live = null, timer = null, beat = 0;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function time(ms) { var s = Math.max(0, Math.floor(ms / 1000)), m = s % 60; return Math.floor(s / 60) + ':' + (m < 10 ? '0' : '') + m; }
  function head(aside) {
    if (PLAIN) return '<div class="w-label">' + esc(aside || 'Spotify') + '</div>';
    return '<div class="sp-head">' + LOGO + '<span>' + esc(aside) + '</span></div>';
  }
  function art(s, size) {
    return '<div class="sp-art" style="width:' + size + 'px;height:' + size + 'px">' +
      (s.art ? '<img crossorigin="anonymous" src="' + esc(s.art) + '">' : '') + '</div>';
  }
  function note(text) { return '<div class="w-empty">' + text + '</div>'; }

  function playing() { // the last answer, unless it is out of date
    var n = data && data.now;
    return n && position(n) < n.length + 15000 && Date.now() - data.at < 5 * 60000 ? n : null;
  }

  function draw(box) {
    var n = playing(), list = (data && data.recent) || [], look;
    if (data && data.signIn) look = 'sign-in ' + data.signIn;
    else if (n) look = 'now ' + n.id + n.where;
    else look = 'recent ' + list.map(function (s) { return s.id; }).join();
    if (box.getAttribute('data-look') !== look) {
      box.setAttribute('data-look', look);
      prop = null;
      if (data && data.signIn) {
        box.innerHTML = head('') + note(data.signIn === 'again' ? 'Time to sign in again:<br>run spotify_login.py on your computer.' : 'Sign in with spotify_login.py on your computer to see your music.');
      } else if (n) {
        box.innerHTML = (PLAIN ? '' : head(n.where)) + '<div class="sp-now' + (PLAIN ? ' plain' : '') + '">' + art(n, COVER.big) +
          '<div class="sp-title">' + esc(n.title) + '</div><div class="sp-by">' + esc(n.by) + '</div>' +
          '<div class="sp-bar"><div></div></div><div class="sp-times"><span></span><span>' + time(n.length) + '</span></div></div>';
        fitTitle(box);
      } else if (list.length) {
        box.innerHTML = head('Recently played') + list.map(function (s) {
          return '<div class="sp-row">' + art(s, 64) + '<div class="sp-text"><div class="sp-title">' + esc(s.title) + '</div><div class="sp-by">' + esc(s.by) + '</div></div></div>';
        }).join('');
      } else box.innerHTML = head('') + note(data ? 'Nothing playing right now.' : 'Your music shows up once the TV is online.');
      colour(box, look, n ? n.art : list.length && !data.signIn ? list[0].art : '', !!n);
    }
    if (n) moveBar(box, n);
    return !!n;
  }

  // Long titles: slightly smaller first, then two lines with a smaller cover.
  function fitTitle(box) {
    var now = box.querySelector('.sp-now'), title = now.querySelector('.sp-title');
    function tooLong() { return title.scrollWidth > title.clientWidth; }
    if (!tooLong()) return;
    now.classList.add('mid');
    if (!tooLong()) return;
    now.classList.add('long');
    now.querySelector('.sp-art').style.width = now.querySelector('.sp-art').style.height = COVER.small + 'px';
  }

  function moveBar(box, n) {
    var at = Math.min(position(n), n.length), bar = box.querySelector('.sp-bar > div'), text = time(at);
    bar.style.width = Math.round(at / n.length * 346) + 'px';
    var label = box.querySelector('.sp-times span');
    if (label.textContent !== text) label.textContent = text;
  }

  /* ---------------- colours from the cover ---------------- */

  var seen = {}; // cover address -> colours

  function hsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
    var h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
  }
  function rgbOf(h, s, l) {
    function f(n) { var k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }
    return [f(0), f(8), f(4)];
  }

  // The cover's strongest colour and a second one that goes with it, as [hue, saturation].
  function palette(img) {
    var N = 24, c = document.createElement('canvas'), d, bins = [], colourful = 0;
    c.width = c.height = N;
    var ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, N, N);
    d = ctx.getImageData(0, 0, N, N).data; // throws if the picture may not be read
    for (var i = 0; i < d.length; i += 4) {
      var v = hsl([d[i], d[i + 1], d[i + 2]]), strength = v[1] * (1 - Math.abs(2 * v[2] - 1)), k = Math.floor(v[0] / 30);
      colourful += strength;
      var b = bins[k] || (bins[k] = { w: 0, h: 0, s: 0 });
      b.w += strength; b.h += v[0] * strength; b.s += v[1] * strength;
    }
    var list = bins.filter(function (x) { return x && x.w > 0; }).sort(function (x, y) { return y.w - x.w; });
    if (colourful / (N * N) < 0.05) return { a: [230, 0.06], b: [40, 0.1] }; // black and white
    function tone(x) { return [x.h / x.w, x.s / x.w]; }
    return { a: tone(list[0]), b: list[1] && list[1].w > list[0].w * 0.12 ? tone(list[1]) : tone(list[0]) };
  }

  function colour(box, look, src, spin) {
    var img = box.querySelector('.sp-art img');
    function use(c) {
      if (box.getAttribute('data-look') !== look) return; // another song by now
      if (c) {
        var s = Math.min(c.a[1], 0.6);
        box.style.background = 'linear-gradient(160deg,rgb(' + rgbOf(c.a[0], s, 0.27) + '),rgb(' + rgbOf(c.a[0], s, 0.1) + '))';
      } else box.style.background = '';
      if (spin) addWhenIdle(box, look, c || { a: [230, 0.06], b: [40, 0.1] });
    }
    if (!img) { use(null); return; }
    if (seen[src]) use(seen[src]); // otherwise the last song's colour stays until this cover is in
    [].forEach.call(box.querySelectorAll('.sp-art img'), function (pic) {
      pic.onerror = function () { // not readable, or not there: try it as a plain picture, then leave the space empty
        if (pic.hasAttribute('crossorigin')) { var u = pic.src; pic.removeAttribute('crossorigin'); pic.src = u; }
        else pic.style.display = 'none';
        if (pic === img) use(null);
      };
    });
    img.onload = function () {
      if (seen[src]) return;
      try { seen[src] = palette(img); } catch (e) { use(null); return; }
      use(seen[src]);
    };
  }

  /* ---------------- the animated part beside the cover ----------------
   * Five looks, a different one for each song: a record, a cassette, equalizer bars, a cat in
   * headphones and a night drive. Each is a strip of pixel pictures shown one at a time. */

  var NAMES = ['record', 'cassette', 'bars', 'cat', 'drive'];
  var LOOK_KEY = 'home.spotify.look.v1';
  var LOOKS = (((window.HOME_SETTINGS || {}).spotify || {}).looks || NAMES).filter(function (x) { return NAMES.indexOf(x) !== -1; });
  if (!LOOKS.length) LOOKS = NAMES;
  var wanted = !kit.onTV && /[?&]look=(\w+)/.exec(location.search); // preview only: ?look=cat
  var turnOf = kit.load(LOOK_KEY, null) || { song: '', look: '' };

  function nextLook(by) { return LOOKS[(LOOKS.indexOf(turnOf.look) + by + LOOKS.length * 2) % LOOKS.length]; }
  function lookFor(song) { // the same song keeps its look
    if (wanted && NAMES.indexOf(wanted[1]) !== -1) { turnOf.look = wanted[1]; wanted = null; turnOf.song = song; }
    if (turnOf.song !== song || LOOKS.indexOf(turnOf.look) === -1) {
      turnOf = { song: song, look: turnOf.look ? nextLook(1) : LOOKS[0] };
      kit.save(LOOK_KEY, turnOf);
    }
    return turnOf.look;
  }

  // Left and right while the square is highlighted: another look for this song.
  function change(by) {
    if (!prop || LOOKS.length < 2) return;
    turnOf.look = nextLook(by);
    kit.save(LOOK_KEY, turnOf);
    prop.box.parentNode.removeChild(prop.box);
    prop = null;
    addProp(live, tones);
  }

  function strip(w, h, px, paint) { // a small picture, scaled up by CSS
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
    paint(function (x, y, v) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      var i = (y * w + x) * 4;
      img.data[i] = v[0]; img.data[i + 1] = v[1]; img.data[i + 2] = v[2]; img.data[i + 3] = 255;
    });
    ctx.putImageData(img, 0, 0);
    var out = P.toImg(c);
    out.style.cssText = 'width:' + w * px + 'px;height:' + h * px + 'px';
    return out;
  }

  // Frames of a w x h picture, one under the other. paint(set, frame) draws one of them.
  function film(w, h, px, frames, paint) {
    var box = P.el('div', 'sp-film', 'width:' + w * px + 'px;height:' + h * px + 'px');
    var img = strip(w, h * frames, px, function (set) {
      for (var f = 0; f < frames; f++) (function (f) {
        paint(function (x, y, v) { if (Math.round(y) >= 0 && Math.round(y) < h) set(x, Math.round(y) + f * h, v); }, f);
      })(f);
    });
    box.appendChild(img);
    var at = 0;
    return { box: box, go: function (f) { if (f !== at) { at = f; img.style.transform = 'translate(0,' + -f * h * px + 'px)'; } } };
  }

  function rect(set, x, y, w, h, v) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) set(x + i, y + j, v); }
  function disc(set, cx, cy, rx, ry, v) {
    for (var y = Math.floor(cy - ry); y <= cy + ry; y++) for (var x = Math.floor(cx - rx); x <= cx + rx; x++) {
      var dx = (x - cx) / (rx + 0.25), dy = (y - cy) / (ry + 0.25);
      if (dx * dx + dy * dy <= 1) set(x, y, v);
    }
  }

  // Each returns { box, left, top, slide, go(beat) }; a beat is an eighth of a second.
  var DRAW = {
    record: function (size, col) {
      var n = size / P.PX, mid = (n - 1) / 2, L = Math.round(n * 0.4), lm;
      if (L % 2 !== n % 2) L++; // so that the label sits exactly in the middle
      lm = (L - 1) / 2;
      var wrap = P.el('div', '', 'width:' + size + 'px;height:' + size + 'px');
      wrap.appendChild(strip(n, n, P.PX, function (set) {
        for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
          var dx = x - mid, dy = y - mid, r = Math.sqrt(dx * dx + dy * dy), ring = Math.round(r) % 3 === 0;
          if (r > mid + 0.3) continue;
          var shine = Math.abs(Math.sin(Math.atan2(dy, dx) + 0.75)) < 0.22; // light catching the grooves
          set(x, y, r > mid - 0.9 ? [44, 44, 54] : shine ? (ring ? [78, 78, 92] : [54, 54, 66]) : ring ? [31, 31, 39] : [20, 20, 26]);
        }
      }));
      var label = film(L, L, P.PX, TURN, function (set, f) {
        var a = f / TURN * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
        for (var y = 0; y < L; y++) for (var x = 0; x < L; x++) {
          var dx = x - lm, dy = y - lm, r = Math.sqrt(dx * dx + dy * dy);
          if (r > lm + 0.3) continue;
          var u = dx * cos + dy * sin, v = dy * cos - dx * sin; // turned back to the label's own position
          var c = r < 1.2 ? [12, 12, 16] : r > lm - 0.8 ? P.darken(col.main, 0.3) : col.main;
          if (r >= 1.2 && r <= lm - 0.8 && v < -lm * 0.3) c = col.second;              // a band across the top
          if (r <= lm - 1.5 && v > lm * 0.35 && v < lm * 0.6 && Math.abs(u) < lm * 0.5) c = P.darken(col.main, 0.35); // small print
          set(x, y, c);
        }
      });
      label.box.style.position = 'absolute';
      label.box.style.left = label.box.style.top = (n - L) / 2 * P.PX + 'px';
      wrap.appendChild(label.box);
      return { box: wrap, left: size - TUCK, top: 0, slide: true, go: function (b) { label.go(b % TURN); } };
    },

    cassette: function (size, col) {
      var W = 38, H = 26, shell = [40, 41, 50], edge = [66, 67, 80], hub = [232, 228, 218], px = P.PX;
      var tape = film(W, H, px, TURN, function (set, f) {
        rect(set, 1, 0, W - 2, H, shell); rect(set, 0, 1, W, H - 2, shell);
        rect(set, 1, 0, W - 2, 1, edge);
        [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]].forEach(function (p) { set(p[0], p[1], edge); }); // screws
        rect(set, 4, 3, W - 8, 15, col.main);                       // the label
        rect(set, 4, 3, W - 8, 4, [238, 233, 222]);
        rect(set, 6, 4, 15, 1, [120, 116, 110]); rect(set, 23, 4, 7, 1, [170, 165, 156]); // handwriting
        rect(set, 4, 15, W - 8, 1, col.second); rect(set, 4, 17, W - 8, 1, col.second);
        rect(set, 9, 8, 20, 6, [18, 18, 23]);                        // the window, and the tape on each reel
        disc(set, 12, 11, 5, 2.6, [58, 42, 36]);
        rect(set, 16, 9, 6, 4, [30, 30, 38]);
        [[12, 11], [26, 11]].forEach(function (p) {
          disc(set, p[0], p[1], 3, 3, hub);
          var a = f / TURN * Math.PI * 2; // one dark bar across each hub, turning
          for (var k = -2; k <= 2; k++) set(p[0] + Math.cos(a) * k, p[1] + Math.sin(a) * k, shell);
        });
        for (var y = 0; y < 5; y++) rect(set, 9 - (y >> 1), H - 5 + y, 20 + (y >> 1) * 2, 1, [52, 53, 64]); // the foot
        [13, 24].forEach(function (x) { rect(set, x, H - 3, 2, 2, [16, 16, 20]); });
      });
      return { box: tape.box, w: W * px, h: H * px, slide: true, go: function (b) { tape.go(b % TURN); } };
    },

    bars: function (size, col) {
      var px = P.PX, W = 35, H = Math.floor(size / px / 3) * 3 - 1, rows = (H + 1) / 3, FR = 32;
      var eq = film(W, H, px, FR, function (set, f) {
        var t = f / FR * Math.PI * 2;
        for (var b = 0; b < 6; b++) {
          // Whole numbers of waves, so that the last picture leads back to the first.
          var v = 0.5 + 0.24 * Math.sin(t * (1 + b % 3) + b * 1.9) + 0.14 * Math.sin(t * (4 - b % 2) + b * 2.7) - Math.abs(b - 2) * 0.05;
          var on = Math.max(1, Math.min(rows, Math.round(v * rows)));
          for (var r = 0; r < rows; r++) {
            var c = P.mix(col.main, col.second, r / (rows - 1));
            if (r === on - 1) c = P.lighten(c, 0.35);
            rect(set, b * 6, H - 2 - r * 3, 5, 2, r < on ? c : P.mix(col.dark, [255, 255, 255], 0.07));
          }
        }
      });
      return { box: eq.box, w: W * px, h: H * px, low: true, go: function (b) { eq.go(b % FR); } };
    },

    cat: function (size, col) {
      var W = 36, H = 35, px = size >= H * P.PX ? P.PX : 3;
      var fur = [226, 140, 62], stripe = [190, 104, 40], cream = [250, 226, 192], line = [58, 34, 30], pink = [226, 130, 126];
      var cat = film(W, H, px, 16, function (set, f) {
        var down = f % 4 < 2 ? 1 : 0, lean = f % 8 < 4 ? 0 : 1, sway = [0, 1, 2, 1][f >> 2];   // nods on every beat
        // tail
        for (var i = 0; i < 9; i++) rect(set, 27 + Math.min(i, 4) - (i > 6 ? 1 : 0) + (i > 4 ? sway - 1 : 0), 31 - i, 3, 2, i > 6 ? cream : i % 3 === 1 ? stripe : fur);
        // body and paws
        disc(set, 17, 28, 9, 7, fur); rect(set, 8, 29, 19, 6, fur);
        disc(set, 17, 29, 4.5, 5, cream);
        rect(set, 8, 27, 3, 1, stripe); rect(set, 8, 30, 2, 1, stripe); rect(set, 24, 27, 3, 1, stripe); rect(set, 25, 30, 2, 1, stripe);
        rect(set, 11, 32, 5, 3, cream); rect(set, 19, 32, 5, 3, cream);
        [13, 21].forEach(function (x) { set(x, 34, stripe); });
        // head
        var x = lean, y = down;
        function R(a, b, w, h, c) { rect(set, a + x, b + y, w, h, c); }
        for (var e = 0; e < 6; e++) { R(8, 3 + e, e + 2, 1, fur); R(25 - e - 1, 3 + e, e + 2, 1, fur); }
        for (e = 0; e < 3; e++) { R(9, 6 + e, e + 1, 1, pink); R(24 - e, 6 + e, e + 1, 1, pink); }
        disc(set, 16.5 + x, 14 + y, 10, 8, fur);
        R(15, 6, 1, 4, stripe); R(17, 6, 1, 5, stripe); R(19, 6, 1, 4, stripe);
        disc(set, 16.5 + x, 18 + y, 5, 3, cream);
        R(10, 14, 4, 1, line); R(9, 15, 1, 1, line); R(14, 15, 1, 1, line);    // happy, closed eyes
        R(20, 14, 4, 1, line); R(19, 15, 1, 1, line); R(24, 15, 1, 1, line);
        R(16, 16, 2, 1, pink); R(15, 18, 1, 1, line); R(18, 18, 1, 1, line); R(16, 17, 2, 1, line);
        // headphones
        for (var by = 0; by < 12; by++) for (var bx = 0; bx < 34; bx++) {
          var q = Math.sqrt(Math.pow((bx - 16.5) / 12, 2) + Math.pow((by - 11) / 10, 2));
          if (q <= 1.02 && q > 0.82) R(bx, by, 1, 1, q > 0.92 ? col.main : P.darken(col.main, 0.35));
        }
        R(4, 11, 4, 8, col.main); R(3, 12, 1, 6, P.darken(col.main, 0.3)); R(7, 12, 1, 6, col.second);
        R(26, 11, 4, 8, col.main); R(30, 12, 1, 6, P.darken(col.main, 0.3)); R(26, 12, 1, 6, col.second);
        // a note floating up
        var ny = 9 - (f >> 1), nx = 32 + (f >> 2) % 2;
        if (f < 14) { rect(set, nx + 1, ny, 1, 5, col.second); rect(set, nx + 1, ny, 2, 1, col.second); rect(set, nx, ny + 4, 2, 2, col.second); }
      });
      return { box: cat.box, w: W * px, h: H * px, low: true, go: function (b) { cat.go(b % 16); } };
    },

    drive: function (size, col) {
      var px = P.PX, W = 38, H = size / px, hz = Math.round(H * 0.58), mid = (W - 1) / 2;
      var night = P.mix(col.dark, [10, 10, 26], 0.5), road = film(W, H, px, 8, function (set, f) {
        var x, y;
        for (y = 0; y < hz; y++) for (x = 0; x < W; x++) set(x, y, P.dither(x, y, y / hz % 0.25 * 4) ? P.mix(night, col.main, Math.min(1, (Math.floor(y / hz * 4) + 1) / 5)) : P.mix(night, col.main, Math.floor(y / hz * 4) / 5));
        [[4, 3], [12, 6], [31, 4], [25, 2], [35, 9], [7, 11]].forEach(function (s, i) { if (s[1] < hz - 12) set(s[0], s[1], i === 2 && f < 2 ? night : [235, 235, 250]); });
        var r = Math.round(H * 0.25), sy = hz - Math.round(r * 0.45);                       // the sun, with gaps near the horizon
        for (y = sy - r; y < hz; y++) for (x = 0; x < W; x++) {
          var dx = x - mid, dy = y - sy;
          if (dx * dx + dy * dy <= r * r + 1 && !(dy > -1 && (hz - y) % 3 === 0)) set(x, y, P.mix(P.lighten(col.second, 0.3), col.second, (dy + r) / (r * 1.5)));
        }
        for (x = 0; x < W; x++) {                                                           // hills
          var hill = Math.round(2.2 + 2 * Math.sin(x * 0.42 + 1) + 1.5 * Math.sin(x * 0.9) + Math.abs(x - mid) * 0.12);
          for (y = 0; y < hill; y++) set(x, hz - 1 - y, P.darken(night, 0.35));
        }
        for (y = hz; y < H; y++) {
          var d = (y - hz + 1) / (H - hz), wide = 2 + d * 15, z = (1 / d + f / 8 * 1) ;
          var band = ((1.6 / d + f / 8) % 1 + 1) % 1;
          for (x = 0; x < W; x++) {
            var off = Math.abs(x - mid), c = off < wide ? [30, 30, 40] : band < 0.5 ? P.mix(night, col.main, 0.22) : P.mix(night, col.main, 0.38);
            if (off >= wide && off < wide + 1 + d) c = P.lighten(col.main, 0.25);
            if (off < 0.4 + d * 0.7 && band < 0.5) c = [236, 226, 190];
            set(x, y, c);
          }
        }
        // the car from behind, a little bounce in it
        var cy = H - 12 + (f === 3 ? 1 : 0), body = P.mix(col.second, [20, 20, 26], 0.25), cx = Math.round(mid) - 8;
        rect(set, cx + 4, cy, 9, 1, body); rect(set, cx + 3, cy + 1, 11, 3, [24, 26, 38]); rect(set, cx + 3, cy + 1, 1, 3, body); rect(set, cx + 13, cy + 1, 1, 3, body);
        rect(set, cx + 1, cy + 4, 15, 4, body); rect(set, cx, cy + 5, 17, 2, body);
        rect(set, cx + 1, cy + 5, 4, 2, [255, 64, 64]); rect(set, cx + 12, cy + 5, 4, 2, [255, 64, 64]);
        rect(set, cx + 7, cy + 5, 3, 2, [230, 228, 216]);
        rect(set, cx + 1, cy + 8, 15, 1, P.darken(body, 0.5)); rect(set, cx + 1, cy + 9, 3, 2, [10, 10, 14]); rect(set, cx + 13, cy + 9, 3, 2, [10, 10, 14]);
      });
      road.box.style.borderRadius = '8px';
      return { box: road.box, w: W * px, h: size, go: function (b) { road.go(b % 8); } };
    }
  };

  var prop = null, tones = null;

  function addProp(box, c) {
    var now = box.querySelector('.sp-now'), size = now.querySelector('.sp-art').offsetWidth, n = data.now;
    tones = c;
    var p = DRAW[lookFor(n ? n.id : '')](size, {
      main: rgbOf(c.a[0], Math.min(c.a[1], 0.75), 0.46), second: rgbOf(c.b[0], Math.min(c.b[1], 0.8), 0.72), dark: rgbOf(c.a[0], Math.min(c.a[1], 0.6), 0.12)
    });
    if (p.left === undefined) { // in the middle of the room that is left, or standing at the bottom
      p.left = size + Math.max(12, Math.round((346 - size - p.w) / 2 + 4));
      p.left = Math.min(p.left, 346 - p.w);
      p.top = p.low ? size - p.h : Math.round((size - p.h) / 2);
    }
    p.box.classList.add('sp-prop');
    p.x = p.slide ? Math.max(0, size - 170) : p.left;
    p.place = function () { p.box.style.transform = 'translate(' + p.x + 'px,' + p.top + 'px)'; };
    p.place();
    now.insertBefore(p.box, now.firstChild); // behind the cover
    prop = p;
  }

  // Drawing one takes the TV about 0.1 s, so wait for a pause in key presses.
  function addWhenIdle(box, look, c) {
    if (prop || live !== box || box.getAttribute('data-look') !== look) return;
    if (Date.now() - kit.lastKeyAt() < 600) { setTimeout(function () { addWhenIdle(box, look, c); }, 300); return; }
    addProp(box, c);
  }

  function turn() {
    if (prop.x < prop.left) { // slides out from behind the cover first
      prop.x = Math.min(prop.left, prop.x + 20);
      prop.place();
    }
    prop.go(beat);
  }

  function tick() {
    if (!live || !document.body.contains(live)) { clearInterval(timer); timer = null; return; }
    if (document.hidden || !kit.onScreen()) return;
    beat++;
    if (prop) turn();
    if (beat % 8) return;
    var n = playing();
    if (n && Date.now() - kit.lastKeyAt() < 1200) { // remote in use: keep the time moving, leave bigger changes for later
      if (live.querySelector('.sp-bar')) moveBar(live, n);
      return;
    }
    if (!draw(live)) { clearInterval(timer); timer = null; }
  }

  function update(box) {
    live = box;
    var on = draw(box);
    if (on && !timer) timer = setInterval(tick, 125);
  }

  /* ---------------- samples, for the preview and test builds ---------------- */

  function sample(kind) {
    function cover(sky, glow, low) {
      var bars = [0, 1, 2, 3, 4].map(function (i) { return '<rect y="' + (190 + i * 24) + '" width="300" height="' + (6 + i * 3) + '" fill="' + low + '"/>'; }).join('');
      return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="' + sky + '"/><circle cx="150" cy="170" r="76" fill="' + glow + '"/>' + bars + '</svg>');
    }
    var list = [{ id: 'a', title: 'Paper Lanterns', by: 'The Sample Band', art: cover('#c2452d', '#f2b05e', '#3b1d2e') },
      { id: 'b', title: 'We Were Always Going to Find the Ocean (Live Version)', by: 'Someone, Someone Else, A Third Person', art: cover('#1d5f7a', '#8fd3c7', '#0e2338') },
      { id: 'c', title: 'Slow Train to the Mountains', by: 'Example Trio', art: cover('#55585c', '#dddddd', '#1b1b1d') }];
    if (kind === 'signin') return { signIn: 'first' };
    if (kind === 'empty') return { recent: [] };
    if (kind === 'recent') return { recent: list };
    var s = list[kind === 'long' ? 1 : kind === 'grey' ? 2 : 0];
    return { recent: list, now: { id: s.id, title: s.title, by: s.by, art: s.art, where: 'iPhone', length: 222000, pos: 71000, t: Date.now() } };
  }

  return { build: function () {}, update: update, fetch: fetch, every: every, change: change,
    use: function (d) { data = d; if (d && d.recent && !recent.length) recent = d.recent; } };
};
