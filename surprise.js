/**
 * Event Exit Surprise & Persistent Completion Reminder Controller
 * Integrates cleanly with existing Case Brief & Level pages without breaking layout or blocking browser closes.
 */
(function () {
  'use strict';

  var modal = null;
  var banner = null;
  var currentCompletionState = null;
  var modalShownThisSession = false;

  function storageKey(prefix, invId) {
    return prefix + '-' + (invId || 'anon');
  }

  function buildSurpriseModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'surprise-modal';
    modal.className = 'surprise-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'surprise-modal-title');
    modal.hidden = true;

    modal.innerHTML =
      '<div class="surprise-jacket">' +
      '<div class="surprise-seal"><img src="assets/ergons-logo.png" width="54" height="54" decoding="async" alt="Ergons Community emblem"></div>' +
      '<div class="surprise-kicker">ERGONS COMMUNITY · CLASSIFIED FINAL CHAPTER</div>' +
      '<h2 id="surprise-modal-title">WAIT! YOUR INVESTIGATION ISN\'T OVER YET.</h2>' +
      '<p class="surprise-copy">Something special is waiting for you.</p>' +
      '<a class="surprise-cta" id="btn-reveal-surprise" href="final-chapter.html">REVEAL MY SURPRISE</a>' +
      '<button class="surprise-dismiss" id="btn-dismiss-surprise" type="button">Continue reviewing dossier</button>' +
      '</div>';

    document.body.appendChild(modal);

    var dismissBtn = document.getElementById('btn-dismiss-surprise');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', function () {
        modal.hidden = true;
        if (currentCompletionState && currentCompletionState.invId) {
          try {
            sessionStorage.setItem(storageKey('ergons-surprise-dismissed', currentCompletionState.invId), '1');
          } catch (e) {}
        }
      });
    }

    var revealLink = document.getElementById('btn-reveal-surprise');
    if (revealLink) {
      revealLink.addEventListener('click', function () {
        if (currentCompletionState && currentCompletionState.invId) {
          try {
            localStorage.setItem(storageKey('ergons-surprise-opened', currentCompletionState.invId), '1');
          } catch (e) {}
        }
      });
    }
    return modal;
  }

  function ensurePersistentBanner(hasCertificate) {
    if (!banner) {
      banner = document.createElement('a');
      banner.id = 'surprise-banner';
      banner.className = 'surprise-banner';
      banner.href = 'final-chapter.html';
      var tabsNav = document.querySelector('nav.tabs');
      if (tabsNav) {
        tabsNav.appendChild(banner);
      } else {
        document.body.appendChild(banner);
      }
    }
    banner.textContent = hasCertificate ? '✦ Certificate & Final Chapter' : '✦ Reveal My Surprise';
    banner.hidden = false;
  }

  function hideBanner() {
    if (banner) banner.hidden = true;
  }

  function openSurpriseModal(forceOpen) {
    if (!currentCompletionState || !currentCompletionState.completed) return;
    if (!forceOpen && modalShownThisSession) return;
    var invId = currentCompletionState.invId;
    if (!forceOpen) {
      var alreadyOpened = Boolean(currentCompletionState.openedAt);
      var dismissedSession = false;
      try {
        alreadyOpened = alreadyOpened || localStorage.getItem(storageKey('ergons-surprise-opened', invId)) === '1';
        dismissedSession = sessionStorage.getItem(storageKey('ergons-surprise-dismissed', invId)) === '1';
      } catch (e) {}
      if (alreadyOpened || dismissedSession) return;
    }
    modalShownThisSession = true;
    var m = buildSurpriseModal();
    m.hidden = false;
    if (window.ErgonsAudio) {
      try { window.ErgonsAudio.play('folderOpen'); } catch (e) {}
    }
  }

  // Exit-intent detection for completed participants who haven't opened surprise yet
  document.addEventListener('mouseleave', function (e) {
    if (e.clientY <= 4 && currentCompletionState && currentCompletionState.completed) {
      openSurpriseModal(false);
    }
  });

  // Appropriate native beforeunload ONLY while completed & surprise not yet opened (never repeated after opened)
  window.addEventListener('beforeunload', function (e) {
    if (!currentCompletionState || !currentCompletionState.completed) return;
    if (currentCompletionState.openedAt) return;
    try {
      if (localStorage.getItem(storageKey('ergons-surprise-opened', currentCompletionState.invId)) === '1') return;
    } catch (err) {}
    e.preventDefault();
    e.returnValue = '';
  });

  window.ErgonsSurprise = {
    sync: function (participant, surpriseStatus, justCompletedNow) {
      if (!participant || !participant.completed) {
        currentCompletionState = null;
        hideBanner();
        if (modal) modal.hidden = true;
        return;
      }

      var status = surpriseStatus || {};
      currentCompletionState = {
        invId: participant.investigationId,
        completed: true,
        openedAt: status.openedAt || null,
        hasCertificate: Boolean(status.certificate)
      };

      ensurePersistentBanner(currentCompletionState.hasCertificate);

      if (justCompletedNow) {
        openSurpriseModal(true);
      } else if (!currentCompletionState.openedAt) {
        openSurpriseModal(false);
      }
    },
    triggerNow: function () {
      openSurpriseModal(true);
    }
  };
})();
