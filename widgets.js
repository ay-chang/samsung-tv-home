/* Home widgets: weather, 7-day forecast, sun & moon, subway, scores, markets, headlines,
 * aquarium, street. Up to four spaces' worth show at once (the scenes take two), picked with
 * the Widgets tile. Each widget's data is fetched
 * only while it is shown, and widgets are redrawn only during a pause in key presses,
 * because a redraw takes this TV ~10-60 ms.
 * Same rules as app.js: ES2015 without newer syntax, for Chromium 76. */
window.HomeWidgets = function (kit) {
  'use strict';

  var DAYS = kit.DAYS, MONTHS = kit.MONTHS, DOT = kit.DOT, rgba = kit.rgba;
  var SPACES = 4; // across the top; most widgets take one space, the scenes two
  var CHOICE_KEY = 'home.widgets.v2';
  var SETTING_KEY = 'home.widgets.setting.v1'; // the settings.js list the saved choice started from

  /* ---------------- settings ----------------
   * Your own location, stations, teams and symbols go in settings.js (see
   * settings.example.js). Without it these defaults are used. */
  var SET = window.HOME_SETTINGS || {};

  // Only these coordinates leave the TV, sent to Open-Meteo (a free forecast service).
  var PLACE = SET.place || { name: 'Midtown', lat: 40.758, lon: -73.985 };

  // Stop ids are from the MTA's GTFS stops list; the last letter is the direction (N or S).
  var SUBWAY = SET.subway || {
    title: 'Downtown',
    stations: [
      { name: 'Times Sq · 42 St', stop: 'R16S', routes: ['N', 'Q'], feed: 'nyct%2Fgtfs-nqrw' },
      { name: 'Times Sq · 42 St', stop: '127S', routes: ['1', '2'], feed: 'nyct%2Fgtfs' }
    ]
  };

  // ESPN league paths and team abbreviations, as in site.api.espn.com/apis/site/v2/sports/<league>/teams/<abbr>
  var TEAMS = SET.teams || [
    { league: 'basketball/nba', abbr: 'ny', name: 'Knicks' },
    { league: 'hockey/nhl', abbr: 'nyr', name: 'Rangers' },
    { league: 'football/nfl', abbr: 'nyg', name: 'Giants' },
    { league: 'football/nfl', abbr: 'nyj', name: 'Jets' },
    { league: 'baseball/mlb', abbr: 'nyy', name: 'Yankees' },
    { league: 'baseball/mlb', abbr: 'nym', name: 'Mets' }
  ];

  // Yahoo Finance symbols and the names to show for them.
  var SYMBOLS = SET.markets || [['^GSPC', 'S&P 500'], ['^IXIC', 'Nasdaq'], ['^DJI', 'Dow'], ['BTC-USD', 'Bitcoin']];

  function listText(items) {
    return items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }
  var subwayRoutes = [];
  SUBWAY.stations.forEach(function (s) {
    s.routes.forEach(function (r) { if (subwayRoutes.indexOf(r) === -1) subwayRoutes.push(r); });
  });

  var CATALOG = [
    { id: 'weather', name: 'Weather', about: 'Now and the next few hours' },
    { id: 'subway', name: 'Subway', about: SUBWAY.title + ' trains (' + subwayRoutes.join(', ') + ')' },
    { id: 'scores', name: 'Scores', about: TEAMS.map(function (t) { return t.name || t.abbr.toUpperCase(); }).join(', ') },
    { id: 'markets', name: 'Markets', about: listText(SYMBOLS.map(function (s) { return s[1]; })) },
    { id: 'headlines', name: 'Top stories', about: 'The latest from The New York Times' },
    { id: 'spotify', name: 'Spotify', about: 'What is playing on your account, or your recent songs', opens: ['Spotify - Music and Podcasts', 'Spotify'] },
    { id: 'week', name: '7-day forecast', about: 'Highs and lows for the week ahead' },
    { id: 'sun', name: 'Sun & moon', about: 'Sunrise, sunset and the moon phase' },
    { id: 'aquarium', name: 'Aquarium', about: 'Pixel fish swimming around (double width)', size: 2 },
    { id: 'street', name: 'City street', about: 'A prewar block under the real sun and moon (double width)', size: 2 },
    { id: 'platform', name: 'Subway platform', about: 'Trains pull in when real ones are due (triple width, NYC)', size: 3 }
  ];
  // Widgets that draw themselves: built once, then only updated (the animated scenes and Spotify).
  var SPOTIFY = window.HomeSpotify(kit);
  var SCENES = { aquarium: window.HomeAquarium, street: window.HomeStreet, platform: window.HomePlatform, spotify: SPOTIFY };
  // Widgets shown until you pick your own with the Widgets tile (subway is NYC only).
  var DEFAULT_CHOICE = SET.widgets || ['weather', 'scores', 'markets', 'headlines'];

  var root = document.getElementById('widgets');
  var summary = document.getElementById('summary');
  var status = window.__homeWidgets = {}; // fetch results and timings, for the test builds

  function byId(id) { for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i]; return null; }
  function spacesUsed(list) {
    var n = 0;
    list.forEach(function (id) { n += byId(id).size || 1; });
    return n;
  }

  // Known widgets only, each once, as many as there is room for.
  function fit(list) {
    var out = [];
    list.forEach(function (id) {
      if (byId(id) && out.indexOf(id) === -1 && spacesUsed(out.concat(id)) <= SPACES) out.push(id);
    });
    return out;
  }

  var chosen = (function () {
    // Preview only: ?widgets=week,sun picks widgets from the address bar.
    var q = !kit.onTV && /[?&]widgets=([\w,]+)/.exec(location.search);
    var c = q ? q[1].split(',') : kit.load(CHOICE_KEY, null);
    // A new widgets list in settings.js wins over an older choice made on the TV.
    var setting = DEFAULT_CHOICE.join();
    if (!q && kit.load(SETTING_KEY, null) !== setting) { c = null; kit.save(CHOICE_KEY, null); kit.save(SETTING_KEY, setting); }
    return fit(Array.isArray(c) ? c : DEFAULT_CHOICE);
  })();

  // Preview only: ?at=2026-12-23T17:30 shows the street scene at that time.
  var previewTime = (function () {
    var m = !kit.onTV && /[?&]at=([\d\-T:]+)/.exec(location.search);
    return m ? new Date(m[1]).getTime() : null;
  })();

  /* ---------------- small helpers ---------------- */

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // "2026-12-20T18:00" (New York time) to a timestamp.
  function localTime(s) {
    return new Date(+s.substr(0, 4), +s.substr(5, 2) - 1, +s.substr(8, 2), +s.substr(11, 2), +s.substr(14, 2)).getTime();
  }
  function clockText(t, short) {
    var d = new Date(t), h = d.getHours(), m = d.getMinutes(), ap = h < 12 ? 'AM' : 'PM';
    if (short && m === 0) return ((h % 12) || 12) + ' ' + ap;
    return ((h % 12) || 12) + ':' + pad(m) + ' ' + ap;
  }
  function deg(t) { return Math.round(t) + '°'; }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function sameDay(a, b) { return ymd(new Date(a)) === ymd(new Date(b)); }
  function label(text, aside) {
    return '<div class="w-label">' + text + (aside ? '<span class="aside">' + aside + '</span>' : '') + '</div>';
  }
  function emptyNote(text) { return '<div class="w-empty">' + text + '</div>'; }

  function get(url, type, cb) {
    var x = new XMLHttpRequest(), done = false;
    function finish(err, data) { if (!done) { done = true; cb(err, data); } }
    try {
      x.open('GET', kit.net(url), true);
      x.timeout = 15000;
      if (type === 'buffer') x.responseType = 'arraybuffer';
      x.onload = function () {
        if (x.status !== 200) { finish('HTTP ' + x.status); return; }
        if (type === 'buffer') { finish(null, x.response); return; }
        if (type === 'xml') { finish(null, x.responseText); return; }
        try { finish(null, JSON.parse(x.responseText)); } catch (e) { finish('bad reply'); }
      };
      x.onerror = function () { finish('network error'); };
      x.ontimeout = function () { finish('timed out'); };
      x.send();
    } catch (e) { finish(String(e)); }
  }

  // Run several requests, then one callback with all the results in order.
  function getAll(reqs, cb) {
    var out = [], left = reqs.length;
    if (!left) { cb(out); return; }
    reqs.forEach(function (r, i) {
      (r[1] === 'yahoo' ? getYahoo : get)(r[0], r[1], function (err, data) { out[i] = { err: err, data: data }; if (--left === 0) cb(out); });
    });
  }

  // Yahoo sometimes turns requests away (429), so try its second server before giving up.
  function getYahoo(path, type, cb) {
    get(YAHOO + path, 'json', function (err, data) {
      if (!err) { cb(err, data); return; }
      get(YAHOO_2 + path, 'json', cb);
    });
  }

  /* ---------------- data sources ----------------
     Each source: fetch(done) stores its data; every = refresh interval (may depend on data);
     users = which widgets need it. Last good data is kept in localStorage for instant start-up. */

  var SOURCES = {};

  function source(name, def) {
    def.name = name;
    def.data = kit.load('home.w.' + name + '.v1', null);
    def.timer = null;
    def.busy = false;
    SOURCES[name] = def;
    return def;
  }

  function inUse(src) {
    for (var i = 0; i < src.users.length; i++) if (chosen.indexOf(src.users[i]) !== -1) return true;
    return false;
  }

  function refreshSource(src, force) {
    clearTimeout(src.timer);
    if (!inUse(src) || src.busy) return;
    var age = src.data ? Date.now() - src.data.at : Infinity;
    var every = src.every(src.data);
    if (!force && age < every) { src.timer = setTimeout(function () { refreshSource(src); }, every - age); return; }
    src.busy = true;
    var t0 = Date.now();
    src.fetch(function (err, data) {
      src.busy = false;
      status[src.name] = err ? err : 'ok in ' + (Date.now() - t0) + ' ms';
      if (!err && data) {
        src.data = data;
        data.at = Date.now();
        kit.save('home.w.' + src.name + '.v1', data);
        src.users.forEach(function (id) { if (chosen.indexOf(id) !== -1) renderSoon(id); });
        if (src.name === 'weather') renderSoon('summary');
      }
      src.timer = setTimeout(function () { refreshSource(src); }, err ? 3 * 60000 : src.every(src.data));
    });
  }

  /* ---------------- redraws, held until the remote is idle ---------------- */

  function whenIdle(fn) {
    var wait = 1200 - (Date.now() - kit.lastKeyAt());
    if (wait > 0 || picker.open) { setTimeout(function () { whenIdle(fn); }, Math.max(wait, 400)); return; }
    fn();
  }

  var pending = {}, pendingTimer = null;
  function renderSoon(id) {
    pending[id] = true;
    if (!pendingTimer) pendingTimer = setTimeout(flush, 0);
  }
  function flush() {
    pendingTimer = null;
    var wait = 1200 - (Date.now() - kit.lastKeyAt());
    if (wait > 0 || picker.open) { pendingTimer = setTimeout(flush, Math.max(wait, 400)); return; }
    var ids = Object.keys(pending);
    pending = {};
    var t0 = performance.now();
    ids.forEach(function (id) { if (id === 'summary') renderSummary(); else renderOne(id); });
    status.lastRender = { ids: ids, ms: Math.round(performance.now() - t0) };
  }

  function renderOne(id) {
    var box = document.getElementById('w-' + id);
    if (!box) return;
    // Scenes are built once and then only animate; redrawing one would restart it.
    if (SCENES[id]) {
      try {
        var t0 = performance.now(), fresh = !box.firstChild;
        if (fresh) SCENES[id].build(box, { onScreen: kit.onScreen, whenIdle: whenIdle, place: PLACE, sign: SET.street, at: previewTime, trains: upcomingTrains, colors: ROUTE_COLORS,
          station: SUBWAY.stations[0].name.split('·')[0].trim(), routes: subwayRoutes });
        if (fresh) status[id + 'BuildMs'] = Math.round(performance.now() - t0);
        SCENES[id].update(box);
      } catch (e) { status.error = String(e); }
      return;
    }
    try { box.innerHTML = RENDER[id](); } catch (e) { box.innerHTML = label(byId(id).name) + emptyNote('Something went wrong here.'); status.error = String(e); }
  }

  // Build the widget boxes for the chosen widgets, then fill them in.
  function layout() {
    var html = '';
    chosen.forEach(function (id) { html += '<div class="widget w-' + id + '" id="w-' + id + '"></div>'; });
    root.innerHTML = html;
    root.className = 'widgets n' + chosen.length;
    chosen.forEach(renderOne);
    renderSummary();
  }

  /* ================= weather ================= */

  var WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + PLACE.lat + '&longitude=' + PLACE.lon +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,is_day' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset' +
    '&temperature_unit=' + (SET.celsius ? 'celsius' : 'fahrenheit') + '&timezone=auto&past_days=1&forecast_days=8';

  source('weather', {
    users: ['weather', 'week', 'sun'],
    every: function () { return 15 * 60000; },
    fetch: function (done) {
      get(WEATHER_URL, 'json', function (err, f) {
        if (err || !f || !f.current || !f.hourly || !f.daily) { done(err || 'bad reply'); return; }
        done(null, { f: f });
      });
    }
  });

  // Weather codes (WMO) to a picture and words.
  function wxKind(code) {
    if (code === 0) return 'clear';
    if (code === 1) return 'mostly-clear';
    if (code === 2) return 'partly';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 57) return 'drizzle';
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'cloudy';
  }
  function wxText(code, day) {
    switch (code) {
      case 0: return day ? 'Sunny' : 'Clear';
      case 1: return day ? 'Mostly sunny' : 'Mostly clear';
      case 2: return 'Partly cloudy';
      case 3: return 'Cloudy';
      case 45: case 48: return 'Foggy';
      case 51: case 53: case 55: return 'Drizzle';
      case 56: case 57: return 'Freezing drizzle';
      case 61: case 63: return 'Rain';
      case 65: return 'Heavy rain';
      case 66: case 67: return 'Freezing rain';
      case 71: case 73: case 77: return 'Snow';
      case 75: return 'Heavy snow';
      case 80: case 81: case 82: return 'Showers';
      case 85: case 86: return 'Snow showers';
      case 95: case 96: case 99: return 'Thunderstorms';
    }
    return 'Cloudy';
  }

  // Weather pictures, drawn as small SVGs (64 x 64).
  var C_SUN = '#ffc857', C_MOON = '#e3e8ff', C_CLOUD = '#e9eef6', C_CLOUD_BACK = '#8e9ab0', C_RAIN = '#6cb8ff';
  function sunShape(cx, cy, r) {
    var s = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + C_SUN + '"/>';
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4, c = Math.cos(a), sn = Math.sin(a);
      s += '<line x1="' + (cx + c * (r + 5)).toFixed(1) + '" y1="' + (cy + sn * (r + 5)).toFixed(1) +
        '" x2="' + (cx + c * (r + 10)).toFixed(1) + '" y2="' + (cy + sn * (r + 10)).toFixed(1) +
        '" stroke="' + C_SUN + '" stroke-width="4" stroke-linecap="round"/>';
    }
    return s;
  }
  function moonShape(tx, ty, k) {
    return '<path transform="translate(' + tx + ' ' + ty + ') scale(' + k + ')" d="M30 11 A22 22 0 1 0 53 41 A17 17 0 0 1 30 11 Z" fill="' + C_MOON + '"/>';
  }
  function cloudShape(tx, ty, k, color) {
    return '<g transform="translate(' + tx + ' ' + ty + ') scale(' + k + ')" fill="' + color + '">' +
      '<circle cx="21" cy="40" r="10"/><circle cx="34" cy="31" r="14"/><circle cx="47" cy="40" r="10"/>' +
      '<rect x="21" y="38" width="26" height="12"/></g>';
  }
  function drops(kind) {
    var s = '';
    [[22, 0], [33, 4], [44, 0]].forEach(function (p) {
      var x = p[0], y = 48 + p[1];
      if (kind === 'snow') s += '<circle cx="' + x + '" cy="' + (y + 4) + '" r="3" fill="#fff"/>';
      else s += '<line x1="' + x + '" y1="' + y + '" x2="' + (x - 3) + '" y2="' + (y + (kind === 'drizzle' ? 4 : 9)) +
        '" stroke="' + C_RAIN + '" stroke-width="4" stroke-linecap="round"/>';
    });
    return s;
  }
  function wxIcon(code, day, size) {
    var k = wxKind(code), s;
    var body = day ? function (x, y, r) { return sunShape(x, y, r); }
                   : function (x, y, r) { return moonShape(x - 31, y - 32, r / 14); };
    switch (k) {
      case 'clear': s = day ? sunShape(32, 32, 13) : moonShape(1, 0, 1); break;
      case 'mostly-clear': s = body(26, 26, 12) + cloudShape(22, 18, 0.7, C_CLOUD); break;
      case 'partly': s = body(24, 22, 10) + cloudShape(4, 6, 0.95, C_CLOUD); break;
      case 'fog':
        s = '<g stroke="#c9d2de" stroke-width="5" stroke-linecap="round">' +
          '<line x1="14" y1="24" x2="50" y2="24"/><line x1="8" y1="35" x2="44" y2="35"/><line x1="18" y1="46" x2="54" y2="46"/></g>';
        break;
      case 'drizzle': case 'rain': case 'snow': s = cloudShape(0, -8, 1, C_CLOUD) + drops(k); break;
      case 'storm':
        s = cloudShape(0, -8, 1, '#c3ccd9') + '<polygon points="35,40 25,54 32,54 28,63 41,48 34,48 38,40" fill="' + C_SUN + '"/>';
        break;
      default: s = cloudShape(10, -6, 0.8, C_CLOUD_BACK) + cloudShape(-2, 6, 1, C_CLOUD);
    }
    return '<svg class="wx-icon" width="' + size + '" height="' + size + '" viewBox="0 0 64 64">' + s + '</svg>';
  }

  // Colour for a temperature: icy blue when cold, through mint and gold, to orange when hot.
  var TEMP_STOPS = [[15, [143, 184, 255]], [32, [124, 196, 255]], [50, [155, 227, 195]],
    [65, [255, 210, 122]], [80, [255, 159, 90]], [95, [255, 107, 90]]];
  function tempColor(t) {
    var s = TEMP_STOPS;
    if (t <= s[0][0]) return rgba(s[0][1], 1);
    for (var i = 1; i < s.length; i++) {
      if (t <= s[i][0]) {
        var f = (t - s[i - 1][0]) / (s[i][0] - s[i - 1][0]), a = s[i - 1][1], b = s[i][1];
        return rgba([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], 1);
      }
    }
    return rgba(s[s.length - 1][1], 1);
  }

  // The forecast at the current hour. Null when it is too old to trust.
  function forecastNow() {
    var w = SOURCES.weather.data;
    if (!w || !w.f || Date.now() - w.at > 6 * 3600000) return null;
    var f = w.f, now = Date.now(), hi = -1, di = -1, i;
    for (i = 0; i < f.hourly.time.length; i++) {
      var t = localTime(f.hourly.time[i]);
      if (t <= now && now < t + 3600000) { hi = i; break; }
    }
    var today = ymd(new Date());
    for (i = 0; i < f.daily.time.length; i++) if (f.daily.time[i] === today) { di = i; break; }
    if (hi < 0 || di < 0) return null;
    var fresh = now - w.at < 75 * 60000; // the "current" reading still holds
    return {
      f: f, h: hi, d: di, at: w.at,
      temp: fresh ? f.current.temperature_2m : f.hourly.temperature_2m[hi],
      code: fresh ? f.current.weather_code : f.hourly.weather_code[hi],
      day: fresh ? f.current.is_day === 1 : f.hourly.is_day[hi] === 1,
      feels: fresh ? f.current.apparent_temperature : null
    };
  }

  function renderWeather() {
    var n = forecastNow();
    var html = label(PLACE.name);
    if (!n) return html + emptyNote('The forecast shows up once the TV is online.');
    var hr = n.f.hourly, dy = n.f.daily, i;
    html += '<div class="wx-now">' + wxIcon(n.code, n.day, 84) +
      '<div class="temp">' + Math.round(n.temp) + '<sup>°</sup></div></div>' +
      '<div class="wx-cond">' + wxText(n.code, n.day) + '</div>' +
      '<div class="wx-hl">High ' + deg(dy.temperature_2m_max[n.d]) + DOT + 'Low ' + deg(dy.temperature_2m_min[n.d]) + '</div>' +
      '<div class="wx-hours">';
    for (i = 1; i <= 5; i++) {
      var j = n.h + i;
      if (!hr.time[j]) break;
      var p = hr.precipitation_probability[j] || 0;
      html += '<div class="h">' + wxIcon(hr.weather_code[j], hr.is_day[j] === 1, 34) +
        '<div class="t">' + deg(hr.temperature_2m[j]) + '</div>' +
        '<div class="hr">' + (p >= 30 ? '<span class="pop">' + p + '%</span>' : clockText(localTime(hr.time[j]), true)) + '</div></div>';
    }
    return html + '</div>';
  }

  function renderWeek() {
    var n = forecastNow();
    var html = label('Next 6 days');
    if (!n) return html + emptyNote('The forecast shows up once the TV is online.');
    var dy = n.f.daily, end = Math.min(n.d + 6, dy.time.length), i;
    var lo = n.temp, hi = n.temp;
    for (i = n.d; i < end; i++) { lo = Math.min(lo, dy.temperature_2m_min[i]); hi = Math.max(hi, dy.temperature_2m_max[i]); }
    var span = Math.max(hi - lo, 1);
    html += '<div class="days">';
    for (i = n.d; i < end; i++) {
      var a = dy.temperature_2m_min[i], b = dy.temperature_2m_max[i];
      var date = new Date(localTime(dy.time[i] + 'T12:00'));
      var left = (a - lo) / span * 100, width = Math.max((b - a) / span * 100, 4);
      var dot = i === n.d ? '<div class="dot" style="left:' + ((n.temp - lo) / span * 100).toFixed(1) + '%"></div>' : '';
      html += '<div class="day' + (i === n.d ? ' today' : '') + '">' +
        '<div class="dn">' + (i === n.d ? 'Today' : DAYS[date.getDay()].slice(0, 3)) + '</div>' +
        wxIcon(dy.weather_code[i], true, 34) +
        '<div class="lo">' + deg(a) + '</div>' +
        '<div class="bar"><div class="fill" style="left:' + left.toFixed(1) + '%;width:' + width.toFixed(1) +
          '%;background:linear-gradient(to right,' + tempColor(a) + ',' + tempColor(b) + ')"></div>' + dot + '</div>' +
        '<div class="hi">' + deg(b) + '</div></div>';
    }
    return html + '</div>';
  }

  // Moon phase, worked out from a known new moon (6 Jan 2000, 18:14 UTC).
  function moonPhase(t) {
    var SYN = 29.530588853;
    var age = ((t - Date.UTC(2000, 0, 6, 18, 14)) / 86400000) % SYN;
    if (age < 0) age += SYN;
    var lit = (1 - Math.cos(2 * Math.PI * age / SYN)) / 2;
    var names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon',
      'Waning gibbous', 'Last quarter', 'Waning crescent', 'New moon'];
    return { lit: lit, waxing: age < SYN / 2, name: names[Math.floor((age / SYN) * 8 + 0.5)] };
  }

  function moonSvg(m, size) {
    var r = size / 2 - 2, c = size / 2;
    var rx = Math.abs(1 - 2 * m.lit) * r, gib = m.lit > 0.5;
    var s1 = m.waxing ? 1 : 0, s2 = (gib !== !m.waxing) ? 1 : 0;
    var d = 'M' + c + ' ' + (c - r) + ' A' + r + ' ' + r + ' 0 0 ' + s1 + ' ' + c + ' ' + (c + r) +
      ' A' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + s2 + ' ' + c + ' ' + (c - r) + ' Z';
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="rgba(255,255,255,0.12)"/>' +
      (m.lit > 0.02 ? '<path d="' + d + '" fill="' + C_MOON + '"/>' : '') + '</svg>';
  }

  function renderSun() {
    var n = forecastNow(), now = Date.now(), html = label('Sun &amp; moon');
    var W = 346, H = 92, base = 82;
    if (n) {
      var dy = n.f.daily;
      var rise = localTime(dy.sunrise[n.d]), set = localTime(dy.sunset[n.d]);
      var riseNext = dy.sunrise[n.d + 1] ? localTime(dy.sunrise[n.d + 1]) : rise + 86400000;
      var f = (now - rise) / (set - rise), up = f >= 0 && f <= 1;
      var arc = '', done = '', k;
      for (k = 0; k <= 24; k++) {
        var g = k / 24, x = (12 + g * (W - 24)).toFixed(1), y = (base - Math.sin(Math.PI * g) * 66).toFixed(1);
        arc += (k ? ' L' : 'M') + x + ' ' + y;
        if (up && g <= f) done += (k ? ' L' : 'M') + x + ' ' + y;
      }
      var sx = 12 + f * (W - 24), sy = base - Math.sin(Math.PI * f) * 66;
      if (up) done += ' L' + sx.toFixed(1) + ' ' + sy.toFixed(1);
      html += '<svg class="arc" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<line x1="0" y1="' + base + '" x2="' + W + '" y2="' + base + '" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>' +
        '<path d="' + arc + '" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="3" stroke-dasharray="1 8" stroke-linecap="round"/>' +
        (up ? '<path d="' + done + '" fill="none" stroke="' + C_SUN + '" stroke-width="3" stroke-linecap="round"/>' +
          '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="15" fill="rgba(255,200,87,0.22)"/>' +
          '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="8" fill="' + C_SUN + '"/>' : '') +
        '</svg>';
      var nextName, nextT;
      if (now < rise) { nextName = 'Sunrise'; nextT = rise; }
      else if (now < set) { nextName = 'Sunset'; nextT = set; }
      else { nextName = 'Sunrise'; nextT = riseNext; }
      var parts = clockText(nextT).split(' ');
      var len = Math.round((set - rise) / 60000);
      var d = new Date(), md = d.getMonth() * 100 + d.getDate();
      var trend = md === 1121 ? 'Shortest day of the year' : md === 521 ? 'Longest day of the year' :
        (md > 1121 || md < 521) ? 'Days getting longer' : 'Days getting shorter';
      html += '<div class="sun-cols"><div class="next"><div class="k">' + nextName + '</div>' +
        '<div class="v">' + parts[0] + '<small>' + parts[1] + '</small></div>' +
        '<div class="daylen">' + Math.floor(len / 60) + 'h ' + (len % 60) + 'm of daylight</div>' +
        '<div class="daylen">' + trend + '</div></div>';
    } else {
      html += '<div class="sun-cols"><div class="next"></div>';
    }
    var m = moonPhase(now);
    html += '<div class="moon">' + moonSvg(m, 64) + '<div class="t1">' + m.name + '</div>' +
      '<div class="t2">' + Math.round(m.lit * 100) + '% lit</div></div></div>';
    return html;
  }

  // One line under the greeting, e.g. "Clear tonight with a low of 31°. Tomorrow, partly cloudy and 44°."
  function renderSummary() {
    var n = chosen.length ? forecastNow() : null;
    summary.textContent = n ? weatherSentence(n) : '';
  }

  function weatherSentence(n) {
    var hr = n.f.hourly, dy = n.f.daily, hour = new Date().getHours(), out = [], i;
    var evening = hour >= 17 || hour < 4;
    if (evening) {
      var lo = n.temp;
      for (i = n.h; i < Math.min(n.h + 14, hr.time.length); i++) {
        if (new Date(localTime(hr.time[i])).getHours() === 8) break;
        lo = Math.min(lo, hr.temperature_2m[i]);
      }
      out.push(wxText(n.code, false) + ' tonight with a low of ' + deg(lo) + '.');
    } else {
      out.push(wxText(dy.weather_code[n.d], true) + ' today with a high of ' + deg(dy.temperature_2m_max[n.d]) + '.');
    }
    var wet = null;
    for (i = n.h + 1; i < Math.min(n.h + 12, hr.time.length); i++) {
      if ((hr.precipitation_probability[i] || 0) >= 50) { wet = i; break; }
    }
    if (wet !== null) {
      var kind = wxKind(hr.weather_code[wet]);
      out.push((kind === 'snow' ? 'Snow' : kind === 'storm' ? 'Storms' : 'Rain') + ' likely around ' +
        clockText(localTime(hr.time[wet]), true) + '.');
    } else if (evening && dy.time[n.d + 1]) {
      var tom = hour < 4 ? n.d : n.d + 1;
      out.push((hour < 4 ? 'Today, ' : 'Tomorrow, ') + wxText(dy.weather_code[tom], true).toLowerCase() +
        ' and ' + deg(dy.temperature_2m_max[tom]) + '.');
    } else if (n.feels !== null && n.feels <= 32) {
      out.push('Feels like ' + deg(n.feels) + ', so bundle up.');
    }
    return out.join(' ');
  }

  /* ================= subway ================= */

  // MTA's live train feeds (free, no account) come in GTFS-realtime, a compact binary
  // format (protocol buffers). The decoder below reads just the fields needed.
  // Official MTA line colours: [bullet, text].
  var ROUTE_COLORS = {};
  [['123', '#ee352e', '#fff'], ['456', '#00933c', '#fff'], ['7', '#b933ad', '#fff'], ['ACE', '#0039a6', '#fff'],
    ['BDFM', '#ff6319', '#fff'], ['G', '#6cbe45', '#fff'], ['JZ', '#996633', '#fff'], ['L', '#a7a9ac', '#fff'],
    ['NQRW', '#fccc0a', '#111'], ['S', '#808183', '#fff']].forEach(function (g) {
    g[0].split('').forEach(function (r) { ROUTE_COLORS[r] = [g[1], g[2]]; ROUTE_COLORS[r + 'X'] = [g[1], g[2]]; });
  });
  ROUTE_COLORS.FS = ROUTE_COLORS.GS = ROUTE_COLORS.H = ROUTE_COLORS.S;
  var FEED_BASE = 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/';

  // Arrival times at the given stops: { stopId: [{ route, t, lead, hops }] } (times in ms). lead
  // is the time, and hops the number of stops, from the train's next stop to this one.
  function readTrainFeed(buffer, stops, out) {
    var b = new Uint8Array(buffer), pos = 0;
    // The stops we want, as bytes, so each of the thousands of stop ids in the feed can be
    // checked in place instead of being turned into a string (this TV is slow at that).
    var want = Object.keys(stops).map(function (id) {
      return { id: id, bytes: id.split('').map(function (ch) { return ch.charCodeAt(0); }) };
    });
    function stopAt(end) {
      var len = end - pos;
      for (var w = 0; w < want.length; w++) {
        var t = want[w].bytes;
        if (t.length !== len) continue;
        for (var i = 0; i < len && b[pos + i] === t[i]; i++);
        if (i === len) return want[w].id;
      }
      return '';
    }
    function varint() {
      var v = 0, mul = 1, c;
      do { c = b[pos++]; v += (c & 127) * mul; mul *= 128; } while (c & 128);
      return v;
    }
    function skip(wt) {
      if (wt === 0) varint();
      else if (wt === 1) pos += 8;
      else if (wt === 2) { var n = varint(); pos += n; }
      else if (wt === 5) pos += 4;
      else throw new Error('unexpected wire type ' + wt);
    }
    function text(end) { var s = String.fromCharCode.apply(null, b.subarray(pos, end)); pos = end; return s; }
    function eventTime(end) { // StopTimeEvent: time = field 2
      var t = 0;
      while (pos < end) { var k = varint(); if ((k >> 3) === 2 && (k & 7) === 0) t = varint(); else skip(k & 7); }
      return t;
    }
    function stopTime(end) { // StopTimeUpdate: arrival 2, departure 3, stop_id 4
      var r = { stop: '', t: 0, leaves: 0 };
      while (pos < end) {
        var k = varint(), f = k >> 3, wt = k & 7;
        if (wt === 2) {
          var len = varint(), e = pos + len;
          if (f === 4) r.stop = stopAt(e);
          else if (f === 2) r.t = eventTime(e) || r.t;
          else if (f === 3) { r.leaves = eventTime(e); if (!r.t) r.t = r.leaves; }
          pos = e;
        } else skip(wt);
      }
      return r;
    }
    function trip(end) { // TripDescriptor: trip_id 1, route_id 5
      var route = '', from = 0, to = 0;
      while (pos < end) {
        var k = varint(), f = k >> 3, wt = k & 7;
        if (wt === 2) { var len = varint(), e = pos + len; if (f === 5) route = text(e); else if (f === 1) { from = pos; to = e; } pos = e; } else skip(wt);
      }
      return { route: route, from: from, to: to };
    }
    function tripUpdate(end) { // trip 1, stop_time_update 2
      var who = {}, hits = [], next = 0, n = 0;
      while (pos < end) {
        var k = varint(), f = k >> 3, wt = k & 7;
        if (wt === 2) {
          var len = varint(), e = pos + len;
          if (f === 1) who = trip(e);
          else if (f === 2) { var st = stopTime(e); if (!next) next = st.leaves || st.t; if (st.stop && st.t) { st.hops = n; hits.push(st); } n++; }
          pos = e;
        } else skip(wt);
      }
      if (!hits.length) return;
      var id = String.fromCharCode.apply(null, b.subarray(who.from, who.to));
      hits.forEach(function (h) { out[h.stop].push({ route: who.route, id: id, t: h.t * 1000, lead: Math.max(0, h.t - next) * 1000, hops: h.hops }); });
    }
    while (pos < b.length) { // FeedMessage: entity 2 -> FeedEntity: trip_update 3
      var k = varint(), wt = k & 7;
      if ((k >> 3) === 2 && wt === 2) {
        var len = varint(), end = pos + len;
        while (pos < end) {
          var k2 = varint(), wt2 = k2 & 7;
          if ((k2 >> 3) === 3 && wt2 === 2) { var l2 = varint(), e2 = pos + l2; tripUpdate(e2); pos = e2; }
          else skip(wt2);
        }
        pos = end;
      } else skip(wt);
    }
  }

  source('subway', {
    users: ['subway', 'platform'],
    every: function () { return 30000; }, // the MTA updates its feeds about this often
    fetch: function (done) {
      var feeds = [];
      SUBWAY.stations.forEach(function (s) { if (feeds.indexOf(s.feed) === -1) feeds.push(s.feed); });
      getAll(feeds.map(function (f) { return [FEED_BASE + f, 'buffer']; }), function (res) { whenIdle(function () {
        var out = {}, stops = {}, ok = 0;
        SUBWAY.stations.forEach(function (s) { out[s.stop] = []; stops[s.stop] = true; });
        var t0 = performance.now();
        res.forEach(function (r) {
          if (r.err) return;
          try { readTrainFeed(r.data, stops, out); ok++; } catch (e) { status.subwayError = String(e); }
        });
        status.subwayParseMs = Math.round(performance.now() - t0);
        if (!ok) { done(res[0].err || 'unreadable feed'); return; }
        Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a.t - b.t; }); });
        done(null, { arrivals: out });
      }); });
    }
  });

  // When a train is really due (0: it has gone, or never showed up). Until a train leaves its
  // first station the feed only has its timetable, so two things are put right here:
  // - a train that should have left its next stop by now can't get here sooner than the
  //   ride from there;
  // - if your stop is one stop from the start of the line, the timetable's ride can be well
  //   over the real one. A station's firstRide (seconds) in settings.js gives the real one.
  function dueAt(a, now, fresh, firstRide) {
    if (!a.lead || !fresh) return a.t > now - 60000 ? a.t : 0; // at your stop now, or old data
    var leaves = a.t - a.lead, ride = firstRide && a.hops === 1 ? firstRide * 1000 : a.lead;
    if (now - leaves > 10 * 60000) return 0;
    return Math.max(leaves, now) + ride;
  }

  // Every train due at your stations, soonest first: [{ id, route, due }].
  function upcomingTrains() {
    var d = SOURCES.subway.data, now = Date.now(), out = [];
    if (!d || now - d.at > 20 * 60000) return out;
    SUBWAY.stations.forEach(function (s) {
      (d.arrivals[s.stop] || []).forEach(function (a) {
        var route = a.route.replace(/X$/, ''), due = s.routes.indexOf(route) === -1 ? 0 : dueAt(a, now, now - d.at < 2 * 60000, s.firstRide);
        if (due) out.push({ id: s.stop + (a.id || a.route + Math.round(a.t / 120000)), route: route, due: due });
      });
    });
    return out.sort(function (x, y) { return x.due - y.due; });
  }

  function bullet(route) {
    var c = ROUTE_COLORS[route] || ['#808183', '#fff'];
    return '<span class="bullet" style="background:' + c[0] + ';color:' + c[1] + '">' + esc(route.charAt(0)) + '</span>';
  }

  function renderSubway() {
    var d = SOURCES.subway.data, now = Date.now();
    var html = label('Subway', SUBWAY.title);
    if (!d || now - d.at > 20 * 60000) return html + emptyNote('Train times show up once the TV is online.');
    var fresh = now - d.at < 2 * 60000;
    SUBWAY.stations.forEach(function (s) {
      html += '<div class="station">' + esc(s.name) + '</div>';
      s.routes.forEach(function (route) {
        var mins = (d.arrivals[s.stop] || []).filter(function (a) {
          return a.route === route || a.route === route + 'X';
        }).map(function (a) { return dueAt(a, now, fresh, s.firstRide); }).filter(function (t) { return t; })
          .sort(function (x, y) { return x - y; })
          .map(function (t) { return Math.max(0, Math.floor((t - now) / 60000)); })
          .filter(function (m) { return m <= 60; }).slice(0, 3);
        var times = mins.length
          ? '<span class="first">' + (mins[0] === 0 ? 'Now' : mins[0] + '<small> min</small>') + '</span>' +
            (mins.length > 1 ? '<span class="then">' + mins.slice(1).join(', ') + ' min</span>' : '')
          : '<span class="none">No trains soon</span>';
        html += '<div class="train">' + bullet(route) + times + '</div>';
      });
    });
    return html;
  }

  /* ================= scores ================= */

  // ESPN's public scoreboard data (no account). Each team's "next event" is its game today,
  // the one just finished, or the next one coming up.
  var ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';

  function logoUrl(team) {
    var href = team.logos && team.logos[0] && team.logos[0].href;
    if (!href) return '';
    return 'https://a.espncdn.com/combiner/i?img=' + encodeURIComponent(href.replace(/^https?:\/\/a\.espncdn\.com/, '')) + '&h=64&w=64';
  }

  source('scores', {
    users: ['scores'],
    // Every minute while a game is on (or about to start), otherwise every 10 minutes.
    every: function (d) {
      var soon = d && d.games && d.games.some(function (g) {
        return g.state === 'in' || (g.state === 'pre' && g.t - Date.now() < 15 * 60000 && g.t > Date.now() - 4 * 3600000);
      });
      return soon ? 60000 : 10 * 60000;
    },
    fetch: function (done) {
      getAll(TEAMS.map(function (t) { return [ESPN + t.league + '/teams/' + t.abbr, 'json']; }), function (res) {
        var games = [], seen = {}, ok = 0;
        res.forEach(function (r, i) {
          if (r.err || !r.data || !r.data.team) return;
          ok++;
          var team = r.data.team, ev = team.nextEvent && team.nextEvent[0];
          if (!ev || seen[ev.id]) { if (ev) seen[ev.id].mine.push(team.abbreviation); return; }
          var c = ev.competitions && ev.competitions[0];
          if (!c) return;
          var st = (c.status || ev.status || {}).type || {};
          var g = { id: ev.id, t: new Date(ev.date).getTime(), state: st.state, detail: st.shortDetail || '',
            done: !!st.completed, mine: [team.abbreviation], sides: [] };
          c.competitors.forEach(function (x) {
            var sc = x.score && typeof x.score === 'object' ? x.score.displayValue : x.score;
            g.sides.push({ abbr: x.team.abbreviation, home: x.homeAway === 'home', score: sc === undefined ? null : sc,
              winner: !!x.winner, logo: logoUrl(x.team) });
          });
          g.sides.sort(function (a, b) { return a.home - b.home; }); // away team first
          seen[ev.id] = g;
          games.push(g);
        });
        if (!ok) { done(res[0].err || 'no data'); return; }
        done(null, { games: games });
      });
    }
  });

  // Live games first, then today's, then the rest by date.
  function gameRank(g, now) {
    if (g.state === 'in') return 0;
    if (g.state === 'post' && now - g.t < 20 * 3600000) return 1;
    if (g.state === 'pre' && sameDay(g.t, now)) return 2;
    return 3;
  }

  function whenText(g, now) {
    if (g.state === 'in') { // "8:25 - 4th" becomes "4th" over "8:25"
      var parts = g.detail.split(' - ');
      return parts.length === 2 ? '<span class="live"></span>' + esc(parts[1]) + '<br><small>' + esc(parts[0]) + '</small>'
        : '<span class="live"></span>' + esc(g.detail);
    }
    if (g.state === 'post') return esc(g.detail.replace(/^.* - /, '') || 'Final');
    if (sameDay(g.t, now)) return clockText(g.t, true);
    if (sameDay(g.t, now + 86400000)) return 'Tomorrow';
    if (g.t - now < 6 * 86400000) return DAYS[new Date(g.t).getDay()].slice(0, 3) + ' ' + clockText(g.t, true);
    var d = new Date(g.t);
    return MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate();
  }

  function renderScores() {
    var d = SOURCES.scores.data, now = Date.now();
    var html = label('Scores');
    if (!d) return html + emptyNote('Scores show up once the TV is online.');
    var games = d.games.slice().sort(function (a, b) {
      return (gameRank(a, now) - gameRank(b, now)) || (a.t - b.t);
    }).slice(0, 4);
    if (!games.length) return html + emptyNote('No games coming up.');
    html += '<div class="games">';
    games.forEach(function (g) {
      var showScore = g.state !== 'pre';
      html += '<div class="game' + (g.state === 'in' ? ' on' : '') + '">';
      g.sides.forEach(function (s, i) {
        var mine = g.mine.indexOf(s.abbr) !== -1;
        html += (i ? '<span class="at">' + (showScore ? '' : '@') + '</span>' : '') +
          '<span class="side' + (mine ? ' mine' : '') + (g.done && !s.winner ? ' lost' : '') + '">' +
          (s.logo ? '<img src="' + s.logo + '" width="34" height="34">' : '') +
          '<span class="ab">' + esc(s.abbr) + '</span>' +
          (showScore && s.score !== null ? '<span class="sc">' + esc(s.score) + '</span>' : '') + '</span>';
      });
      html += '<span class="when">' + whenText(g, now) + '</span></div>';
    });
    return html + '</div>';
  }

  /* ================= markets ================= */

  // Yahoo Finance's chart data (no account): today's price line for each symbol.
  var YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/';
  var YAHOO_2 = 'https://query2.finance.yahoo.com/v8/finance/chart/';

  source('markets', {
    users: ['markets'],
    every: function () { return 5 * 60000; },
    fetch: function (done) {
      getAll(SYMBOLS.map(function (s) { return [encodeURIComponent(s[0]) + '?range=1d&interval=15m', 'yahoo']; }), function (res) {
        var rows = [], ok = 0;
        res.forEach(function (r, i) {
          var c = r.data && r.data.chart && r.data.chart.result && r.data.chart.result[0];
          if (r.err || !c) { rows.push(null); return; }
          ok++;
          var m = c.meta, q = c.indicators && c.indicators.quote && c.indicators.quote[0];
          var line = ((q && q.close) || []).filter(function (v) { return typeof v === 'number'; });
          var reg = m.currentTradingPeriod && m.currentTradingPeriod.regular;
          rows.push({ price: m.regularMarketPrice, prev: m.chartPreviousClose || m.previousClose,
            line: line.length > 40 ? line.filter(function (v, k) { return k % Math.ceil(line.length / 40) === 0; }) : line,
            open: !!(reg && Date.now() / 1000 >= reg.start && Date.now() / 1000 < reg.end) });
        });
        if (!ok) { done(res[0].err || 'no data'); return; }
        done(null, { rows: rows });
      });
    }
  });

  function money(v, dollars) {
    var s = Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (dollars ? '$' : '') + s;
  }

  function spark(line, prev, up) {
    var W = 84, H = 34;
    if (line.length < 2) return '<svg class="spark" width="' + W + '" height="' + H + '"></svg>';
    var lo = Math.min.apply(null, line.concat([prev])), hi = Math.max.apply(null, line.concat([prev]));
    var span = Math.max(hi - lo, hi * 0.0005);
    function y(v) { return (3 + (1 - (v - lo) / span) * (H - 6)).toFixed(1); }
    var pts = line.map(function (v, i) { return (i / (line.length - 1) * W).toFixed(1) + ',' + y(v); }).join(' ');
    return '<svg class="spark" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
      '<line x1="0" y1="' + y(prev) + '" x2="' + W + '" y2="' + y(prev) + '" stroke="rgba(255,255,255,0.25)" stroke-width="1.5" stroke-dasharray="2 4"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="' + (up ? '#4cd98a' : '#ff6b6b') + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }

  function renderMarkets() {
    var d = SOURCES.markets.data;
    if (!d) return label('Markets') + emptyNote('Prices show up once the TV is online.');
    var open = d.rows[0] && d.rows[0].open;
    var html = label('Markets', open ? '<span class="live"></span>Open' : 'Closed') + '<div class="quotes">';
    SYMBOLS.forEach(function (s, i) {
      var r = d.rows[i];
      if (!r || typeof r.price !== 'number') return;
      var chg = r.prev ? (r.price - r.prev) / r.prev * 100 : 0, up = chg >= 0;
      html += '<div class="quote"><span class="nm">' + s[1] + '</span>' + spark(r.line, r.prev || r.price, up) +
        '<span class="px">' + money(r.price, s[0] === 'BTC-USD') + '</span>' +
        '<span class="chg ' + (up ? 'up' : 'down') + '">' + (up ? '+' : '−') + Math.abs(chg).toFixed(2) + '%</span></div>';
    });
    return html + '</div>';
  }

  /* ================= headlines ================= */

  var NEWS_URL = 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml';

  source('headlines', {
    users: ['headlines'],
    every: function () { return 15 * 60000; },
    fetch: function (done) {
      get(NEWS_URL, 'xml', function (err, xml) {
        if (err) { done(err); return; }
        var doc = new DOMParser().parseFromString(xml, 'text/xml');
        var items = [].slice.call(doc.getElementsByTagName('item'), 0, 6).map(function (it) {
          var t = it.getElementsByTagName('title')[0], p = it.getElementsByTagName('pubDate')[0];
          return { title: t ? t.textContent.trim() : '', t: p ? Date.parse(p.textContent) : 0 };
        }).filter(function (x) { return x.title; });
        if (!items.length) { done('no stories'); return; }
        done(null, { items: items });
      });
    }
  });

  function renderHeadlines() {
    var d = SOURCES.headlines.data;
    var html = label('Top stories', 'The New York Times');
    if (!d) return html + emptyNote('Stories show up once the TV is online.');
    html += '<div class="stories">';
    d.items.slice(0, 3).forEach(function (it) {
      html += '<div class="story"><div class="s-title">' + esc(it.title) + '</div></div>';
    });
    return html + '</div>';
  }

  /* ================= spotify (spotify.js) ================= */

  source('spotify', {
    users: ['spotify'],
    every: SPOTIFY.every,
    fetch: function (done) { SPOTIFY.fetch(function (err, d) { if (d) SPOTIFY.use(d); done(err, d); }); }
  });
  // A remembered "sign in" may be out of date: check again straight away.
  if (SOURCES.spotify.data && SOURCES.spotify.data.signIn) SOURCES.spotify.data = null;
  SPOTIFY.use(SOURCES.spotify.data);

  var RENDER = { weather: renderWeather, week: renderWeek, sun: renderSun, subway: renderSubway,
    scores: renderScores, markets: renderMarkets, headlines: renderHeadlines };

  /* ================= the picker ================= */

  // A panel listing every widget. OK turns one on or off, left/right moves it, Back closes.
  var picker = { open: false, row: 0, el: null, onClose: null };

  function pickerOrder() {
    return chosen.concat(CATALOG.map(function (c) { return c.id; }).filter(function (id) { return chosen.indexOf(id) === -1; }));
  }

  function drawPicker() {
    var order = pickerOrder(), html = '<div class="panel tall"><div class="p-title">Widgets</div>' +
      '<div class="p-sub">Four spaces across the top, in this order. Scenes take two or three.</div><div class="p-list">';
    order.forEach(function (id, i) {
      var c = byId(id), on = chosen.indexOf(id);
      html += '<div class="p-row' + (i === picker.row ? ' focused' : '') + (on !== -1 ? ' on' : '') + '">' +
        '<span class="p-check">' + (on !== -1 ? on + 1 : '') + '</span>' +
        '<span class="p-name">' + c.name + '</span><span class="p-about">' + esc(c.about) + '</span></div>';
    });
    html += '</div><div class="p-keys"><b>OK</b> Show or hide<span class="sep">|</span><b>&larr; &rarr;</b> Move' +
      '<span class="sep">|</span><b>Back</b> Done</div></div>';
    picker.el.innerHTML = html;
  }

  function openPicker(onClose) {
    if (!picker.el) {
      picker.el = document.createElement('div');
      picker.el.className = 'picker';
      document.getElementById('stage').appendChild(picker.el);
    }
    picker.open = true;
    picker.row = 0;
    picker.onClose = onClose;
    drawPicker();
    picker.el.classList.add('show');
  }

  function closePicker() {
    picker.open = false;
    picker.el.classList.remove('show');
    kit.save(CHOICE_KEY, chosen);
    layout();
    Object.keys(SOURCES).forEach(function (k) { refreshSource(SOURCES[k]); });
    if (picker.onClose) picker.onClose();
  }

  function pickerKey(k, KEY) {
    var order = pickerOrder(), id = order[picker.row], at = chosen.indexOf(id);
    if (k === KEY.UP) picker.row = Math.max(0, picker.row - 1);
    else if (k === KEY.DOWN) picker.row = Math.min(order.length - 1, picker.row + 1);
    else if (k === KEY.ENTER) {
      if (at !== -1) chosen.splice(at, 1);
      else if (spacesUsed(chosen.concat(id)) > SPACES) { kit.toast('Not enough room. Turn one off first.'); return; }
      else chosen.push(id);
      picker.row = pickerOrder().indexOf(id);
    } else if ((k === KEY.LEFT || k === KEY.RIGHT) && at !== -1) {
      var to = at + (k === KEY.LEFT ? -1 : 1);
      if (to < 0 || to >= chosen.length) return;
      chosen.splice(at, 1);
      chosen.splice(to, 0, id);
      picker.row = to;
    } else if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) { closePicker(); return; }
    else return;
    drawPicker();
  }

  /* ================= start-up and clock ================= */

  function start() {
    layout();
    // Fetch shortly after the app is on screen, so start-up stays quick.
    setTimeout(function () { Object.keys(SOURCES).forEach(function (k) { refreshSource(SOURCES[k]); }); }, 1200);
  }

  // Called every minute: subway and scores times count down; everything else every 5 minutes.
  function minute(m) {
    if (chosen.indexOf('subway') !== -1) renderSoon('subway');
    if (chosen.indexOf('scores') !== -1) renderSoon('scores');
    if (m % 5 === 0) chosen.forEach(function (id) { renderSoon(id); });
    if (m % 5 === 0) renderSoon('summary');
  }

  // Back from another app: fetch anything that has gone stale while Home was hidden.
  function wake() {
    Object.keys(SOURCES).forEach(function (k) { refreshSource(SOURCES[k]); });
    chosen.forEach(function (id) { renderSoon(id); });
    renderSoon('summary');
  }

  return {
    start: start, minute: minute, wake: wake,
    openPicker: openPicker, pickerKey: pickerKey,
    chosen: function () { return chosen.slice(); },
    fit: fit,
    // Widgets on screen that open an app with OK: [{ el, app: [names], change(by) }].
    // change, if there is one, is for left and right while the widget is highlighted.
    links: function () {
      return chosen.filter(function (id) { return byId(id).opens; }).map(function (id) {
        return { el: document.getElementById('w-' + id), app: byId(id).opens, change: id === 'spotify' ? SPOTIFY.change : null };
      });
    },
    nameOf: function (id) { return (byId(id) || {}).name || id; },
    choose: function (list) { // show these widgets instead (presets)
      list = fit(list);
      if (list.join() === chosen.join()) return;
      chosen = list;
      kit.save(CHOICE_KEY, chosen);
      layout();
      Object.keys(SOURCES).forEach(function (k) { refreshSource(SOURCES[k]); });
    },
    pickerOpen: function () { return picker.open; },
    renderNow: function () { var t0 = performance.now(); layout(); return Math.round(performance.now() - t0); }
  };
};
