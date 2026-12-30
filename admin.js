/**
 * The Ergons Files — /admin Organizer Dashboard Controller
 */
(function () {
  'use strict';

  document.querySelectorAll('link[data-async-font]').forEach(function (lnk) {
    lnk.media = 'all';
  });

  var loginView = document.getElementById('login-view');
  var dashView = document.getElementById('dash-view');
  var loginForm = document.getElementById('login-form');
  var passcodeEl = document.getElementById('passcode');
  var loginErrEl = document.getElementById('login-err');

  var stateBadge = document.getElementById('event-state-badge');
  var dbBadge = document.getElementById('db-status-badge');
  var btnReconnectDb = document.getElementById('btn-reconnect-db');
  var levelsTbody = document.getElementById('levels-tbody');
  var btnStart = document.getElementById('btn-start');
  var btnPause = document.getElementById('btn-pause');
  var btnClose = document.getElementById('btn-close');
  var btnLogout = document.getElementById('btn-logout');

  var statLive = document.getElementById('stat-live');
  var statTabs = document.getElementById('stat-tabs');
  var statVisitors = document.getElementById('stat-visitors');
  var statHits = document.getElementById('stat-hits');
  var statSubs = document.getElementById('stat-subs');

  var visitorFilterEl = document.getElementById('visitor-filter');
  var visitorSearchEl = document.getElementById('visitor-search');
  var visitorsTbody = document.getElementById('visitors-tbody');
  var participantsTbody = document.getElementById('participants-tbody');
  var addParticipantForm = document.getElementById('add-participant-form');
  var regIdEl = document.getElementById('reg-id');
  var regNameEl = document.getElementById('reg-name');
  var regMobileEl = document.getElementById('reg-mobile');
  var regEmailEl = document.getElementById('reg-email');
  var regCollegeEl = document.getElementById('reg-college');
  var btnRandId = document.getElementById('btn-rand-id');
  var btnUploadCsv = document.getElementById('btn-upload-csv');
  var btnSampleCsv = document.getElementById('btn-sample-csv');
  var btnExportIdsCsv = document.getElementById('btn-export-ids-csv');
  var csvFileInput = document.getElementById('csv-file-input');
  var csvStatusEl = document.getElementById('csv-status');

  var subLevelFilterEl = document.getElementById('sub-level-filter');
  var subSearchEl = document.getElementById('sub-search');
  var subsTbody = document.getElementById('subs-tbody');
  var subModal = document.getElementById('sub-modal');
  var subModalClose = document.getElementById('sub-modal-close');
  var subModalTitle = document.getElementById('sub-modal-title');
  var subModalMeta = document.getElementById('sub-modal-meta');
  var subModalBody = document.getElementById('sub-modal-body');

  var btnExportJson = document.getElementById('btn-export-json');
  var btnExportCsv = document.getElementById('btn-export-csv');
  var btnClearVisitors = document.getElementById('btn-clear-visitors');
  var btnClearSubs = document.getElementById('btn-clear-subs');

  var latestSnapshot = null;
  var adminStream = null;

  function fmtDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderState(state) {
    if (!stateBadge) return;
    stateBadge.className = 'state-badge ' + state;
    if (state === 'started') stateBadge.textContent = '● EVENT LIVE';
    else if (state === 'closed') stateBadge.textContent = '■ EVENT CLOSED';
    else stateBadge.textContent = '⏳ NOT STARTED';
  }

  function renderStats(stats) {
    if (!stats) return;
    statLive.textContent = String(stats.liveNow || 0);
    statTabs.textContent = (stats.liveTabs || 0) + ' active tab(s)';
    statVisitors.textContent = String(stats.totalVisitors || 0);
    statHits.textContent = (stats.totalHits || 0) + ' total page visits';
    statSubs.textContent = String(stats.totalSubmissions || 0);
  }

  var lastVisitorsSignature = '';
  function renderVisitors() {
    if (!latestSnapshot || !visitorsTbody) return;
    var mode = visitorFilterEl ? visitorFilterEl.value : 'all';
    var q = (visitorSearchEl ? visitorSearchEl.value : '').trim().toLowerCase();

    var rows = (latestSnapshot.visitors || []).filter(function (v) {
      if (mode === 'live' && !v.isLive) return false;
      if (!q) return true;
      var hay = [v.vid, v.name, v.email, v.investigationId, v.ip, v.currentPage, v.userAgent].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });

    var sig = mode + '|' + q + '|' + JSON.stringify(rows);
    if (sig === lastVisitorsSignature) return;
    lastVisitorsSignature = sig;

    if (!rows.length) {
      visitorsTbody.innerHTML = '<tr><td colspan="7" class="empty-note">No matching visitor records yet.</td></tr>';
      return;
    }

    visitorsTbody.innerHTML = rows
      .map(function (v) {
        var invBadge = v.investigationId ? '<br><small>ID: <code>' + esc(v.investigationId) + '</code></small>' : '';
        var who = v.name
          ? '<b>' + esc(v.name) + '</b><br><small>' + esc(v.email || v.vid) + '</small>' + invBadge
          : '<code>' + esc(v.vid) + '</code>' + invBadge;
        var pill = v.isLive
          ? '<span class="pill live">● LIVE</span>'
          : '<span class="pill offline">OFFLINE</span>';
        return (
          '<tr>' +
          '<td>' + pill + '</td>' +
          '<td>' + who + '</td>' +
          '<td><code>' + esc(v.currentPage || 'index.html') + '</code></td>' +
          '<td>' + esc(fmtDate(v.firstSeenAt)) + '</td>' +
          '<td>' + esc(fmtDate(v.lastSeenAt)) + '</td>' +
          '<td>' + esc(v.visitCount || 1) + '</td>' +
          '<td>' + esc(v.ip) + '<br><small>' + esc((v.userAgent || '').slice(0, 65)) + '</small></td>' +
          '</tr>'
        );
      })
      .join('');
  }

  var lastSubmissionsSignature = '';
  function renderSubmissions() {
    if (!latestSnapshot || !subsTbody) return;
    var lvlFilter = subLevelFilterEl ? subLevelFilterEl.value : 'all_filter';
    var q = (subSearchEl ? subSearchEl.value : '').trim().toLowerCase();

    var items = (latestSnapshot.submissions || []).filter(function (s) {
      if (lvlFilter !== 'all_filter' && String(s.level) !== lvlFilter) return false;
      if (!q) return true;
      var hay = [s.name, s.email, s.investigationId, s.college, s.id, s.level].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });

    var sig = lvlFilter + '|' + q + '|' + JSON.stringify(items);
    if (sig === lastSubmissionsSignature) return;
    lastSubmissionsSignature = sig;

    if (!items.length) {
      subsTbody.innerHTML = '<tr><td colspan="7" class="empty-note">No submitted answers matching this filter yet.</td></tr>';
      return;
    }

    var eyeSvg =
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/>' +
      '<circle cx="12" cy="12" r="3"/>' +
      '</svg>';

    subsTbody.innerHTML = items
      .map(function (s) {
        var lvlLabel = s.level === 'all' ? 'Full Dossier' : 'Level ' + s.level;
        var ansLabel = 'Ready to view';
        if (Array.isArray(s.answers)) {
          var filledCount = s.answers.filter(function (a) { return (a.answer || '').trim().length > 0; }).length;
          var totalCount = s.answers.length || filledCount;
          ansLabel = filledCount + '/' + totalCount + ' answered';
        }
        return (
          '<tr>' +
          '<td><code>' + esc(s.investigationId || '—') + '</code></td>' +
          '<td><b>' + esc(s.name) + '</b><br><small>' + esc(s.email) + '</small></td>' +
          '<td>' + esc(s.college || '—') + '</td>' +
          '<td><span class="pill live">' + esc(lvlLabel) + '</span></td>' +
          '<td>' + esc(ansLabel) + '</td>' +
          '<td>' + esc(fmtDate(s.submittedAt)) + '</td>' +
          '<td><button type="button" class="btn-eye" data-view-sub="' + esc(s.id) + '" title="View submitted answers" aria-label="View answers for ' + esc(s.name) + '">' + eyeSvg + '</button></td>' +
          '</tr>'
        );
      })
      .join('');
  }

  function renderSubmissionAnswersInModal(sub) {
    if (!subModalBody) return;
    var qaHtml = (sub.answers || [])
      .map(function (a) {
        var ans = (a.answer || '').trim();
        return (
          '<div class="qa-item">' +
          '<b>' + esc(a.question || a.id) + '</b>' +
          '<pre>' + esc(ans || '(blank)') + '</pre>' +
          '</div>'
        );
      })
      .join('');
    subModalBody.innerHTML = qaHtml || '<div class="empty-note">No answers recorded in this submission.</div>';
  }

  function openSubmissionModal(subId) {
    if (!latestSnapshot || !subModal) return;
    var sub = (latestSnapshot.submissions || []).filter(function (item) { return item.id === subId; })[0];
    if (!sub) return;
    var lvlLabel = sub.level === 'all' ? 'Full Dossier' : 'Level ' + sub.level;
    if (subModalMeta) {
      subModalMeta.textContent = (sub.investigationId || 'NO ID') + ' · ' + lvlLabel + ' · ' + fmtDate(sub.submittedAt) + ' · ' + sub.id;
    }
    if (subModalTitle) {
      subModalTitle.textContent = (sub.name || 'Participant') + ' (' + (sub.email || '') + ')';
    }
    subModal.hidden = false;

    if (Array.isArray(sub.answers)) {
      renderSubmissionAnswersInModal(sub);
      return;
    }
    if (subModalBody) {
      subModalBody.innerHTML = '<div class="empty-note">Loading answers from database...</div>';
    }
    fetch('/api/admin/submissions/' + encodeURIComponent(subId))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.ok && d.submission && Array.isArray(d.submission.answers)) {
          sub.answers = d.submission.answers;
          renderSubmissionAnswersInModal(sub);
          lastSubmissionsSignature = '';
          renderSubmissions();
        } else if (subModalBody) {
          subModalBody.innerHTML = '<div class="empty-note">Could not load submission answers.</div>';
        }
      })
      .catch(function () {
        if (subModalBody) subModalBody.innerHTML = '<div class="empty-note">Network error loading answers.</div>';
      });
  }

  function closeSubmissionModal() {
    if (subModal) subModal.hidden = true;
  }

  if (subsTbody) {
    subsTbody.addEventListener('click', function (e) {
      var eyeBtn = e.target.closest('[data-view-sub]');
      if (!eyeBtn) return;
      openSubmissionModal(eyeBtn.getAttribute('data-view-sub'));
    });
  }
  if (subModalClose) subModalClose.addEventListener('click', closeSubmissionModal);
  if (subModal) {
    subModal.addEventListener('click', function (e) {
      if (e.target === subModal) closeSubmissionModal();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && subModal && !subModal.hidden) closeSubmissionModal();
  });

  var lastParticipantsSignature = '';
  function renderParticipants() {
    if (!latestSnapshot || !participantsTbody) return;
    var rows = (latestSnapshot.participants || []).slice().sort(function (a, b) {
      return String(a.investigationId).localeCompare(String(b.investigationId));
    });
    var sig = JSON.stringify(rows);
    if (sig === lastParticipantsSignature) return;
    lastParticipantsSignature = sig;

    if (!rows.length) {
      participantsTbody.innerHTML = '<tr><td colspan="8" class="empty-note">No registered Investigation IDs yet.</td></tr>';
      return;
    }
    participantsTbody.innerHTML = rows
      .map(function (p) {
        var doneCount = Array.isArray(p.completedLevels) ? p.completedLevels.length : 0;
        var pill = p.nameUpdatedAt
          ? '<span class="pill live">LVL ' + esc(p.unlockedLevel || 1) + ' (' + doneCount + '/5)</span>'
          : p.verified
            ? '<span class="pill offline">ID VERIFIED</span>'
            : '<span class="pill offline">PENDING</span>';
        return (
          '<tr>' +
          '<td><code>' + esc(p.investigationId) + '</code></td>' +
          '<td><b>' + esc(p.name) + '</b></td>' +
          '<td>' + esc(p.mobile) + '</td>' +
          '<td>' + esc(p.email) + '</td>' +
          '<td>' + esc(p.college) + '</td>' +
          '<td>' + pill + '</td>' +
          '<td>' + esc(fmtDate(p.nameUpdatedAt)) + '</td>' +
          '<td><div class="action-group">' +
          '<button type="button" class="btn btn-light btn-xs" data-edit-id="' + esc(p.investigationId) + '">Edit</button>' +
          '<button type="button" class="btn btn-danger-outline btn-xs" data-reset-id="' + esc(p.investigationId) + '">Delete Session</button>' +
          '</div></td>' +
          '</tr>'
        );
      })
      .join('');
  }

  if (participantsTbody) {
    participantsTbody.addEventListener('click', function (e) {
      var editBtn = e.target.closest('[data-edit-id]');
      if (editBtn && latestSnapshot) {
        var id = editBtn.getAttribute('data-edit-id');
        var found = (latestSnapshot.participants || []).filter(function (p) { return p.investigationId === id; })[0];
        if (!found) return;
        regIdEl.value = found.investigationId || '';
        regNameEl.value = found.name || '';
        regMobileEl.value = found.mobile && found.mobile !== '—' ? found.mobile : '';
        regEmailEl.value = found.email || '';
        regCollegeEl.value = found.college && found.college !== '—' ? found.college : '';
        regNameEl.focus();
        return;
      }

      var resetBtn = e.target.closest('[data-reset-id]');
      if (resetBtn) {
        var resetId = resetBtn.getAttribute('data-reset-id');
        if (!confirm('Delete session and ALL submitted answers/progress for ' + resetId + '? They will start from the beginning.')) {
          return;
        }
        resetBtn.disabled = true;
        resetBtn.textContent = 'Resetting...';
        fetch('/api/admin/participants/reset-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ investigationId: resetId })
        })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            resetBtn.disabled = false;
            if (d && d.ok && d.participant) {
              if (latestSnapshot) {
                var parts = latestSnapshot.participants || [];
                for (var i = 0; i < parts.length; i++) {
                  if (parts[i].investigationId === resetId) {
                    parts[i] = d.participant;
                    break;
                  }
                }
                latestSnapshot.submissions = (latestSnapshot.submissions || []).filter(function (s) {
                  return String(s.investigationId || '').toUpperCase() !== resetId;
                });
                if (latestSnapshot.stats) {
                  latestSnapshot.stats.totalSubmissions = latestSnapshot.submissions.length;
                  renderStats(latestSnapshot.stats);
                }
              }
              renderParticipants();
              renderSubmissions();
            } else {
              resetBtn.textContent = 'Delete Session';
              alert((d && d.error) || 'Could not reset participant session.');
            }
          })
          .catch(function () {
            resetBtn.disabled = false;
            resetBtn.textContent = 'Delete Session';
            alert('Network error resetting session.');
          });
      }
    });
  }

  function renderDbStatus(dbStatus) {
    if (!dbBadge || !dbStatus) return;
    if (dbStatus.mode === 'supabase' && dbStatus.rlsBlocked) {
      dbBadge.className = 'pill offline';
      dbBadge.textContent = 'DB: Need SUPABASE_SECRET_KEY';
      dbBadge.title = dbStatus.message || 'RLS is blocking writes without SUPABASE_SECRET_KEY';
    } else if (dbStatus.mode === 'supabase') {
      dbBadge.className = 'pill live';
      dbBadge.textContent = 'DB: Supabase Live';
      dbBadge.title = dbStatus.message || 'Connected to Supabase';
    } else {
      dbBadge.className = 'pill offline';
      dbBadge.textContent = 'DB: Local Fallback';
      dbBadge.title = dbStatus.message || 'Run supabase_schema.sql in Supabase SQL Editor';
    }
  }

  var lastLevelsSignature = '';
  function renderLevels() {
    if (!latestSnapshot || !levelsTbody) return;
    var lvls = latestSnapshot.levels || [];
    var sig = JSON.stringify(lvls);
    if (sig === lastLevelsSignature) return;
    lastLevelsSignature = sig;
    if (!lvls.length) {
      levelsTbody.innerHTML = '<tr><td colspan="5" class="empty-note">No levels loaded in DB yet.</td></tr>';
      return;
    }
    levelsTbody.innerHTML = lvls
      .map(function (l) {
        return (
          '<tr>' +
          '<td><code>LEVEL ' + esc(l.level_number) + '</code></td>' +
          '<td><b>' + esc(l.title) + '</b></td>' +
          '<td><span class="pill live">' + esc(l.stamp) + '</span></td>' +
          '<td>' + esc(l.pageCount) + ' pages</td>' +
          '<td>' + esc(l.questionCount) + ' questions</td>' +
          '</tr>'
        );
      })
      .join('');
  }

  function applySnapshot(snap) {
    if (latestSnapshot && Array.isArray(latestSnapshot.submissions) && Array.isArray(snap.submissions)) {
      var ansCache = {};
      latestSnapshot.submissions.forEach(function (old) {
        if (old && old.id && Array.isArray(old.answers)) ansCache[old.id] = old.answers;
      });
      snap.submissions.forEach(function (cur) {
        if (cur && !Array.isArray(cur.answers) && ansCache[cur.id]) cur.answers = ansCache[cur.id];
      });
    }
    latestSnapshot = snap;
    renderState(snap.eventState);
    renderDbStatus(snap.dbStatus);
    renderStats(snap.stats);
    renderLevels();
    renderParticipants();
    renderVisitors();
    renderSubmissions();
  }

  var adminPollTimer = null;
  function openAdminStream(isServerless) {
    if (adminStream) {
      adminStream.close();
      adminStream = null;
    }
    if (!isServerless && 'EventSource' in window) {
      adminStream = new EventSource('/api/admin/stream');
      adminStream.addEventListener('snapshot', function (e) {
        try {
          applySnapshot(JSON.parse(e.data));
        } catch (err) {}
      });
      adminStream.addEventListener('serverless', function () {
        if (adminStream) {
          adminStream.close();
          adminStream = null;
        }
      });
    }
    if (!adminPollTimer) {
      adminPollTimer = setInterval(function () {
        if (document.hidden || dashView.hidden) return;
        fetch('/api/admin/dashboard')
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) { if (data) applySnapshot(data); })
          .catch(function () {});
      }, isServerless ? 15000 : 20000);
    }
  }

  function loadDashboard() {
    fetch('/api/admin/dashboard')
      .then(function (r) {
        if (r.status === 401) throw new Error('unauthorized');
        return r.json();
      })
      .then(function (data) {
        loginView.hidden = true;
        dashView.hidden = false;
        applySnapshot(data);
        openAdminStream(Boolean(data && data.serverless));
      })
      .catch(function () {
        dashView.hidden = true;
        loginView.hidden = false;
      });
  }

  function setEventState(nextState) {
    [btnStart, btnPause, btnClose].forEach(function (b) { if (b) b.disabled = true; });
    fetch('/api/admin/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventState: nextState })
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        [btnStart, btnPause, btnClose].forEach(function (b) { if (b) b.disabled = false; });
        if (d.ok) {
          renderState(d.eventState);
          if (latestSnapshot) latestSnapshot.eventState = d.eventState;
        } else {
          alert(d.error || 'Could not update event state.');
        }
      })
      .catch(function () {
        [btnStart, btnPause, btnClose].forEach(function (b) { if (b) b.disabled = false; });
        alert('Network error updating event state.');
      });
  }

  if (loginForm) {
    loginForm.addEventListener('submit', function (e) {
      e.preventDefault();
      loginErrEl.textContent = '';
      fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeEl.value })
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.data.ok) {
            loginErrEl.textContent = (res.data && res.data.error) || 'Invalid passcode.';
            return;
          }
          passcodeEl.value = '';
          loadDashboard();
        })
        .catch(function () {
          loginErrEl.textContent = 'Connection failed.';
        });
    });
  }

  if (btnReconnectDb) {
    btnReconnectDb.addEventListener('click', function () {
      btnReconnectDb.disabled = true;
      fetch('/api/admin/reconnect-db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          btnReconnectDb.disabled = false;
          if (d.ok && d.dbStatus) {
            renderDbStatus(d.dbStatus);
            alert('DB Status: ' + d.dbStatus.mode + ' — ' + d.dbStatus.message);
          }
        })
        .catch(function () {
          btnReconnectDb.disabled = false;
        });
    });
  }

  if (btnStart) btnStart.addEventListener('click', function () { setEventState('started'); });
  if (btnPause) btnPause.addEventListener('click', function () { setEventState('not_started'); });
  if (btnClose) btnClose.addEventListener('click', function () { setEventState('closed'); });

  if (btnLogout) {
    btnLogout.addEventListener('click', function () {
      if (adminStream) adminStream.close();
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      }).then(function () {
        dashView.hidden = true;
        loginView.hidden = false;
      });
    });
  }

  if (addParticipantForm) {
    addParticipantForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var submitBtn = addParticipantForm.querySelector('button[type="submit"]');
      var origLabel = submitBtn ? submitBtn.textContent : '+ Add / Update ID';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
      }
      fetch('/api/admin/participants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          investigationId: regIdEl.value,
          name: regNameEl.value,
          mobile: regMobileEl.value,
          email: regEmailEl.value,
          college: regCollegeEl.value
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (submitBtn) submitBtn.disabled = false;
          if (d.ok && d.participant) {
            if (!latestSnapshot) latestSnapshot = { participants: [], stats: {} };
            if (!Array.isArray(latestSnapshot.participants)) latestSnapshot.participants = [];
            var idx = -1;
            for (var i = 0; i < latestSnapshot.participants.length; i++) {
              if (latestSnapshot.participants[i].investigationId === d.participant.investigationId) {
                idx = i;
                break;
              }
            }
            if (idx >= 0) latestSnapshot.participants[idx] = d.participant;
            else latestSnapshot.participants.push(d.participant);
            renderParticipants();

            regIdEl.value = '';
            regNameEl.value = '';
            regMobileEl.value = '';
            regEmailEl.value = '';
            regCollegeEl.value = '';
            if (submitBtn) {
              submitBtn.textContent = '✓ Saved!';
              setTimeout(function () { submitBtn.textContent = origLabel; }, 1400);
            }
          } else {
            if (submitBtn) submitBtn.textContent = origLabel;
            alert((d && d.error) || 'Could not add/update participant.');
          }
        })
        .catch(function () {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = origLabel;
          }
          alert('Network error while saving participant.');
        });
    });
  }

  function generateClientRandomId() {
    var letters = 'ABCDEFGHJKMNPQRSTUVWXYZ';
    var digits = '23456789';
    var all = letters + digits;
    var existing = {};
    ((latestSnapshot && latestSnapshot.participants) || []).forEach(function (p) {
      if (p && p.investigationId) existing[p.investigationId] = true;
    });
    for (var attempt = 0; attempt < 50; attempt++) {
      var arr = [
        letters[Math.floor(Math.random() * letters.length)],
        digits[Math.floor(Math.random() * digits.length)],
        letters[Math.floor(Math.random() * letters.length)],
        digits[Math.floor(Math.random() * digits.length)],
        all[Math.floor(Math.random() * all.length)]
      ];
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = arr[i];
        arr[i] = arr[j];
        arr[j] = t;
      }
      var id = 'ERG-' + arr.join('');
      if (!existing[id]) return id;
    }
    return 'ERG-' + Math.random().toString(36).slice(2, 7).toUpperCase();
  }

  if (btnRandId && regIdEl) {
    btnRandId.addEventListener('click', function () {
      regIdEl.value = generateClientRandomId();
    });
  }

  function parseCsvRows(text) {
    var src = String(text || '').replace(/^\uFEFF/, '');
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;

    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && src[i + 1] === '\n') i++;
          row.push(field.trim());
          if (row.some(function (c) { return c.length > 0; })) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some(function (c) { return c.length > 0; })) rows.push(row);
    if (rows.length < 2) return [];

    var headers = rows[0].map(function (h) {
      return h.toLowerCase().replace(/[^a-z0-9]+/g, '');
    });

    function findCol(aliases) {
      for (var a = 0; a < aliases.length; a++) {
        var idx = headers.indexOf(aliases[a]);
        if (idx >= 0) return idx;
      }
      return -1;
    }

    var idxId = findCol(['investigationid', 'invid', 'id', 'caseid']);
    var idxName = findCol(['name', 'fullname', 'studentname', 'participantname', 'investigator']);
    var idxEmail = findCol(['email', 'emailaddress', 'mail', 'collegeemail']);
    var idxMobile = findCol(['mobile', 'phone', 'phonenumber', 'contact', 'whatsapp', 'mobilenumber']);
    var idxCollege = findCol(['college', 'institution', 'university', 'school', 'clg', 'organization']);

    if (idxName < 0 || idxEmail < 0) {
      return null;
    }

    var out = [];
    for (var r = 1; r < rows.length; r++) {
      var cols = rows[r];
      var nm = (cols[idxName] || '').trim();
      var em = (cols[idxEmail] || '').trim();
      if (!nm && !em) continue;
      out.push({
        investigationId: idxId >= 0 ? (cols[idxId] || '').trim() : '',
        name: nm,
        email: em,
        mobile: idxMobile >= 0 ? (cols[idxMobile] || '').trim() : '',
        college: idxCollege >= 0 ? (cols[idxCollege] || '').trim() : ''
      });
    }
    return out;
  }

  if (btnUploadCsv && csvFileInput) {
    btnUploadCsv.addEventListener('click', function () {
      csvFileInput.value = '';
      csvFileInput.click();
    });

    csvFileInput.addEventListener('change', function () {
      var file = csvFileInput.files && csvFileInput.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var parsed = parseCsvRows(reader.result);
        if (parsed === null) {
          alert('CSV header must include at least "name" and "email" columns.');
          return;
        }
        if (!parsed.length) {
          alert('No participant rows found in this CSV file.');
          return;
        }
        btnUploadCsv.disabled = true;
        btnUploadCsv.textContent = 'Importing ' + parsed.length + '...';
        if (csvStatusEl) csvStatusEl.textContent = 'Generating random IDs & saving ' + parsed.length + ' participants...';

        fetch('/api/admin/participants/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rows: parsed })
        })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            btnUploadCsv.disabled = false;
            btnUploadCsv.textContent = '📄 Upload CSV';
            if (!d || !d.ok) {
              if (csvStatusEl) csvStatusEl.textContent = (d && d.error) || 'CSV import failed.';
              alert((d && d.error) || 'Could not import CSV.');
              return;
            }
            if (!latestSnapshot) latestSnapshot = { participants: [], stats: {} };
            if (!Array.isArray(latestSnapshot.participants)) latestSnapshot.participants = [];
            var mapById = {};
            latestSnapshot.participants.forEach(function (p) { mapById[p.investigationId] = p; });
            (d.participants || []).forEach(function (p) { mapById[p.investigationId] = p; });
            latestSnapshot.participants = Object.keys(mapById).map(function (k) { return mapById[k]; });
            if (latestSnapshot.stats) {
              latestSnapshot.stats.totalParticipants = latestSnapshot.participants.length;
              renderStats(latestSnapshot.stats);
            }
            renderParticipants();
            if (csvStatusEl) {
              csvStatusEl.textContent =
                '✓ Imported ' + d.created + ' new random IDs, ' + d.updated + ' updated' +
                (d.skipped ? ' (' + d.skipped + ' skipped)' : '') + '.';
            }
          })
          .catch(function () {
            btnUploadCsv.disabled = false;
            btnUploadCsv.textContent = '📄 Upload CSV';
            alert('Network error while uploading CSV.');
          });
      };
      reader.readAsText(file);
    });
  }

  if (btnSampleCsv) {
    btnSampleCsv.addEventListener('click', function () {
      var sample =
        'name,email,mobile,college\n' +
        'Ananya Verma,ananya.verma@college.edu,+91 98100 11223,DTU Delhi\n' +
        'Rohan Kapoor,rohan.kapoor@college.edu,+91 98200 44556,NSUT Delhi\n' +
        'Priya Nair,priya.nair@college.edu,+91 98300 77889,IIIT Delhi\n';
      downloadFile('ergons-participants-sample.csv', sample, 'text/csv;charset=utf-8');
    });
  }

  if (btnExportIdsCsv) {
    btnExportIdsCsv.addEventListener('click', function () {
      if (!latestSnapshot || !Array.isArray(latestSnapshot.participants)) return;
      var csvEscape = function (v) {
        var s = String(v == null ? '' : v);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
      };
      var lines = [['Investigation ID', 'Name', 'Mobile', 'Email', 'College', 'Status'].map(csvEscape).join(',')];
      latestSnapshot.participants.forEach(function (p) {
        var status = p.nameUpdatedAt ? ('LVL ' + (p.unlockedLevel || 1)) : (p.verified ? 'ID VERIFIED' : 'PENDING');
        lines.push([p.investigationId, p.name, p.mobile, p.email, p.college, status].map(csvEscape).join(','));
      });
      downloadFile('ergons-investigation-ids.csv', lines.join('\n'), 'text/csv;charset=utf-8');
    });
  }

  if (visitorFilterEl) visitorFilterEl.addEventListener('change', renderVisitors);
  if (visitorSearchEl) visitorSearchEl.addEventListener('input', renderVisitors);
  if (subLevelFilterEl) subLevelFilterEl.addEventListener('change', renderSubmissions);
  if (subSearchEl) subSearchEl.addEventListener('input', renderSubmissions);

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function ensureExportSubmissions() {
    var list = (latestSnapshot && latestSnapshot.submissions) || [];
    var needsFetch = list.some(function (s) { return !Array.isArray(s.answers); });
    if (!needsFetch) return Promise.resolve(list);
    return fetch('/api/admin/submissions/export')
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.ok && Array.isArray(d.submissions)) {
          if (latestSnapshot) latestSnapshot.submissions = d.submissions;
          return d.submissions;
        }
        return list;
      });
  }

  if (btnExportJson) {
    btnExportJson.addEventListener('click', function () {
      if (!latestSnapshot) return;
      ensureExportSubmissions().then(function (rows) {
        downloadFile(
          'ergons-submissions.json',
          JSON.stringify(rows || [], null, 2),
          'application/json;charset=utf-8'
        );
      });
    });
  }

  if (btnExportCsv) {
    btnExportCsv.addEventListener('click', function () {
      if (!latestSnapshot) return;
      ensureExportSubmissions().then(function (rows) {
        var csvEscape = function (v) {
          var s = String(v == null ? '' : v);
          if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
          return '"' + s.replace(/"/g, '""') + '"';
        };
        var lines = [['Submission ID', 'Investigation ID', 'Name', 'Email', 'Level', 'Submitted At', 'Question ID', 'Question', 'Answer'].map(csvEscape).join(',')];
        (rows || []).forEach(function (s) {
          (s.answers || []).forEach(function (a) {
            lines.push([s.id, s.investigationId || '', s.name, s.email, s.level, s.submittedAt, a.id, a.question, a.answer].map(csvEscape).join(','));
          });
        });
        downloadFile('ergons-submissions.csv', lines.join('\n'), 'text/csv;charset=utf-8');
      });
    });
  }

  if (btnClearVisitors) {
    btnClearVisitors.addEventListener('click', function () {
      if (!confirm('Clear all visitor history records?')) return;
      btnClearVisitors.disabled = true;
      fetch('/api/admin/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'visitors' })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          btnClearVisitors.disabled = false;
          if (d && d.ok) {
            if (latestSnapshot) {
              latestSnapshot.visitors = [];
              if (latestSnapshot.stats) {
                latestSnapshot.stats.totalVisitors = 0;
                latestSnapshot.stats.totalHits = 0;
                latestSnapshot.stats.liveNow = 0;
                renderStats(latestSnapshot.stats);
              }
            }
            renderVisitors();
          } else {
            alert((d && d.error) || 'Could not clear visitors.');
          }
        })
        .catch(function () {
          btnClearVisitors.disabled = false;
          alert('Network error clearing visitors.');
        });
    });
  }

  if (btnClearSubs) {
    btnClearSubs.addEventListener('click', function () {
      if (!confirm('Delete all submitted answers?')) return;
      btnClearSubs.disabled = true;
      fetch('/api/admin/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'submissions' })
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          btnClearSubs.disabled = false;
          if (d && d.ok) {
            if (latestSnapshot) {
              latestSnapshot.submissions = [];
              if (latestSnapshot.stats) {
                latestSnapshot.stats.totalSubmissions = 0;
                renderStats(latestSnapshot.stats);
              }
            }
            renderSubmissions();
          } else {
            alert((d && d.error) || 'Could not clear submissions.');
          }
        })
        .catch(function () {
          btnClearSubs.disabled = false;
          alert('Network error clearing submissions.');
        });
    });
  }

  loadDashboard();
})();
