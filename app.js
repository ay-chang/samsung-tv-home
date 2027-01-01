/* Home: a personal home screen for a Samsung Tizen TV.
 * Written in ES2015 without newer syntax (no ?. or ??) so it runs on the
 * 2020 TV browser engine (Chromium 76). In a desktop browser it runs with
 * sample apps from preview/. */
(function () {
  'use strict';

  /* ---------------- personal settings ---------------- */

  // Personal choices come from settings.js (see settings.example.js); every one is optional.
  var SET = window.HOME_SETTINGS || {};
  var OWNER_NAME = SET.name || '';

  // Test builds can switch effects on or off to measure their cost on the TV.
  var FLAGS = window.HOME_FLAGS || {};
  var FADE_MS = FLAGS.fadeMs === undefined ? 450 : FLAGS.fadeMs;

  /* ---------------- configuration ---------------- */

  var STORE_KEY = 'home.favorites.v1';
  var ART_KEY = 'home.art.v3';
  var HISTORY_KEY = 'home.history.v1';
  var APPS_CACHE_KEY = 'home.apps.v1';
  // Favorites on first run (app names or ids, in order). Later changes are saved on the TV.
  var DEFAULT_FAVORITES = SET.favorites || ['Netflix', 'HBO Max', 'Max', 'YouTube', 'Prime Video', 'Disney+',
    'Hulu', 'Apple TV', 'Peacock TV', 'Peacock', 'Paramount+', 'Spotify - Music and Podcasts', 'Spotify'];

  // Apps from the Samsung store have ids like "LBUAQX1exg.Hulu". Built-in apps
  // people actually open are listed by id; everything else is a system service.
  var STORE_ID = /^[A-Za-z0-9]{10}\.[A-Za-z0-9_\-]+$/;
  var BUILT_IN = {
    'org.tizen.netflix-app': 1, 'com.samsung.tv.aria-video': 1, 'org.tizen.primevideo': 1,
    'com.samsung.tv.gallery': 1, 'com.samsung.tv.knox-browser': 1
  };
  var HIDE_NAME = /(promotion|e-manual|security center|service)/i;
  // Not "dev": the current HBO Max app's id is 5b8c3eb16b.BeamCTVDev.
  var HIDE_ID = /(dummy|test)$/i;

  var TILE = { fav: { w: 384, h: 216 }, more: { w: 256, h: 144 }, mini: { w: 144, h: 81 } };
  var GRID_COLUMNS = 6;
  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27, BACKSPACE: 8 };

  var onTV = !!(window.tizen && window.tizen.application);
  var selfId = null;
  if (onTV) {
    try { selfId = tizen.application.getCurrentApplication().appInfo.id; } catch (e) { selfId = null; }
  }

  // Sharp logo artwork bundled with the app (public-domain SVGs from Wikimedia Commons).
  // w = logo width as a share of the tile; h = maximum logo height as a share of the tile;
  // accent = the colour the screen glows when the tile is highlighted.
  var ARTWORK = {
    'org.tizen.netflix-app':     { file: 'netflix.svg',            bg: '#ffffff', w: 0.66, h: 0.40, accent: '#e50914' },
    'cj37Ni3qXM.HBONow':         { file: 'hbomax-white.svg',       bg: 'linear-gradient(135deg, #000b3d 0%, #0026c9 100%)', w: 0.40, h: 0.52, accent: '#2f55ff' },
    '9Ur5IzDKqV.TizenYouTube':   { file: 'youtube.svg',            bg: '#ffffff', w: 0.66, h: 0.36, accent: '#ff0033' },
    'org.tizen.primevideo':      { file: 'primevideo.svg',         bg: '#0f171e', w: 0.62, h: 0.42, accent: '#1a98ff' },
    'rJyOSqC6Up.CBSAllAccess':   { file: 'paramountplus-white.svg', bg: '#0064ff', w: 0.66, h: 0.36, accent: '#0064ff' },
    'MCmYXNxgcu.DisneyPlus':     { file: 'disneyplus-white.svg',   bg: 'linear-gradient(160deg, #0a1438 0%, #0e4a6a 100%)', w: 0.52, h: 0.58, accent: '#1fb5d6' },
    'LBUAQX1exg.Hulu':           { file: 'hulu.svg',               bg: '#0b0c0f', w: 0.52, h: 0.40, accent: '#1ce783' },
    'com.samsung.tv.aria-video': { file: 'appletv-white.svg',      bg: '#000000', w: 0.50, h: 0.44, accent: '#a8acb3' },
    'mlbtvsamsu.3201603008210':  { file: 'mlb.svg',                bg: '#041e42', w: 0.46, h: 0.52, accent: '#d50032' },
    'gzcc4LRFBF.Peacock':        { file: 'peacock-white.svg',      bg: '#000000', w: 0.66, h: 0.30, accent: '#8250ff' },
    'source:playstation':        { file: 'playstation-white.svg',  bg: 'linear-gradient(135deg, #00246b 0%, #0070d1 100%)', w: 0.30, h: 0.56, accent: '#0070d1' },
    'rJeHak5zRg.Spotify':        { file: 'spotify.svg',            bg: '#121212', w: 0.60, h: 0.34, accent: '#1ed760' },
    '4j8Nf2XKwh.basic':          { file: 'angel-white.svg',        bg: '#000000', w: 0.52, h: 0.34, accent: '#c9a24b' },
    'N4rUpYbz6w.CBSSports':      { file: 'cbssports.svg',          bg: '#ffffff', w: 0.66, h: 0.26, accent: '#0b5ed7' },
    '8dx8WbsYiL.CNBCRealTime':   { file: 'cnbc-white.svg',         bg: '#001030', w: 0.40, h: 0.62, accent: '#069de0' },
    '0pElqIOcTv.CNN':            { file: 'cnn-white.svg',          bg: '#cc0000', w: 0.52, h: 0.44, accent: '#e1001a' },
    'XtU8fQk2gN.ESPN':           { file: 'espn.svg',               bg: '#ffffff', w: 0.62, h: 0.30, accent: '#e1001a' },
    'kk8MbItQ0H.VUDU':           { file: 'fandango.svg',           bg: '#000000', w: 0.74, h: 0.20, accent: '#ff6b00' },
    'OK2Rdkjmsi.IMDbTV':         { file: 'freevee.svg',            bg: '#000000', w: 0.60, h: 0.34, accent: '#c6f432' },
    'zo5Zi4mCPv.fuboTV':         { file: 'fubo.svg',               bg: '#000000', w: 0.52, h: 0.40, accent: '#fa4616' },
    'zigzSWa1hy.InstagramAirwave': { file: 'instagram.svg',        bg: '#ffffff', w: 0.24, h: 0.50, accent: '#e1306c' },
    'com.samsung.tv.knox-browser': { file: 'samsunginternet.svg',  bg: '#ffffff', w: 0.24, h: 0.50, accent: '#6b5cff' },
    'UMpFENk5Xv.TNT':            { file: 'tnt-white.svg',          bg: '#000000', w: 0.26, h: 0.52, accent: '#b8bcc4' },
    '9FhM0cODbY.TikTokTV':       { file: 'tiktok-white.svg',       bg: '#000000', w: 0.56, h: 0.34, accent: '#fe2c55' },
    '3KA0pm7a7V.TubiTV':         { file: 'tubi.svg',               bg: '#4f1ad6', w: 0.50, h: 0.42, accent: '#7408ff' },
    'Jz7aUrV2Q4.Twitch':         { file: 'twitch.svg',             bg: '#ffffff', w: 0.52, h: 0.40, accent: '#9146ff' },
    'niYSnzL6h1.Viaplay':        { file: 'viaplay.svg',            bg: '#ffffff', w: 0.58, h: 0.34, accent: '#e0115f' },
    'GHI3a0zMSx.XboxGamePass':   { file: 'xbox-white.svg',         bg: '#107c10', w: 0.30, h: 0.58, accent: '#16a316' },
    'PvWgqxV3Xa.YouTubeTV':      { file: 'youtubetv.svg',          bg: '#ffffff', w: 0.62, h: 0.30, accent: '#ff0033' }
  };

  // "Disney+" -> "disneyplus": app names reduced to letters and digits, to match logo files.
  function artName(name) { return String(name || '').toLowerCase().replace(/\+/g, 'plus').replace(/[^a-z0-9]/g, ''); }

  // Tiles for HDMI devices. Apps can't pick a specific input on this TV, so these open
  // the TV viewer (org.tizen.tv-viewer), which shows the last input that was used.
  // (Tested: com.samsung.tv.coba.source and org.tizen.SMSourceAPP accept the launch
  // but never come to the front.)
  var SOURCE_APP = 'org.tizen.tv-viewer';
  // settings.inputs: names of devices plugged into the TV, e.g. ['PlayStation']. Each gets a tile.
  var DEVICE_TILES = (SET.inputs || []).map(function (name) {
    return { id: 'source:' + artName(name), name: name, icon: '', source: true };
  });

  // Apps shown first in "More apps", in this order (names or ids); the rest follow alphabetically.
  var MORE_APPS_FIRST = SET.moreAppsFirst || [];

  // Does a settings entry (an app id or an app name, any case) mean this app?
  function isApp(entry, app) {
    return entry === app.id || String(entry).toLowerCase() === app.name.toLowerCase();
  }

  // Apps whose installed icon is only Tizen's generic placeholder; they get a text tile instead.
  var PLACEHOLDER_ICON = { '9Ur5IzDKqV.TizenYouTube': 1, 'PvWgqxV3Xa.YouTubeTV': 1 };

  // Text-tile colours, used when an app has no usable icon.
  var COLORS = { 'netflix': '#b20710', 'prime video': '#1a98ff', 'gallery': '#7a4b94', 'internet': '#3d5a80',
    'youtube': '#e5141a', 'youtube tv': '#e5141a', 'playstation': '#003791' };
  var PALETTE = ['#3d5a80', '#7a4b94', '#2a7f62', '#a0522d', '#5c6b8a', '#8a3b4f', '#3f7a8c'];

  // Sky colours for each part of the day: a top-to-bottom base and two soft glows
  // [x, y, radius (share of width), colour, strength]. accent tints the empty glow.
  var SKY = {
    morning:   { top: [30, 30, 38], bottom: [12, 13, 19], accent: [244, 162, 97],
                 glows: [[0.10, -0.08, 0.80, [244, 162, 97], 0.32], [0.98, 1.05, 0.70, [233, 196, 106], 0.12]] },
    afternoon: { top: [20, 27, 38], bottom: [10, 13, 19], accent: [96, 166, 255],
                 glows: [[0.12, -0.08, 0.80, [96, 166, 255], 0.26], [0.98, 1.05, 0.70, [67, 198, 172], 0.14]] },
    evening:   { top: [30, 23, 36], bottom: [11, 10, 17], accent: [255, 138, 92],
                 glows: [[0.10, -0.08, 0.80, [255, 138, 92], 0.30], [0.98, 1.05, 0.75, [123, 92, 255], 0.22]] },
    night:     { top: [16, 18, 30], bottom: [6, 7, 12], accent: [92, 112, 255],
                 glows: [[0.12, -0.08, 0.80, [66, 86, 214], 0.24], [0.98, 1.05, 0.70, [31, 138, 154], 0.14]] }
  };

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];
  var DOT = '  ·  ';

  var el = {
    stage: document.getElementById('stage'),
    skyA: document.getElementById('sky-a'),
    skyB: document.getElementById('sky-b'),
    grain: document.getElementById('grain'),
    page: document.getElementById('page'),
    eyebrow: document.getElementById('eyebrow'),
    greeting: document.getElementById('greeting'),
    subline: document.getElementById('subline'),
    clockTime: document.getElementById('clock-time'),
    clockAmPm: document.getElementById('clock-ampm'),
    favTrack: document.getElementById('track-fav'),
    moreSection: document.getElementById('row-more'),
    grid: document.getElementById('grid-more'),
    hint: document.getElementById('hint'),
    toast: document.getElementById('toast')
  };

  var state = {
    apps: [],          // launchable apps: {id, name, icon}
    appsKey: '',       // to skip re-rendering when nothing changed
    favorites: [],     // app ids, in display order
    rows: [[]],        // tile elements: row 0 = favorites, rows 1+ = the More apps grid
    row: 0,
    col: 0,
    favCol: 0,         // last column used in favorites, for coming back up
    focused: null,
    link: null,        // the highlighted widget, when it is one that opens an app
    favScroll: 0,      // sideways scroll of the favorites row
    pageY: 0,          // how far the page is scrolled down
    editing: false,
    moving: null,      // index in favorites while an app is picked up
    rendered: false,
    history: { launches: [], last: {} }
  };

  /* ---------------- storage helpers ---------------- */

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }

  /* ---------------- apps & favourites ---------------- */

  function isUserApp(a) {
    if (a.id === selfId || a.id === 'HmBase0001.HomeBase') return false;
    if (!(STORE_ID.test(a.id) || BUILT_IN[a.id])) return false;
    if (HIDE_ID.test(a.id) || HIDE_NAME.test(a.name || '')) return false;
    return true;
  }

  function loadApps(done) {
    if (!onTV) { done((window.SAMPLE_APPS || []).filter(isUserApp)); return; }
    tizen.application.getAppsInfo(function (list) {
      // When two apps share a name (an old app left behind after a new version was
      // released, like HBO Max), keep the one installed most recently. The other's id
      // is kept in "also" so favorites saved with it still find the app.
      var byName = {};
      var apps = [];
      list.forEach(function (a) {
        if (!a.show || !isUserApp(a)) return;
        var key = (a.name || a.id).toLowerCase();
        var when = a.installDate ? a.installDate.getTime() : 0;
        var app = { id: a.id, name: a.name || a.id, icon: a.iconPath || '', also: [], when: when };
        var prev = byName[key];
        if (!prev) { byName[key] = app; apps.push(app); return; }
        if (when > prev.when) {
          app.also = prev.also.concat(prev.id);
          apps[apps.indexOf(prev)] = app;
          byName[key] = app;
        } else {
          prev.also.push(a.id);
        }
      });
      done(apps);
    }, function () {
      toast('Could not read the list of apps');
      done([]);
    });
  }

  function findApp(id) {
    for (var i = 0; i < state.apps.length; i++) if (state.apps[i].id === id) return state.apps[i];
    for (i = 0; i < state.apps.length; i++) {
      if (state.apps[i].also && state.apps[i].also.indexOf(id) !== -1) return state.apps[i];
    }
    return null;
  }

  function loadFavorites() {
    var stored = load(STORE_KEY, null);
    if (Array.isArray(stored)) {
      // Saved ids are mapped to the current app (see "also" in loadApps).
      var favs = [];
      stored.forEach(function (id) {
        var app = findApp(id);
        if (app && favs.indexOf(app.id) === -1) favs.push(app.id);
      });
      state.favorites = favs;
      if (favs.join('|') !== stored.join('|')) saveFavorites();
    } else {
      // First run: pick well-known streaming apps that are installed.
      var favs = [];
      DEFAULT_FAVORITES.forEach(function (entry) {
        state.apps.forEach(function (a) {
          if (isApp(entry, a) && favs.indexOf(a.id) === -1) favs.push(a.id);
        });
      });
      state.favorites = favs;
    }
  }

  function saveFavorites() { save(STORE_KEY, state.favorites); }

  function otherApps() {
    function rank(a) {
      for (var i = 0; i < MORE_APPS_FIRST.length; i++) if (isApp(MORE_APPS_FIRST[i], a)) return i;
      return 999;
    }
    return state.apps
      .filter(function (a) { return state.favorites.indexOf(a.id) === -1; })
      .sort(function (a, b) {
        var ra = rank(a), rb = rank(b);
        if (ra !== rb) return ra - rb;
        return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
      });
  }

  /* ---------------- history: what you open, and when ----------------
   * Kept only on the TV, in this app's own storage. Used for the cards,
   * the captions and where the highlight starts. */

  function loadHistory() {
    var h = load(HISTORY_KEY, null);
    state.history = (h && Array.isArray(h.launches)) ? h : { launches: [], last: {} };
  }

  function recordLaunch(id) {
    var now = Date.now();
    var l = state.history.launches;
    var prev = l.length ? l[l.length - 1] : null;
    if (prev && prev.id === id && now - prev.t < 10 * 60000) prev.t = now; // same app again within 10 min
    else l.push({ id: id, t: now });
    if (l.length > 300) l.splice(0, l.length - 300);
    state.history.last[id] = now;
    save(HISTORY_KEY, state.history);
  }

  function mostRecent() {
    var l = state.history.launches;
    for (var i = l.length - 1; i >= 0; i--) if (findApp(l[i].id)) return l[i];
    return null;
  }

  // The app you tend to open around this time of day (needs a real pattern: at least
  // 3 opens within 90 minutes of now over the last 30 days, and 40% of those opens).
  function usualAppNow() {
    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var cutoff = Date.now() - 30 * 86400000;
    var counts = {}, total = 0;
    state.history.launches.forEach(function (x) {
      if (x.t < cutoff || !findApp(x.id)) return;
      var d = new Date(x.t);
      var diff = Math.abs(d.getHours() * 60 + d.getMinutes() - nowMin);
      if (Math.min(diff, 1440 - diff) > 90) return;
      counts[x.id] = (counts[x.id] || 0) + 1;
      total++;
    });
    var best = null, bestN = 0;
    Object.keys(counts).forEach(function (id) { if (counts[id] > bestN) { best = id; bestN = counts[id]; } });
    return (bestN >= 3 && bestN / total >= 0.4) ? best : null;
  }

  function relativeTime(t) {
    var min = Math.floor(Math.max(0, Date.now() - t) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return min + (min === 1 ? ' minute ago' : ' minutes ago');
    var today = new Date();
    var startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    if (t >= startOfToday) { var h = Math.floor(min / 60); return h + (h === 1 ? ' hour ago' : ' hours ago'); }
    if (t >= startOfToday - 86400000) return 'yesterday';
    var d = new Date(t);
    if (t >= startOfToday - 6 * 86400000) return 'on ' + DAYS[d.getDay()];
    return 'on ' + MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate();
  }

  /* ---------------- dates ---------------- */

  function thanksgiving(y) {
    var d = new Date(y, 10, 1);
    var firstThu = 1 + ((4 - d.getDay() + 7) % 7);
    return new Date(y, 10, firstThu + 21);
  }

  function holidaysAround(y) {
    var out = [];
    [y, y + 1].forEach(function (yy) {
      out.push({ name: 'New Year’s Day', greet: 'Happy New Year', d: new Date(yy, 0, 1) });
      out.push({ name: 'Valentine’s Day', greet: 'Happy Valentine’s Day', d: new Date(yy, 1, 14) });
      out.push({ name: 'the Fourth of July', greet: 'Happy Fourth of July', d: new Date(yy, 6, 4) });
      out.push({ name: 'Halloween', greet: 'Happy Halloween', d: new Date(yy, 9, 31) });
      out.push({ name: 'Thanksgiving', greet: 'Happy Thanksgiving', d: thanksgiving(yy) });
      out.push({ name: 'Christmas Eve', greet: 'Merry Christmas Eve', d: new Date(yy, 11, 24), quiet: true });
      out.push({ name: 'Christmas', greet: 'Merry Christmas', d: new Date(yy, 11, 25) });
      out.push({ name: 'New Year’s Eve', greet: 'Happy New Year’s Eve', d: new Date(yy, 11, 31), quiet: true });
    });
    return out.sort(function (a, b) { return a.d - b.d; });
  }

  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

  function todaysHoliday(now) {
    var today = startOfDay(now).getTime();
    var list = holidaysAround(now.getFullYear());
    for (var i = 0; i < list.length; i++) if (list[i].d.getTime() === today) return list[i];
    return null;
  }

  /* ---------------- colour helpers ---------------- */

  function hexToRgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgba(c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a + ')'; }

  function colorFor(name) {
    var key = name.toLowerCase();
    if (COLORS[key]) return COLORS[key];
    var h = 0;
    for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  // The bundled logo for an app: by id, then by an old id it replaced (see "also" in
  // loadApps), then by name.
  function artworkFor(app) {
    if (ARTWORK[app.id]) return ARTWORK[app.id];
    for (var i = 0; app.also && i < app.also.length; i++) if (ARTWORK[app.also[i]]) return ARTWORK[app.also[i]];
    // App ids can differ by country or app version, so fall back to the name: the
    // longest logo file name the app's name starts with ("Peacock TV" -> peacock.svg).
    var name = artName(app.name), best = null, bestLen = 0;
    for (var id in ARTWORK) {
      var base = ARTWORK[id].file.replace(/(-white)?\.svg$/, '');
      if (name.indexOf(base) === 0 && base.length > bestLen) { best = ARTWORK[id]; bestLen = base.length; }
    }
    return best;
  }

  // The colour an app's tile makes the screen glow.
  function accentFor(app) {
    if (!app) return null;
    var art = artworkFor(app);
    if (art && art.accent) return hexToRgb(art.accent);
    var a = app.icon ? artCache[app.icon] : null;
    if (a && a.accent) return a.accent;
    return hexToRgb(colorFor(app.name));
  }

  /* ---------------- icon artwork ----------------
   * App icons are mostly square logos. To fill a wide tile, we find the opaque
   * part of the icon and the colours along its left and right edges, paint the
   * tile with those colours, and centre the logo at full height so the tile
   * reads as one wide banner. We also pick the icon's most vivid colour for the
   * glow. Results are cached by icon path. */

  var artCache = load(ART_KEY, {}) || {};
  var artSaveTimer = null;
  function saveArt() {
    clearTimeout(artSaveTimer);
    artSaveTimer = setTimeout(function () { save(ART_KEY, artCache); }, 500);
  }

  function rgb(d, i) { return 'rgb(' + d[i] + ',' + d[i + 1] + ',' + d[i + 2] + ')'; }

  function analyzeIcon(img) {
    var W = 96;
    var H = Math.max(1, Math.round(W * img.naturalHeight / img.naturalWidth));
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, W, H);
    var d = ctx.getImageData(0, 0, W, H).data;

    // Bounding box of the opaque part, and the most vivid colour.
    var minX = W, minY = H, maxX = -1, maxY = -1;
    var sr = 0, sg = 0, sb = 0, sw = 0;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var i = (y * W + x) * 4;
        if (d[i + 3] <= 200) continue;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        var mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        var v = mx / 255, s = mx ? (mx - mn) / mx : 0;
        if (v < 0.25 || s < 0.35) continue;
        var w = s * v * s * v;
        sr += d[i] * w; sg += d[i + 1] * w; sb += d[i + 2] * w; sw += w;
      }
    }
    if (maxX < 0) return null;

    // Edge colours a few pixels inside the opaque box (past any rounded corner).
    var inset = Math.max(2, Math.round((maxX - minX) * 0.06));
    var yTop = minY + Math.round((maxY - minY) * 0.18);
    var yBot = minY + Math.round((maxY - minY) * 0.82);
    function px(x, y) { return (y * W + x) * 4; }
    return {
      lt: rgb(d, px(minX + inset, yTop)), lb: rgb(d, px(minX + inset, yBot)),
      rt: rgb(d, px(maxX - inset, yTop)), rb: rgb(d, px(maxX - inset, yBot)),
      bx: minX / W, by: minY / H, bw: (maxX - minX + 1) / W, bh: (maxY - minY + 1) / H,
      accent: sw > W * H * 0.004 ? [Math.round(sr / sw), Math.round(sg / sw), Math.round(sb / sw)] : null
    };
  }

  function placeArt(art, img, a, size) {
    var t = TILE[size];
    // Paint the tile with the icon's own edge colours: left half from the left edge, right half from the right.
    art.style.background =
      'linear-gradient(to bottom, ' + a.lt + ', ' + a.lb + ') left / 51% 100% no-repeat, ' +
      'linear-gradient(to bottom, ' + a.rt + ', ' + a.rb + ') right / 50% 100% no-repeat';
    var nw = img.naturalWidth, nh = img.naturalHeight;
    var s = Math.min(t.h / (a.bh * nh), t.w / (a.bw * nw));
    var w = nw * s, h = nh * s;
    img.style.width = Math.round(w) + 'px';
    img.style.height = Math.round(h) + 'px';
    img.style.left = Math.round(t.w / 2 - (a.bx + a.bw / 2) * w) + 'px';
    img.style.top = Math.round(t.h / 2 - (a.by + a.bh / 2) * h) + 'px';
    img.className = 'banner';
  }

  // The picture part of a tile, at size 'fav', 'more' or 'mini'.
  function makeArt(app, size, text) {
    var art = document.createElement('div');
    art.className = 'art art-' + size;
    var letter = document.createElement('div');
    letter.className = 'letter';
    if (app) {
      letter.textContent = app.name;
      art.style.background = colorFor(app.name);
    } else if (text) {
      letter.appendChild(text);
    }
    art.appendChild(letter);

    var artwork = app ? artworkFor(app) : null;
    if (artwork) {
      var t = TILE[size];
      var logo = document.createElement('img');
      logo.className = 'logo';
      logo.style.width = Math.round(t.w * artwork.w) + 'px';
      logo.style.maxHeight = Math.round(t.h * artwork.h) + 'px';
      var retried = false;
      logo.onerror = function () {
        if (!retried) { retried = true; setTimeout(function () { logo.src = 'art/' + artwork.file + '?retry'; }, 300); return; }
        if (logo.parentNode) logo.parentNode.removeChild(logo);
        letter.style.display = '';
      };
      logo.src = 'art/' + artwork.file;
      art.style.background = artwork.bg;
      art.className += ' has-logo';
      letter.style.display = 'none';
      art.appendChild(logo);
    } else if (app && app.icon && !PLACEHOLDER_ICON[app.id]) {
      var img = document.createElement('img');
      img.onload = function () {
        var a = artCache[app.icon];
        if (a === undefined) {
          try { a = analyzeIcon(img); } catch (e) { a = null; }
          artCache[app.icon] = a;
          saveArt();
        }
        letter.style.display = 'none';
        if (a) placeArt(art, img, a, size);
        else { art.style.background = '#1b1f29'; img.className = 'contain'; }
      };
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
      img.className = 'loading';
      img.src = app.icon;
      art.appendChild(img);
    }
    return art;
  }

  /* ---------------- the sky ----------------
   * 160x90 canvases, stretched to full screen by the graphics chip. They hold the
   * time-of-day colours and a glow in the highlighted app's colour. Redrawing a
   * canvas every frame is too slow on this TV, so each change is drawn once into
   * the hidden layer, which then fades in over the visible one. */

  var sky = {
    layers: [el.skyA, el.skyB],
    front: 0,
    period: null,
    glow: null,        // {x, y, c, a} of the highlighted app's glow
    timer: null,
    fadeTimer: null
  };

  function periodFor(h) {
    if (h >= 5 && h < 11) return 'morning';
    if (h >= 11 && h < 17) return 'afternoon';
    if (h >= 17 && h < 21) return 'evening';
    return 'night';
  }

  // A soft glow: an ellipse (rx, ry) fading out from colour c at strength a.
  function radial(ctx, W, H, x, y, rx, c, a, ry) {
    ry = ry || rx;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(0.45, rgba(c, a * 0.5));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-x, -y * rx / ry, W, H * rx / ry);
    ctx.restore();
  }

  function paintSky(canvas) {
    var ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    var p = SKY[sky.period];
    var base = ctx.createLinearGradient(0, 0, W * 0.25, H);
    base.addColorStop(0, rgba(p.top, 1));
    base.addColorStop(1, rgba(p.bottom, 1));
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);
    p.glows.forEach(function (g) { radial(ctx, W, H, g[0] * W, g[1] * H, g[2] * W, g[3], g[4]); });
    var b = sky.glow;
    if (b && b.a > 0.002) radial(ctx, W, H, b.x * W, b.y * H, 0.36 * W, b.c, b.a, 0.26 * H);
  }

  // Draw the current sky into the hidden layer and fade it in.
  function showSky(instant) {
    var back = sky.layers[1 - sky.front], front = sky.layers[sky.front];
    clearTimeout(sky.fadeTimer);
    paintSky(back);
    front.style.transition = 'none';
    front.style.opacity = 1;
    front.style.zIndex = -3;
    back.style.zIndex = -2;
    back.style.transition = 'none';
    back.style.opacity = 0;
    void back.offsetWidth; // apply the starting opacity before fading
    if (instant || !FADE_MS) {
      back.style.opacity = 1;
    } else {
      back.style.transition = 'opacity ' + FADE_MS + 'ms ease-out';
      back.style.opacity = 1;
    }
    sky.front = 1 - sky.front;
    // Once the new layer covers the screen, stop drawing the old one.
    sky.fadeTimer = setTimeout(function () { front.style.transition = 'none'; front.style.opacity = 0; }, (instant ? 0 : FADE_MS) + 60);
  }

  // How strongly a colour should glow: vivid and dark colours more, pale ones less.
  function glowStrength(c) {
    var lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    var sat = (Math.max.apply(null, c) - Math.min.apply(null, c)) / 255;
    if (sat < 0.15) return 0.2;
    if (lum > 170) return 0.26;
    return 0.42;
  }

  // Position of a node within the page, in page pixels (ignores scrolling and scaling).
  // Chrome measures offsets from the nearest transformed ancestor, so add them up to the page.
  function pagePos(node) {
    var x = 0, y = 0;
    while (node && node !== el.page) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent; }
    return { x: x, y: y };
  }

  // Where a tile will be on screen once scrolling settles (0..1 across and down).
  function tileScreenSpot(tile, row) {
    var p = pagePos(tile);
    var x = p.x + tile.offsetWidth / 2 - (row === 0 ? state.favScroll : 0);
    var y = p.y + tile.firstChild.offsetHeight - state.pageY;
    return { x: x / 1920, y: y / 1080 };
  }

  function glowForTile(tile, row) {
    var app = findApp(tile.getAttribute('data-id'));
    var c = accentFor(app) || SKY[sky.period].accent;
    var a = app ? glowStrength(c) : 0.12;
    clearTimeout(sky.timer);
    // Wait until the highlight settles, so holding an arrow key stays smooth.
    sky.timer = setTimeout(function () {
      if (!tile.parentNode) return;
      var spot = tileScreenSpot(tile, row);
      sky.glow = { x: spot.x, y: spot.y, c: c, a: a };
      showSky(false);
    }, 140);
  }

  function makeGrain() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(128, 128);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var v = Math.random() < 0.5 ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = Math.floor(Math.random() * 10);
    }
    ctx.putImageData(img, 0, 0);
    el.grain.style.backgroundImage = 'url(' + c.toDataURL('image/png') + ')';
    el.grain.style.display = 'block';
  }

  /* ---------------- header ---------------- */

  function updateHeader() {
    var d = new Date();
    if (state.editing) {
      el.eyebrow.textContent = 'Customize';
      el.greeting.textContent = 'Arrange your Home';
      el.subline.textContent = 'Add, move or remove apps, then press Back when you’re done.';
      return;
    }
    el.subline.textContent = '';
    el.eyebrow.textContent = DAYS[d.getDay()] + DOT + MONTHS[d.getMonth()] + ' ' + d.getDate();
    var h = d.getHours();
    var special = todaysHoliday(d);
    var hello = special ? special.greet :
      (h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
    el.greeting.textContent = hello + (OWNER_NAME ? ', ' + OWNER_NAME : '');
  }

  /* ---------------- rendering ---------------- */

  function captionMeta(app) {
    if (!app) return '';
    if (app.source) return 'Switches to the last input';
    var t = state.history.last[app.id];
    return t ? 'Opened ' + relativeTime(t) : '';
  }

  function makeTile(kind, size, app, text) {
    var tile = document.createElement('div');
    tile.className = 'tile ' + size + (kind === 'action' ? ' action' : '');
    tile.setAttribute('data-kind', kind);
    if (app) tile.setAttribute('data-id', app.id);

    var label = null;
    if (kind === 'action') {
      label = document.createDocumentFragment();
      if (!state.editing) {
        var glyph = document.createElement('span');
        if (text === 'Widgets') {
          glyph.className = 'glyph squares';
          glyph.innerHTML = '<svg width="30" height="30" viewBox="0 0 30 30" fill="currentColor">' +
            '<rect x="0" y="0" width="13" height="13" rx="3"/><rect x="17" y="0" width="13" height="13" rx="3"/>' +
            '<rect x="0" y="17" width="13" height="13" rx="3"/><rect x="17" y="17" width="13" height="13" rx="3"/></svg>';
        } else if (text === 'Presets') {
          glyph.className = 'glyph squares';
          glyph.innerHTML = '<svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="3">' +
            '<rect x="1.5" y="9.5" width="19" height="19" rx="4"/><path d="M9.5 5.5a4 4 0 0 1 4-4h11a4 4 0 0 1 4 4v11a4 4 0 0 1-4 4"/></svg>';
        } else {
          glyph.className = 'glyph';
          glyph.textContent = '+';
        }
        label.appendChild(glyph);
      }
      label.appendChild(document.createTextNode(text));
    }
    tile.appendChild(makeArt(app, size, label));

    var caption = document.createElement('div');
    caption.className = 'caption';
    if (app) {
      var name = document.createElement('span');
      name.className = 'name';
      name.textContent = app.name;
      var meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = captionMeta(app);
      caption.appendChild(name);
      caption.appendChild(meta);
    }
    tile.appendChild(caption);
    return tile;
  }

  function updateCaptions() {
    state.rows.forEach(function (row) {
      row.forEach(function (tile) {
        var meta = tile.querySelector('.meta');
        if (meta) meta.textContent = captionMeta(findApp(tile.getAttribute('data-id')));
      });
    });
  }

  function render() {
    el.favTrack.innerHTML = '';
    el.grid.innerHTML = '';
    state.rows = [[]];
    state.focused = null;

    var favFrag = document.createDocumentFragment();
    state.favorites.forEach(function (id, i) {
      var tile = makeTile('app', 'fav', findApp(id));
      if (state.moving === i) tile.className += ' moving';
      favFrag.appendChild(tile);
      state.rows[0].push(tile);
    });
    var action = makeTile('action', 'fav', null, state.editing ? 'Done' : 'Customize');
    favFrag.appendChild(action);
    state.rows[0].push(action);
    if (!state.editing) {
      ['Widgets', 'Presets'].forEach(function (text) {
        var pick = makeTile('action', 'fav', null, text);
        pick.setAttribute('data-action', text.toLowerCase());
        favFrag.appendChild(pick);
        state.rows[0].push(pick);
      });
    }
    el.favTrack.appendChild(favFrag);

    // More apps: a grid, GRID_COLUMNS across.
    var gridFrag = document.createDocumentFragment();
    var others = otherApps();
    document.getElementById('more-count').textContent = others.length || '';
    for (var i = 0; i < others.length; i += GRID_COLUMNS) {
      var rowEl = document.createElement('div');
      rowEl.className = 'grid-row';
      var tiles = [];
      others.slice(i, i + GRID_COLUMNS).forEach(function (app) {
        var tile = makeTile('app', 'more', app);
        rowEl.appendChild(tile);
        tiles.push(tile);
      });
      gridFrag.appendChild(rowEl);
      state.rows.push(tiles);
    }
    if (!others.length) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = state.apps.length ? 'Every app is in your favorites.' : 'No apps found.';
      gridFrag.appendChild(empty);
    }
    el.grid.appendChild(gridFrag);

    el.stage.classList.toggle('editing', state.editing);
    updateHint();
    updateHeader();
    focusAt(Math.min(state.row, state.rows.length - 1), state.col);
  }

  function updateHint() {
    var sep = '<span class="sep">|</span>';
    var html;
    if (state.moving !== null) {
      html = '<b>&larr; &rarr;</b> Move' + sep + '<b>OK</b> Put it here' + sep + '<b>&darr;</b> Remove from favorites';
    } else {
      html = 'Pick an app in <b>More apps</b> to add it' + sep + 'Pick a favorite to move or remove it' + sep + '<b>Back</b> Done';
    }
    el.hint.innerHTML = '<span class="pill">' + html + '</span>';
  }

  /* ---------------- focus & scrolling ---------------- */

  function focusAt(row, col) {
    if (!state.rows[row] || !state.rows[row].length) row = 0;
    var tiles = state.rows[row];
    if (!tiles.length) return;
    col = Math.max(0, Math.min(col, tiles.length - 1));

    state.link = null;
    if (state.focused) state.focused.classList.remove('focused');
    if (state.rows[state.row] && state.row !== row) spreadAround(state.rows[state.row], -1);
    spreadAround(tiles, col);
    state.row = row;
    state.col = col;
    if (row === 0) state.favCol = col;
    var tile = tiles[col];
    tile.classList.add('focused');
    state.focused = tile;
    if (row === 0) scrollFavorites(tile);
    scrollPage(row, tile);
    glowForTile(tile, row);
  }

  // Highlight a widget that opens an app (Spotify). The favorites row remembers its place.
  function focusLink(link) {
    if (state.focused) state.focused.classList.remove('focused');
    spreadAround(state.rows[0], -1);
    state.link = link;
    state.focused = link.el;
    link.el.classList.add('focused');
    clearTimeout(sky.timer);
    sky.timer = setTimeout(function () {
      var app = linkApp(link), c = app && accentFor(app), p = pagePos(link.el);
      if (!c || state.link !== link) return;
      sky.glow = { x: (p.x + link.el.offsetWidth / 2) / 1920, y: (p.y + link.el.offsetHeight) / 1080, c: c, a: glowStrength(c) };
      showSky(false);
    }, 140);
  }

  function linkApp(link) {
    return state.apps.filter(function (a) { return link.app.some(function (name) { return isApp(name, a); }); })[0];
  }

  // Up from favorites: to a widget that opens an app if there is one, then to the presets.
  function goUp() {
    var link = widgets.links()[0];
    if (link && !state.link) focusLink(link);
    else presets.open();
  }

  function linkKey(k) {
    var links = widgets.links(), at = links.map(function (l) { return l.el; }).indexOf(state.link.el);
    if (k === KEY.UP) goUp();
    else if (k === KEY.DOWN || k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) focusAt(0, state.favCol);
    else if (k === KEY.LEFT || k === KEY.RIGHT) {
      var next = links[at + (k === KEY.LEFT ? -1 : 1)];
      if (next) focusLink(next);
      else if (state.link.change) state.link.change(k === KEY.LEFT ? -1 : 1);
    } else if (k === KEY.ENTER) {
      var app = linkApp(state.link);
      if (app) launch(app, state.link.el); else toast(state.link.app[state.link.app.length - 1] + ' isn’t installed on this TV');
    } else return false;
    return true;
  }

  // Move the tiles on each side of the highlighted one a little further away, so the
  // enlarged tile has room. col -1 puts every tile in the row back.
  function spreadAround(tiles, col) {
    for (var i = 0; i < tiles.length; i++) {
      var cl = tiles[i].classList;
      if (col >= 0 && i < col) { cl.add('pre'); cl.remove('post'); }
      else if (col >= 0 && i > col) { cl.add('post'); cl.remove('pre'); }
      else { cl.remove('pre'); cl.remove('post'); }
    }
  }

  // Slide the favorites row sideways to keep the highlighted tile in view.
  function scrollFavorites(tile) {
    var visible = 1920 - 112 * 2;
    var x = state.favScroll;
    var left = pagePos(tile).x - 112;
    var right = left + tile.offsetWidth;
    if (right - x > visible) x = right - visible;
    if (left - x < 0) x = left;
    x = Math.max(0, x);
    if (x !== state.favScroll) {
      state.favScroll = x;
      el.favTrack.style.transform = 'translate3d(' + (-x) + 'px,0,0)';
    }
  }

  // Scroll the page: the top (greeting, cards, favorites) for row 0; the More apps grid below.
  function scrollPage(row, tile) {
    var y = 0;
    if (row > 0) {
      var top = pagePos(tile).y;
      y = Math.max(pagePos(el.moreSection).y - 80, top + TILE.more.h + 80 - 1000);
      y = Math.min(y, Math.max(0, el.page.offsetHeight - 1080));
    }
    if (y !== state.pageY) {
      state.pageY = y;
      el.page.style.transform = 'translate3d(0,' + (-y) + 'px,0)';
    }
  }

  function moveFocus(dRow, dCol) {
    if (dCol) { focusAt(state.row, state.col + dCol); return; }
    var target = state.row + dRow;
    if (target < 0 || target >= state.rows.length || !state.rows[target].length) return;
    if (target === 0) { focusAt(0, state.favCol); return; } // back up to where you were in favorites
    // Pick the tile in the other row closest to where we are on screen.
    var cur = state.rows[state.row][state.col];
    var cx = pagePos(cur).x - (state.row === 0 ? state.favScroll : 0) + cur.offsetWidth / 2;
    var best = 0, bestDist = Infinity;
    state.rows[target].forEach(function (t, i) {
      var d = Math.abs(pagePos(t).x + t.offsetWidth / 2 - cx);
      if (d < bestDist) { bestDist = d; best = i; }
    });
    focusAt(target, best);
  }

  // Where the highlight starts: the app you usually open now, else the last one you opened.
  function startingColumn() {
    var id = usualAppNow();
    if (!id || state.favorites.indexOf(id) === -1) {
      var r = mostRecent();
      id = r ? r.id : null;
    }
    var i = id ? state.favorites.indexOf(id) : -1;
    return i === -1 ? 0 : i;
  }

  /* ---------------- actions ---------------- */

  function activate() {
    var tile = state.rows[state.row][state.col];
    var kind = tile.getAttribute('data-kind');

    if (kind === 'action') {
      var what = tile.getAttribute('data-action');
      if (what === 'widgets') widgets.openPicker(function () {});
      else if (what === 'presets') presets.open();
      else setEditing(!state.editing);
      return;
    }

    var app = findApp(tile.getAttribute('data-id'));
    if (!app) return;

    if (!state.editing) { launch(app, tile); return; }

    if (state.row === 0) {          // pick up a favorite
      state.moving = state.col;
      render();
    } else {                        // add to favorites
      state.favorites.push(app.id);
      saveFavorites();
      render();
      toast(app.name + ' added to favorites');
    }
  }

  function setEditing(on) {
    state.editing = on;
    state.moving = null;
    render();
  }

  function handleMoving(k) {
    var i = state.moving;
    var favs = state.favorites;
    if (k === KEY.LEFT || k === KEY.RIGHT) {
      var j = i + (k === KEY.LEFT ? -1 : 1);
      if (j < 0 || j >= favs.length) return;
      var tmp = favs[i]; favs[i] = favs[j]; favs[j] = tmp;
      state.moving = j;
      state.col = j;
      saveFavorites();
      render();
    } else if (k === KEY.DOWN) {
      var removed = findApp(favs[i]);
      favs.splice(i, 1);
      state.moving = null;
      saveFavorites();
      render();
      if (removed) toast(removed.name + ' moved to More apps');
    } else if (k === KEY.ENTER || k === KEY.UP) {
      state.moving = null;
      render();
    }
  }

  function onBack() {
    if (state.moving !== null) { state.moving = null; render(); return; }
    if (state.editing) { setEditing(false); return; }
    if (state.row > 0) { focusAt(0, state.favCol); return; } // back up to the top
    // Already home: nothing to go back to.
  }

  function launch(app, tile) {
    if (!onTV) {
      recordLaunch(app.id);
      updateCaptions();
      toast(app.source ? 'On the TV this switches to the last input used' : 'On the TV this opens ' + app.name);
      return;
    }
    tile.classList.add('launching');
    tizen.application.launch(app.source ? SOURCE_APP : app.id, function () {
      recordLaunch(app.id);
      setTimeout(function () { tile.classList.remove('launching'); }, 1000);
    }, function () {
      tile.classList.remove('launching');
      toast('Couldn’t open ' + app.name);
    });
  }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2400);
  }

  /* ---------------- clock ---------------- */

  var lastMinute = '';

  function tick() {
    var d = new Date();
    var h = d.getHours();
    var m = d.getMinutes();
    var minute = h + ':' + m;
    if (minute === lastMinute) return;
    lastMinute = minute;
    el.clockTime.textContent = ((h % 12) || 12) + ':' + (m < 10 ? '0' : '') + m;
    el.clockAmPm.textContent = h < 12 ? 'AM' : 'PM';
    var period = periodFor(h);
    if (period !== sky.period) { sky.period = period; showSky(true); }
    if (state.rendered) { updateHeader(); updateCaptions(); }
    if (state.rendered) widgets.minute(m);
  }

  /* ---------------- widgets (widgets.js) ---------------- */

  var widgets = window.HomeWidgets({
    DAYS: DAYS, MONTHS: MONTHS, DOT: DOT, rgba: rgba, load: load, save: save,
    relativeTime: relativeTime, toast: toast, onTV: onTV,
    lastKeyAt: function () { return lastKeyAt; },
    onScreen: function () { return !state.pageY; }, // the widgets scroll away with the page
    // In a desktop browser, data goes through the preview server (sites without CORS headers).
    net: function (url) { return onTV ? url : '/proxy?u=' + encodeURIComponent(url); }
  });
  /* ---------------- presets (presets.js) ---------------- */

  // Favorites from settings.js can be names; saved ones are ids. Apps that are gone are skipped.
  function toFavorites(list) {
    var favs = [];
    list.forEach(function (entry) {
      var app = findApp(entry) || state.apps.filter(function (a) { return isApp(entry, a); })[0];
      if (app && favs.indexOf(app.id) === -1) favs.push(app.id);
    });
    return favs;
  }

  var presets = window.HomePresets({
    KEY: KEY, load: load, save: save, toast: toast, settings: SET.presets, widgetName: widgets.nameOf,
    current: function () { return { widgets: widgets.chosen(), favorites: state.favorites.slice() }; },
    resolve: function (l) { return { widgets: widgets.fit(l.widgets), favorites: toFavorites(l.favorites) }; },
    apply: function (l) {
      state.favorites = toFavorites(l.favorites);
      saveFavorites();
      state.row = 0; state.col = 0;
      render();
      widgets.choose(l.widgets);
    }
  });

  window.__homeRenderWidgets = function () { return widgets.renderNow(); }; // for the test builds

  /* ---------------- start-up ---------------- */

  document.addEventListener('keydown', function (e) {
    lastKeyAt = Date.now();
    if (!state.rendered) return; // still starting up
    var k = e.keyCode;
    if (widgets.pickerOpen()) { e.preventDefault(); widgets.pickerKey(k, KEY); return; }
    if (presets.isOpen()) { e.preventDefault(); presets.key(k); return; }
    if (state.link) { if (linkKey(k)) e.preventDefault(); return; }
    if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) { e.preventDefault(); onBack(); return; }
    if (state.moving !== null) { e.preventDefault(); handleMoving(k); return; }
    switch (k) {
      case KEY.LEFT: moveFocus(0, -1); break;
      case KEY.RIGHT: moveFocus(0, 1); break;
      case KEY.UP: if (state.row === 0 && !state.editing) goUp(); else moveFocus(-1, 0); break;
      case KEY.DOWN: moveFocus(1, 0); break;
      case KEY.ENTER: activate(); break;
      default: return;
    }
    e.preventDefault();
  });

  // Startup timing, for the test builds to report.
  var TIMES = window.__homeTimes = { script: Math.round(performance.now()) };

  // Show the app list remembered from last time straight away, then check the TV's
  // list (which takes a few seconds to assemble) and redraw only if it changed.
  // Asking the TV for its app list keeps it busy for a few seconds, so when a remembered
  // list is already on screen, the check waits until the remote has been idle for a bit.
  var lastKeyAt = 0, appsCheckTimer = null;
  function checkAppsWhenIdle(delay) {
    clearTimeout(appsCheckTimer);
    appsCheckTimer = setTimeout(function () {
      if (Date.now() - lastKeyAt < 3000) { checkAppsWhenIdle(2000); return; }
      loadApps(function (apps) {
        TIMES.appsInfo = Math.round(performance.now());
        save(APPS_CACHE_KEY, apps);
        applyApps(apps);
      });
    }, delay);
  }

  function refresh() {
    if (!state.rendered) {
      var cached = load(APPS_CACHE_KEY, null);
      if (Array.isArray(cached) && cached.length) {
        applyApps(cached);
        TIMES.fromCache = Math.round(performance.now());
        checkAppsWhenIdle(4000);
        return;
      }
      checkAppsWhenIdle(0); // nothing remembered yet: ask the TV right away
      return;
    }
    updateHeader();
    updateCaptions();
    checkAppsWhenIdle(4000);
  }

  function applyApps(list) {
    var apps = list.concat(DEVICE_TILES);
    var key = apps.map(function (a) { return a.id; }).join('|');
    if (key === state.appsKey && state.rendered) { updateHeader(); updateCaptions(); return; }
    state.appsKey = key;
    state.apps = apps;
    loadFavorites();
    if (!state.rendered) { state.row = 0; state.col = startingColumn(); }
    render();
    if (!state.rendered) {
      state.rendered = true;
      TIMES.firstRender = Math.round(performance.now());
      requestAnimationFrame(function () { el.stage.classList.add('ready'); });
      presets.ready();
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    lastMinute = ''; tick(); refresh();
    widgets.wake();
  });

  // In a desktop browser, shrink the 1920x1080 screen to fit the window
  // and load sample apps.
  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    el.stage.style.transform = 'scale(' + s + ')';
  }

  loadHistory();
  if (FLAGS.grain) makeGrain();
  widgets.start();
  tick();
  setInterval(tick, 10000);
  if (onTV) {
    refresh();
  } else {
    window.addEventListener('resize', fit);
    fit();
    // preview/sample-apps.js (your TV's own app list, not in git) if present, else a demo list.
    var addScript = function (src, fallback) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = refresh;
      s.onerror = fallback || refresh;
      document.head.appendChild(s);
    };
    addScript('preview/sample-apps.js', function () { addScript('preview/demo-apps.js'); });
  }
})();
