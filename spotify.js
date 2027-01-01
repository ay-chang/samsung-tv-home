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
   * second and the record's label turns eight times a second, as a small image in steps, which
   * is cheap on the TV (see aquarium.js). Covers are shown whole, with nothing over them. */

  var P = window.HomePixels;
  var LOGO = '<img class="sp-logo" src="art/spotify.svg" width="87" height="26">';
  // spotify: { header: false } in settings.js leaves out the logo and device name, for a bigger cover.
  var PLAIN = ((window.HOME_SETTINGS || {}).spotify || {}).header === false;
  var COVER = PLAIN ? { big: 180, small: 152 } : { big: 140, small: 112 }; // small: two-line titles
  var TUCK = 16;     // how much of the record stays behind the cover
  var TURN = 16;     // pictures in one turn of the label: 2 seconds
  var data = null, live = null, timer = null, beat = 0, record = null;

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
      record = null;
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
      if (spin && !record) addRecord(box, c || { a: [230, 0.06], b: [40, 0.1] });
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

  /* ---------------- the record ---------------- */

  function strip(w, h, paint) { // a small picture, scaled up by CSS
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
    paint(function (x, y, v) { var i = (y * w + x) * 4; img.data[i] = v[0]; img.data[i + 1] = v[1]; img.data[i + 2] = v[2]; img.data[i + 3] = 255; });
    ctx.putImageData(img, 0, 0);
    var out = P.toImg(c);
    out.style.cssText = 'width:' + w * P.PX + 'px;height:' + h * P.PX + 'px';
    return out;
  }

  function addRecord(box, c) {
    var now = box.querySelector('.sp-now'), size = now.querySelector('.sp-art').offsetWidth, n = size / P.PX, mid = (n - 1) / 2;
    var L = Math.round(n * 0.4), lm; // the label, in art pixels
    if (L % 2 !== n % 2) L++;        // so that it sits exactly in the middle
    lm = (L - 1) / 2;
    var main = rgbOf(c.a[0], Math.min(c.a[1], 0.75), 0.46), second = rgbOf(c.b[0], Math.min(c.b[1], 0.8), 0.72);
    var wrap = P.el('div', 'sp-record', 'width:' + size + 'px;height:' + size + 'px');
    wrap.appendChild(strip(n, n, function (set) {
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        var dx = x - mid, dy = y - mid, r = Math.sqrt(dx * dx + dy * dy), ring = Math.round(r) % 3 === 0;
        if (r > mid + 0.3) continue;
        var shine = Math.abs(Math.sin(Math.atan2(dy, dx) + 0.75)) < 0.22; // light catching the grooves
        set(x, y, r > mid - 0.9 ? [44, 44, 54] : shine ? (ring ? [78, 78, 92] : [54, 54, 66]) : ring ? [31, 31, 39] : [20, 20, 26]);
      }
    }));
    var label = P.el('div', 'sp-label', 'width:' + L * P.PX + 'px;height:' + L * P.PX + 'px;left:' + (n - L) / 2 * P.PX + 'px;top:' + (n - L) / 2 * P.PX + 'px');
    var turning = strip(L, L * TURN, function (set) {
      for (var f = 0; f < TURN; f++) {
        var a = f / TURN * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
        for (var y = 0; y < L; y++) for (var x = 0; x < L; x++) {
          var dx = x - lm, dy = y - lm, r = Math.sqrt(dx * dx + dy * dy);
          if (r > lm + 0.3) { continue; }
          var u = dx * cos + dy * sin, v = dy * cos - dx * sin; // turned back to the label's own position
          var col = r < 1.2 ? [12, 12, 16] : r > lm - 0.8 ? P.darken(main, 0.3) : main;
          if (r >= 1.2 && r <= lm - 0.8 && v < -lm * 0.3) col = second;              // a band across the top
          if (r <= lm - 1.5 && v > lm * 0.35 && v < lm * 0.6 && Math.abs(u) < lm * 0.5) col = P.darken(main, 0.35); // small print
          set(x, f * L + y, col);
        }
      }
    });
    label.appendChild(turning);
    wrap.appendChild(label);
    now.insertBefore(wrap, now.firstChild); // behind the cover
    record = { box: wrap, label: turning, step: L * P.PX, x: 0, out: size - TUCK, f: 0 };
  }

  function turn() {
    if (record.x < record.out) { // slides out of the sleeve first
      record.x = Math.min(record.out, record.x + 20);
      record.box.style.transform = 'translate(' + record.x + 'px,0)';
    }
    record.f = (record.f + 1) % TURN;
    record.label.style.transform = 'translate(0,' + -record.f * record.step + 'px)';
  }

  function tick() {
    if (!live || !document.body.contains(live)) { clearInterval(timer); timer = null; return; }
    if (document.hidden || !kit.onScreen()) return;
    if (record) turn();
    if (++beat % 8) return;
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

  return { build: function () {}, update: update, fetch: fetch, every: every,
    use: function (d) { data = d; if (d && d.recent && !recent.length) recent = d.recent; } };
};
