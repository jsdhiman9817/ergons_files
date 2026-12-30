/**
 * Anti-Copy, Anti-Paste & Anti-Selection Guard for The Ergons Files.
 * Blocks selection, right-click, drag, copy, cut, paste, and clipboard shortcuts
 * across all participant pages while allowing typing in mission inputs.
 */
(function () {
  'use strict';

  document.querySelectorAll('link[data-async-font]').forEach(function (lnk) {
    lnk.media = 'all';
  });

  var toastEl = null;
  var toastTimer = null;

  function showNotice(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'guard-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 1800);
  }

  function isEditable(el) {
    return el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT');
  }

  // Block copy, cut, paste everywhere (including inside inputs/textareas)
  ['copy', 'cut', 'paste', 'drop'].forEach(function (evtName) {
    document.addEventListener(
      evtName,
      function (e) {
        e.preventDefault();
        showNotice('Copy and paste are disabled for this event.');
      },
      true
    );
  });

  // Block selection outside editable fields
  document.addEventListener(
    'selectstart',
    function (e) {
      if (!isEditable(e.target)) {
        e.preventDefault();
      }
    },
    true
  );

  // Clear accidental selection on mouseup/keyup outside inputs
  document.addEventListener(
    'mouseup',
    function (e) {
      if (!isEditable(e.target)) {
        var sel = window.getSelection ? window.getSelection() : null;
        if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
          sel.removeAllRanges();
        }
      }
    },
    true
  );

  // Block right-click & drag
  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    showNotice('Right-click is disabled on case files.');
  }, true);

  document.addEventListener('dragstart', function (e) {
    e.preventDefault();
  }, true);

  // Block Ctrl/Cmd shortcuts for Copy, Paste, Cut, Select All, Save, View Source
  document.addEventListener(
    'keydown',
    function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      var k = String(e.key || '').toLowerCase();
      if (['c', 'v', 'x', 'u', 's', 'p'].indexOf(k) >= 0) {
        e.preventDefault();
        showNotice('Copy, paste, and shortcuts are disabled.');
        return;
      }
      if (k === 'a' && !isEditable(document.activeElement)) {
        e.preventDefault();
        showNotice('Text selection is disabled.');
      }
    },
    true
  );
})();
