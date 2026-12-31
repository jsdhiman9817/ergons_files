/**
 * Public Certificate Verification Page Controller (/verify?id=ERG-CERT-...)
 */
(function () {
  'use strict';

  document.querySelectorAll('link[data-async-font]').forEach(function (lnk) {
    lnk.media = 'all';
  });

  var heading = document.getElementById('v-heading');
  var stamp = document.getElementById('v-stamp');
  var details = document.getElementById('v-details');
  var msg = document.getElementById('v-msg');
  var vName = document.getElementById('v-name');
  var vEvent = document.getElementById('v-event');
  var vId = document.getElementById('v-id');
  var vDate = document.getElementById('v-date');
  var vStatus = document.getElementById('v-status');

  var params = new URLSearchParams(window.location.search || '');
  var certId = String(params.get('id') || '').trim().toUpperCase();

  if (!certId) {
    heading.textContent = 'No Certificate ID Provided';
    stamp.textContent = 'MISSING ID';
    stamp.classList.add('err');
    msg.textContent = 'Please scan a valid QR code or provide a Certificate ID in the URL (?id=ERG-CERT-...).';
    return;
  }

  fetch('/api/verify-certificate?id=' + encodeURIComponent(certId))
    .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
    .then(function (res) {
      if (!res.ok || !res.data || !res.data.valid || !res.data.certificate) {
        heading.textContent = 'Certificate Not Found';
        stamp.textContent = 'UNVERIFIED';
        stamp.classList.add('err');
        msg.textContent = (res.data && res.data.error) || 'No valid record matched this Certificate ID.';
        return;
      }
      var c = res.data.certificate;
      heading.textContent = 'Authentic Investigation Credential';
      stamp.textContent = 'VERIFIED';
      stamp.classList.add('ok');
      vName.textContent = c.participantName;
      vEvent.textContent = 'The Ergons Files (' + (c.eventId || 'ERGONS-FILES-2026') + ')';
      vId.textContent = c.certificateId;
      vDate.textContent = new Date(c.issueDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
      });
      vStatus.textContent = c.verificationStatus || 'VALID';
      details.hidden = false;
      msg.textContent = 'Issued by Ergons Community upon verified completion of all 5 investigation levels.';
    })
    .catch(function () {
      heading.textContent = 'Verification Unavailable';
      stamp.textContent = 'ERROR';
      stamp.classList.add('err');
      msg.textContent = 'Could not reach the verification registry. Please try again shortly.';
    });
})();
