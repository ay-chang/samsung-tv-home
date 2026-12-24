/* Shared pixel-art helpers for the animated scenes (aquarium.js, street.js).
 * Same rules as app.js: ES2015 without newer syntax, for Chromium 76. */
window.HomePixels = (function () {
  'use strict';

  var PX = 4; // one art pixel = 4 screen pixels

  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(a, b, t) {
    return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
  }
  function lighten(c, amount) { return mix(c, [255, 255, 255], amount); }
  function darken(c, amount) { return mix(c, [0, 0, 0], amount); }

  // Draw a w x h pixel picture with draw(set, w, h, blend), then scale it up by PX with hard edges.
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
    // Tint what is already there: t = 0 leaves it, 1 replaces it. For soft light and shadow.
    function blend(x, y, c, t) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      var i = (y * w + x) * 4;
      d[i] += (c[0] - d[i]) * t; d[i + 1] += (c[1] - d[i + 1]) * t; d[i + 2] += (c[2] - d[i + 2]) * t;
    }
    draw(set, w, h, blend);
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

  function el(tag, cls, style) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (style) e.setAttribute('style', style);
    return e;
  }

  return { PX: PX, rgb: rgb, mix: mix, lighten: lighten, darken: darken, dither: dither,
    pixelCanvas: pixelCanvas, toImg: toImg, el: el };
})();
