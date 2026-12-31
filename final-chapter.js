/**
 * The Ergons Files — Final Chapter Controller
 * Handles authenticated completion verification, optional Web Audio soundscape,
 * personalized typing opening, appreciation letter, feedback submission,
 * cinematic certificate reveal + high-res PDF download, and final Ergons screen.
 */
(function () {
  'use strict';

  document.querySelectorAll('link[data-async-font]').forEach(function (lnk) {
    lnk.media = 'all';
  });

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Ambient dust particles (lightweight, max 26 motes, disabled when reduced-motion)
  (function initDust() {
    if (reducedMotion) return;
    var canvas = document.getElementById('fc-dust');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var particles = [];
    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);
    for (var i = 0; i < 24; i++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: 0.8 + Math.random() * 1.8,
        vx: (Math.random() - 0.5) * 0.25,
        vy: -0.15 - Math.random() * 0.3,
        a: 0.15 + Math.random() * 0.45
      });
    }
    (function loop() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach(function (p) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) { p.y = canvas.height + 10; p.x = Math.random() * canvas.width; }
        if (p.x < -10) p.x = canvas.width + 10;
        if (p.x > canvas.width + 10) p.x = -10;
        ctx.fillStyle = 'rgba(243, 220, 138, ' + p.a + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      requestAnimationFrame(loop);
    })();
  })();

  // Optional gentle Web Audio controller (never autoplays)
  var soundEnabled = false;
  var audioCtx = null;
  var padGain = null;
  var soundBtn = document.getElementById('fc-sound-btn');

  function playTone(freq, dur, vol, type) {
    if (!soundEnabled || !audioCtx) return;
    try {
      var now = audioCtx.currentTime;
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol || 0.06, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (dur || 0.18));
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + (dur || 0.18));
    } catch (e) {}
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    if (soundEnabled && !audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
      try {
        var drone = audioCtx.createOscillator();
        padGain = audioCtx.createGain();
        drone.type = 'sine';
        drone.frequency.value = 110;
        padGain.gain.value = 0.015;
        drone.connect(padGain);
        padGain.connect(audioCtx.destination);
        drone.start();
      } catch (e) {}
    }
    if (audioCtx && audioCtx.state === 'suspended' && soundEnabled) {
      audioCtx.resume().catch(function () {});
    }
    if (padGain && audioCtx) {
      padGain.gain.setTargetAtTime(soundEnabled ? 0.015 : 0.0001, audioCtx.currentTime, 0.15);
    }
    if (soundBtn) {
      soundBtn.textContent = 'Sound: ' + (soundEnabled ? 'on' : 'off');
      soundBtn.setAttribute('aria-pressed', String(soundEnabled));
    }
    if (soundEnabled) playTone(523.25, 0.25, 0.05);
  }

  if (soundBtn) soundBtn.addEventListener('click', toggleSound);

  // Scene & Session State
  var scenes = {
    loading: document.getElementById('scene-loading'),
    opening: document.getElementById('scene-opening'),
    appreciation: document.getElementById('scene-appreciation'),
    feedback: document.getElementById('scene-feedback'),
    certificate: document.getElementById('scene-certificate'),
    final: document.getElementById('scene-final')
  };

  var gateTitle = document.getElementById('fc-gate-title');
  var gateDesc = document.getElementById('fc-gate-desc');
  var gateBtn = document.getElementById('fc-gate-btn');

  var participantName = '';
  var participantId = '';
  var existingFeedback = null;
  var issuedCert = null;
  var activeTimers = [];

  function clearTimers() {
    activeTimers.forEach(function (t) { clearTimeout(t); });
    activeTimers = [];
  }

  function showScene(name) {
    clearTimers();
    Object.keys(scenes).forEach(function (k) {
      var el = scenes[k];
      if (!el) return;
      var active = k === name;
      el.hidden = !active;
      el.classList.toggle('active', active);
    });
  }

  // Stage 1: Opening Sequence
  var openStatusEl = document.getElementById('open-status');
  var openLine1El = document.getElementById('open-line-1');
  var openLine2El = document.getElementById('open-line-2');
  var openCongratsEl = document.getElementById('open-congrats');
  var btnSkipOpening = document.getElementById('btn-skip-opening');
  var btnNextOpening = document.getElementById('btn-next-opening');

  function typeText(el, fullText, speedMs, done) {
    if (!el) return done && done();
    if (reducedMotion || speedMs <= 0) {
      el.textContent = fullText;
      if (done) done();
      return;
    }
    var i = 0;
    el.textContent = '';
    (function step() {
      el.textContent = fullText.slice(0, ++i);
      if (i % 3 === 0 && fullText[i - 1] !== ' ') playTone(660, 0.04, 0.02, 'triangle');
      if (i < fullText.length) {
        activeTimers.push(setTimeout(step, speedMs));
      } else if (done) {
        done();
      }
    })();
  }

  function revealOpeningImmediate() {
    clearTimers();
    if (openStatusEl) openStatusEl.textContent = 'CASE STATUS: COMPLETED';
    if (openLine1El) openLine1El.textContent = 'Every mystery has an ending...';
    if (openLine2El) openLine2El.textContent = 'But every investigation leaves behind something valuable.';
    if (openCongratsEl) openCongratsEl.textContent = 'Congratulations, ' + participantName + '!';
    if (btnSkipOpening) btnSkipOpening.hidden = true;
    if (btnNextOpening) btnNextOpening.hidden = false;
  }

  function startOpeningSequence() {
    showScene('opening');
    if (btnSkipOpening) btnSkipOpening.hidden = false;
    if (btnNextOpening) btnNextOpening.hidden = true;
    if (openStatusEl) openStatusEl.textContent = '';
    if (openLine1El) openLine1El.textContent = '';
    if (openLine2El) openLine2El.textContent = '';
    if (openCongratsEl) openCongratsEl.textContent = '';

    if (reducedMotion) {
      revealOpeningImmediate();
      return;
    }

    typeText(openStatusEl, 'CASE STATUS: COMPLETED', 32, function () {
      activeTimers.push(setTimeout(function () {
        typeText(openLine1El, 'Every mystery has an ending...', 28, function () {
          activeTimers.push(setTimeout(function () {
            typeText(openLine2El, 'But every investigation leaves behind something valuable.', 24, function () {
              activeTimers.push(setTimeout(function () {
                playTone(587.33, 0.35, 0.06);
                typeText(openCongratsEl, 'Congratulations, ' + participantName + '!', 30, function () {
                  if (btnSkipOpening) btnSkipOpening.hidden = true;
                  if (btnNextOpening) btnNextOpening.hidden = false;
                });
              }, 350));
            });
          }, 300));
        });
      }, 280));
    });
  }

  if (btnSkipOpening) btnSkipOpening.addEventListener('click', revealOpeningImmediate);
  if (btnNextOpening) btnNextOpening.addEventListener('click', function () { startAppreciationSequence(); });

  // Stage 2: Appreciation Sequence
  var appLogoReveal = document.getElementById('app-logo-reveal');
  var appSalutation = document.getElementById('app-salutation');
  var appSignoff = document.getElementById('app-signoff');
  var btnSkipApp = document.getElementById('btn-skip-appreciation');
  var btnNextApp = document.getElementById('btn-next-appreciation');

  function revealAppreciationImmediate() {
    clearTimers();
    if (appLogoReveal) appLogoReveal.classList.add('visible');
    document.querySelectorAll('#app-lines .fc-msg-line').forEach(function (p) {
      p.classList.add('visible');
    });
    if (appSignoff) appSignoff.classList.add('visible');
    if (btnSkipApp) btnSkipApp.hidden = true;
    if (btnNextApp) btnNextApp.hidden = false;
  }

  function startAppreciationSequence() {
    showScene('appreciation');
    if (appSalutation) appSalutation.textContent = 'Dear ' + participantName + ',';
    if (btnSkipApp) btnSkipApp.hidden = false;
    if (btnNextApp) btnNextApp.hidden = true;
    if (appLogoReveal) appLogoReveal.classList.remove('visible');
    var lines = Array.prototype.slice.call(document.querySelectorAll('#app-lines .fc-msg-line'));
    lines.forEach(function (p) { p.classList.remove('visible'); });
    if (appSignoff) appSignoff.classList.remove('visible');

    if (reducedMotion) {
      revealAppreciationImmediate();
      return;
    }

    activeTimers.push(setTimeout(function () {
      if (appLogoReveal) appLogoReveal.classList.add('visible');
      playTone(440, 0.3, 0.05);
    }, 150));

    lines.forEach(function (lineEl, idx) {
      activeTimers.push(setTimeout(function () {
        lineEl.classList.add('visible');
      }, 450 + idx * 620));
    });

    activeTimers.push(setTimeout(function () {
      if (appSignoff) appSignoff.classList.add('visible');
      if (btnSkipApp) btnSkipApp.hidden = true;
      if (btnNextApp) btnNextApp.hidden = false;
    }, 450 + lines.length * 620 + 250));
  }

  if (btnSkipApp) btnSkipApp.addEventListener('click', revealAppreciationImmediate);
  if (btnNextApp) btnNextApp.addEventListener('click', function () { enterFeedbackOrCertificate(); });

  // Stage 3: Event Feedback Experience
  var fbFormWrap = document.getElementById('fb-form-wrap');
  var fbThanksWrap = document.getElementById('fb-thanks-wrap');
  var fbForm = document.getElementById('fc-feedback-form');
  var fbMsg = document.getElementById('fb-msg');
  var fbImprove = document.getElementById('fb-improve');
  var fbComments = document.getElementById('fb-comments');
  var btnSubmitFb = document.getElementById('btn-submit-feedback');
  var btnSkipFb = document.getElementById('btn-skip-feedback');
  var btnAfterFb = document.getElementById('btn-after-feedback');

  var fbRating = 0;
  var fbDifficulty = '';
  var fbEnjoyed = '';
  var FB_DRAFT_KEY = 'ergons-fc-fb-draft';

  function saveFbDraft() {
    try {
      localStorage.setItem(FB_DRAFT_KEY, JSON.stringify({
        rating: fbRating,
        difficulty: fbDifficulty,
        enjoyed: fbEnjoyed,
        improvement: fbImprove ? fbImprove.value : '',
        comments: fbComments ? fbComments.value : ''
      }));
    } catch (e) {}
  }

  function restoreFbDraft() {
    try {
      var raw = localStorage.getItem(FB_DRAFT_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d.rating) setStarRating(d.rating);
      if (d.difficulty) setDifficulty(d.difficulty);
      if (d.enjoyed) setEnjoyed(d.enjoyed);
      if (fbImprove && d.improvement) fbImprove.value = d.improvement;
      if (fbComments && d.comments) fbComments.value = d.comments;
    } catch (e) {}
  }

  function setStarRating(val) {
    fbRating = val;
    document.querySelectorAll('#fb-stars .fc-star').forEach(function (btn) {
      var v = parseInt(btn.getAttribute('data-star') || '0', 10);
      btn.classList.toggle('active', v <= fbRating);
    });
    saveFbDraft();
  }

  function setDifficulty(val) {
    fbDifficulty = val;
    document.querySelectorAll('#fb-difficulty .fc-chip').forEach(function (btn) {
      btn.classList.toggle('selected', btn.getAttribute('data-diff') === val);
    });
    saveFbDraft();
  }

  function setEnjoyed(val) {
    fbEnjoyed = val;
    document.querySelectorAll('#fb-enjoyed .fc-chip').forEach(function (btn) {
      btn.classList.toggle('selected', btn.getAttribute('data-enj') === val);
    });
    saveFbDraft();
  }

  document.querySelectorAll('#fb-stars .fc-star').forEach(function (btn) {
    btn.addEventListener('click', function () {
      setStarRating(parseInt(btn.getAttribute('data-star') || '0', 10));
      playTone(620, 0.08, 0.03);
    });
  });
  document.querySelectorAll('#fb-difficulty .fc-chip').forEach(function (btn) {
    btn.addEventListener('click', function () { setDifficulty(btn.getAttribute('data-diff')); });
  });
  document.querySelectorAll('#fb-enjoyed .fc-chip').forEach(function (btn) {
    btn.addEventListener('click', function () { setEnjoyed(btn.getAttribute('data-enj')); });
  });
  if (fbImprove) fbImprove.addEventListener('input', saveFbDraft);
  if (fbComments) fbComments.addEventListener('input', saveFbDraft);

  function enterFeedbackOrCertificate() {
    if (existingFeedback) {
      showScene('feedback');
      if (fbFormWrap) fbFormWrap.hidden = true;
      if (fbThanksWrap) fbThanksWrap.hidden = false;
      return;
    }
    showScene('feedback');
    if (fbFormWrap) fbFormWrap.hidden = false;
    if (fbThanksWrap) fbThanksWrap.hidden = true;
    restoreFbDraft();
  }

  if (fbForm) {
    fbForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!fbRating) {
        if (fbMsg) fbMsg.textContent = 'Please select a star rating (1–5) before submitting.';
        return;
      }
      if (!fbDifficulty) {
        if (fbMsg) fbMsg.textContent = 'Please rate the investigation difficulty.';
        return;
      }
      if (!fbEnjoyed) {
        if (fbMsg) fbMsg.textContent = 'Please select what you enjoyed most.';
        return;
      }
      saveFbDraft();
      if (btnSubmitFb) btnSubmitFb.disabled = true;
      if (fbMsg) fbMsg.textContent = 'Recording feedback...';

      fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: fbRating,
          difficulty: fbDifficulty,
          enjoyed: fbEnjoyed,
          improvement: fbImprove ? fbImprove.value.trim() : '',
          comments: fbComments ? fbComments.value.trim() : ''
        })
      })
        .then(function (r) { return r.json().then(function (d) { return { status: r.status, ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (btnSubmitFb) btnSubmitFb.disabled = false;
          if (!res.ok && res.status !== 409) {
            if (fbMsg) fbMsg.textContent = (res.data && res.data.error) || 'Network error — your feedback draft is safely saved. Please retry.';
            return;
          }
          existingFeedback = (res.data && res.data.feedback) || { recorded: true };
          try { localStorage.removeItem(FB_DRAFT_KEY); } catch (err) {}
          playTone(659.25, 0.3, 0.06);
          if (fbFormWrap) fbFormWrap.hidden = true;
          if (fbThanksWrap) fbThanksWrap.hidden = false;
        })
        .catch(function () {
          if (btnSubmitFb) btnSubmitFb.disabled = false;
          if (fbMsg) fbMsg.textContent = 'Temporary network failure — your feedback draft is preserved. Click Submit to retry, or skip to Certificate.';
        });
    });
  }

  if (btnSkipFb) btnSkipFb.addEventListener('click', function () { enterCertificateStage(); });
  if (btnAfterFb) btnAfterFb.addEventListener('click', function () { enterCertificateStage(); });

  // Stage 4: Certificate Reveal Experience
  var certTeaser = document.getElementById('cert-teaser');
  var certStage = document.getElementById('cert-reveal-stage');
  var certDossier = document.getElementById('cert-dossier');
  var btnUnlockCert = document.getElementById('btn-unlock-cert');
  var certErrMsg = document.getElementById('cert-err-msg');
  var btnSkipCertAnim = document.getElementById('btn-skip-cert-anim');
  var btnDownloadPdf = document.getElementById('btn-download-pdf');
  var btnPreviewCert = document.getElementById('btn-preview-cert');
  var btnFinishChapter = document.getElementById('btn-finish-chapter');
  var btnReturnSite = document.getElementById('btn-return-site');

  var cpName = document.getElementById('cp-name');
  var cpId = document.getElementById('cp-id');
  var cpDate = document.getElementById('cp-date');
  var cpQr = document.getElementById('cp-qr');

  var previewModal = document.getElementById('cert-preview-modal');
  var previewImg = document.getElementById('cert-preview-img');
  var modalDownloadPdf = document.getElementById('modal-download-pdf');
  var modalClosePreview = document.getElementById('modal-close-preview');

  function populateCertificateCard(cert) {
    issuedCert = cert;
    var verifyUrl = window.location.origin + '/verify?id=' + encodeURIComponent(cert.certificateId);
    cert.verifyUrl = verifyUrl;
    if (cpName) cpName.textContent = cert.participantName || participantName;
    if (cpId) cpId.textContent = cert.certificateId;
    if (cpDate && window.ErgonsCert) {
      cpDate.textContent = window.ErgonsCert.formatIssueDate(cert.issueDate);
    }
    if (cpQr && window.ErgonsQR) {
      cpQr.innerHTML = window.ErgonsQR.toSvg(verifyUrl, '#14100b', '#faf4e1');
    }
  }

  function settleCertificateImmediate() {
    clearTimers();
    if (certDossier) {
      certDossier.classList.add('is-opened', 'is-unfolded', 'is-name-in', 'is-logo-in', 'is-settled');
    }
    if (btnSkipCertAnim) btnSkipCertAnim.hidden = true;
    if (btnDownloadPdf) btnDownloadPdf.hidden = false;
    if (btnPreviewCert) btnPreviewCert.hidden = false;
    if (btnFinishChapter) btnFinishChapter.hidden = false;
    if (btnReturnSite) btnReturnSite.hidden = false;
  }

  function playCertificateReveal() {
    if (certTeaser) certTeaser.hidden = true;
    if (certStage) certStage.hidden = false;
    if (certDossier) {
      certDossier.classList.remove('is-opened', 'is-unfolded', 'is-name-in', 'is-logo-in', 'is-settled');
    }
    if (btnSkipCertAnim) btnSkipCertAnim.hidden = false;
    if (btnDownloadPdf) btnDownloadPdf.hidden = true;
    if (btnPreviewCert) btnPreviewCert.hidden = true;
    if (btnFinishChapter) btnFinishChapter.hidden = true;
    if (btnReturnSite) btnReturnSite.hidden = true;

    if (reducedMotion) {
      settleCertificateImmediate();
      return;
    }

    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-opened');
      playTone(392, 0.35, 0.05);
    }, 260));
    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-unfolded');
    }, 780));
    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-name-in');
      playTone(587.33, 0.4, 0.06);
    }, 1350));
    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-logo-in');
      playTone(783.99, 0.45, 0.05);
    }, 1850));
    activeTimers.push(setTimeout(settleCertificateImmediate, 2400));
  }

  function enterCertificateStage() {
    showScene('certificate');
    if (issuedCert) {
      populateCertificateCard(issuedCert);
      if (certTeaser) certTeaser.hidden = true;
      if (certStage) certStage.hidden = false;
      settleCertificateImmediate();
      return;
    }
    if (certTeaser) certTeaser.hidden = false;
    if (certStage) certStage.hidden = true;
  }

  if (btnUnlockCert) {
    btnUnlockCert.addEventListener('click', function () {
      btnUnlockCert.disabled = true;
      if (certErrMsg) certErrMsg.textContent = 'Generating official credential...';
      fetch('/api/certificate/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          btnUnlockCert.disabled = false;
          if (!res.ok || !res.data || !res.data.ok || !res.data.certificate) {
            if (certErrMsg) certErrMsg.textContent = (res.data && res.data.error) || 'Could not unlock certificate.';
            return;
          }
          if (certErrMsg) certErrMsg.textContent = '';
          populateCertificateCard(res.data.certificate);
          try { localStorage.setItem('ergons-surprise-done-' + participantId, '1'); } catch (e) {}
          fetch('/api/surprise/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}'
          }).catch(function () {});
          playCertificateReveal();
        })
        .catch(function () {
          btnUnlockCert.disabled = false;
          if (certErrMsg) certErrMsg.textContent = 'Network error issuing certificate. Please try again.';
        });
    });
  }

  if (btnSkipCertAnim) btnSkipCertAnim.addEventListener('click', settleCertificateImmediate);

  function handleDownloadPdf(btn) {
    if (!issuedCert || !window.ErgonsCert) return;
    var orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Preparing PDF...';
    window.ErgonsCert.downloadPdf(issuedCert)
      .then(function () {
        btn.disabled = false;
        btn.textContent = orig;
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = orig;
        alert('Could not generate PDF. Please try again.');
      });
  }

  if (btnDownloadPdf) btnDownloadPdf.addEventListener('click', function () { handleDownloadPdf(btnDownloadPdf); });
  if (modalDownloadPdf) modalDownloadPdf.addEventListener('click', function () { handleDownloadPdf(modalDownloadPdf); });

  if (btnPreviewCert && previewModal) {
    btnPreviewCert.addEventListener('click', function () {
      if (!issuedCert || !window.ErgonsCert) return;
      btnPreviewCert.disabled = true;
      window.ErgonsCert.renderPreviewUrl(issuedCert)
        .then(function (out) {
          btnPreviewCert.disabled = false;
          if (previewImg) previewImg.src = out.dataUrl;
          previewModal.hidden = false;
        })
        .catch(function () {
          btnPreviewCert.disabled = false;
        });
    });
  }
  if (modalClosePreview && previewModal) {
    modalClosePreview.addEventListener('click', function () { previewModal.hidden = true; });
    previewModal.addEventListener('click', function (e) {
      if (e.target === previewModal) previewModal.hidden = true;
    });
  }

  if (btnFinishChapter) {
    btnFinishChapter.addEventListener('click', function () {
      showScene('final');
    });
  }

  var btnReopenCert = document.getElementById('btn-reopen-cert');
  if (btnReopenCert) {
    btnReopenCert.addEventListener('click', function () {
      enterCertificateStage();
    });
  }

  // Boot: authenticate & mark surprise opened cleanly via backend
  fetch('/api/surprise/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}'
  })
    .then(function (r) { return r.json().then(function (d) { return { status: r.status, ok: r.ok, data: d }; }); })
    .then(function (res) {
      if (!res.ok || !res.data || !res.data.ok) {
        if (gateTitle) {
          gateTitle.textContent = res.status === 401 ? 'Verification Required' : 'Investigation Not Completed Yet';
        }
        if (gateDesc) {
          gateDesc.textContent = (res.data && res.data.error) || 'Please verify your Investigation ID and complete all 5 levels first.';
        }
        if (gateBtn) gateBtn.hidden = false;
        return;
      }

      participantName = res.data.participantName || 'Investigator';
      participantId = res.data.participantId || '';
      existingFeedback = res.data.feedback || null;
      issuedCert = res.data.certificate || null;

      try {
        if (participantId) localStorage.setItem('ergons-surprise-opened-' + participantId, '1');
      } catch (e) {}

      // Recover returning completed session smoothly without re-forcing full intro
      if (issuedCert) {
        populateCertificateCard(issuedCert);
        enterCertificateStage();
      } else if (res.data.surprise && res.data.surprise.completedAt) {
        enterFeedbackOrCertificate();
      } else {
        startOpeningSequence();
      }
    })
    .catch(function () {
      if (gateTitle) gateTitle.textContent = 'Connection Error';
      if (gateDesc) gateDesc.textContent = 'Unable to verify your final chapter dossier. Please reload the page.';
      if (gateBtn) gateBtn.hidden = false;
    });
})();
