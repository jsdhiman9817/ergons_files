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

  function renderCertificateCanvas(cert, logoImg) {
    var W = 2480;
    var H = 1754;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var ctx = c.getContext('2d');

    // Outer obsidian dossier backdrop
    var bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.42, 120, W * 0.5, H * 0.5, W * 0.72);
    bgGrad.addColorStop(0, '#1e1912');
    bgGrad.addColorStop(0.55, '#120f0b');
    bgGrad.addColorStop(1, '#090705');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle warm gold ambient spotlight
    var glow = ctx.createRadialGradient(W * 0.5, H * 0.34, 40, W * 0.5, H * 0.34, 920);
    glow.addColorStop(0, 'rgba(212, 175, 55, 0.14)');
    glow.addColorStop(1, 'rgba(212, 175, 55, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Inner ivory parchment field with dark framed borders
    var padX = 86;
    var padY = 82;
    var innerW = W - padX * 2;
    var innerH = H - padY * 2;

    // Gold outer frame line
    ctx.strokeStyle = '#c89e3c';
    ctx.lineWidth = 4;
    ctx.strokeRect(52, 48, W - 104, H - 96);

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.42)';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(66, 62, W - 132, H - 124);

    // Ivory parchment card inside
    var ivGrad = ctx.createLinearGradient(padX, padY, padX, padY + innerH);
    ivGrad.addColorStop(0, '#faf5e4');
    ivGrad.addColorStop(0.5, '#f5eed8');
    ivGrad.addColorStop(1, '#efe4c5');
    ctx.fillStyle = ivGrad;
    ctx.fillRect(padX, padY, innerW, innerH);

    // Inner gold border inside ivory card
    ctx.strokeStyle = '#b68928';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(padX + 18, padY + 18, innerW - 36, innerH - 36);

    ctx.strokeStyle = 'rgba(138, 102, 24, 0.38)';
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

    // Bottom Center: Authorisation block + circular stamp
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(W * 0.5, footY + 34);
    ctx.strokeStyle = 'rgba(138, 102, 24, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#7d5714';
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
