/**
 * Tactile Paper & Detective Desk Foley Sound Engine (Web Audio API).
 * Models real physical A4 paper flipping:
 *   1. Dry corner catch / cellulose snap
 *   2. Air-displacement whoosh + AM paper-flutter ripple (28-38 Hz)
 *   3. Spine crease crackle bursts
 *   4. Hollow air-cushion slap as the A4 sheet lands on the paper stack
 */
(function () {
  'use strict';

  var ac = null;
  var masterGain = null;
  var pinkBuf = null;
  var crinkleBuf = null;
  var brownBuf = null;
  var enabled = false;
  var ambienceOn = false;
  var ambienceNode = null;
  var ambienceGain = null;
  var lastHoverAt = 0;
  var lastSlideAt = 0;

  function ensureAudio() {
    if (!ac) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ac = new Ctx();
      masterGain = ac.createGain();
      masterGain.gain.value = 0.92;
      masterGain.connect(ac.destination);

      var sr = ac.sampleRate;

      // 1. Pink noise buffer (2.5s) — natural paper fiber friction
      pinkBuf = ac.createBuffer(1, Math.floor(sr * 2.5), sr);
      var pd = pinkBuf.getChannelData(0);
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (var i = 0; i < pd.length; i++) {
        var white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
        b6 = white * 0.115926;
      }

      // 2. Micro-impulse paper crinkle buffer (2.0s) — crisp cellulose snap transients
      crinkleBuf = ac.createBuffer(1, Math.floor(sr * 2.0), sr);
      var cd = crinkleBuf.getChannelData(0);
      var envVal = 0;
      for (var j = 0; j < cd.length; j++) {
        if (Math.random() < 0.018) {
          envVal = (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.55);
        } else {
          envVal *= 0.86;
        }
        cd[j] = envVal + (Math.random() * 2 - 1) * 0.035;
      }

      // 3. Brown noise buffer (3.0s) — air displacement & warm desk ambience
      brownBuf = ac.createBuffer(1, Math.floor(sr * 3.0), sr);
      var bd = brownBuf.getChannelData(0);
      var lastOut = 0;
      for (var k = 0; k < bd.length; k++) {
        var w = Math.random() * 2 - 1;
        bd[k] = (lastOut + 0.02 * w) / 1.02;
        lastOut = bd[k];
        bd[k] *= 3.4;
      }
    }
    if (ac && ac.state === 'suspended') {
      ac.resume();
    }
    return ac;
  }

  function makeEnv(peak, start, attack, decay) {
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
    g.connect(masterGain);
    return g;
  }

  function playNoiseSweep(buf, filterType, f0, f1, f2, q, peak, delay, attack, decay, rate) {
    var t = ac.currentTime + (delay || 0);
    var dur = attack + decay;
    var src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate || (0.94 + Math.random() * 0.14);

    var flt = ac.createBiquadFilter();
    flt.type = filterType;
    flt.Q.value = q || 1.0;
    flt.frequency.setValueAtTime(Math.max(30, f0), t);
    if (typeof f2 === 'number') {
      flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur * 0.45);
      flt.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
    } else {
      flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    }

    var g = makeEnv(peak, t, attack, decay);
    src.connect(flt);
    flt.connect(g);

    var offset = Math.random() * Math.max(0.1, buf.duration - (dur + 0.1));
    src.start(t, offset, dur + 0.06);
  }

  // Amplitude-modulated paper flutter (models A4 sheet flexing in air)
  function playPaperFlutter(delay, duration, flutterHz, peak) {
    var t = ac.currentTime + (delay || 0);
    var src = ac.createBufferSource();
    src.buffer = pinkBuf;
    src.playbackRate.value = 0.96 + Math.random() * 0.1;

    var flt = ac.createBiquadFilter();
    flt.type = 'bandpass';
    flt.Q.value = 1.15;
    flt.frequency.setValueAtTime(1400, t);
    flt.frequency.exponentialRampToValueAtTime(3200, t + duration * 0.42);
    flt.frequency.exponentialRampToValueAtTime(1050, t + duration);

    // Flutter AM carrier + LFO
    var modGain = ac.createGain();
    modGain.gain.value = 0.65;

    var lfo = ac.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(flutterHz, t);
    lfo.frequency.linearRampToValueAtTime(flutterHz * 0.72, t + duration);

    var lfoDepth = ac.createGain();
    lfoDepth.gain.value = 0.35;
    lfo.connect(lfoDepth);
    lfoDepth.connect(modGain.gain);

    var env = makeEnv(peak, t, duration * 0.22, duration * 0.78);
    src.connect(flt);
    flt.connect(modGain);
    modGain.connect(env);

    var offset = Math.random() * Math.max(0.1, pinkBuf.duration - (duration + 0.1));
    src.start(t, offset, duration + 0.05);
    lfo.start(t);
    lfo.stop(t + duration + 0.05);
  }

  function playTone(type, f0, f1, peak, delay, attack, decay) {
    var t = ac.currentTime + (delay || 0);
    var osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + attack + decay);
    var g = makeEnv(peak, t, attack, decay);
    osc.connect(g);
    osc.start(t);
    osc.stop(t + attack + decay + 0.04);
  }

  function realisticA4Flip(reverse) {
    var pitch = (reverse ? 1.08 : 0.96) + (Math.random() * 0.08 - 0.04);

    // 1. Thumb catching the A4 paper edge (crisp high-frequency flick)
    playNoiseSweep(crinkleBuf, 'highpass', 2900 * pitch, 4400 * pitch, null, 0.85, 0.26, 0.0, 0.004, 0.055);
    playNoiseSweep(pinkBuf, 'bandpass', 2400 * pitch, 3800 * pitch, null, 1.3, 0.16, 0.0, 0.004, 0.05);

    // 2. Broad A4 air-displacement whoosh as sheet arcs over
    playNoiseSweep(brownBuf, 'bandpass', 180, 560, 210, 0.8, 0.34, 0.03, 0.09, 0.22);

    // 3. Real paper flutter wave (sheet vibrating in air while flipping)
    playPaperFlutter(0.035, 0.25, reverse ? 36 : 31, 0.42);

    // 4. Cellulose fiber crackles mid-arc
    playNoiseSweep(crinkleBuf, 'bandpass', 2600 * pitch, 1650 * pitch, 1100, 1.3, 0.28, 0.08, 0.03, 0.19);

    // 5. Hollow paper-stack landing slap (air cushion puff + dry sheet slide)
    playTone('sine', 128 * pitch, 54, 0.24, 0.245, 0.006, 0.095);
    playNoiseSweep(pinkBuf, 'bandpass', 820, 310, null, 0.85, 0.24, 0.245, 0.008, 0.105);
    playNoiseSweep(crinkleBuf, 'bandpass', 1550, 900, null, 1.1, 0.11, 0.26, 0.005, 0.075);
  }

  var foley = {
    // Heavy manila A4 case folder swinging open onto wooden desk
    folderOpen: function () {
      playNoiseSweep(crinkleBuf, 'bandpass', 1900, 3400, null, 1.3, 0.24, 0.0, 0.012, 0.11);
      playNoiseSweep(brownBuf, 'bandpass', 140, 440, 160, 0.75, 0.38, 0.03, 0.08, 0.28);
      playPaperFlutter(0.06, 0.26, 22, 0.3);
      playNoiseSweep(crinkleBuf, 'bandpass', 2200, 1300, null, 1.2, 0.2, 0.13, 0.025, 0.2);
      // Heavy folder landing on wood desk
      playTone('sine', 112, 42, 0.32, 0.26, 0.008, 0.15);
      playNoiseSweep(pinkBuf, 'lowpass', 360, 105, null, 0.7, 0.26, 0.26, 0.008, 0.12);
    },

    pageTurn: function () {
      realisticA4Flip(false);
    },

    pageFlipReverse: function () {
      realisticA4Flip(true);
    },

    // Tactile edge catch when holding down on the paper corner
    paperLift: function () {
      playNoiseSweep(crinkleBuf, 'highpass', 3000, 4600, null, 0.9, 0.22, 0.0, 0.004, 0.055);
      playNoiseSweep(pinkBuf, 'bandpass', 1800, 3100, null, 1.3, 0.12, 0.0, 0.005, 0.06);
    },

    // Continuous subtle fiber friction while dragging a held page
    paperSlide: function (velocity) {
      var now = performance.now();
      if (now - lastSlideAt < 95) return;
      lastSlideAt = now;
      var v = Math.min(1, Math.max(0.25, velocity || 0.5));
      playNoiseSweep(crinkleBuf, 'bandpass', 2100, 1400, null, 1.4, 0.09 * v, 0.0, 0.015, 0.08);
      playNoiseSweep(pinkBuf, 'bandpass', 950, 1600, null, 1.0, 0.07 * v, 0.0, 0.02, 0.09);
    },

    // Soft flat pat when releasing a dragged page back onto the stack
    paperSettle: function () {
      playTone('sine', 110, 56, 0.16, 0.0, 0.006, 0.08);
      playNoiseSweep(pinkBuf, 'bandpass', 680, 290, null, 0.9, 0.16, 0.0, 0.008, 0.09);
    },

    tabFlip: function () {
      realisticA4Flip(Math.random() > 0.65);
    },

    stamp: function (delay) {
      var d = delay || 0;
      playTone('sine', 152, 44, 0.56, d, 0.004, 0.16);
      playNoiseSweep(pinkBuf, 'lowpass', 760, 175, null, 0.8, 0.44, d, 0.005, 0.11);
      playNoiseSweep(crinkleBuf, 'bandpass', 2300, 1400, null, 1.7, 0.14, d + 0.048, 0.004, 0.045);
    },

    key: function (kind) {
      var jitter = 0.88 + Math.random() * 0.26;
      if (kind === 'space' || kind === 'enter') {
        playTone('triangle', 145 * jitter, 68, 0.12, 0, 0.003, 0.045);
        playNoiseSweep(pinkBuf, 'bandpass', 950 * jitter, 450, null, 1.2, 0.12, 0, 0.003, 0.045);
        if (kind === 'enter') foley.bell();
        return;
      }
      playNoiseSweep(crinkleBuf, 'bandpass', 2850 * jitter, 1750, null, 1.8, 0.16, 0, 0.002, 0.032);
      playTone('sine', 195 * jitter, 85, 0.08, 0, 0.002, 0.03);
    },

    brush: function () {
      var now = performance.now();
      if (now - lastHoverAt < 260) return;
      lastHoverAt = now;
      playNoiseSweep(crinkleBuf, 'bandpass', 2350, 3200, null, 1.2, 0.075, 0, 0.012, 0.075);
    },

    buzz: function () {
      playTone('triangle', 142, 138, 0.085, 0.0, 0.012, 0.14);
      playTone('sine', 284, 276, 0.04, 0.0, 0.012, 0.14);
      playNoiseSweep(crinkleBuf, 'bandpass', 650, 900, null, 2.0, 0.04, 0.0, 0.01, 0.13);

      playTone('triangle', 142, 138, 0.085, 0.23, 0.012, 0.14);
      playTone('sine', 284, 276, 0.04, 0.23, 0.012, 0.14);
      playNoiseSweep(crinkleBuf, 'bandpass', 650, 900, null, 2.0, 0.04, 0.23, 0.01, 0.13);
    },

    bell: function () {
      playTone('sine', 1318, 1312, 0.14, 0, 0.004, 0.62);
      playTone('sine', 2642, 2635, 0.055, 0, 0.004, 0.35);
      playTone('sine', 3960, 3950, 0.02, 0, 0.003, 0.18);
    }
  };

  function startAmbience() {
    if (!ensureAudio() || ambienceNode) return;
    ambienceNode = ac.createBufferSource();
    ambienceNode.buffer = brownBuf;
    ambienceNode.loop = true;

    var lpf = ac.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 460;

    ambienceGain = ac.createGain();
    ambienceGain.gain.setValueAtTime(0.0001, ac.currentTime);
    ambienceGain.gain.linearRampToValueAtTime(0.085, ac.currentTime + 1.2);

    ambienceNode.connect(lpf);
    lpf.connect(ambienceGain);
    ambienceGain.connect(masterGain);
    ambienceNode.start();
  }

  function stopAmbience() {
    if (!ambienceNode || !ac) return;
    try {
      var g = ambienceGain;
      var n = ambienceNode;
      ambienceNode = null;
      ambienceGain = null;
      g.gain.setValueAtTime(g.gain.value, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.35);
      setTimeout(function () {
        try { n.stop(); } catch (e) {}
      }, 400);
    } catch (e) {}
  }

  window.ErgonsAudio = {
    isEnabled: function () {
      return enabled;
    },
    isAmbienceOn: function () {
      return ambienceOn;
    },
    setEnabled: function (val) {
      enabled = Boolean(val);
      if (enabled) ensureAudio();
      if (!enabled && ambienceOn) {
        ambienceOn = false;
        stopAmbience();
      }
    },
    setAmbience: function (val) {
      ambienceOn = Boolean(val);
      if (ambienceOn) {
        if (!enabled) enabled = true;
        startAmbience();
      } else {
        stopAmbience();
      }
    },
    play: function (name, arg) {
      if (!enabled) return;
      if (!ensureAudio()) return;
      try {
        if (foley[name]) foley[name](arg);
      } catch (e) {}
    }
  };
})();
