/**
 * High-Resolution Certificate Canvas Renderer & Zero-Dependency Binary PDF Builder
 * Renders A4 Landscape (2480 x 1754 px) black, ivory & gold Ergons dossier certificate
 * with Ergons Community emblem, verified participant details, and scannable QR code,
 * and exports a valid A4 PDF (841.89 x 595.28 pt) preserving full visual fidelity.
 */
(function (root) {
  'use strict';

  function formatIssueDate(isoStr) {
    var d = isoStr ? new Date(isoStr) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });
  }

  function loadLogo(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src || 'assets/ergons-logo.png';
    });
  }

  function drawCornerBracket(ctx, x, y, dx, dy, len, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + dx * len, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * len);
    ctx.stroke();
    ctx.restore();
  }

  var cachedPaperTile = null;

  function buildCottonPaperTile() {
    if (cachedPaperTile) return cachedPaperTile;
    var size = 256;
    var tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    var tctx = tile.getContext('2d');
    tctx.fillStyle = '#f3ebd3';
    tctx.fillRect(0, 0, size, size);

    var seed = 4049;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    // Fine mineral & rag cotton paper grain
    var img = tctx.getImageData(0, 0, size, size);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (rand() - 0.5) * 14;
      d[i] = Math.min(255, Math.max(0, d[i] + n));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n * 0.94));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n * 0.8));
    }
    tctx.putImageData(img, 0, 0);

    // Subtle organic cellulose fibers & warm flecks
    for (var f = 0; f < 460; f++) {
      var fx = rand() * size;
      var fy = rand() * size;
      var ang = rand() * Math.PI * 2;
      var len = 2 + rand() * 5.5;
      tctx.beginPath();
      tctx.lineWidth = 0.5 + rand() * 0.5;
      tctx.strokeStyle =
        rand() > 0.45
          ? 'rgba(136, 108, 62, ' + (0.04 + rand() * 0.06).toFixed(3) + ')'
          : 'rgba(255, 250, 236, ' + (0.08 + rand() * 0.1).toFixed(3) + ')';
      tctx.moveTo(fx, fy);
      tctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
      tctx.stroke();
    }
    for (var k = 0; k < 28; k++) {
      tctx.fillStyle = 'rgba(122, 92, 48, ' + (0.06 + rand() * 0.08).toFixed(3) + ')';
      tctx.beginPath();
      tctx.arc(rand() * size, rand() * size, 0.7 + rand() * 1.1, 0, Math.PI * 2);
      tctx.fill();
    }
    cachedPaperTile = tile;
    return tile;
  }

  function renderCertificateCanvas(cert, logoImg) {
    var W = 2480;
    var H = 1754;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var ctx = c.getContext('2d');

    // Warm archival manila & charcoal outer backing rim
    var backGrad = ctx.createRadialGradient(W * 0.5, H * 0.45, 200, W * 0.5, H * 0.5, W * 0.75);
    backGrad.addColorStop(0, '#2c2216');
    backGrad.addColorStop(1, '#15100a');
    ctx.fillStyle = backGrad;
    ctx.fillRect(0, 0, W, H);

    // Outer brass & aged cardstock border
    ctx.strokeStyle = '#c89e3c';
    ctx.lineWidth = 4;
    ctx.strokeRect(52, 48, W - 104, H - 96);

    // Physical Textured Cotton Archival Paper Sheet
    var padX = 86;
    var padY = 82;
    var innerW = W - padX * 2;
    var innerH = H - padY * 2;

    var paperPattern = ctx.createPattern(buildCottonPaperTile(), 'repeat');
    if (paperPattern) {
      ctx.fillStyle = paperPattern;
      ctx.fillRect(padX, padY, innerW, innerH);
    } else {
      ctx.fillStyle = '#f3ebd3';
      ctx.fillRect(padX, padY, innerW, innerH);
    }

    // Subtle aged parchment edge vignette across paper sheet
    var paperVignette = ctx.createRadialGradient(W * 0.5, H * 0.48, innerW * 0.25, W * 0.5, H * 0.5, innerW * 0.68);
    paperVignette.addColorStop(0, 'rgba(255, 251, 240, 0.28)');
    paperVignette.addColorStop(0.75, 'rgba(222, 202, 152, 0.14)');
    paperVignette.addColorStop(1, 'rgba(138, 102, 46, 0.26)');
    ctx.fillStyle = paperVignette;
    ctx.fillRect(padX, padY, innerW, innerH);

    // Inner archival double rules inside textured cotton paper
    ctx.strokeStyle = '#9c731c';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(padX + 18, padY + 18, innerW - 36, innerH - 36);

    ctx.strokeStyle = 'rgba(122, 86, 20, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX + 30, padY + 30, innerW - 60, innerH - 60);

    // Decorative corner brackets
    drawCornerBracket(ctx, padX + 44, padY + 44, 1, 1, 46, '#9c731c');
    drawCornerBracket(ctx, padX + innerW - 44, padY + 44, -1, 1, 46, '#9c731c');
    drawCornerBracket(ctx, padX + 44, padY + innerH - 44, 1, -1, 46, '#9c731c');
    drawCornerBracket(ctx, padX + innerW - 44, padY + innerH - 44, -1, -1, 46, '#9c731c');

    // Subtle classified watermark in background
    ctx.save();
    ctx.translate(W * 0.5, H * 0.53);
    ctx.rotate(-0.18);
    ctx.font = 'bold 124px Georgia, serif';
    ctx.fillStyle = 'rgba(138, 102, 24, 0.045)';
    ctx.textAlign = 'center';
    ctx.fillText('CASE CLEARED · ERGONS', 0, 0);
    ctx.restore();

    // Top classified dossier reference strip
    ctx.fillStyle = '#6f5524';
    ctx.font = '600 24px "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('DOSSIER // ' + (cert.eventId || 'ERGONS-FILES-2026'), padX + 66, padY + 86);
    ctx.textAlign = 'right';
    ctx.fillText('OFFICIAL VERIFICATION RECORD', padX + innerW - 66, padY + 86);

    // Center emblem seal
    var logoY = 236;
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(W * 0.5, logoY, 68, 0, Math.PI * 2);
      ctx.fillStyle = '#18130d';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#c89e3c';
      ctx.stroke();
      ctx.clip();
      ctx.drawImage(logoImg, W * 0.5 - 52, logoY - 52, 104, 104);
      ctx.restore();
    }

    // Main title
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7d5714';
    ctx.font = '700 26px "Courier New", monospace';
    ctx.fillText('ERGONS COMMUNITY PRESENTS', W * 0.5, 348);

    ctx.fillStyle = '#1b150d';
    ctx.font = '700 66px Georgia, "Times New Roman", serif';
    ctx.fillText('CERTIFICATE OF PARTICIPATION', W * 0.5, 434);

    // Decorative gold divider
    ctx.strokeStyle = '#b98d2b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(W * 0.5 - 320, 464);
    ctx.lineTo(W * 0.5 + 320, 464);
    ctx.stroke();

    ctx.fillStyle = '#534532';
    ctx.font = 'italic 34px Georgia, serif';
    ctx.fillText('This certificate is proudly presented to', W * 0.5, 540);

    // Actual Participant Name (fit font smoothly if long)
    var nameStr = String(cert.participantName || '').trim();
    var nameFontPx = nameStr.length > 28 ? 68 : (nameStr.length > 20 ? 82 : 96);
    ctx.fillStyle = '#14100b';
    ctx.font = '700 ' + nameFontPx + 'px Georgia, "Times New Roman", serif';
    ctx.fillText(nameStr, W * 0.5, 672);

    // Gold underline under participant name
    var nameWidth = Math.min(1320, Math.max(580, ctx.measureText(nameStr).width + 110));
    ctx.strokeStyle = '#c89e3c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W * 0.5 - nameWidth / 2, 706);
    ctx.lineTo(W * 0.5 + nameWidth / 2, 706);
    ctx.stroke();

    // Event description lines
    ctx.fillStyle = '#473a27';
    ctx.font = '400 34px Georgia, serif';
    ctx.fillText('For successfully participating in', W * 0.5, 788);

    ctx.fillStyle = '#7e1c14';
    ctx.font = '700 56px Georgia, "Times New Roman", serif';
    ctx.fillText('THE ERGONS FILES', W * 0.5, 868);

    ctx.fillStyle = '#241c11';
    ctx.font = '600 33px Georgia, serif';
    ctx.fillText('An Online Mystery & Investigation Challenge', W * 0.5, 930);

    ctx.fillStyle = '#534532';
    ctx.font = '400 31px Georgia, serif';
    ctx.fillText('Organised by Ergons Community.', W * 0.5, 984);

    // Motto ribbon
    ctx.fillStyle = '#7d5714';
    ctx.font = 'italic 600 30px Georgia, serif';
    ctx.fillText('"Learn. Connect. Grow. Together."', W * 0.5, 1070);

    // Bottom Left: Metadata block
    var footY = 1236;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5b4c36';
    ctx.font = '700 24px "Courier New", monospace';
    ctx.fillText('CERTIFICATE ID:', padX + 86, footY);
    ctx.fillStyle = '#14100b';
    ctx.font = '700 29px "Courier New", monospace';
    ctx.fillText(cert.certificateId || '', padX + 86, footY + 42);

    ctx.fillStyle = '#5b4c36';
    ctx.font = '700 24px "Courier New", monospace';
    ctx.fillText('ISSUE DATE:', padX + 86, footY + 114);
    ctx.fillStyle = '#14100b';
    ctx.font = '700 29px "Courier New", monospace';
    ctx.fillText(formatIssueDate(cert.issueDate), padX + 86, footY + 156);

    // Bottom Center: Authorisation block + distressed ink stamp
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(W * 0.5, footY + 34);
    ctx.rotate(-0.08);
    ctx.strokeStyle = 'rgba(155, 28, 18, 0.82)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#9b1c12';
    ctx.font = '700 18px "Courier New", monospace';
    ctx.fillText('VERIFIED', 0, -8);
    ctx.fillText('ERGONS', 0, 16);
    ctx.restore();

    ctx.fillStyle = '#5b4c36';
    ctx.font = '700 22px "Courier New", monospace';
    ctx.fillText('AUTHORISED BY:', W * 0.5, footY + 144);
    ctx.fillStyle = '#14100b';
    ctx.font = '700 32px Georgia, serif';
    ctx.fillText('ERGONS COMMUNITY', W * 0.5, footY + 188);

    // Bottom Right: Scannable Verification QR Code
    var qrSize = 236;
    var qrX = padX + innerW - 86 - qrSize;
    var qrY = footY - 40;
    var verifyUrl =
      (cert.verifyUrl || (root.location ? root.location.origin + '/verify?id=' + encodeURIComponent(cert.certificateId) : ''));

    ctx.strokeStyle = '#b68928';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);

    if (root.ErgonsQR && verifyUrl) {
      root.ErgonsQR.drawToCanvas(ctx, verifyUrl, qrX, qrY, qrSize, '#14100b', '#faf5e4');
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5b4c36';
    ctx.font = '700 20px "Courier New", monospace';
    ctx.fillText('SCAN TO VERIFY', qrX + qrSize / 2, qrY + qrSize + 40);

    return c;
  }

  function dataUrlToUint8Array(dataUrl) {
    var base64 = dataUrl.split(',')[1];
    var bin = atob(base64);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function concatUint8(chunks) {
    var total = chunks.reduce(function (s, a) { return s + a.length; }, 0);
    var out = new Uint8Array(total);
    var offset = 0;
    chunks.forEach(function (a) {
      out.set(a, offset);
      offset += a.length;
    });
    return out;
  }

  function asciiBytes(str) {
    var arr = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) arr[i] = str.charCodeAt(i) & 0xff;
    return arr;
  }

  // Minimal PDF 1.4 binary writer wrapping crisp JPEG XObject on A4 Landscape (841.89 x 595.28 pt)
  function buildPdfFromCanvas(canvas) {
    var jpgDataUrl = canvas.toDataURL('image/jpeg', 0.94);
    var jpgBytes = dataUrlToUint8Array(jpgDataUrl);
    var imgW = canvas.width;
    var imgH = canvas.height;
    var pageW = 841.89;
    var pageH = 595.28;

    var parts = [];
    var offsets = [];
    var pos = 0;

    function pushBytes(b) {
      parts.push(b);
      pos += b.length;
    }
    function pushStr(s) {
      pushBytes(asciiBytes(s));
    }

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    // Obj 1: Catalog
    offsets.push(pos);
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Obj 2: Pages
    offsets.push(pos);
    pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    // Obj 3: Page (A4 Landscape)
    offsets.push(pos);
    pushStr(
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageW + ' ' + pageH + '] ' +
      '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n'
    );

    // Obj 4: JPEG Image XObject
    offsets.push(pos);
    pushStr(
      '4 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + imgW + ' /Height ' + imgH +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpgBytes.length + ' >>\nstream\n'
    );
    pushBytes(jpgBytes);
    pushStr('\nendstream\nendobj\n');

    // Obj 5: Content Stream drawing Im0 full-bleed across A4 Landscape
    var contentStr = 'q ' + pageW + ' 0 0 ' + pageH + ' 0 0 cm /Im0 Do Q';
    offsets.push(pos);
    pushStr('5 0 obj\n<< /Length ' + contentStr.length + ' >>\nstream\n' + contentStr + '\nendstream\nendobj\n');

    var xrefPos = pos;
    pushStr('xref\n0 6\n0000000000 65535 f \n');
    offsets.forEach(function (off) {
      pushStr(String(off).padStart(10, '0') + ' 00000 n \n');
    });
    pushStr('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF');

    return new Blob([concatUint8(parts)], { type: 'application/pdf' });
  }

  async function renderPreviewUrl(cert) {
    var logoImg = await loadLogo('assets/ergons-logo.png');
    var canvas = renderCertificateCanvas(cert, logoImg);
    return {
      canvas: canvas,
      dataUrl: canvas.toDataURL('image/png')
    };
  }

  async function downloadPdf(cert) {
    var logoImg = await loadLogo('assets/ergons-logo.png');
    var canvas = renderCertificateCanvas(cert, logoImg);
    var pdfBlob = buildPdfFromCanvas(canvas);
    var safeName = String(cert.participantName || 'Participant')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'Participant';
    var url = URL.createObjectURL(pdfBlob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'The-Ergons-Files-Certificate-' + safeName + '.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
    return pdfBlob;
  }

  root.ErgonsCert = {
    formatIssueDate: formatIssueDate,
    renderPreviewUrl: renderPreviewUrl,
    downloadPdf: downloadPdf,
    buildPdfFromCanvas: buildPdfFromCanvas
  };
})(typeof window !== 'undefined' ? window : globalThis);
