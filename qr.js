/**
 * Self-contained ISO/IEC 18004 QR Code Generator (Byte Mode, ECC Level M, Versions 1-6)
 * Zero dependencies, CSP-safe, renders crisp vector SVG or Canvas QR matrices for certificate verification URLs.
 */
(function (root) {
  'use strict';

  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(ecCount) {
    var poly = [1];
    for (var i = 0; i < ecCount; i++) {
      var next = new Array(poly.length + 1).fill(0);
      var factor = GF_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var res = new Array(data.length + ecCount).fill(0);
    for (var i = 0; i < data.length; i++) res[i] = data[i];
    for (var k = 0; k < data.length; k++) {
      var coef = res[k];
      if (coef !== 0) {
        for (var j = 0; j < gen.length; j++) {
          res[k + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version configs for ECC Level M (versions 1..6)
  var VERSIONS_M = [
    null,
    { size: 21, cap: 14, totalData: 16, blocks: [[1, 16, 10]], align: [] },
    { size: 25, cap: 26, totalData: 28, blocks: [[1, 28, 16]], align: [6, 18] },
    { size: 29, cap: 42, totalData: 44, blocks: [[1, 44, 26]], align: [6, 22] },
    { size: 33, cap: 62, totalData: 64, blocks: [[2, 32, 18]], align: [6, 26] },
    { size: 37, cap: 84, totalData: 86, blocks: [[2, 43, 24]], align: [6, 30] },
    { size: 41, cap: 106, totalData: 108, blocks: [[4, 27, 16]], align: [6, 34] }
  ];

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(String(str)));
    }
    var out = [];
    for (var i = 0; i < str.length; i++) {
      out.push(str.charCodeAt(i) & 0xff);
    }
    return out;
  }

  function buildDataCodewords(bytes, cfg) {
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    // Byte mode indicator (0100)
    pushBits(4, 4);
    // Character count (8 bits for versions 1-9)
    pushBits(bytes.length, 8);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    var totalBits = cfg.totalData * 8;
    // Terminator
    for (var t = 0; t < 4 && bits.length < totalBits; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var padBytes = [0xec, 0x11];
    var p = 0;
    while (bits.length < totalBits) {
      pushBits(padBytes[p % 2], 8);
      p++;
    }
    var codewords = [];
    for (var b = 0; b < bits.length; b += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[b + k];
      codewords.push(v);
    }
    return codewords;
  }

  function interleaveBlocks(codewords, cfg) {
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;
    cfg.blocks.forEach(function (blkSpec) {
      var count = blkSpec[0];
      var dataLen = blkSpec[1];
      var ecLen = blkSpec[2];
      for (var i = 0; i < count; i++) {
        var chunk = codewords.slice(offset, offset + dataLen);
        offset += dataLen;
        dataBlocks.push(chunk);
        ecBlocks.push(rsEncode(chunk, ecLen));
      }
    });
    var result = [];
    var maxData = Math.max.apply(null, dataBlocks.map(function (b) { return b.length; }));
    for (var d = 0; d < maxData; d++) {
      dataBlocks.forEach(function (blk) {
        if (d < blk.length) result.push(blk[d]);
      });
    }
    var maxEc = Math.max.apply(null, ecBlocks.map(function (b) { return b.length; }));
    for (var e = 0; e < maxEc; e++) {
      ecBlocks.forEach(function (blk) {
        if (e < blk.length) result.push(blk[e]);
      });
    }
    return result;
  }

  function makeMatrix(size) {
    var m = [];
    var reserved = [];
    for (var r = 0; r < size; r++) {
      m.push(new Int8Array(size));
      reserved.push(new Uint8Array(size));
    }
    return { m: m, reserved: reserved, size: size };
  }

  function setMod(mat, r, c, dark, isRes) {
    if (r < 0 || c < 0 || r >= mat.size || c >= mat.size) return;
    mat.m[r][c] = dark ? 1 : 0;
    if (isRes) mat.reserved[r][c] = 1;
  }

  function drawFinder(mat, topR, leftC) {
    for (var r = -1; r <= 7; r++) {
      for (var c = -1; c <= 7; c++) {
        var rr = topR + r;
        var cc = leftC + c;
        if (rr < 0 || cc < 0 || rr >= mat.size || cc >= mat.size) continue;
        var inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        var isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        var isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setMod(mat, rr, cc, inOuter && (isBorder || isInner), true);
      }
    }
  }

  function drawAlignment(mat, centerR, centerC) {
    for (var r = -2; r <= 2; r++) {
      for (var c = -2; c <= 2; c++) {
        var dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
        setMod(mat, centerR + r, centerC + c, dark, true);
      }
    }
  }

  function formatBitsForMask(maskId) {
    // ECC Level M = 00
    var data = (0 << 3) | maskId;
    var d = data << 10;
    var poly = 0x537;
    for (var bit = 14; bit >= 10; bit--) {
      if ((d >>> bit) & 1) d ^= poly << (bit - 10);
    }
    return ((data << 10) | d) ^ 0x5412;
  }

  function writeFormat(mat, maskId) {
    var bits = formatBitsForMask(maskId);
    var s = mat.size;
    for (var i = 0; i < 15; i++) {
      var dark = Boolean((bits >>> i) & 1);
      if (i < 6) setMod(mat, i, 8, dark, true);
      else if (i < 8) setMod(mat, i + 1, 8, dark, true);
      else setMod(mat, s - 15 + i, 8, dark, true);

      if (i < 8) setMod(mat, 8, s - 1 - i, dark, true);
      else if (i < 9) setMod(mat, 8, 15 - i, dark, true);
      else setMod(mat, 8, 14 - i, dark, true);
    }
    setMod(mat, s - 8, 8, true, true);
  }

  function setupPatterns(mat, cfg) {
    var s = mat.size;
    drawFinder(mat, 0, 0);
    drawFinder(mat, 0, s - 7);
    drawFinder(mat, s - 7, 0);

    // Alignment patterns (skip corners covered by finder patterns)
    if (cfg.align.length) {
      cfg.align.forEach(function (r) {
        cfg.align.forEach(function (c) {
          if ((r <= 8 && c <= 8) || (r <= 8 && c >= s - 9) || (r >= s - 9 && c <= 8)) return;
          drawAlignment(mat, r, c);
        });
      });
    }

    // Timing patterns
    for (var i = 8; i < s - 8; i++) {
      setMod(mat, 6, i, i % 2 === 0, true);
      setMod(mat, i, 6, i % 2 === 0, true);
    }

    // Reserve format areas
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        mat.reserved[8][f] = 1;
        mat.reserved[f][8] = 1;
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      mat.reserved[8][s - 1 - f2] = 1;
      mat.reserved[s - 1 - f2][8] = 1;
    }
    mat.reserved[s - 8][8] = 1;
  }

  function placeDataAndMask(mat, codewords, maskId) {
    var s = mat.size;
    var bitIdx = 0;
    var totalBits = codewords.length * 8;
    var dir = -1;
    for (var right = s - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var step = 0; step < s; step++) {
        var r = dir === -1 ? (s - 1 - step) : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = right - dx;
          if (mat.reserved[r][c]) continue;
          var bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          var maskBit = 0;
          if (maskId === 0) maskBit = (r + c) % 2 === 0 ? 1 : 0;
          else if (maskId === 1) maskBit = r % 2 === 0 ? 1 : 0;
          else if (maskId === 2) maskBit = c % 3 === 0 ? 1 : 0;
          else if (maskId === 3) maskBit = (r + c) % 3 === 0 ? 1 : 0;
          mat.m[r][c] = bit ^ maskBit;
        }
      }
      dir = -dir;
    }
    writeFormat(mat, maskId);
  }

  function penaltyScore(mat) {
    var s = mat.size;
    var score = 0;
    for (var r = 0; r < s; r++) {
      var run = 1;
      for (var c = 1; c < s; c++) {
        if (mat.m[r][c] === mat.m[r][c - 1]) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (var c2 = 0; c2 < s; c2++) {
      var run2 = 1;
      for (var r2 = 1; r2 < s; r2++) {
        if (mat.m[r2][c2] === mat.m[r2 - 1][c2]) run2++;
        else {
          if (run2 >= 5) score += 3 + (run2 - 5);
          run2 = 1;
        }
      }
      if (run2 >= 5) score += 3 + (run2 - 5);
    }
    return score;
  }

  function generateMatrix(text) {
    var bytes = toUtf8Bytes(text);
    var chosenVer = -1;
    for (var v = 1; v < VERSIONS_M.length; v++) {
      if (bytes.length <= VERSIONS_M[v].cap) {
        chosenVer = v;
        break;
      }
    }
    if (chosenVer < 0) {
      bytes = bytes.slice(0, VERSIONS_M[VERSIONS_M.length - 1].cap);
      chosenVer = VERSIONS_M.length - 1;
    }
    var cfg = VERSIONS_M[chosenVer];
    var codewords = interleaveBlocks(buildDataCodewords(bytes, cfg), cfg);

    var bestMat = null;
    var bestScore = Infinity;
    for (var maskId = 0; maskId < 4; maskId++) {
      var mat = makeMatrix(cfg.size);
      setupPatterns(mat, cfg);
      placeDataAndMask(mat, codewords, maskId);
      var sc = penaltyScore(mat);
      if (sc < bestScore) {
        bestScore = sc;
        bestMat = mat;
      }
    }
    return bestMat.m;
  }

  function drawToCanvas(ctx, text, x, y, drawSize, darkColor, lightColor) {
    var matrix = generateMatrix(text);
    var n = matrix.length;
    var quiet = 2;
    var total = n + quiet * 2;
    var mod = drawSize / total;
    ctx.save();
    ctx.fillStyle = lightColor || '#f7f1dd';
    ctx.fillRect(x, y, drawSize, drawSize);
    ctx.fillStyle = darkColor || '#14100b';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (matrix[r][c]) {
          ctx.fillRect(
            Math.floor(x + (c + quiet) * mod),
            Math.floor(y + (r + quiet) * mod),
            Math.ceil(mod),
            Math.ceil(mod)
          );
        }
      }
    }
    ctx.restore();
  }

  function toSvg(text, darkColor, lightColor) {
    var matrix = generateMatrix(text);
    var n = matrix.length;
    var quiet = 2;
    var total = n + quiet * 2;
    var paths = [];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (matrix[r][c]) {
          paths.push('M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z');
        }
      }
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges">' +
      '<rect width="100%" height="100%" fill="' + (lightColor || '#f7f1dd') + '"/>' +
      '<path d="' + paths.join('') + '" fill="' + (darkColor || '#14100b') + '"/>' +
      '</svg>'
    );
  }

  root.ErgonsQR = {
    generateMatrix: generateMatrix,
    drawToCanvas: drawToCanvas,
    toSvg: toSvg
  };
})(typeof window !== 'undefined' ? window : globalThis);
