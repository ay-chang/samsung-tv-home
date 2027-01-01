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
        var now = song(p.item, 190);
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
   * The box is only redrawn when the song changes; in between just the bar and time move. */

  var LOGO = '<img class="sp-logo" src="art/spotify.svg" width="87" height="26">';
  // spotify: { header: false } in settings.js leaves out the logo and device name, for a bigger cover.
  var PLAIN = ((window.HOME_SETTINGS || {}).spotify || {}).header === false;
  var COVER = PLAIN ? 190 : 172;
  var data = null, live = null, timer = null;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function time(ms) { var s = Math.max(0, Math.floor(ms / 1000)), m = s % 60; return Math.floor(s / 60) + ':' + (m < 10 ? '0' : '') + m; }
  function head(aside) {
    if (PLAIN) return '<div class="w-label">' + esc(aside || 'Spotify') + '</div>';
    return '<div class="sp-head">' + LOGO + '<span>' + esc(aside) + '</span></div>';
  }
  function art(s, size) {
    return '<div class="sp-art" style="width:' + size + 'px;height:' + size + 'px">' +
      (s.art ? '<img src="' + esc(s.art) + '" width="' + size + '" height="' + size + '">' : '') + '</div>';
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
      if (data && data.signIn) {
        box.innerHTML = head('') + note(data.signIn === 'again' ? 'Time to sign in again:<br>run spotify_login.py on your computer.' : 'Sign in with spotify_login.py on your computer to see your music.');
      } else if (n) {
        box.innerHTML = (PLAIN ? '<div class="sp-now plain">' : head(n.where) + '<div class="sp-now">') + art(n, COVER) + '<div class="sp-text"><div class="sp-title">' + esc(n.title) +
          '</div><div class="sp-by">' + esc(n.by) + '</div></div></div><div class="sp-bar"><div></div></div>' +
          '<div class="sp-times"><span></span><span>' + time(n.length) + '</span></div>';
      } else if (list.length) {
        box.innerHTML = head('Recently played') + list.map(function (s) {
          return '<div class="sp-row">' + art(s, 64) + '<div class="sp-text"><div class="sp-title">' + esc(s.title) + '</div><div class="sp-by">' + esc(s.by) + '</div></div></div>';
        }).join('');
      } else box.innerHTML = head('') + note(data ? 'Nothing playing right now.' : 'Your music shows up once the TV is online.');
    }
    if (n) moveBar(box, n);
    return !!n;
  }

  function moveBar(box, n) {
    var at = Math.min(position(n), n.length), bar = box.querySelector('.sp-bar > div'), text = time(at);
    bar.style.width = Math.round(at / n.length * 346) + 'px';
    var label = box.querySelector('.sp-times span');
    if (label.textContent !== text) label.textContent = text;
  }

  function tick() {
    if (!live || !document.body.contains(live)) { clearInterval(timer); timer = null; return; }
    if (document.hidden || !kit.onScreen() || Date.now() - kit.lastKeyAt() < 400) return;
    if (!draw(live)) { clearInterval(timer); timer = null; }
  }

  function update(box) {
    live = box;
    var on = draw(box);
    if (on && !timer) timer = setInterval(tick, 1000);
  }

  /* ---------------- samples, for the preview and test builds ---------------- */

  function sample(kind) {
    function cover(a, b) {
      return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="' + a + '"/><circle cx="5" cy="6" r="3" fill="' + b + '"/></svg>');
    }
    var list = [{ id: 'a', title: 'Paper Lanterns', by: 'The Sample Band', art: cover('#274060', '#f2b05e') },
      { id: 'b', title: 'A Rather Long Song Title That Has to Be Cut', by: 'Someone, Someone Else, A Third Person', art: cover('#6b2d3c', '#f5d5c0') },
      { id: 'c', title: 'Slow Train', by: 'Example Trio', art: cover('#1f4d3a', '#d8e2a8') }];
    if (kind === 'signin') return { signIn: 'first' };
    if (kind === 'empty') return { recent: [] };
    if (kind === 'recent') return { recent: list };
    var s = list[kind === 'long' ? 1 : 0];
    return { recent: list, now: { id: s.id, title: s.title, by: s.by, art: s.art, where: 'iPhone', length: 222000, pos: 71000, t: Date.now() } };
  }

  return { build: function () {}, update: update, fetch: fetch, every: every,
    use: function (d) { data = d; if (d && d.recent && !recent.length) recent = d.recent; } };
};
