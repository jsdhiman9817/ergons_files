/**
 * The Ergons Files — Real-Life Full-Screen A4 Case Folder Controller
 * Features:
 *   - Two-step Case Brief gate: Verify Investigation ID -> Edit Certificate Name -> Start Investigation
 *   - Level tabs & level files hidden until event starts AND participant completes Case Brief verification
 *   - Hold-and-drag 3D paper page flipping + real paper sounds
 *   - Live event state gating ('not_started' | 'started' | 'closed')
 */
(function () {
  'use strict';

  var CASE_DEADLINE = '2027-01-10T23:59:00+05:30';
  var endTime = new Date(CASE_DEADLINE).getTime();
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Dynamic level metadata & cache supplied by server ONLY after event starts & ID verified
  var levelsMeta = [];
  var currentLevelData = null;
  var levelCache = {};
  var serverClockOffsetMs = 0;
  var tickTimer = null;

  var FILE_ORDER = ['index.html', 'level-1.html', 'level-2.html', 'level-3.html', 'level-4.html', 'level-5.html'];
  var body = document.body;
  var pathLevelMatch = window.location.pathname.match(/\/level-([1-5])\.html$/i);
  var currentLevelNum = pathLevelMatch ? parseInt(pathLevelMatch[1], 10) : parseInt(body.dataset.level || '0', 10);
  var currentFile = currentLevelNum >= 1 ? ('level-' + currentLevelNum + '.html') : (body.dataset.file || 'index.html');
  var sheetLabel = currentLevelNum >= 1 ? ('LEVEL ' + currentLevelNum) : (body.dataset.sheet || 'CASE BRIEF');
  var isBriefPage = currentLevelNum === 0;

  if (currentLevelNum >= 1) {
    body.dataset.file = currentFile;
    body.dataset.sheet = sheetLabel;
    body.dataset.level = String(currentLevelNum);
  }

  var sndBtn = document.getElementById('snd');
  var ambBtn = document.getElementById('amb');
  var cover = document.getElementById('cover');
  var wrap = document.querySelector('.wrap');
  var sheet = document.querySelector('.sheet');
  var flipSheen = document.querySelector('.flip-sheen');
  var pages = Array.prototype.slice.call(document.querySelectorAll('.a4-page'));
  var sheetCounterEl = document.getElementById('sheet-page-label');
  var prevBtn = document.getElementById('prev-page');
  var nextBtn = document.getElementById('next-page');
  var curlBtn = document.querySelector('.page-curl');
  var dotsBox = document.getElementById('page-dots');
  var briefPageNav = document.getElementById('brief-page-nav');
  var briefFooter = document.getElementById('brief-footer');
  var briefCurl = document.getElementById('brief-curl');
  var unlockedTabs = document.getElementById('unlocked-tabs');

  var countEl = document.getElementById('count');
  var miniCountEl = document.getElementById('mini-count');
  var lockOverlay = document.getElementById('lock-overlay');
  var lockKicker = document.getElementById('lock-kicker');
  var lockTitle = document.getElementById('lock-title');
  var lockStamp = document.getElementById('lock-stamp');
  var lockDesc = document.getElementById('lock-desc');
  var lockBackBtn = document.getElementById('lock-back-btn');
  var eventPill = document.getElementById('event-state-pill');

  var registerCtaBlock = document.getElementById('register-cta-block');
  var invIdBlock = document.getElementById('investigation-id-block');
  var invIdInput = document.getElementById('investigation-id-input');
  var verifyIdBtn = document.getElementById('verify-id-btn');
  var invIdMsg = document.getElementById('inv-id-msg');

  var profileInvId = document.getElementById('profile-inv-id');
  var certNameInput = document.getElementById('cert-name-input');
  var profileMobile = document.getElementById('profile-mobile');
  var profileEmail = document.getElementById('profile-email');
  var profileCollege = document.getElementById('profile-college');
  var saveStartBtn = document.getElementById('save-start-btn');
  var profileMsg = document.getElementById('profile-msg');
  var verifiedSubmitterEl = document.getElementById('verified-submitter');

  var currentPage = 1;
  var serverEventState = 'not_started';
  var verifiedParticipant = null; // { investigationId, name, mobile, email, college, nameReady }
  var io = null;
  var streamSource = null;
  var isAnimatingFlip = false;

  function getSaved(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  function setSaved(key, val) {
    try { localStorage.setItem(key, val); } catch (e) {}
  }

  function getVisitorId() {
    var vid = getSaved('ergons-visitor-id');
    if (!vid) {
      vid = 'inv_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      setSaved('ergons-visitor-id', vid);
    }
    return vid;
  }

  function serverNow() {
    return Date.now() + serverClockOffsetMs;
  }

  function effectiveState() {
    if (serverEventState === 'closed') return 'closed';
    if (serverEventState === 'started' && serverNow() >= endTime) return 'closed';
    return serverEventState;
  }

  function isParticipantReady() {
    return Boolean(verifiedParticipant && verifiedParticipant.nameReady);
  }

  function getUnlockedLevel() {
    if (!isParticipantReady()) return 0;
    return verifiedParticipant.unlockedLevel || 1;
  }

  function canAccessFile(url) {
    if (url === 'index.html') return true;
    if (effectiveState() !== 'started' || !isParticipantReady()) return false;
    var m = String(url).match(/level-([1-5])\.html/i);
    if (!m) return false;
    return parseInt(m[1], 10) <= getUnlockedLevel();
  }

  function maxAllowedPages() {
    if (isBriefPage) {
      return verifiedParticipant && effectiveState() === 'started' ? 2 : 1;
    }
    return pages.length;
  }

  function syncAudioButtons() {
    var sOn = window.ErgonsAudio && window.ErgonsAudio.isEnabled();
    var aOn = window.ErgonsAudio && window.ErgonsAudio.isAmbienceOn();
    if (sndBtn) {
      sndBtn.textContent = 'Sound: ' + (sOn ? 'on' : 'off');
      sndBtn.setAttribute('aria-pressed', String(Boolean(sOn)));
    }
    if (ambBtn) {
      ambBtn.textContent = 'Desk ambience: ' + (aOn ? 'on' : 'off');
      ambBtn.setAttribute('aria-pressed', String(Boolean(aOn)));
    }
  }

  function restoreAudioPreferences() {
    if (!window.ErgonsAudio) return;
    if (getSaved('ergons-sound') === '1') window.ErgonsAudio.setEnabled(true);
    if (getSaved('ergons-ambience') === '1') window.ErgonsAudio.setAmbience(true);
    syncAudioButtons();
  }

  function navigateWithFlip(url, reverse, skipPushState) {
    if (!canAccessFile(url)) return;

    var targetMatch = String(url).match(/level-([1-5])\.html$/i);
    if (currentLevelNum >= 1 && targetMatch) {
      var targetLvl = parseInt(targetMatch[1], 10);
      currentLevelNum = targetLvl;
      currentFile = 'level-' + targetLvl + '.html';
      sheetLabel = 'LEVEL ' + targetLvl;
      currentLevelData = null;
      currentPage = 1;
      body.dataset.file = currentFile;
      body.dataset.sheet = sheetLabel;
      body.dataset.level = String(targetLvl);
      if (!skipPushState && history.pushState) {
        history.pushState({ level: targetLvl }, '', currentFile);
      }
      if (window.ErgonsAudio && window.ErgonsAudio.isEnabled()) {
        window.ErgonsAudio.play(reverse ? 'pageFlipReverse' : 'pageTurn');
      }
      if (sheet && !calm) {
        sheet.classList.remove('flip-out-next', 'flip-in-next', 'flip-out-prev', 'flip-in-prev');
        void sheet.offsetWidth;
        sheet.classList.add(reverse ? 'flip-out-prev' : 'flip-out-next');
      }
      var hasCachedNext = Boolean(levelCache[targetLvl]);
      if (!hasCachedNext) {
        // Start fetching immediately without waiting for flip timeout
        loadLevelFromDB(targetLvl);
      }
      setTimeout(function () {
        applyEventStateUI();
        if (hasCachedNext || levelCache[targetLvl]) {
          renderLevelFromDB(levelCache[targetLvl]);
        } else {
          var loadingRoot = document.getElementById('level-pages-root');
          if (loadingRoot) {
            loadingRoot.innerHTML =
              '<div class="a4-page active" data-page="1">' +
              '<h2>Opening Level ' + targetLvl + ' Dossier...</h2>' +
              '<p class="lead">Retrieving your unlocked case file from the server.</p>' +
              '</div>';
          }
        }
        if (sheet && !calm) {
          sheet.classList.remove('flip-out-next', 'flip-out-prev');
          void sheet.offsetWidth;
          sheet.classList.add(reverse ? 'flip-in-prev' : 'flip-in-next');
          setTimeout(function () {
            sheet.classList.remove('flip-in-next', 'flip-in-prev');
          }, 210);
        }
      }, calm ? 0 : 180);

      fetch('/api/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vid: getVisitorId(), page: currentFile, isNew: false })
      }).catch(function () {});
      return;
    }

    if (sheet && !calm) {
      sheet.classList.remove('flip-out-next', 'flip-in-next', 'flip-out-prev', 'flip-in-prev');
      void sheet.offsetWidth;
      sheet.classList.add(reverse ? 'flip-out-prev' : 'flip-out-next');
    }

    if (window.ErgonsAudio && window.ErgonsAudio.isEnabled()) {
      window.ErgonsAudio.play(reverse ? 'pageFlipReverse' : 'pageTurn');
    }

    setTimeout(function () {
      window.location.href = url;
    }, calm ? 0 : 180);
  }

  function populateParticipantFields(p) {
    verifiedParticipant = p;
    if (!p) return;

    setSaved('ergons-investigation-id', p.investigationId || '');
    setSaved('ergons-name', p.name || '');
    setSaved('ergons-email', p.email || '');

    if (invIdInput && !invIdInput.value) invIdInput.value = p.investigationId || '';
    if (profileInvId) profileInvId.value = p.investigationId || '';
    if (certNameInput && document.activeElement !== certNameInput) certNameInput.value = p.name || '';
    if (profileMobile) profileMobile.value = p.mobile || '';
    if (profileEmail) profileEmail.value = p.email || '';
    if (profileCollege) profileCollege.value = p.college || '';

    if (verifiedSubmitterEl) {
      verifiedSubmitterEl.textContent =
        'Submitting as: ' + p.name + ' (' + p.investigationId + ' · ' + p.college + ')';
    }
  }

  function updateProgress() {
    var st = effectiveState();
    var metaList = Array.isArray(levelsMeta) ? levelsMeta.slice() : [];
    if (currentLevelData && currentLevelData.level_number) {
      var alreadyInMeta = metaList.some(function (m) { return Number(m.level) === Number(currentLevelData.level_number); });
      if (!alreadyInMeta) {
        var qs = [];
        (currentLevelData.pages || []).forEach(function (pg) {
          (pg.blocks || []).forEach(function (blk) {
            if (blk && blk.type === 'question' && blk.id) qs.push([blk.id, blk.label || blk.id]);
          });
        });
        metaList.push({ level: currentLevelData.level_number, questions: qs });
      }
    }

    metaList.forEach(function (lvl) {
      var answered = 0;
      (lvl.questions || []).forEach(function (q) {
        var liveEl = document.getElementById(q[0]);
        var val = liveEl ? liveEl.value : getSaved('ergons-' + q[0]);
        if (val.trim().length > 0) answered++;
      });

      var badge = document.getElementById('badge-' + lvl.level);
      if (badge) {
        if (st === 'closed') {
          badge.textContent = 'Closed';
          badge.classList.remove('complete');
          badge.classList.add('locked');
        } else {
          badge.textContent = answered + '/' + lvl.questions.length;
          badge.classList.remove('locked');
          badge.classList.toggle('complete', answered === lvl.questions.length);
        }
      }

      if (currentLevelNum >= 1 && Number(lvl.level) === currentLevelNum) {
        var totalQs = (lvl.questions || []).length;
        var remaining = Math.max(0, totalQs - answered);
        var sBtn = document.querySelector('[data-submit="' + currentLevelNum + '"]');
        var sMsg = document.getElementById('msg' + currentLevelNum);
        if (sBtn) sBtn.disabled = st !== 'started' || remaining > 0;
        if (sMsg && !sMsg.dataset.submitted) {
          if (remaining > 0) {
            sMsg.textContent = 'Enter all ' + totalQs + ' answers to submit (' + remaining + ' remaining).';
          } else {
            sMsg.textContent = 'All ' + totalQs + ' answers entered — ready to submit.';
          }
        }
      }
    });
  }

  function collectLevelAnswers(levelNum) {
    var qs = [];
    if (currentLevelData && Number(currentLevelData.level_number) === Number(levelNum)) {
      (currentLevelData.pages || []).forEach(function (pg) {
        (pg.blocks || []).forEach(function (blk) {
          if (blk && blk.type === 'question' && blk.id) qs.push([blk.id, blk.label || blk.id]);
        });
      });
    } else {
      var meta = (levelsMeta || []).filter(function (item) { return Number(item.level) === Number(levelNum); })[0];
      if (meta && Array.isArray(meta.questions)) qs = meta.questions;
    }
    return qs.map(function (q) {
      var liveEl = document.getElementById(q[0]);
      var val = (liveEl ? liveEl.value : getSaved('ergons-' + q[0])).trim();
      return { id: q[0], question: q[1], answer: val };
    });
  }

  function submitAnswers(levelNum, msgEl, btnEl) {
    if (effectiveState() !== 'started') {
      if (msgEl) msgEl.textContent = 'Submissions are only open while the event is active.';
      return;
    }

    var answers = collectLevelAnswers(levelNum);
    var missing = answers.filter(function (a) { return !a.answer || a.answer.trim().length === 0; });
    if (missing.length > 0) {
      if (msgEl) {
        msgEl.textContent = 'Please enter all ' + answers.length + ' answers before submitting (' + missing.length + ' remaining).';
      }
      if (window.ErgonsAudio) window.ErgonsAudio.play('stamp');
      var firstMissingEl = document.getElementById(missing[0].id);
      if (firstMissingEl) {
        var missingPageEl = firstMissingEl.closest('.a4-page');
        var targetPageNum = missingPageEl ? parseInt(missingPageEl.dataset.page || '1', 10) : 1;
        if (targetPageNum !== currentPage) {
          renderPage(targetPageNum, true, targetPageNum < currentPage, false);
          setTimeout(function () { firstMissingEl.focus(); }, 220);
        } else {
          firstMissingEl.focus();
        }
      }
      return;
    }

    if (btnEl) btnEl.disabled = true;
    if (msgEl) msgEl.textContent = 'Submitting answers...';

    fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vid: getVisitorId(),
        level: String(levelNum),
        answers: answers
      })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (btnEl) btnEl.disabled = false;
        if (!res.ok || !res.data.ok) {
          if (msgEl) msgEl.textContent = (res.data && res.data.error) || 'Could not submit answers.';
          return;
        }
        if (window.ErgonsAudio) {
          window.ErgonsAudio.play('stamp');
          window.ErgonsAudio.play('bell');
        }
        serverEventState = 'started';
        if (!verifiedParticipant) {
          verifiedParticipant = {
            investigationId: getSaved('ergons-investigation-id') || '',
            name: getSaved('ergons-name') || 'Investigator',
            email: getSaved('ergons-email') || '',
            nameReady: true,
            unlockedLevel: res.data.unlockedLevel || Math.min(5, levelNum + 1),
            completedLevels: Array.isArray(res.data.completedLevels) ? res.data.completedLevels : [levelNum]
          };
        } else {
          verifiedParticipant.nameReady = true;
          if (res.data.unlockedLevel) verifiedParticipant.unlockedLevel = res.data.unlockedLevel;
          if (Array.isArray(res.data.completedLevels)) {
            verifiedParticipant.completedLevels = res.data.completedLevels;
          }
        }
        if (levelNum < 5) {
          var unlockedNext = Math.max(levelNum + 1, verifiedParticipant.unlockedLevel || (levelNum + 1));
          if (res.data.nextLevel && res.data.nextLevel.level_number) {
            levelCache[Number(res.data.nextLevel.level_number)] = res.data.nextLevel;
          } else {
            prefetchLevel(unlockedNext);
          }
        }
        applyEventStateUI();

        var timeStr = new Date(res.data.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        var replacedNote = res.data.replacedExisting ? ' · Replaced previous submission' : '';
        if (msgEl) msgEl.dataset.submitted = '1';
        if (levelNum < 5) {
          var nextLvl = levelNum + 1;
          if (msgEl) {
            msgEl.textContent = 'Submitted (' + res.data.id + ' · ' + timeStr + replacedNote + ')! Opening Level ' + nextLvl + '...';
          }
          setTimeout(function () {
            if (canAccessFile('level-' + nextLvl + '.html')) {
              navigateWithFlip('level-' + nextLvl + '.html', false);
            } else {
              window.location.href = 'level-' + nextLvl + '.html';
            }
          }, 260);
        } else {
          if (msgEl) {
            msgEl.textContent = 'Final Level 5 Submitted! Receipt ID: ' + res.data.id + ' (' + timeStr + replacedNote + ').';
          }
          if (verifiedParticipant) {
            if (res.data.participantName) verifiedParticipant.name = res.data.participantName;
            if (res.data.participantId) verifiedParticipant.investigationId = res.data.participantId;
            verifiedParticipant.completed = Boolean(
              res.data.eventCompleted ||
              (Array.isArray(res.data.completedLevels) && res.data.completedLevels.length >= 5)
            );
          }
          try {
            sessionStorage.setItem('ergons-final-prefetch', JSON.stringify({
              participantId: verifiedParticipant ? verifiedParticipant.investigationId : '',
              participantName: verifiedParticipant ? verifiedParticipant.name : ''
            }));
          } catch (e) {}
          if (window.ErgonsSurprise && verifiedParticipant && verifiedParticipant.completed) {
            setTimeout(function () {
              window.ErgonsSurprise.sync(verifiedParticipant, verifiedParticipant.surpriseStatus || null, true);
            }, 220);
          }
        }
      })
      .catch(function () {
        if (btnEl) btnEl.disabled = false;
        if (msgEl) msgEl.textContent = 'Network error while submitting. Please try again.';
      });
  }

  function observeSmsInActivePage() {
    if (!('IntersectionObserver' in window)) return;
    if (io) io.disconnect();
    io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('pop');
            if (window.ErgonsAudio) window.ErgonsAudio.play('buzz');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.7 }
    );
    document.querySelectorAll('.a4-page.active .sms').forEach(function (m) { io.observe(m); });
  }

  function applyPageDOM(pageNum) {
    if (!pages.length) return;
    var total = maxAllowedPages();
    currentPage = Math.max(1, Math.min(total, pageNum));

    pages.forEach(function (p, idx) {
      p.classList.toggle('active', idx + 1 === currentPage);
    });

    if (sheetCounterEl) {
      sheetCounterEl.textContent = 'FORM ERG-A4 // ' + sheetLabel + ' · PAGE ' + currentPage + ' OF ' + total;
    }

    if (dotsBox) {
      Array.prototype.forEach.call(dotsBox.querySelectorAll('.page-dot'), function (btn, idx) {
        if (idx + 1 === currentPage) btn.setAttribute('aria-current', 'step');
        else btn.removeAttribute('aria-current');
      });
    }

    var fileIdx = FILE_ORDER.indexOf(currentFile);
    var prevFile = fileIdx > 0 ? FILE_ORDER[fileIdx - 1] : null;
    var nextFile = fileIdx < FILE_ORDER.length - 1 ? FILE_ORDER[fileIdx + 1] : 'index.html';
    var st = effectiveState();

    if (prevBtn) {
      if (currentPage > 1) {
        prevBtn.textContent = '← Page ' + (currentPage - 1);
        prevBtn.disabled = false;
      } else if (prevFile) {
        prevBtn.textContent = prevFile === 'index.html' ? '← Case brief' : '← Level ' + (fileIdx - 1);
        prevBtn.disabled = false;
      } else {
        prevBtn.textContent = '← Start';
        prevBtn.disabled = true;
      }
    }

    if (nextBtn) {
      if (currentPage < total) {
        nextBtn.textContent = 'Next page (' + (currentPage + 1) + '/' + total + ') →';
        nextBtn.disabled = false;
      } else if (isBriefPage && !isParticipantReady()) {
        nextBtn.textContent = 'Verify & Save Profile';
        nextBtn.disabled = true;
      } else if (nextFile !== 'index.html' && !canAccessFile(nextFile)) {
        nextBtn.textContent = st === 'closed'
          ? 'Event closed 🔒'
          : (currentLevelNum >= 1 ? 'Submit Level ' + currentLevelNum + ' to unlock 🔒' : 'Starts soon 🔒');
        nextBtn.disabled = true;
      } else {
        nextBtn.textContent =
          nextFile === 'index.html' ? 'Return to Case brief →' : 'Open Level ' + (fileIdx + 1) + ' →';
        nextBtn.disabled = false;
      }
    }

    if (curlBtn) {
      if (currentPage < total) {
        curlBtn.title = 'Hold & drag or click to flip to page ' + (currentPage + 1);
        curlBtn.setAttribute('aria-label', curlBtn.title);
      } else if (nextFile !== 'index.html' && !canAccessFile(nextFile)) {
        curlBtn.title = st === 'closed' ? 'Event closed' : 'Submit current level to unlock next';
      } else {
        curlBtn.title = nextFile === 'index.html' ? 'Flip to Case brief' : 'Flip to Level ' + (fileIdx + 1);
        curlBtn.setAttribute('aria-label', curlBtn.title);
      }
    }

    if (history.replaceState) {
      history.replaceState(null, '', '#p=' + currentPage);
    }
    observeSmsInActivePage();
  }

  function renderPage(pageNum, withFlip, isReverse, skipOutPhase) {
    if (!pages.length || isAnimatingFlip) return;
    if (!withFlip || calm || !sheet) {
      applyPageDOM(pageNum);
      return;
    }

    isAnimatingFlip = true;
    if (window.ErgonsAudio) {
      window.ErgonsAudio.play(isReverse ? 'pageFlipReverse' : 'pageTurn');
    }

    var finishIn = function () {
      applyPageDOM(pageNum);
      sheet.style.transform = '';
      if (flipSheen) flipSheen.style.opacity = '0';
      sheet.classList.remove('flip-out-next', 'flip-out-prev', 'is-dragging', 'is-springing');
      void sheet.offsetWidth;
      sheet.classList.add(isReverse ? 'flip-in-prev' : 'flip-in-next');
      setTimeout(function () {
        sheet.classList.remove('flip-in-next', 'flip-in-prev');
        isAnimatingFlip = false;
      }, 210);
    };

    if (skipOutPhase) {
      finishIn();
      return;
    }

    sheet.classList.remove('flip-out-next', 'flip-in-next', 'flip-out-prev', 'flip-in-prev');
    void sheet.offsetWidth;
    sheet.classList.add(isReverse ? 'flip-out-prev' : 'flip-out-next');
    setTimeout(finishIn, 180);
  }

  function goNext(skipOutPhase) {
    var total = maxAllowedPages();
    if (currentPage < total) {
      renderPage(currentPage + 1, true, false, skipOutPhase);
      return;
    }
    if (isBriefPage && !isParticipantReady()) return;
    var fileIdx = FILE_ORDER.indexOf(currentFile);
    var nextFile = fileIdx < FILE_ORDER.length - 1 ? FILE_ORDER[fileIdx + 1] : 'index.html';
    if (!canAccessFile(nextFile)) return;
    navigateWithFlip(nextFile, false);
  }

  function goPrev(skipOutPhase) {
    if (currentPage > 1) {
      renderPage(currentPage - 1, true, true, skipOutPhase);
      return;
    }
    var fileIdx = FILE_ORDER.indexOf(currentFile);
    if (fileIdx > 0) {
      navigateWithFlip(FILE_ORDER[fileIdx - 1], true);
    }
  }

  function setupHoldToFlip() {
    if (!sheet) return;
    var dragState = null;
    var rafPending = false;

    function isInteractiveTarget(el) {
      if (!el) return false;
      if (el.closest('.page-curl')) return false;
      return Boolean(el.closest('input, textarea, button, a, select, label'));
    }

    function onPointerDown(e) {
      if (e.button !== 0 || isAnimatingFlip) return;
      if (cover && !cover.hidden) return;
      if (lockOverlay && !lockOverlay.hidden) return;
      if (isBriefPage && maxAllowedPages() === 1) return;

      var rect = sheet.getBoundingClientRect();
      var fromCurl = Boolean(e.target.closest('.page-curl'));
      if (fromCurl && curlBtn && curlBtn.hidden) return;

      var nearRightEdge = e.clientX >= rect.right - 90;
      var nearLeftEdge = e.clientX <= rect.left + 85;
      if (!fromCurl && (isInteractiveTarget(e.target) || (!nearRightEdge && !nearLeftEdge))) {
        return;
      }

      var dir = nearLeftEdge && !fromCurl ? 'prev' : 'next';
      var fileIdx = FILE_ORDER.indexOf(currentFile);

      if (dir === 'next' && currentPage === maxAllowedPages()) {
        if (isBriefPage && !isParticipantReady()) return;
        if (fileIdx < FILE_ORDER.length - 1 && !canAccessFile(FILE_ORDER[fileIdx + 1])) return;
      }
      if (dir === 'prev' && currentPage === 1 && fileIdx === 0) return;

      dragState = {
        id: e.pointerId,
        startX: e.clientX,
        lastX: e.clientX,
        startTime: performance.now(),
        width: Math.max(280, rect.width),
        dir: dir,
        moved: false,
        angle: 0,
        sheen: 0
      };

      sheet.classList.remove('is-springing', 'flip-out-next', 'flip-in-next', 'flip-out-prev', 'flip-in-prev');
      sheet.classList.add('is-dragging');
      if (sheet.setPointerCapture) {
        try { sheet.setPointerCapture(e.pointerId); } catch (err) {}
      }
      if (window.ErgonsAudio) window.ErgonsAudio.play('paperLift');

      if (dir === 'next') {
        sheet.style.transform = 'rotateY(-6deg)';
        if (flipSheen) flipSheen.style.opacity = '0.16';
      }
    }

    function applyDragFrame() {
      rafPending = false;
      if (!dragState) return;
      sheet.style.transform = 'rotateY(' + dragState.angle.toFixed(1) + 'deg)';
      if (flipSheen) flipSheen.style.opacity = dragState.sheen.toFixed(2);
    }

    function onPointerMove(e) {
      if (!dragState || e.pointerId !== dragState.id) return;
      var dx = e.clientX - dragState.startX;
      var stepDx = Math.abs(e.clientX - dragState.lastX);
      dragState.lastX = e.clientX;
      if (Math.abs(dx) > 6) dragState.moved = true;

      var progress = 0;
      if (dragState.dir === 'next') {
        progress = Math.max(0, Math.min(1, -dx / (dragState.width * 0.72)));
        dragState.angle = -(6 + progress * 102);
      } else {
        progress = Math.max(0, Math.min(1, dx / (dragState.width * 0.72)));
        dragState.angle = progress * 24;
      }
      dragState.sheen = 0.12 + progress * 0.75;

      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(applyDragFrame);
      }
      if (stepDx > 2 && window.ErgonsAudio) {
        window.ErgonsAudio.play('paperSlide', Math.min(1, stepDx / 18));
      }
    }

    function onPointerUp(e) {
      if (!dragState || e.pointerId !== dragState.id) return;
      var d = dragState;
      dragState = null;

      sheet.classList.remove('is-dragging');
      if (sheet.releasePointerCapture) {
        try { sheet.releasePointerCapture(e.pointerId); } catch (err) {}
      }

      var dx = e.clientX - d.startX;
      var dt = Math.max(1, performance.now() - d.startTime);
      var velocity = Math.abs(dx) / dt;
      var draggedEnough = d.dir === 'next' ? -dx > d.width * 0.2 : dx > d.width * 0.2;
      var quickClickCurl = !d.moved && Boolean(e.target.closest('.page-curl'));
      var fastFlick = d.moved && velocity > 0.55 && (d.dir === 'next' ? dx < -24 : dx > 24);

      if (quickClickCurl) {
        sheet.style.transform = '';
        if (flipSheen) flipSheen.style.opacity = '0';
        goNext(false);
        return;
      }

      if (draggedEnough || fastFlick) {
        if (d.dir === 'next') goNext(true);
        else goPrev(true);
        return;
      }

      sheet.classList.add('is-springing');
      sheet.style.transform = 'rotateY(0deg)';
      if (flipSheen) flipSheen.style.opacity = '0';
      if (window.ErgonsAudio) window.ErgonsAudio.play('paperSettle');
      setTimeout(function () {
        sheet.classList.remove('is-springing');
        sheet.style.transform = '';
      }, 240);
    }

    sheet.addEventListener('pointerdown', onPointerDown);
    sheet.addEventListener('pointermove', onPointerMove);
    sheet.addEventListener('pointerup', onPointerUp);
    sheet.addEventListener('pointercancel', onPointerUp);
  }

  function buildPageDots() {
    if (!dotsBox || !pages.length) return;
    var count = maxAllowedPages();
    dotsBox.innerHTML = '';
    for (var i = 0; i < count; i++) {
      (function (num) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'page-dot';
        btn.textContent = 'P' + num;
        btn.title = 'Go to page ' + num;
        btn.addEventListener('click', function () {
          if (num !== currentPage) renderPage(num, true, num < currentPage, false);
        });
        dotsBox.appendChild(btn);
      })(i + 1);
    }
  }

  function applyEventStateUI() {
    var st = effectiveState();
    var timerExpired = Date.now() >= endTime;
    var ready = isParticipantReady();

    // Sequential level tab visibility: show only tabs up to unlockedLevel
    var unlocked = getUnlockedLevel();
    var showTabs = st === 'started' && ready;
    if (unlockedTabs) {
      unlockedTabs.hidden = !showTabs;
    }
    document.querySelectorAll('nav.tabs a[data-tab-level]').forEach(function (tab) {
      var lvl = parseInt(tab.dataset.tabLevel || '0', 10);
      tab.hidden = !(showTabs && lvl <= unlocked);
      if (currentLevelNum >= 1 && lvl === currentLevelNum) {
        tab.setAttribute('aria-current', 'page');
      } else {
        tab.removeAttribute('aria-current');
      }
    });

    // Case Brief Page 2 & page controls stay hidden until ID is verified on Page 1
    if (isBriefPage) {
      var hasPage2 = Boolean(verifiedParticipant && st === 'started');
      if (briefPageNav) briefPageNav.hidden = !hasPage2;
      if (briefFooter) briefFooter.hidden = !hasPage2;
      if (briefCurl) briefCurl.hidden = !hasPage2;
      buildPageDots();
      if (!hasPage2 && currentPage > 1) currentPage = 1;
    }

    // Toggle Register/QR vs Investigation ID input on Case Brief Page 1
    if (registerCtaBlock && invIdBlock) {
      var showInvField = serverEventState === 'started' || timerExpired;
      registerCtaBlock.hidden = showInvField;
      invIdBlock.hidden = !showInvField;
    }

    if (eventPill) {
      eventPill.classList.remove('live', 'closed');
      if (st === 'started') {
        eventPill.textContent = ready
          ? '● Verified — Case Files Unlocked'
          : '● Event Live — Enter & Verify Investigation ID';
        eventPill.classList.add('live');
      } else if (st === 'closed') {
        eventPill.textContent = '■ Event Closed';
        eventPill.classList.add('closed');
      } else {
        eventPill.textContent = '⏳ Waiting for Admin to Start Event';
      }
    }

    if (lockOverlay) {
      var shouldShowOverlay = st === 'closed' || (st !== 'started' && currentLevelNum > 0);
      lockOverlay.hidden = !shouldShowOverlay;
      lockOverlay.style.display = shouldShowOverlay ? 'flex' : 'none';

      if (shouldShowOverlay) {
        if (st === 'closed') {
          if (lockKicker) lockKicker.textContent = 'Ergons Community · Official Notice';
          if (lockTitle) lockTitle.textContent = 'Event is Closed';
          if (lockStamp) lockStamp.textContent = 'EVENT CLOSED';
          if (lockDesc) lockDesc.textContent = 'The Ergons Files event is closed. Thank you for participating!';
          if (lockBackBtn) lockBackBtn.style.display = currentLevelNum > 0 ? 'inline-flex' : 'none';
        } else {
          if (lockKicker) lockKicker.textContent = 'Ergons Community · Stand By';
          if (lockTitle) lockTitle.textContent = 'Event Not Started Yet';
          if (lockStamp) lockStamp.textContent = 'LOCKED';
          if (lockDesc) lockDesc.textContent = 'Case files stay sealed until the event starts and your Investigation ID is verified.';
          if (lockBackBtn) lockBackBtn.style.display = 'inline-flex';
        }
      }

      if (wrap) {
        var coverOpen = cover && !cover.hidden;
        wrap.inert = shouldShowOverlay || Boolean(coverOpen);
      }
    }

    if (window.ErgonsSurprise) {
      window.ErgonsSurprise.sync(
        verifiedParticipant,
        verifiedParticipant ? verifiedParticipant.surpriseStatus : null,
        false
      );
    }

    updateProgress();
    applyPageDOM(currentPage);
  }

  function tick() {
    if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = null;
    }
    var diff = Math.floor((endTime - serverNow()) / 1000);
    if (diff <= 0) {
      if (countEl) countEl.textContent = 'Closed';
      if (miniCountEl) miniCountEl.textContent = 'Closed';
      applyEventStateUI();
      return;
    }
    var pad = function (x) { return String(x).padStart(2, '0'); };
    var formatted =
      Math.floor(diff / 86400) +
      'd ' +
      pad(Math.floor(diff / 3600) % 24) +
      ':' +
      pad(Math.floor(diff / 60) % 60) +
      ':' +
      pad(diff % 60);
    if (countEl) countEl.textContent = formatted;
    if (miniCountEl) miniCountEl.textContent = formatted;
    if (!document.hidden) {
      tickTimer = setTimeout(tick, 1000);
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) tick();
    else if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = null;
    }
  });

  window.addEventListener('popstate', function () {
    var m = window.location.pathname.match(/\/level-([1-5])\.html$/i);
    if (m && currentLevelNum >= 1) {
      var targetLvl = parseInt(m[1], 10);
      if (targetLvl !== currentLevelNum && canAccessFile('level-' + targetLvl + '.html')) {
        navigateWithFlip('level-' + targetLvl + '.html', targetLvl < currentLevelNum, true);
      }
    }
  });

  function prefetchLevel(levelNum) {
    if (!levelNum || levelNum < 1 || levelNum > 5 || levelCache[levelNum]) return;
    fetch('/api/level/' + levelNum)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.ok && d.level) levelCache[levelNum] = d.level;
      })
      .catch(function () {});
  }

  function sanitizeInlineHtml(htmlStr) {
    if (!htmlStr) return document.createDocumentFragment();
    var tpl = document.createElement('template');
    tpl.innerHTML = String(htmlStr);
    var allowed = { B: true, I: true, CODE: true, BR: true, STRONG: true, EM: true };
    function walk(node) {
      var out = document.createDocumentFragment();
      Array.prototype.forEach.call(node.childNodes, function (child) {
        if (child.nodeType === 3) {
          out.appendChild(document.createTextNode(child.textContent));
        } else if (child.nodeType === 1 && allowed[child.tagName]) {
          var el = document.createElement(child.tagName.toLowerCase());
          el.appendChild(walk(child));
          out.appendChild(el);
        } else if (child.nodeType === 1) {
          out.appendChild(walk(child));
        }
      });
      return out;
    }
    return walk(tpl.content);
  }

  function isSafeSourceUrl(url) {
    if (!url) return false;
    var s = String(url).trim();
    return /^https:\/\//i.test(s) || /^level-[1-5]\.html$/i.test(s);
  }

  var isServerlessRuntime = false;
  var liveStatePollTimer = null;

  function fetchStateAndSync() {
    return fetch('/api/state')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data) return;
        if (data.serverless && !isServerlessRuntime) {
          isServerlessRuntime = true;
          startServerlessStateSync();
        }
        if (data.serverTime) {
          var srvMs = new Date(data.serverTime).getTime();
          if (!isNaN(srvMs)) serverClockOffsetMs = srvMs - Date.now();
        }
        var changed = false;
        if (Array.isArray(data.levelsMeta)) {
          var metaSig = JSON.stringify(data.levelsMeta);
          if (metaSig !== JSON.stringify(levelsMeta)) {
            levelsMeta = data.levelsMeta;
            changed = true;
          }
        }
        if (data.participant) {
          var pSig = JSON.stringify(data.participant);
          if (pSig !== JSON.stringify(verifiedParticipant)) {
            populateParticipantFields(data.participant);
            changed = true;
          }
        } else if (verifiedParticipant) {
          // Session was deleted/reset by admin: clear local drafts & restart from beginning
          verifiedParticipant = null;
          levelsMeta = [];
          currentLevelData = null;
          levelCache = {};
          try {
            Object.keys(localStorage).forEach(function (k) {
              if (/^ergons-(l[1-5]|investigation-id|name|email)/.test(k)) {
                localStorage.removeItem(k);
              }
            });
          } catch (e) {}
          if (currentLevelNum >= 1) {
            window.location.href = 'index.html';
            return;
          }
          if (invIdInput) invIdInput.value = '';
          if (certNameInput) certNameInput.value = '';
          if (invIdMsg) invIdMsg.textContent = 'Session reset by organizers. Verify your Investigation ID to start fresh.';
          currentPage = 1;
          changed = true;
        }
        if (data.eventState && data.eventState !== serverEventState) {
          var prev = serverEventState;
          serverEventState = data.eventState;
          changed = true;
          if (window.ErgonsAudio && prev !== serverEventState) {
            window.ErgonsAudio.play('stamp');
          }
        }
        if (changed) {
          applyEventStateUI();
          if (currentLevelNum >= 1 && !currentLevelData && serverEventState === 'started' && isParticipantReady()) {
            loadLevelFromDB(currentLevelNum);
          }
          if (
            currentLevelNum >= 1 &&
            currentLevelNum < 5 &&
            serverEventState === 'started' &&
            verifiedParticipant &&
            verifiedParticipant.unlockedLevel > currentLevelNum
          ) {
            prefetchLevel(currentLevelNum + 1);
          }
        }
      })
      .catch(function () {});
  }

  function startServerlessStateSync() {
    if (liveStatePollTimer) return;
    liveStatePollTimer = setInterval(function () {
      if (!document.hidden) fetchStateAndSync();
    }, 2500);
  }

  function connectLiveStream() {
    var vid = getVisitorId();
    var isNewVisit = false;
    try {
      if (!sessionStorage.getItem('ergons-session-counted')) {
        sessionStorage.setItem('ergons-session-counted', '1');
        isNewVisit = true;
      }
    } catch (e) {}

    var qs =
      'vid=' + encodeURIComponent(vid) +
      '&page=' + encodeURIComponent(currentFile) +
      '&new=' + (isNewVisit ? '1' : '0');

    // Parallel level fetch eliminates /api/state -> /api/level/:num waterfall
    if (currentLevelNum >= 1) {
      loadLevelFromDB(currentLevelNum);
    }

    if ('EventSource' in window) {
      streamSource = new EventSource('/api/stream?' + qs);
      streamSource.addEventListener('state', function (e) {
        try {
          var data = JSON.parse(e.data);
          if (data && data.eventState && data.eventState !== serverEventState) {
            var prev = serverEventState;
            serverEventState = data.eventState;
            applyEventStateUI();
            if (currentLevelNum >= 1 && !currentLevelData && serverEventState === 'started' && isParticipantReady()) {
              loadLevelFromDB(currentLevelNum);
            }
            if (window.ErgonsAudio && prev !== serverEventState) {
              window.ErgonsAudio.play('stamp');
            }
          }
        } catch (err) {}
      });
      streamSource.addEventListener('participant', function (e) {
        try {
          var info = JSON.parse(e.data);
          if (info && verifiedParticipant && info.investigationId === verifiedParticipant.investigationId) {
            fetchStateAndSync();
          }
        } catch (err) {}
      });
      streamSource.addEventListener('serverless', function () {
        isServerlessRuntime = true;
        if (streamSource) {
          streamSource.close();
          streamSource = null;
        }
        startServerlessStateSync();
      });
    } else {
      startServerlessStateSync();
    }

    // Immediate sync when returning to the tab
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) fetchStateAndSync();
    });

    // Periodic heartbeat (25s interval to keep visitor presence live without excess DB writes)
    setInterval(function () {
      if (document.hidden) return;
      fetch('/api/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vid: vid, page: currentFile, isNew: false })
      })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (data && data.eventState && data.eventState !== serverEventState) {
            var prev = serverEventState;
            serverEventState = data.eventState;
            applyEventStateUI();
            if (window.ErgonsAudio && prev !== serverEventState) {
              window.ErgonsAudio.play('stamp');
            }
          }
        })
        .catch(function () {});
    }, 25000);

    fetchStateAndSync();
  }

  var MAX_ANSWER_CHARS = 200;

  function updateCharCounter(ta) {
    if (!ta || !ta.id) return;
    var wc = document.getElementById('wc-' + ta.id);
    if (!wc) return;
    var n = ta.value.length;
    wc.textContent = n + '/' + MAX_ANSWER_CHARS;
    wc.classList.toggle('warn', n >= 170 && n < MAX_ANSWER_CHARS);
    wc.classList.toggle('limit', n >= MAX_ANSWER_CHARS);
  }

  function bindQuestionInputs(scopeEl) {
    (scopeEl || document).querySelectorAll('textarea').forEach(function (t) {
      if (!t.id || t.dataset.bound === '1') return;
      t.dataset.bound = '1';
      t.maxLength = MAX_ANSWER_CHARS;
      t.value = getSaved('ergons-' + t.id).slice(0, MAX_ANSWER_CHARS);
      updateCharCounter(t);
      t.addEventListener('input', function () {
        if (t.value.length > MAX_ANSWER_CHARS) {
          t.value = t.value.slice(0, MAX_ANSWER_CHARS);
        }
        setSaved('ergons-' + t.id, t.value);
        updateCharCounter(t);
        updateProgress();
      });
      t.addEventListener('keydown', function (e) {
        if (!window.ErgonsAudio) return;
        if (e.key === ' ') window.ErgonsAudio.play('key', 'space');
        else if (e.key === 'Enter') window.ErgonsAudio.play('key', 'enter');
        else if (e.key.length === 1 || e.key === 'Backspace') window.ErgonsAudio.play('key', 'char');
      });
    });
  }

  function bindSubmitButtons(scopeEl) {
    (scopeEl || document).querySelectorAll('[data-submit]').forEach(function (b) {
      if (b.dataset.bound === '1') return;
      b.dataset.bound = '1';
      b.addEventListener('click', function () {
        var lvl = parseInt(b.dataset.submit, 10);
        var msg = document.getElementById('msg' + lvl);
        submitAnswers(lvl, msg, b);
      });
    });
  }

  function renderLevelFromDB(lvl) {
    if (!lvl) return;
    currentLevelData = lvl;
    document.title = 'Level ' + lvl.level_number + ': ' + lvl.title + ' — The Ergons Files';

    var folderTag = document.getElementById('folder-tag');
    if (folderTag) folderTag.textContent = 'CASE FILE // ERGONS-L' + lvl.level_number;
    var sideLbl = document.getElementById('side-level-label');
    if (sideLbl) sideLbl.textContent = 'Level ' + lvl.level_number;
    var sideStamp = document.getElementById('side-stamp');
    if (sideStamp) sideStamp.textContent = lvl.stamp || 'OPEN CASE';
    var sidePagesLbl = document.getElementById('side-pages-label');
    if (sidePagesLbl) sidePagesLbl.textContent = 'Level ' + lvl.level_number + ' Pages';
    var footerDim = document.getElementById('sheet-footer-dim');
    if (footerDim) footerDim.textContent = 'A4 · LEVEL ' + lvl.level_number;

    var sideNotes = document.getElementById('side-notes');
    if (sideNotes) {
      sideNotes.innerHTML = '';
      (lvl.notes || []).forEach(function (noteText, idx) {
        var div = document.createElement('div');
        div.className = 'note';
        if (idx === 0) {
          div.innerHTML =
            '<svg class="clip" width="22" height="52" viewBox="0 0 30 70" fill="none" stroke="#787c85" stroke-width="4" aria-hidden="true">' +
            '<path d="M8 18v36a9 9 0 0 0 18 0V12a10 10 0 0 0-20 0"/>' +
            '</svg>';
        }
        div.appendChild(document.createTextNode(noteText));
        div.addEventListener('mouseenter', function () {
          if (window.ErgonsAudio) window.ErgonsAudio.play('brush');
        });
        sideNotes.appendChild(div);
      });
    }

    var pagesRoot = document.getElementById('level-pages-root');
    if (!pagesRoot) return;
    pagesRoot.innerHTML = '';
    pagesRoot.dataset.level = String(lvl.level_number);

    (lvl.pages || []).forEach(function (pg, pIdx) {
      var pageDiv = document.createElement('div');
      pageDiv.className = 'a4-page' + (pIdx === 0 ? ' active' : '');
      pageDiv.dataset.page = String(pg.page || (pIdx + 1));

      (pg.blocks || []).forEach(function (blk) {
        if (!blk || !blk.type) return;
        if (blk.type === 'title') {
          var h2 = document.createElement('h2');
          h2.textContent = blk.text || '';
          pageDiv.appendChild(h2);
        } else if (blk.type === 'lead') {
          var lp = document.createElement('p');
          lp.textContent = blk.text || '';
          pageDiv.appendChild(lp);
        } else if (blk.type === 'subheading') {
          var h3 = document.createElement('h3');
          h3.textContent = blk.text || '';
          pageDiv.appendChild(h3);
        } else if (blk.type === 'p') {
          var p = document.createElement('p');
          p.appendChild(sanitizeInlineHtml(blk.html || ''));
          pageDiv.appendChild(p);
        } else if (blk.type === 'sms') {
          var sms = document.createElement('div');
          sms.className = 'sms';
          sms.textContent = blk.text || '';
          pageDiv.appendChild(sms);
        } else if (blk.type === 'permit') {
          var perm = document.createElement('div');
          perm.className = 'permit';
          var hd = document.createElement('div');
          hd.className = 'hd';
          hd.textContent = blk.title || '';
          perm.appendChild(hd);
          var ul = document.createElement('ul');
          (blk.items || []).forEach(function (item) {
            var li = document.createElement('li');
            li.textContent = item;
            ul.appendChild(li);
          });
          perm.appendChild(ul);
          if (blk.button) {
            var bt = document.createElement('div');
            bt.className = 'bt';
            var sp = document.createElement('span');
            sp.textContent = blk.button;
            bt.appendChild(sp);
            perm.appendChild(bt);
          }
          pageDiv.appendChild(perm);
        } else if (blk.type === 'permit_quote') {
          var pq = document.createElement('div');
          pq.className = 'permit';
          pq.appendChild(sanitizeInlineHtml(blk.html || ''));
          pageDiv.appendChild(pq);
        } else if (blk.type === 'pre_card') {
          var pre = document.createElement('pre');
          pre.className = 'card';
          pre.textContent = blk.text || '';
          pageDiv.appendChild(pre);
        } else if (blk.type === 'table') {
          var wrapDiv = document.createElement('div');
          wrapDiv.className = 'scroll';
          var tbl = document.createElement('table');
          var thead = document.createElement('thead');
          var thr = document.createElement('tr');
          (blk.headers || []).forEach(function (h) {
            var th = document.createElement('th');
            th.textContent = h;
            thr.appendChild(th);
          });
          thead.appendChild(thr);
          tbl.appendChild(thead);
          var tbody = document.createElement('tbody');
          (blk.rows || []).forEach(function (row) {
            var tr = document.createElement('tr');
            (row || []).forEach(function (cell) {
              var td = document.createElement('td');
              td.textContent = cell;
              tr.appendChild(td);
            });
            tbody.appendChild(tr);
          });
          tbl.appendChild(tbody);
          wrapDiv.appendChild(tbl);
          pageDiv.appendChild(wrapDiv);
        } else if (blk.type === 'question') {
          var qBlock = document.createElement('div');
          qBlock.className = 'q-block';
          var qHead = document.createElement('div');
          qHead.className = 'q-head';
          var lbl = document.createElement('label');
          lbl.setAttribute('for', blk.id);
          lbl.textContent = blk.label || '';
          qHead.appendChild(lbl);
          var qMeta = document.createElement('span');
          qMeta.className = 'q-meta';
          var wcSpan = document.createElement('span');
          wcSpan.className = 'q-wc';
          wcSpan.id = 'wc-' + blk.id;
          wcSpan.textContent = '0/200';
          qMeta.appendChild(wcSpan);
          if (isSafeSourceUrl(blk.sourceUrl)) {
            var a = document.createElement('a');
            a.className = 'q-src';
            a.href = blk.sourceUrl;
            if (!String(blk.sourceUrl).endsWith('.html')) {
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
            }
            a.textContent = blk.sourceLabel || 'Source ↗';
            qMeta.appendChild(a);
          }
          qHead.appendChild(qMeta);
          qBlock.appendChild(qHead);
          var ta = document.createElement('textarea');
          ta.id = blk.id;
          ta.rows = blk.rows || 3;
          ta.maxLength = MAX_ANSWER_CHARS;
          qBlock.appendChild(ta);
          pageDiv.appendChild(qBlock);
        } else if (blk.type === 'submit') {
          var sb = document.createElement('div');
          sb.className = 'submit-box';
          var vb = document.createElement('div');
          vb.className = 'verified-badge';
          vb.id = 'verified-submitter';
          vb.textContent = 'Verified Investigator';
          sb.appendChild(vb);
          var sr = document.createElement('div');
          sr.className = 'submit-row';
          var sbtn = document.createElement('button');
          sbtn.className = 'btn';
          sbtn.type = 'button';
          sbtn.dataset.submit = String(lvl.level_number);
          sbtn.textContent = blk.buttonText || ('Submit Level ' + lvl.level_number);
          sr.appendChild(sbtn);
          var smsg = document.createElement('span');
          smsg.setAttribute('role', 'status');
          smsg.id = 'msg' + lvl.level_number;
          sr.appendChild(smsg);
          sb.appendChild(sr);
          pageDiv.appendChild(sb);
        }
      });

      pagesRoot.appendChild(pageDiv);
    });

    pages = Array.prototype.slice.call(document.querySelectorAll('.a4-page'));
    verifiedSubmitterEl = document.getElementById('verified-submitter');
    if (verifiedParticipant) populateParticipantFields(verifiedParticipant);
    bindQuestionInputs(pagesRoot);
    bindSubmitButtons(pagesRoot);
    buildPageDots();
    if (window.ErgonsSurprise) {
      window.ErgonsSurprise.sync(
        verifiedParticipant,
        verifiedParticipant ? verifiedParticipant.surpriseStatus : null,
        false
      );
    }

    updateProgress();
    applyPageDOM(currentPage);
  }

  function loadLevelFromDB(levelNum) {
    if (levelCache[levelNum]) {
      renderLevelFromDB(levelCache[levelNum]);
      return;
    }
    fetch('/api/level/' + levelNum)
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok || !res.data.ok || !res.data.level) {
          var root = document.getElementById('level-pages-root');
          if (root) {
            root.innerHTML = '';
            var page = document.createElement('div');
            page.className = 'a4-page active';
            page.dataset.page = '1';
            var h2 = document.createElement('h2');
            h2.textContent = 'Case File Sealed';
            var errP = document.createElement('p');
            errP.textContent = (res.data && res.data.error) || 'Unable to load case file from server.';
            var linkP = document.createElement('p');
            var backA = document.createElement('a');
            backA.className = 'btn';
            backA.href = 'index.html';
            backA.textContent = 'Return to Case Brief';
            linkP.appendChild(backA);
            page.appendChild(h2);
            page.appendChild(errP);
            page.appendChild(linkP);
            root.appendChild(page);
          }
          return;
        }
        levelCache[levelNum] = res.data.level;
        renderLevelFromDB(res.data.level);
      })
      .catch(function () {
        var root = document.getElementById('level-pages-root');
        if (root) {
          root.innerHTML = '';
          var page = document.createElement('div');
          page.className = 'a4-page active';
          page.dataset.page = '1';
          var h2 = document.createElement('h2');
          h2.textContent = 'Connection Interrupted';
          var errP = document.createElement('p');
          errP.textContent = 'Could not load Level ' + levelNum + ' due to a network timeout. Click retry below.';
          var btnP = document.createElement('p');
          var retryBtn = document.createElement('button');
          retryBtn.type = 'button';
          retryBtn.className = 'btn';
          retryBtn.textContent = 'Retry Loading Level ' + levelNum;
          retryBtn.addEventListener('click', function () { loadLevelFromDB(levelNum); });
          btnP.appendChild(retryBtn);
          page.appendChild(h2);
          page.appendChild(errP);
          page.appendChild(btnP);
          root.appendChild(page);
        }
      });
  }

  function typeTitle() {
    var h = document.querySelector('.a4-page.active h1');
    if (calm || !h || !h.offsetParent) return;
    var text = h.textContent;
    var i = 0;
    h.setAttribute('aria-label', text);
    h.style.minHeight = h.offsetHeight + 'px';
    h.textContent = '';
    (function step() {
      h.textContent = text.slice(0, ++i);
      if (text[i - 1] !== ' ' && window.ErgonsAudio) {
        window.ErgonsAudio.play('key', 'char');
      }
      if (i < text.length) setTimeout(step, 42);
    })();
  }

  function openCover(withSound) {
    try { sessionStorage.setItem('ergons-cover-seen', '1'); } catch (e) {}

    if (window.ErgonsAudio) {
      window.ErgonsAudio.setEnabled(withSound);
      setSaved('ergons-sound', withSound ? '1' : '0');
      syncAudioButtons();
      window.ErgonsAudio.play('folderOpen');
      window.ErgonsAudio.play('stamp', 0.42);
    }

    if (cover) {
      cover.classList.add('open');
      setTimeout(
        function () {
          cover.hidden = true;
          cover.style.display = 'none';
          applyEventStateUI();
          typeTitle();
          observeSmsInActivePage();
        },
        calm ? 0 : 280
      );
    }
  }

  restoreAudioPreferences();

  // Step 1 on Case Brief: Verify Investigation ID against server
  if (verifyIdBtn && invIdInput) {
    verifyIdBtn.addEventListener('click', function () {
      var idVal = invIdInput.value.trim();
      if (!idVal) {
        if (invIdMsg) invIdMsg.textContent = 'Please enter your Investigation ID.';
        invIdInput.focus();
        return;
      }

      verifyIdBtn.disabled = true;
      if (invIdMsg) invIdMsg.textContent = 'Verifying ID with server...';

      fetch('/api/verify-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          investigationId: idVal,
          vid: getVisitorId()
        })
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          verifyIdBtn.disabled = false;
          if (!res.ok || !res.data.ok) {
            if (invIdMsg) invIdMsg.textContent = (res.data && res.data.error) || 'Verification failed.';
            if (window.ErgonsAudio) window.ErgonsAudio.play('stamp');
            return;
          }
          populateParticipantFields(res.data.participant);
          applyEventStateUI();
          if (invIdMsg) invIdMsg.textContent = '';
          renderPage(2, true, false, false);
        })
        .catch(function () {
          verifyIdBtn.disabled = false;
          if (invIdMsg) invIdMsg.textContent = 'Network error while verifying ID.';
        });
    });

    invIdInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        verifyIdBtn.click();
      }
    });
  }

  // Step 2 on Case Brief: Save Certificate Name & Start Investigation
  if (saveStartBtn && certNameInput) {
    saveStartBtn.addEventListener('click', function () {
      var nameVal = certNameInput.value.trim();
      if (nameVal.length < 2) {
        if (profileMsg) profileMsg.textContent = 'Please enter your full name (as on certificate) before starting.';
        certNameInput.focus();
        return;
      }

      saveStartBtn.disabled = true;
      if (profileMsg) profileMsg.textContent = 'Saving name & unlocking case files...';

      fetch('/api/participant/save-name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: nameVal,
          investigationId: verifiedParticipant ? verifiedParticipant.investigationId : '',
          vid: getVisitorId()
        })
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          saveStartBtn.disabled = false;
          if (!res.ok || !res.data.ok) {
            if (profileMsg) profileMsg.textContent = (res.data && res.data.error) || 'Could not save name.';
            return;
          }
          populateParticipantFields(res.data.participant);
          applyEventStateUI();
          if (profileMsg) profileMsg.textContent = 'Profile saved! Opening Level 1...';
          navigateWithFlip('level-1.html', false);
        })
        .catch(function () {
          saveStartBtn.disabled = false;
          if (profileMsg) profileMsg.textContent = 'Network error while saving.';
        });
    });
  }

  if (cover) {
    var seenCover = false;
    try { seenCover = sessionStorage.getItem('ergons-cover-seen') === '1'; } catch (e) {}
    if (seenCover) {
      cover.hidden = true;
      cover.style.display = 'none';
      if (wrap) wrap.inert = false;
    } else {
      if (wrap) wrap.inert = true;
      var openBtn = document.getElementById('open');
      var openQBtn = document.getElementById('openq');
      if (openBtn) openBtn.addEventListener('click', function () { openCover(true); });
      if (openQBtn) openQBtn.addEventListener('click', function () { openCover(false); });
    }
  }

  function unlockAudioOnGesture() {
    if (window.ErgonsAudio && window.ErgonsAudio.isEnabled()) {
      window.ErgonsAudio.setEnabled(true);
    }
    window.removeEventListener('pointerdown', unlockAudioOnGesture);
    window.removeEventListener('keydown', unlockAudioOnGesture);
  }
  window.addEventListener('pointerdown', unlockAudioOnGesture, { passive: true });
  window.addEventListener('keydown', unlockAudioOnGesture, { passive: true });

  bindQuestionInputs(document);
  bindSubmitButtons(document);

  document.querySelectorAll('form').forEach(function (f) {
    f.addEventListener('submit', function (e) { e.preventDefault(); });
  });

  document.querySelectorAll('nav.tabs a').forEach(function (link) {
    link.addEventListener('click', function (e) {
      var targetFile = link.getAttribute('href');
      if (!targetFile || targetFile === currentFile) return;
      e.preventDefault();
      if (!canAccessFile(targetFile)) {
        if (window.ErgonsAudio) window.ErgonsAudio.play('stamp');
        return;
      }
      var rev = FILE_ORDER.indexOf(targetFile) < FILE_ORDER.indexOf(currentFile);
      navigateWithFlip(targetFile, rev);
    });
  });

  if (prevBtn) prevBtn.addEventListener('click', function () { goPrev(false); });
  if (nextBtn) nextBtn.addEventListener('click', function () { goNext(false); });

  if (curlBtn) {
    curlBtn.addEventListener('mouseenter', function () {
      if (window.ErgonsAudio) window.ErgonsAudio.play('brush');
    });
  }

  document.querySelectorAll('.note, .photo').forEach(function (el) {
    el.addEventListener('mouseenter', function () {
      if (window.ErgonsAudio) window.ErgonsAudio.play('brush');
    });
  });

  document.addEventListener('keydown', function (e) {
    var tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (cover && !cover.hidden) return;
    if (lockOverlay && !lockOverlay.hidden) return;
    if (e.key === 'ArrowRight') goNext(false);
    if (e.key === 'ArrowLeft') goPrev(false);
  });

  if (sndBtn) {
    sndBtn.addEventListener('click', function () {
      if (!window.ErgonsAudio) return;
      var next = !window.ErgonsAudio.isEnabled();
      window.ErgonsAudio.setEnabled(next);
      setSaved('ergons-sound', next ? '1' : '0');
      if (!next) setSaved('ergons-ambience', '0');
      syncAudioButtons();
      if (next) window.ErgonsAudio.play('pageTurn');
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
      if (next) window.ErgonsAudio.play('pageTurn');
    });
  }

  buildPageDots();
  setupHoldToFlip();
  var hashMatch = location.hash.match(/p=(\d+)/);
  currentPage = hashMatch ? parseInt(hashMatch[1], 10) : 1;
  applyEventStateUI();
  tick();
  connectLiveStream();
})();
