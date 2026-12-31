/**
 * The Ergons Files — Final Chapter: Envelope -> Unfold -> 3-Page Pinned Packet
 * -> Alphabet Typewriter w/ Sound -> Feedback Page -> Line-by-Line Animated Certificate + Replay
 */
(function () {
  'use strict';

  document.querySelectorAll('link[data-async-font]').forEach(function (lnk) {
    lnk.media = 'all';
  });

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var soundBtn = document.getElementById('fc-sound-btn');
  var ambBtn = document.getElementById('fc-amb-btn');
  var sheetEl = document.getElementById('fc-sheet');
  var sheetHeaderEl = document.getElementById('fc-sheet-header');
  var footerDimEl = document.getElementById('fc-footer-dim');
  var sideStampEl = document.getElementById('fc-side-stamp');
  var chapterDots = Array.prototype.slice.call(document.querySelectorAll('#fc-chapter-dots .page-dot'));

  // Envelope Overlay Elements
  var envOverlay = document.getElementById('scene-envelope');
  var envDeck = document.getElementById('fc-envelope-deck');
  var envNameEl = document.getElementById('fc-env-name');
  var foldRecEl = document.getElementById('fc-fold-recipient');
  var btnEnvOpen = document.getElementById('btn-env-open');

  function getSaved(k) {
    try { return localStorage.getItem(k) || ''; } catch (e) { return ''; }
  }
  function setSaved(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }

  function syncAudioButtons() {
    var sOn = window.ErgonsAudio && window.ErgonsAudio.isEnabled();
    var aOn = window.ErgonsAudio && window.ErgonsAudio.isAmbienceOn();
    if (soundBtn) {
      soundBtn.textContent = 'Sound: ' + (sOn ? 'on' : 'off');
      soundBtn.setAttribute('aria-pressed', String(Boolean(sOn)));
    }
    if (ambBtn) {
      ambBtn.textContent = 'Desk ambience: ' + (aOn ? 'on' : 'off');
      ambBtn.setAttribute('aria-pressed', String(Boolean(aOn)));
    }
  }

  if (window.ErgonsAudio) {
    if (getSaved('ergons-sound') === '1') window.ErgonsAudio.setEnabled(true);
    if (getSaved('ergons-ambience') === '1') window.ErgonsAudio.setAmbience(true);
    syncAudioButtons();
  }

  if (soundBtn) {
    soundBtn.addEventListener('click', function () {
      if (!window.ErgonsAudio) return;
      var next = !window.ErgonsAudio.isEnabled();
      window.ErgonsAudio.setEnabled(next);
      setSaved('ergons-sound', next ? '1' : '0');
      if (!next) setSaved('ergons-ambience', '0');
      syncAudioButtons();
      if (next) window.ErgonsAudio.play('key', 'enter');
    });
  }

  if (ambBtn) {
    ambBtn.addEventListener('click', function () {
      if (!window.ErgonsAudio) return;
      var next = !window.ErgonsAudio.isAmbienceOn();
      window.ErgonsAudio.setAmbience(next);
      setSaved('ergons-ambience', next ? '1' : '0');
      if (next) setSaved('ergons-sound', '1');
      syncAudioButtons();
      if (next) window.ErgonsAudio.play('paperSettle');
    });
  }

  var scenes = {
    loading: document.getElementById('scene-loading'),
    letter: document.getElementById('scene-letter'),
    feedback: document.getElementById('scene-feedback'),
    certificate: document.getElementById('scene-certificate'),
    final: document.getElementById('scene-final')
  };

  var chapterTitles = {
    loading: 'FORM ERG-A4 // PINNED DOSSIER · VERIFYING CLEARANCE',
    letter: 'FORM ERG-A4 // PINNED DOSSIER · PAGE 1 OF 3 · PERSONAL LETTER',
    feedback: 'FORM ERG-A4 // PINNED DOSSIER · PAGE 2 OF 3 · DEBRIEF FEEDBACK',
    certificate: 'FORM ERG-A4 // PINNED DOSSIER · PAGE 3 OF 3 · CERTIFICATE',
    final: 'FORM ERG-A4 // FINAL CHAPTER · FILE CLOSED'
  };

  var gateTitle = document.getElementById('fc-gate-title');
  var gateDesc = document.getElementById('fc-gate-desc');
  var gateBtn = document.getElementById('fc-gate-btn');

  var participantName = '';
  var participantId = '';
  var existingFeedback = null;
  var issuedCert = null;
  var currentScene = 'loading';
  var activeTimers = [];

  function clearTimers() {
    activeTimers.forEach(function (t) { clearTimeout(t); });
    activeTimers = [];
    document.querySelectorAll('.is-typing').forEach(function (el) {
      el.classList.remove('is-typing');
    });
  }

  function applySceneDOM(name) {
    currentScene = name;
    Object.keys(scenes).forEach(function (k) {
      var el = scenes[k];
      if (!el) return;
      var active = k === name;
      el.hidden = !active;
      el.classList.toggle('active', active);
    });
    if (sheetHeaderEl && chapterTitles[name]) {
      sheetHeaderEl.textContent = chapterTitles[name];
    }
    if (sideStampEl) {
      if (name === 'final') sideStampEl.textContent = 'CLOSED';
      else if (name === 'certificate') sideStampEl.textContent = 'CERTIFIED';
      else sideStampEl.textContent = 'COMPLETED';
    }
    if (footerDimEl) {
      var map = { loading: 'VERIFYING', letter: 'PINNED PAGE 1 / 3', feedback: 'PINNED PAGE 2 / 3', certificate: 'PINNED PAGE 3 / 3', final: 'FILE CLOSED' };
      footerDimEl.textContent = 'A4 · ' + (map[name] || 'FINAL CHAPTER');
    }
    chapterDots.forEach(function (dot) {
      dot.classList.toggle('on', dot.dataset.ch === name);
    });
  }

  function showScene(name, animateFlip) {
    clearTimers();
    if (!animateFlip || reducedMotion || !sheetEl || currentScene === 'loading') {
      applySceneDOM(name);
      return;
    }
    if (window.ErgonsAudio) window.ErgonsAudio.play('pageTurn');
    sheetEl.classList.remove('flip-out-next', 'flip-in-next');
    void sheetEl.offsetWidth;
    sheetEl.classList.add('flip-out-next');
    activeTimers.push(setTimeout(function () {
      applySceneDOM(name);
      sheetEl.classList.remove('flip-out-next');
      void sheetEl.offsetWidth;
      sheetEl.classList.add('flip-in-next');
      setTimeout(function () {
        sheetEl.classList.remove('flip-in-next');
      }, 210);
    }, 170));
  }

  // Real mechanical typewriter character-by-character printer with key & carriage-bell foley
  function typeLine(el, fullText, msPerChar, done, withEnterBell) {
    if (!el) return done && done();
    if (reducedMotion || msPerChar <= 0) {
      el.classList.remove('is-typing');
      el.textContent = fullText;
      if (done) done();
      return;
    }
    var i = 0;
    el.textContent = '';
    el.classList.add('is-typing');
    (function step() {
      var ch = fullText.charAt(i);
      el.textContent = fullText.slice(0, ++i);
      if (window.ErgonsAudio && window.ErgonsAudio.isEnabled()) {
        if (ch === ' ') {
          window.ErgonsAudio.play('key', 'space');
        } else {
          window.ErgonsAudio.play('key', 'char');
        }
      }
      if (i < fullText.length) {
        var jitter = (ch === '.' || ch === ',') ? msPerChar * 2.0 : (msPerChar * (0.75 + Math.random() * 0.45));
        activeTimers.push(setTimeout(step, jitter));
      } else {
        el.classList.remove('is-typing');
        if (withEnterBell && window.ErgonsAudio && window.ErgonsAudio.isEnabled()) {
          window.ErgonsAudio.play('key', 'enter');
        }
        if (done) done();
      }
    })();
  }

  // Stage 0: Sealed Envelope -> Emerge Folded Page -> Unfold onto Pinned Packet Page 1
  function playUnfoldTransition() {
    if (!envDeck || !envOverlay) {
      startLetterTyping(false);
      return;
    }
    envOverlay.hidden = false;
    envDeck.classList.remove('is-flap-open', 'is-emerged', 'is-unfolded');

    if (reducedMotion) {
      envOverlay.hidden = true;
      startLetterTyping(false);
      return;
    }

    activeTimers.push(setTimeout(function () {
      envDeck.classList.add('is-flap-open');
      if (window.ErgonsAudio) window.ErgonsAudio.play('folderOpen');
    }, 120));

    activeTimers.push(setTimeout(function () {
      envDeck.classList.add('is-emerged');
      if (window.ErgonsAudio) window.ErgonsAudio.play('paperLift');
    }, 520));

    activeTimers.push(setTimeout(function () {
      envDeck.classList.add('is-unfolded');
      if (window.ErgonsAudio) window.ErgonsAudio.play('pageTurn');
    }, 1180));

    activeTimers.push(setTimeout(function () {
      envOverlay.hidden = true;
      startLetterTyping(false);
    }, 1960));
  }

  function showSealedEnvelopePrompt(autoOpenImmediately) {
    clearTimers();
    applySceneDOM('letter');
    if (envNameEl) envNameEl.textContent = participantName || 'Investigator';
    if (foldRecEl) foldRecEl.textContent = 'For ' + (participantName || 'Investigator');

    if (autoOpenImmediately) {
      playUnfoldTransition();
      return;
    }
    if (envDeck) envDeck.classList.remove('is-flap-open', 'is-emerged', 'is-unfolded');
    if (envOverlay) envOverlay.hidden = false;
  }

  if (btnEnvOpen) {
    btnEnvOpen.addEventListener('click', function () {
      if (window.ErgonsAudio && !window.ErgonsAudio.isEnabled() && getSaved('ergons-sound') !== '0') {
        window.ErgonsAudio.setEnabled(true);
        setSaved('ergons-sound', '1');
        syncAudioButtons();
      }
      playUnfoldTransition();
    });
  }

  // Pinned Page 1 of 3: Continuous Typewriter Letter (Opening + Appreciation)
  var openStatusEl = document.getElementById('open-status');
  var openLine1El = document.getElementById('open-line-1');
  var openLine2El = document.getElementById('open-line-2');
  var openCongratsEl = document.getElementById('open-congrats');
  var appLogoReveal = document.getElementById('app-logo-reveal');
  var appSalutation = document.getElementById('app-salutation');
  var appSignoff = document.getElementById('app-signoff');
  var btnSkipTyping = document.getElementById('btn-skip-typing');
  var btnNextPage1 = document.getElementById('btn-next-page-1');

  function revealLetterImmediate() {
    clearTimers();
    if (openStatusEl) openStatusEl.textContent = 'CASE STATUS: COMPLETED';
    if (openLine1El) openLine1El.textContent = openLine1El.dataset.text || '';
    if (openLine2El) openLine2El.textContent = openLine2El.dataset.text || '';
    if (openCongratsEl) openCongratsEl.textContent = 'Congratulations, ' + participantName + '!';
    if (appLogoReveal) appLogoReveal.classList.add('visible');
    if (appSalutation) appSalutation.textContent = 'Dear ' + participantName + ',';
    document.querySelectorAll('#app-lines .fc-msg-line').forEach(function (p) {
      p.textContent = p.dataset.text || '';
    });
    if (appSignoff) appSignoff.classList.add('visible');
    if (btnSkipTyping) btnSkipTyping.hidden = true;
    if (btnNextPage1) btnNextPage1.hidden = false;
  }

  function startLetterTyping(animateFlip) {
    showScene('letter', animateFlip);
    if (btnSkipTyping) btnSkipTyping.hidden = false;
    if (btnNextPage1) btnNextPage1.hidden = true;
    if (openStatusEl) openStatusEl.textContent = 'CASE STATUS: COMPLETED';
    if (openLine1El) openLine1El.textContent = '';
    if (openLine2El) openLine2El.textContent = '';
    if (openCongratsEl) openCongratsEl.textContent = '';
    if (appSalutation) appSalutation.textContent = '';
    if (appLogoReveal) appLogoReveal.classList.remove('visible');
    if (appSignoff) appSignoff.classList.remove('visible');
    var paragraphs = Array.prototype.slice.call(document.querySelectorAll('#app-lines .fc-msg-line'));
    paragraphs.forEach(function (p) { p.textContent = ''; });

    if (reducedMotion) {
      revealLetterImmediate();
      return;
    }

    if (window.ErgonsAudio) window.ErgonsAudio.play('stamp', 0.15);

    var steps = [
      function (next) { typeLine(openLine1El, openLine1El.dataset.text, 22, next, false); },
      function (next) { typeLine(openLine2El, openLine2El.dataset.text, 19, next, false); },
      function (next) { typeLine(openCongratsEl, 'Congratulations, ' + participantName + '!', 24, next, true); },
      function (next) {
        if (appLogoReveal) appLogoReveal.classList.add('visible');
        typeLine(appSalutation, 'Dear ' + participantName + ',', 20, next, false);
      }
    ];
    paragraphs.forEach(function (pEl, idx) {
      steps.push(function (next) {
        typeLine(pEl, pEl.dataset.text || '', 13, next, idx === paragraphs.length - 1);
      });
    });

    var sIdx = 0;
    (function runNextStep() {
      if (sIdx >= steps.length) {
        if (appSignoff) appSignoff.classList.add('visible');
        if (window.ErgonsAudio) window.ErgonsAudio.play('stamp', 0.1);
        if (btnSkipTyping) btnSkipTyping.hidden = true;
        if (btnNextPage1) btnNextPage1.hidden = false;
        return;
      }
      steps[sIdx++](function () {
        activeTimers.push(setTimeout(runNextStep, 140));
      });
    })();
  }

  if (btnSkipTyping) btnSkipTyping.addEventListener('click', revealLetterImmediate);
  if (btnNextPage1) {
    btnNextPage1.addEventListener('click', function () {
      enterFeedbackStage(true);
    });
  }

  // Pinned Page 2 of 3: Debrief Feedback
  var fbFormWrap = document.getElementById('fb-form-wrap');
  var fbThanksWrap = document.getElementById('fb-thanks-wrap');
  var fbForm = document.getElementById('fc-feedback-form');
  var fbMsg = document.getElementById('fb-msg');
  var fbImprove = document.getElementById('fb-improve');
  var fbComments = document.getElementById('fb-comments');
  var btnSubmitFb = document.getElementById('btn-submit-feedback');
  var btnSkipFb = document.getElementById('btn-skip-feedback');
  var btnAfterFb = document.getElementById('btn-after-feedback');

  var selectedRating = 0;
  var selectedDifficulty = '';
  var selectedEnjoyed = '';

  function draftKey() {
    return 'ergons-feedback-draft-' + (participantId || 'anon');
  }

  function saveDraft() {
    try {
      localStorage.setItem(draftKey(), JSON.stringify({
        rating: selectedRating,
        difficulty: selectedDifficulty,
        enjoyed: selectedEnjoyed,
        improvement: fbImprove ? fbImprove.value : '',
        comments: fbComments ? fbComments.value : ''
      }));
    } catch (e) {}
  }

  function loadDraft() {
    try {
      var raw = localStorage.getItem(draftKey());
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d.rating) setStars(d.rating);
      if (d.difficulty) setChip('#fb-difficulty', 'diff', d.difficulty);
      if (d.enjoyed) setChip('#fb-enjoyed', 'enj', d.enjoyed);
      if (fbImprove && d.improvement) fbImprove.value = d.improvement;
      if (fbComments && d.comments) fbComments.value = d.comments;
    } catch (e) {}
  }

  function setStars(val) {
    selectedRating = Number(val) || 0;
    document.querySelectorAll('#fb-stars .fc-star').forEach(function (s) {
      s.classList.toggle('active', Number(s.dataset.star) <= selectedRating);
    });
    saveDraft();
  }

  function setChip(containerSel, attrName, val) {
    if (attrName === 'diff') selectedDifficulty = val;
    if (attrName === 'enj') selectedEnjoyed = val;
    document.querySelectorAll(containerSel + ' .fc-chip').forEach(function (c) {
      c.classList.toggle('selected', c.dataset[attrName] === val);
    });
    saveDraft();
  }

  document.querySelectorAll('#fb-stars .fc-star').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (window.ErgonsAudio) window.ErgonsAudio.play('key', 'char');
      setStars(btn.dataset.star);
    });
  });
  document.querySelectorAll('#fb-difficulty .fc-chip').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (window.ErgonsAudio) window.ErgonsAudio.play('key', 'char');
      setChip('#fb-difficulty', 'diff', btn.dataset.diff);
    });
  });
  document.querySelectorAll('#fb-enjoyed .fc-chip').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (window.ErgonsAudio) window.ErgonsAudio.play('key', 'char');
      setChip('#fb-enjoyed', 'enj', btn.dataset.enj);
    });
  });

  [fbImprove, fbComments].forEach(function (ta) {
    if (!ta) return;
    ta.addEventListener('input', saveDraft);
    ta.addEventListener('keydown', function (e) {
      if (!window.ErgonsAudio) return;
      if (e.key === ' ') window.ErgonsAudio.play('key', 'space');
      else if (e.key === 'Enter') window.ErgonsAudio.play('key', 'enter');
      else if (e.key.length === 1 || e.key === 'Backspace') window.ErgonsAudio.play('key', 'char');
    });
  });

  function enterFeedbackStage(animateFlip) {
    showScene('feedback', animateFlip);
    if (existingFeedback) {
      if (fbFormWrap) fbFormWrap.hidden = true;
      if (fbThanksWrap) fbThanksWrap.hidden = false;
      return;
    }
    if (fbFormWrap) fbFormWrap.hidden = false;
    if (fbThanksWrap) fbThanksWrap.hidden = true;
    loadDraft();
  }

  if (fbForm) {
    fbForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!selectedRating) {
        if (fbMsg) fbMsg.textContent = 'Please select a star rating for your overall experience.';
        return;
      }
      if (!selectedDifficulty) {
        if (fbMsg) fbMsg.textContent = 'Please rate the difficulty level.';
        return;
      }
      if (!selectedEnjoyed) {
        if (fbMsg) fbMsg.textContent = 'Please choose what you enjoyed most.';
        return;
      }

      if (btnSubmitFb) btnSubmitFb.disabled = true;
      if (fbMsg) fbMsg.textContent = 'Recording your feedback...';

      fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: selectedRating,
          difficulty: selectedDifficulty,
          enjoyed: selectedEnjoyed,
          improvement: fbImprove ? fbImprove.value.trim() : '',
          comments: fbComments ? fbComments.value.trim() : ''
        })
      })
        .then(function (r) { return r.json().then(function (d) { return { status: r.status, ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (btnSubmitFb) btnSubmitFb.disabled = false;
          if (!res.ok && res.status !== 409) {
            if (fbMsg) fbMsg.textContent = (res.data && res.data.error) || 'Could not save feedback right now.';
            return;
          }
          existingFeedback = (res.data && res.data.feedback) || { recorded: true };
          try { localStorage.removeItem(draftKey()); } catch (err) {}
          if (window.ErgonsAudio) {
            window.ErgonsAudio.play('stamp');
            window.ErgonsAudio.play('bell');
          }
          if (fbFormWrap) fbFormWrap.hidden = true;
          if (fbThanksWrap) fbThanksWrap.hidden = false;
        })
        .catch(function () {
          if (btnSubmitFb) btnSubmitFb.disabled = false;
          if (fbMsg) fbMsg.textContent = 'Network issue. Your draft is saved — please retry or skip to Certificate.';
        });
    });
  }

  if (btnSkipFb) btnSkipFb.addEventListener('click', function () { enterCertificateStage(true, true); });
  if (btnAfterFb) btnAfterFb.addEventListener('click', function () { enterCertificateStage(true, true); });

  // Pinned Page 3 of 3: Animated Line-by-Line Certificate + Replay
  var certTeaser = document.getElementById('cert-teaser');
  var certStage = document.getElementById('cert-reveal-stage');
  var certDossier = document.getElementById('cert-dossier');
  var btnUnlockCert = document.getElementById('btn-unlock-cert');
  var certErrMsg = document.getElementById('cert-err-msg');
  var btnSkipCertAnim = document.getElementById('btn-skip-cert-anim');
  var btnDownloadPdf = document.getElementById('btn-download-pdf');
  var btnPreviewCert = document.getElementById('btn-preview-cert');
  var btnReplayExp = document.getElementById('btn-replay-experience');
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
      certDossier.classList.add(
        'is-lines-drawn', 'is-logo-in', 'is-seq-1', 'is-seq-2', 'is-seq-3', 'is-seq-4', 'is-seq-5', 'is-seal-in'
      );
    }
    if (btnSkipCertAnim) btnSkipCertAnim.hidden = true;
    if (btnDownloadPdf) btnDownloadPdf.hidden = false;
    if (btnPreviewCert) btnPreviewCert.hidden = false;
    if (btnReplayExp) btnReplayExp.hidden = false;
    if (btnFinishChapter) btnFinishChapter.hidden = false;
    if (btnReturnSite) btnReturnSite.hidden = false;
  }

  function playCertificateLineDraw() {
    if (certTeaser) certTeaser.hidden = true;
    if (certStage) certStage.hidden = false;
    if (certDossier) {
      certDossier.classList.remove(
        'is-lines-drawn', 'is-logo-in', 'is-seq-1', 'is-seq-2', 'is-seq-3', 'is-seq-4', 'is-seq-5', 'is-seal-in'
      );
    }
    if (btnSkipCertAnim) btnSkipCertAnim.hidden = false;
    if (btnDownloadPdf) btnDownloadPdf.hidden = true;
    if (btnPreviewCert) btnPreviewCert.hidden = true;
    if (btnReplayExp) btnReplayExp.hidden = true;
    if (btnFinishChapter) btnFinishChapter.hidden = true;
    if (btnReturnSite) btnReturnSite.hidden = true;

    if (reducedMotion) {
      settleCertificateImmediate();
      return;
    }

    // Sequence: Borders trace line-by-line -> emblem -> heading -> divider -> name+underline -> event -> footer+QR -> red seal stamp
    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-lines-drawn');
      if (window.ErgonsAudio) window.ErgonsAudio.play('paperLift');
    }, 120));

    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-logo-in');
      if (window.ErgonsAudio) window.ErgonsAudio.play('key', 'char');
    }, 620));

    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-seq-1');
      if (window.ErgonsAudio) window.ErgonsAudio.play('key', 'char');
    }, 920));

    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-seq-2');
      if (window.ErgonsAudio) window.ErgonsAudio.play('key', 'space');
    }, 1220));

    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-seq-3');
      if (window.ErgonsAudio) window.ErgonsAudio.play('key', 'enter');
    }, 1580));

    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-seq-4');
      if (window.ErgonsAudio) window.ErgonsAudio.play('key', 'char');
    }, 1940));

    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-seq-5');
      if (window.ErgonsAudio) window.ErgonsAudio.play('paperSettle');
    }, 2300));

    activeTimers.push(setTimeout(function () {
      if (certDossier) certDossier.classList.add('is-seal-in');
      if (window.ErgonsAudio) {
        window.ErgonsAudio.play('stamp');
        window.ErgonsAudio.play('bell');
      }
    }, 2680));

    activeTimers.push(setTimeout(settleCertificateImmediate, 3050));
  }

  function enterCertificateStage(animateFlip, animateDrawWhenIssued) {
    showScene('certificate', animateFlip);
    if (issuedCert) {
      populateCertificateCard(issuedCert);
      if (certTeaser) certTeaser.hidden = true;
      if (certStage) certStage.hidden = false;
      if (animateDrawWhenIssued) playCertificateLineDraw();
      else settleCertificateImmediate();
      return;
    }
    if (certTeaser) certTeaser.hidden = false;
    if (certStage) certStage.hidden = true;
  }

  if (btnUnlockCert) {
    btnUnlockCert.addEventListener('click', function () {
      btnUnlockCert.disabled = true;
      if (certErrMsg) certErrMsg.textContent = 'Generating official cotton-paper credential...';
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
          playCertificateLineDraw();
        })
        .catch(function () {
          btnUnlockCert.disabled = false;
          if (certErrMsg) certErrMsg.textContent = 'Network error issuing certificate. Please try again.';
        });
    });
  }

  if (btnSkipCertAnim) btnSkipCertAnim.addEventListener('click', settleCertificateImmediate);

  function triggerFullReplay() {
    if (window.ErgonsAudio && !window.ErgonsAudio.isEnabled() && getSaved('ergons-sound') !== '0') {
      window.ErgonsAudio.setEnabled(true);
      setSaved('ergons-sound', '1');
      syncAudioButtons();
    }
    showSealedEnvelopePrompt(true);
  }

  if (btnReplayExp) btnReplayExp.addEventListener('click', triggerFullReplay);

  var btnReplayFinal = document.getElementById('btn-replay-final');
  if (btnReplayFinal) btnReplayFinal.addEventListener('click', triggerFullReplay);

  function handleDownloadPdf(btn) {
    if (!issuedCert || !window.ErgonsCert) return;
    var orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Preparing PDF...';
    window.ErgonsCert.downloadPdf(issuedCert)
      .then(function () {
        btn.disabled = false;
        btn.textContent = orig;
        if (window.ErgonsAudio) window.ErgonsAudio.play('paperSettle');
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
          if (window.ErgonsAudio) window.ErgonsAudio.play('paperLift');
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
      if (window.ErgonsAudio) window.ErgonsAudio.play('stamp', 0.25);
      showScene('final', true);
    });
  }

  var btnReopenCert = document.getElementById('btn-reopen-cert');
  if (btnReopenCert) {
    btnReopenCert.addEventListener('click', function () {
      enterCertificateStage(true, false);
    });
  }

  // Boot: verify server clearance & determine entry point
  var fromEnvelope = /[?&]from=envelope\b/.test(window.location.search || '');
  try {
    if (sessionStorage.getItem('ergons-envelope-launch') === '1') {
      fromEnvelope = true;
      sessionStorage.removeItem('ergons-envelope-launch');
    }
  } catch (e) {}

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

      if (fromEnvelope) {
        showSealedEnvelopePrompt(true);
      } else if (issuedCert) {
        populateCertificateCard(issuedCert);
        enterCertificateStage(false, false);
      } else if (res.data.surprise && res.data.surprise.completedAt) {
        enterFeedbackStage(false);
      } else {
        showSealedEnvelopePrompt(false);
      }
    })
    .catch(function () {
      if (gateTitle) gateTitle.textContent = 'Connection Error';
      if (gateDesc) gateDesc.textContent = 'Unable to verify your final chapter dossier. Please reload the page.';
      if (gateBtn) gateBtn.hidden = false;
    });
})();
