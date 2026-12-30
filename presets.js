/* Presets: named copies of the whole layout (widgets and favorites, in order), switched from
 * the remote. Press up from Favorites, or open the Presets tile.
 * A preset only changes when you save to it. If you switch away from a layout that isn't
 * saved anywhere, it is kept as "Unsaved layout", so nothing is lost.
 * Same rules as app.js: ES2015 without newer syntax, for Chromium 76. */
window.HomePresets = function (kit) {
  'use strict';

  var KEY = kit.KEY, STORE = 'home.presets.v1', MAX = 7;
  // There's no keyboard on a TV, so names are picked from a list.
  var NAMES = ['Everyday', 'Morning', 'Evening', 'Weekend', 'Movie night', 'Game day', 'Work', 'Guests', 'Holiday',
    'Summer', 'Cozy', 'Minimal', 'Sports', 'Kids', 'Night', 'Party'];

  // { list: [{ name, widgets, favorites }], active: index or -1, unsaved: layout or null }
  var data = kit.load(STORE, null);
  if (!data || !Array.isArray(data.list)) data = null;

  var ui = { open: false, el: null, mode: 'list', row: 0, at: 0, name: '', sure: false };

  function keep() { kit.save(STORE, data); }
  function same(a, b) { return a.widgets.join() === b.widgets.join() && a.favorites.join() === b.favorites.join(); }
  function copy(l, name) { return { name: name, widgets: l.widgets.slice(), favorites: l.favorites.slice() }; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function nameTaken(n, except) { return data.list.some(function (p, i) { return i !== except && p.name === n; }); }
  function freeName() {
    for (var i = 0; i < NAMES.length; i++) if (!nameTaken(NAMES[i], -1)) return NAMES[i];
    return 'Preset ' + (data.list.length + 1);
  }

  // First run: the layout on screen becomes the first preset, plus any listed in settings.js.
  function ready() {
    var now = kit.current(), extra = kit.settings || [];
    function add(p) {
      if (!p.name || data.list.length >= MAX || nameTaken(p.name, -1)) return;
      data.list.push(copy(kit.resolve({ widgets: p.widgets || now.widgets, favorites: p.favorites || now.favorites }), p.name));
    }
    if (data) {
      // Presets added to settings.js since: offered once, so a deleted one stays deleted.
      var offered = data.offered || data.list.map(function (p) { return p.name; });
      var fresh = extra.filter(function (p) { return offered.indexOf(p.name) === -1; });
      if (!fresh.length && data.offered) return;
      fresh.forEach(add);
      data.offered = offered.concat(fresh.map(function (p) { return p.name; }));
      // A new widgets list in settings.js may be one of these: tick the one on screen.
      if (!data.list[data.active] || !same(data.list[data.active], now)) {
        data.list.forEach(function (p, i) { if (same(p, now)) data.active = i; });
      }
      keep();
      return;
    }
    var first = extra.filter(function (p) { return p.current; })[0];
    data = { list: [copy(now, first ? first.name : 'Everyday')], active: 0, unsaved: null };
    extra.forEach(add);
    data.offered = extra.map(function (p) { return p.name; });
    keep();
  }

  function saved(layout) { return data.list.some(function (p) { return same(p, layout); }); }
  function changed(i) { return i === data.active && !same(data.list[i], kit.current()); }

  function use(layout, index) {
    var now = kit.current();
    if (index === -1) data.unsaved = null;                        // back to the unsaved one
    if (!saved(now) && !same(layout, now)) data.unsaved = copy(now, '');
    data.active = index;
    keep();
    close();
    // Let the panel go away first: building a scene takes the TV a moment.
    setTimeout(function () { kit.apply(layout); kit.toast(index === -1 ? 'Unsaved layout' : data.list[index].name); }, 60);
  }

  /* ---------------- the panel ---------------- */

  function rows() {
    if (ui.mode === 'options') {
      var out = [{ id: 'use', name: 'Use this preset' }, { id: 'update', name: 'Save here', about: 'Replace it with the layout on screen now' }, { id: 'rename', name: 'Rename' }];
      if (data.list.length > 1) out.push({ id: 'delete', name: ui.sure ? 'Really delete?' : 'Delete', about: ui.sure ? 'Press OK again to delete it' : '' });
      return out;
    }
    var list = data.list.map(function (p, i) {
      return { id: 'preset', at: i, name: p.name, on: i === data.active, about: describe(p) + (changed(i) ? '  ·  changed since saved' : '') };
    });
    if (data.unsaved && !saved(data.unsaved) && !same(data.unsaved, kit.current())) list.push({ id: 'unsaved', name: 'Unsaved layout', about: describe(data.unsaved) });
    if (data.list.length < MAX) list.push({ id: 'new', name: '+ Save this layout', about: 'Keep what is on screen now as a new preset' });
    return list;
  }

  function describe(l) {
    return (l.widgets.map(kit.widgetName).join(', ') || 'No widgets') + '  ·  ' + l.favorites.length + ' favorites';
  }

  function keyHelp(list) {
    return '<div class="p-keys">' + list.map(function (k) { return '<b>' + k[0] + '</b> ' + k[1]; }).join('<span class="sep">|</span>') + '</div>';
  }

  function draw() {
    var html = '<div class="panel">';
    if (ui.mode === 'rename') {
      html += '<div class="p-title">Name this preset</div><div class="p-sub">' + esc(describe(data.list[ui.at])) + '</div>' +
        '<div class="p-pick"><span>&larr;</span><b>' + esc(ui.name) + '</b><span>&rarr;</span></div>' +
        keyHelp([['&larr; &rarr;', 'Change'], ['OK', 'Done']]);
    } else {
      var opt = ui.mode === 'options';
      html += '<div class="p-title">' + (opt ? esc(data.list[ui.at].name) : 'Presets') + '</div><div class="p-sub">' +
        (opt ? esc(describe(data.list[ui.at])) : 'Your widgets and favorites, saved together. Press <b>&uarr;</b> from Favorites to open this.') + '</div><div class="p-list">';
      rows().forEach(function (r, i) {
        html += '<div class="p-row wide' + (i === ui.row ? ' focused' : '') + (r.on ? ' on' : '') + '">' +
          (opt ? '' : '<span class="p-check">' + (r.on ? '&#10003;' : '') + '</span>') +
          '<span class="p-name">' + esc(r.name) + '</span><span class="p-about">' + esc(r.about || '') + '</span></div>';
      });
      html += '</div>' + keyHelp(opt ? [['OK', 'Choose'], ['Back', 'All presets']] : [['OK', 'Switch'], ['&rarr;', 'Rename, save or delete'], ['Back', 'Close']]);
    }
    ui.el.innerHTML = html + '</div>';
  }

  function open() {
    ready();
    if (!ui.el) {
      ui.el = document.createElement('div');
      ui.el.className = 'picker';
      document.getElementById('stage').appendChild(ui.el);
    }
    ui.open = true; ui.mode = 'list'; ui.row = Math.max(0, data.active);
    draw();
    ui.el.classList.add('show');
  }
  function close() { ui.open = false; ui.el.classList.remove('show'); }

  function rename(at) {
    ui.mode = 'rename'; ui.at = at; ui.name = data.list[at].name;
  }

  function choose(r) {
    if (!r) return;
    if (r.id === 'preset') { use(data.list[r.at], r.at); return; }
    if (r.id === 'unsaved') { use(data.unsaved, -1); return; }
    if (r.id === 'new') {
      data.list.push(copy(kit.current(), freeName()));
      data.active = data.list.length - 1;
      keep();
      rename(data.active);
    } else if (r.id === 'use') { use(data.list[ui.at], ui.at); return; }
    else if (r.id === 'update') {
      data.list[ui.at] = copy(kit.current(), data.list[ui.at].name);
      data.active = ui.at;
      keep();
      kit.toast('Saved to ' + data.list[ui.at].name);
      ui.mode = 'list'; ui.row = ui.at;
    } else if (r.id === 'rename') rename(ui.at);
    else if (r.id === 'delete') {
      if (!ui.sure) { ui.sure = true; draw(); return; }
      var gone = data.list.splice(ui.at, 1)[0];
      if (data.active === ui.at) data.active = -1;
      else if (data.active > ui.at) data.active--;
      keep();
      kit.toast(gone.name + ' deleted');
      ui.mode = 'list'; ui.row = Math.min(ui.at, data.list.length - 1);
    }
    draw();
  }

  function key(k) {
    var back = k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE;
    if (ui.mode === 'rename') {
      if (k === KEY.LEFT || k === KEY.RIGHT) {
        // The current name stays in the list, so you can always come back to it.
        var own = data.list[ui.at].name, names = (NAMES.indexOf(own) === -1 ? [own] : []).concat(NAMES).filter(function (n) { return !nameTaken(n, ui.at); });
        var i = names.indexOf(ui.name) + (k === KEY.LEFT ? -1 : 1);
        ui.name = names[(i + names.length) % names.length];
      } else if (k === KEY.ENTER || back) {
        if (!back) { data.list[ui.at].name = ui.name; keep(); }
        ui.mode = 'list'; ui.row = ui.at;
      } else return;
      draw();
      return;
    }
    var list = rows();
    if (k === KEY.UP) { ui.row = Math.max(0, ui.row - 1); ui.sure = false; }
    else if (k === KEY.DOWN) { ui.row = Math.min(list.length - 1, ui.row + 1); ui.sure = false; }
    else if (k === KEY.ENTER) { choose(list[ui.row]); return; }
    else if (k === KEY.RIGHT && ui.mode === 'list' && list[ui.row].id === 'preset') { ui.mode = 'options'; ui.at = list[ui.row].at; ui.row = 0; ui.sure = false; }
    else if (back || (k === KEY.LEFT && ui.mode === 'options')) {
      if (ui.mode === 'list') { close(); return; }
      ui.mode = 'list'; ui.row = ui.at;
    } else return;
    draw();
  }

  return { open: open, key: key, isOpen: function () { return ui.open; }, ready: ready };
};
