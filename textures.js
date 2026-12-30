/**
 * Procedural physical surface texture generator for The Ergons Files.
 * Renders wood grain, fibrous manila cardstock, cotton bond paper,
 * ruled notepad paper, and leather desk blotter onto offscreen canvases
 * and exposes them as CSS custom properties (--tex-*).
 */
(function () {
  'use strict';

  function mulberry32(seed) {
    return function () {
      var t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function encodeTile(c) {
    try {
      var webp = c.toDataURL('image/webp', 0.85);
      if (webp && webp.indexOf('data:image/webp') === 0) return webp;
    } catch (e) {}
    return c.toDataURL('image/png');
  }

  function buildWoodTexture() {
    var w = 256;
    var h = 256;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    var rand = mulberry32(101);

    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#4f230b');
    grad.addColorStop(0.5, '#5b290e');
    grad.addColorStop(1, '#471e08');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (var i = 0; i < 120; i++) {
      var y = rand() * h;
      var amp = 2 + rand() * 6;
      var freq = 0.014 + rand() * 0.025;
      var phase = rand() * Math.PI * 2;
      var dark = rand() > 0.35;
      ctx.beginPath();
      ctx.lineWidth = 0.6 + rand() * 2.0;
      ctx.strokeStyle = dark
        ? 'rgba(24, 9, 2, ' + (0.08 + rand() * 0.16).toFixed(3) + ')'
        : 'rgba(165, 92, 38, ' + (0.05 + rand() * 0.1).toFixed(3) + ')';

      for (var x = 0; x <= w; x += 8) {
        var yy = y + Math.sin(x * freq + phase) * amp + Math.cos(x * 0.006) * 2;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }

    for (var p = 0; p < 340; p++) {
      var px = rand() * w;
      var py = rand() * h;
      var plen = 4 + rand() * 14;
      ctx.fillStyle = 'rgba(20, 7, 1, ' + (0.08 + rand() * 0.14).toFixed(3) + ')';
      ctx.fillRect(px, py, plen, 1);
    }

    ctx.fillStyle = 'rgba(15, 5, 1, 0.25)';
    ctx.fillRect(0, 127, w, 2);
    ctx.fillStyle = 'rgba(190, 115, 55, 0.08)';
    ctx.fillRect(0, 129, w, 1);

    return encodeTile(c);
  }

  function buildManilaTexture() {
    var size = 192;
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    var rand = mulberry32(202);

    ctx.fillStyle = '#cdb56c';
    ctx.fillRect(0, 0, size, size);

    var img = ctx.getImageData(0, 0, size, size);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var delta = (rand() - 0.5) * 16;
      d[i] = Math.min(255, Math.max(0, d[i] + delta));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + delta * 0.92));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + delta * 0.72));
    }
    ctx.putImageData(img, 0, 0);

    for (var f = 0; f < 620; f++) {
      var fx = rand() * size;
      var fy = rand() * size;
      var ang = rand() * Math.PI * 2;
      var len = 2 + rand() * 6;
      ctx.beginPath();
      ctx.lineWidth = 0.5 + rand() * 0.6;
      ctx.strokeStyle =
        rand() > 0.45
          ? 'rgba(112, 82, 22, ' + (0.06 + rand() * 0.1).toFixed(3) + ')'
          : 'rgba(248, 232, 176, ' + (0.08 + rand() * 0.12).toFixed(3) + ')';
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(
        fx + Math.cos(ang + 0.4) * (len * 0.5),
        fy + Math.sin(ang + 0.4) * (len * 0.5),
        fx + Math.cos(ang) * len,
        fy + Math.sin(ang) * len
      );
      ctx.stroke();
    }

    for (var s = 0; s < 90; s++) {
      ctx.fillStyle = 'rgba(72, 48, 12, ' + (0.12 + rand() * 0.18).toFixed(3) + ')';
      ctx.fillRect(rand() * size, rand() * size, 1.3, 1.3);
    }

    return encodeTile(c);
  }

  function buildPaperTexture() {
    var size = 200;
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    var rand = mulberry32(303);

    ctx.fillStyle = '#f2efe4';
    ctx.fillRect(0, 0, size, size);

    var img = ctx.getImageData(0, 0, size, size);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (rand() - 0.5) * 11;
      d[i] = Math.min(255, Math.max(0, d[i] + n));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n * 0.95));
    }
    ctx.putImageData(img, 0, 0);

    for (var f = 0; f < 340; f++) {
      var x = rand() * size;
      var y = rand() * size;
      var a = rand() * Math.PI * 2;
      var l = 2 + rand() * 5;
      ctx.beginPath();
      ctx.lineWidth = 0.5;
      ctx.strokeStyle =
        rand() > 0.5
          ? 'rgba(130, 118, 92, ' + (0.04 + rand() * 0.06).toFixed(3) + ')'
          : 'rgba(255, 255, 252, ' + (0.14 + rand() * 0.16).toFixed(3) + ')';
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }

    for (var k = 0; k < 28; k++) {
      ctx.fillStyle = 'rgba(135, 98, 46, ' + (0.04 + rand() * 0.08).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, 0.5 + rand() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    return encodeTile(c);
  }

  function buildRuledTexture() {
    var w = 192;
    var h = 204;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    var rand = mulberry32(404);

    ctx.fillStyle = '#fcf9ea';
    ctx.fillRect(0, 0, w, h);

    for (var i = 0; i < 240; i++) {
      ctx.fillStyle = 'rgba(120, 105, 70, ' + (0.03 + rand() * 0.05).toFixed(3) + ')';
      ctx.fillRect(rand() * w, rand() * h, 1.2, 1.2);
    }

    ctx.strokeStyle = 'rgba(116, 155, 201, 0.65)';
    ctx.lineWidth = 1;
    for (var y = 34; y < h; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(196, 88, 82, 0.42)';
    ctx.beginPath();
    ctx.moveTo(28.5, 0);
    ctx.lineTo(28.5, h);
    ctx.stroke();

    return encodeTile(c);
  }

  function applyTextures() {
    try {
      var cached = null;
      try {
        var raw = sessionStorage.getItem('ergons-tex-v2');
        if (raw) cached = JSON.parse(raw);
      } catch (e) {}

      if (cached && cached.wood && cached.manila && cached.paper && cached.ruled) {
        var root = document.documentElement.style;
        root.setProperty('--tex-wood', 'url("' + cached.wood + '")');
        root.setProperty('--tex-manila', 'url("' + cached.manila + '")');
        root.setProperty('--tex-paper', 'url("' + cached.paper + '")');
        root.setProperty('--tex-ruled', 'url("' + cached.ruled + '")');
        return;
      }

      var generate = function () {
        try {
          var built = {
            wood: buildWoodTexture(),
            manila: buildManilaTexture(),
            paper: buildPaperTexture(),
            ruled: buildRuledTexture()
          };
          try { sessionStorage.setItem('ergons-tex-v2', JSON.stringify(built)); } catch (e) {}
          var root = document.documentElement.style;
          root.setProperty('--tex-wood', 'url("' + built.wood + '")');
          root.setProperty('--tex-manila', 'url("' + built.manila + '")');
          root.setProperty('--tex-paper', 'url("' + built.paper + '")');
          root.setProperty('--tex-ruled', 'url("' + built.ruled + '")');
        } catch (e) {}
      };

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(generate);
      } else {
        setTimeout(generate, 0);
      }
    } catch (e) {
      // Graceful fallback to CSS gradients if canvas is unavailable
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyTextures);
  } else {
    applyTextures();
  }
})();
