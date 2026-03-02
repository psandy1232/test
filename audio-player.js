/**
 * AudioPlayer — Responsive Podcast Player
 *
 * Spectrum behavior:
 *   Desktop/Tablet: page load → nothing shown on image
 *                   playing   → 12 green bars animate from CENTER (scaleY)
 *                   paused    → 12 green dots shown
 *
 *   Mobile:         page load → only big ▶ button shown on image
 *                   press ▶   → button permanently hidden, controls appear,
 *                               bars animate
 *                   paused    → bars hidden, green dots shown, controls remain
 *
 * Bar animation: transform:scaleY() with transform-origin:50% 50%
 *   → bars grow BOTH up AND down from their vertical midpoint.
 *   JS drives this via style.transform = "scaleY(n)" — never style.height.
 *
 * Class names (perfectly in sync with CSS):
 *   .ep-dots--on / .ep-dots--off  → show/hide dots
 *   .ep-bars--on / .ep-bars--off  → show/hide bars wrapper
 *   .ep-bars--js                  → disables CSS animation when JS drives
 *   .ep-mobplay--on               → shows mobile big play button
 *   .ep-controls--on              → permanently shows mobile controls
 *   .has-overlay-ctrls            → on image col, shifts dots up
 *
 * ES5 syntax throughout. No dependencies. No inline styles. No inline scripts.
 * Cross-browser: Chrome, Edge, Firefox, Safari (macOS + iOS 12+).
 */
(function () {
  'use strict';

  /* ================================================================
     SVG ICONS
     ================================================================ */
  var ICO = {
    play:  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',

    /* Backward circular arrow  ↺  with "10" inside */
    rewind: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6' +
      '-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>' +
      '<text x="12" y="14.5" text-anchor="middle" font-size="5.5"' +
      ' font-family="Arial,sans-serif" font-weight="700" fill="currentColor">10</text>' +
      '</svg>',

    /* Forward circular arrow  ↻  with "10" inside */
    forward: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6' +
      ' 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/>' +
      '<text x="12" y="14.5" text-anchor="middle" font-size="5.5"' +
      ' font-family="Arial,sans-serif" font-weight="700" fill="currentColor">10</text>' +
      '</svg>',

    volHi:   '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>',
    volLo:   '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/></svg>',
    volMute: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>',

    specBars: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 18H5V10h2v8zm4 0H9V6h2v12zm4 0h-2v-8h2v8zm4 0h-2V3h2v15z"/></svg>',

    docIcon: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8zm-1 7V3.5L18.5 9zM6 4h6v6h6v10H6z"/></svg>',
  };

  var SPEEDS    = [0.5, 0.75, 1, 1.25, 1.5, 2];
  var BAR_COUNT = 12;

  /* ── Feature detection ── */
  var SUPPORTS_ONCE = (function () {
    var ok = false;
    try {
      var o = Object.defineProperty({}, 'once', { get: function () { ok = true; return true; } });
      window.addEventListener('__ap__', null, o);
      window.removeEventListener('__ap__', null, o);
    } catch (e) {}
    return ok;
  }());

  var HAS_POINTER = (typeof window.PointerEvent !== 'undefined');
  var AudioCtxCls = window.AudioContext || window.webkitAudioContext || null;

  var MQ_DESKTOP = window.matchMedia ? window.matchMedia("(min-width: 768px)") : null;
  var MQ_TABLET  = window.matchMedia ? window.matchMedia("(min-width: 570px) and (max-width: 767px)") : null;

  function getBP() {
    if (MQ_DESKTOP && MQ_DESKTOP.matches) return 'desktop';
    if (MQ_TABLET  && MQ_TABLET.matches)  return 'tablet';
    return 'mobile';
  }

  /* ── Tiny helpers ── */
  function fmt(s) {
    if (!s || isNaN(s) || s < 0) return '0:00';
    var m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return m + ':' + (sec < 10 ? '0' + sec : '' + sec);
  }
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
  function mk(tag, cls, attrs) {
    var e = document.createElement(tag);
    if (cls)   e.className = cls;
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i++) e.setAttribute(keys[i], attrs[keys[i]]);
    }
    return e;
  }
  function mkBtn(cls, lbl) { return mk('button', cls, { type: 'button', 'aria-label': lbl }); }
  function onOnce(el, type, fn) {
    if (SUPPORTS_ONCE) { el.addEventListener(type, fn, { once: true }); }
    else {
      el.addEventListener(type, function w(e) {
        el.removeEventListener(type, w);
        fn(e);
      });
    }
  }
  function onPassive(el, type, fn) {
    try { el.addEventListener(type, fn, { passive: true }); }
    catch (e) { el.addEventListener(type, fn); }
  }
  function debounce(fn, ms) {
    var t;
    return function () { clearTimeout(t); t = setTimeout(fn, ms); };
  }

  /* ================================================================
     AudioPlayer constructor
     ================================================================ */
  function AudioPlayer(col) {
    this.col     = col;
    this.episode = col.closest ? col.closest('.episode') : null;
    /* Fall back for IE which lacks closest */
    if (!this.episode) {
      var p = col.parentNode;
      while (p && p.nodeType === 1) {
        if (p.classList.contains('episode')) { this.episode = p; break; }
        p = p.parentNode;
      }
    }

    this.slot    = this.episode ? this.episode.querySelector('.ep-desktop-slot')   : null;
    this.trBtn   = this.episode ? this.episode.querySelector('.ep-transcript-btn')  : null;
    this.trPanel = this.episode ? this.episode.querySelector('.ep-transcript-panel'): null;

    this.src    = col.dataset.src   || '';
    this.imgUrl = col.dataset.img   || '';
    this.title  = col.dataset.title || 'Audio';

    /* Audio engine */
    this.audio         = null;
    this.audioCtx      = null;
    this.analyser      = null;
    this.freqData      = null;
    this.probe         = null;
    this.analyserReady = false;
    this.ctxUnlocked   = false;
    this.rafId         = null;

    /* Spectrum DOM */
    this.dotsEl = null;
    this.barsEl = null;
    this.barEls = [];

    /* Mobile */
    this.mobBtn  = null;   /* big ▶ button */
    this.ctrlsEl = null;   /* .ep-controls */

    /* Control refs (rebuilt on resize) */
    this.btnPlay   = null;
    this.btnRew    = null;
    this.btnFwd    = null;
    this.btnMute   = null;
    this.btnSpeed  = null;
    this.speedMenu = null;
    this.progFill  = null;
    this.progThumb = null;
    this.progInput = null;
    this.progTip   = null;
    this.volFill   = null;
    this.volThumb  = null;
    this.volInput  = null;
    this.volPct    = null;
    this.volTip    = null;
    this.timeCur   = null;
    this.timeDur   = null;
    this.srEl      = null;

    /* State */
    this.speedOpen       = false;
    this.showRemaining   = false;
    this.everPlayed      = false;   /* track first play for dots behaviour */
    this._bp             = getBP();

    this._onDocClick = this._handleDocClick.bind(this);
    this._onResize   = debounce(this._handleResize.bind(this), 180);

    this._buildImage();
    this._buildSpectrum();

    if (this.src) {
      this._initAudio();
      this._buildLayout(this._bp);
      this._bindTranscript();
      window.addEventListener('resize', this._onResize);
      document.addEventListener('click', this._onDocClick);
    }
  }

  /* ================================================================
     PROTOTYPE
     ================================================================ */
  AudioPlayer.prototype = {

    /* ── Layout orchestration ── */
    _buildLayout: function (bp) {
      if (bp === 'desktop') {
        this._buildDesktopBar();
      } else {
        this._buildOverlayControls(bp);
        if (bp === 'mobile') {
          this._buildMobilePlayBtn();
          /* Mobile initial state: big play visible, controls hidden */
          if (this.mobBtn)  this.mobBtn.classList.add('ep-mobplay--on');
          /* ctrlsEl stays display:none until first play */
        }
        /* Tablet: CSS media query already forces display:flex on .ep-controls */
      }
    },

    _handleResize: function () {
      var newBp = getBP();
      if (newBp === this._bp) return;
      var prevBp = this._bp;
      this._bp = newBp;

      /* Remove old overlay UI */
      if (this.slot) this.slot.innerHTML = '';
      var oldCtrl = this.col.querySelector('.ep-controls');
      if (oldCtrl) oldCtrl.parentNode.removeChild(oldCtrl);
      var oldMob = this.col.querySelector('.ep-mobplay');
      if (oldMob) oldMob.parentNode.removeChild(oldMob);
      this.col.classList.remove('has-overlay-ctrls');

      /* Null refs */
      this.btnPlay = this.btnRew = this.btnFwd = this.btnMute = this.btnSpeed = null;
      this.speedMenu = this.progFill = this.progThumb = this.progInput = this.progTip = null;
      this.volFill = this.volThumb = this.volInput = this.volPct = this.volTip = null;
      this.timeCur = this.timeDur = this.srEl = this.ctrlsEl = this.mobBtn = null;

      this._buildLayout(newBp);

      /* Restore state */
      if (this.audio) {
        this._syncPlay();
        this._syncVol();
        if (this.audio.duration) this._onTimeUpdate();
      }
      void prevBp; /* suppress unused warning */
    },

    /* ── Build thumbnail + dark overlay ── */
    _buildImage: function () {
      if (this.imgUrl) {
        var img = mk('img', 'ep-thumb', {
          src: this.imgUrl, alt: this.title + ' episode thumbnail', loading: 'lazy'
        });
        this.col.appendChild(img);
      }
      this.col.appendChild(mk('div', 'ep-overlay', { 'aria-hidden': 'true' }));
    },

    /* ── Build spectrum (dots + bars) — built once, reused across layouts ── */
    _buildSpectrum: function () {
      var wrap = mk('div', 'ep-spectrum', { 'aria-hidden': 'true', role: 'presentation' });

      /* 12 green dots */
      var dotsWrap = mk('div', 'ep-dots');
      for (var d = 0; d < 12; d++) {
        dotsWrap.appendChild(mk('div', 'ep-dot'));
      }
      this.dotsEl = dotsWrap;
      wrap.appendChild(dotsWrap);

      /* 12 bars — JS drives transform:scaleY() on each */
      var barsWrap = mk('div', 'ep-bars');
      this.barEls = [];
      for (var b = 0; b < BAR_COUNT; b++) {
        var bar = mk('div', 'ep-bar');
        barsWrap.appendChild(bar);
        this.barEls.push(bar);
      }
      this.barsEl = barsWrap;
      wrap.appendChild(barsWrap);

      this.col.appendChild(wrap);
    },

    /* ── Mobile big play button ── */
    _buildMobilePlayBtn: function () {
      var self = this;
      var b = mkBtn('ep-mobplay', 'Play ' + this.title);
      b.innerHTML = ICO.play;
      b.addEventListener('click', function () {
        /* On first press: permanently hide this button */
        b.classList.remove('ep-mobplay--on');
        b.style.display = 'none';
        /* Show controls permanently */
        if (self.ctrlsEl) self.ctrlsEl.classList.add('ep-controls--on');
        self._togglePlay();
      });
      this.col.appendChild(b);
      this.mobBtn = b;
    },

    /* ── Overlay controls (tablet + mobile) ── */
    _buildOverlayControls: function (bp) {
      var self  = this;
      var panel = mk('div', 'ep-controls', {
        role: 'group', 'aria-label': 'Playback controls for ' + this.title
      });

      /* Progress row */
      var progRow = mk('div', 'ep-prog-row');
      this.timeCur = mkBtn('ep-time', 'Toggle time display');
      this.timeCur.textContent = '0:00';
      this.timeCur.addEventListener('click', function () { self._toggleTime(); });

      this.timeDur = mkBtn('ep-time ep-time--right', 'Toggle time display');
      this.timeDur.textContent = '0:00';
      this.timeDur.addEventListener('click', function () { self._toggleTime(); });

      var pw = this._makeProgTrack();
      progRow.appendChild(this.timeCur);
      progRow.appendChild(pw);
      progRow.appendChild(this.timeDur);

      /* Button row */
      var btnRow = mk('div', 'ep-btn-row');
      this.btnPlay = mkBtn('ep-btn ep-btn-play', 'Play');
      this.btnPlay.innerHTML = ICO.play;
      this.btnPlay.addEventListener('click', function () { self._togglePlay(); });

      this.btnRew = mkBtn('ep-btn ep-btn-skip', 'Back 10 seconds');
      this.btnRew.innerHTML = ICO.rewind;
      this.btnRew.addEventListener('click', function () { self._skip(-10); });

      this.btnFwd = mkBtn('ep-btn ep-btn-skip', 'Forward 10 seconds');
      this.btnFwd.innerHTML = ICO.forward;
      this.btnFwd.addEventListener('click', function () { self._skip(10); });

      var spacer = mk('div', 'ep-spacer');
      spacer.setAttribute('aria-hidden', 'true');

      var volG = this._makeVolGroup();
      var spdW = this._makeSpeedWrap();
      this.srEl = mk('div', 'sr-only', { 'aria-live': 'polite', 'aria-atomic': 'true' });

      btnRow.appendChild(this.btnPlay);
      btnRow.appendChild(this.btnRew);
      btnRow.appendChild(this.btnFwd);
      btnRow.appendChild(spacer);
      btnRow.appendChild(volG);
      btnRow.appendChild(spdW);
      btnRow.appendChild(this.srEl);

      panel.appendChild(progRow);
      panel.appendChild(btnRow);
      this.col.appendChild(panel);
      this.ctrlsEl = panel;

      /* Mark col so CSS shifts dots up above controls bar */
      this.col.classList.add('has-overlay-ctrls');

      this._bindProgInput();
      this._bindProgDrag(this.progInput, pw);
      void bp;
    },

    /* ── Desktop horizontal bar ── */
    _buildDesktopBar: function () {
      if (!this.slot) return;
      var self = this;
      var bar  = mk('div', 'ep-dbar', {
        role: 'group', 'aria-label': 'Playback controls for ' + this.title
      });

      this.btnPlay = mkBtn('ep-btn ep-btn-play', 'Play');
      this.btnPlay.innerHTML = ICO.play;
      this.btnPlay.addEventListener('click', function () { self._togglePlay(); });

      this.btnRew = mkBtn('ep-btn ep-btn-skip', 'Back 10 seconds');
      this.btnRew.innerHTML = ICO.rewind;
      this.btnRew.addEventListener('click', function () { self._skip(-10); });

      this.btnFwd = mkBtn('ep-btn ep-btn-skip', 'Forward 10 seconds');
      this.btnFwd.innerHTML = ICO.forward;
      this.btnFwd.addEventListener('click', function () { self._skip(10); });

      /* "1:56 / 19:23" — both halves are clickable buttons */
      this.timeCur = mk('button', 'ep-dtime', { type: 'button', 'aria-label': 'Toggle time display' });
      this.timeCur.textContent = '0:00';
      this.timeCur.addEventListener('click', function () { self._toggleTime(); });

      var sep = mk('span', 'ep-dtime-sep', { 'aria-hidden': 'true' });
      sep.textContent = ' / ';

      this.timeDur = mk('button', 'ep-dtime', { type: 'button', 'aria-label': 'Toggle time display' });
      this.timeDur.textContent = '0:00';
      this.timeDur.addEventListener('click', function () { self._toggleTime(); });

      var pw    = this._makeProgTrack();
      var volG  = this._makeVolGroup();
      var spdW  = this._makeSpeedWrap();

      /* Decorative spectrum icon */
      var specBtn = mkBtn('ep-btn ep-btn-spec', 'Spectrum visualiser');
      specBtn.innerHTML = ICO.specBars;

      this.srEl = mk('div', 'sr-only', { 'aria-live': 'polite', 'aria-atomic': 'true' });

      bar.appendChild(this.btnPlay);
      bar.appendChild(this.btnRew);
      bar.appendChild(this.btnFwd);
      bar.appendChild(this.timeCur);
      bar.appendChild(sep);
      bar.appendChild(this.timeDur);
      bar.appendChild(pw);
      bar.appendChild(volG);
      bar.appendChild(spdW);
      bar.appendChild(specBtn);
      bar.appendChild(this.srEl);

      this.slot.innerHTML = '';
      this.slot.appendChild(bar);

      this._bindProgInput();
      this._bindProgDrag(this.progInput, pw);
    },

    /* ── Progress track builder (shared) ── */
    _makeProgTrack: function () {
      var self  = this;
      var wrap  = mk('div', 'ep-prog-wrap');
      wrap.setAttribute('aria-label', 'Seek audio position');

      var track      = mk('div', 'ep-prog-track');
      this.progFill  = mk('div', 'ep-prog-fill');
      this.progThumb = mk('div', 'ep-prog-thumb');
      this.progTip   = mk('div', 'ep-prog-tip', { 'aria-hidden': 'true' });
      this.progTip.textContent = '0:00';

      this.progInput = mk('input', 'ep-prog-input', {
        type: 'range', min: '0', max: '100', value: '0', step: '0.1',
        'aria-label': 'Seek position',
        'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0',
      });

      track.appendChild(this.progFill);
      wrap.appendChild(track);
      wrap.appendChild(this.progThumb);
      wrap.appendChild(this.progTip);
      wrap.appendChild(this.progInput);

      /* Hover tooltip — show time at cursor */
      wrap.addEventListener('mousemove', function (e) {
        if (!self.audio || !self.audio.duration) return;
        var rect  = wrap.getBoundingClientRect();
        var ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
        if (self.progTip) {
          self.progTip.textContent = fmt(ratio * self.audio.duration);
          self.progTip.style.left  = (ratio * rect.width) + 'px';
        }
      });

      return wrap;
    },

    _bindProgInput: function () {
      var self = this;
      if (!this.progInput) return;
      this.progInput.addEventListener('input', function () {
        var pct = parseFloat(self.progInput.value);
        if (self.audio && self.audio.duration) {
          self.audio.currentTime = (pct / 100) * self.audio.duration;
        }
        self._setProgress(pct / 100);
      });
    },

    _bindProgDrag: function (input, wrap) {
      var add = function () { if (wrap) wrap.classList.add('is-dragging'); };
      var rem = function () { if (wrap) wrap.classList.remove('is-dragging'); };
      if (HAS_POINTER) {
        if (input) {
          input.addEventListener('pointerdown', add);
          input.addEventListener('pointerup',   rem);
          input.addEventListener('pointercancel', rem);
        }
      } else {
        if (input) {
          input.addEventListener('mousedown', add);
          input.addEventListener('mouseup',   rem);
          onPassive(input, 'touchstart', add);
          onPassive(input, 'touchend',   rem);
        }
      }
    },

    /* ── Volume group builder (shared) ── */
    _makeVolGroup: function () {
      var self  = this;
      var group = mk('div', 'ep-vol-group', { role: 'group', 'aria-label': 'Volume controls' });

      this.btnMute = mkBtn('ep-btn ep-btn-mute', 'Mute');
      this.btnMute.innerHTML = ICO.volHi;
      this.btnMute.setAttribute('aria-pressed', 'false');
      this.btnMute.addEventListener('click', function () { self._toggleMute(); });

      var panel    = mk('div', 'ep-vol-panel', { 'aria-hidden': 'true' });
      this.volPct  = mk('div', 'ep-vol-pct');
      this.volPct.textContent = '100%';

      var track    = mk('div', 'ep-vol-track');
      this.volFill  = mk('div', 'ep-vol-fill');
      this.volThumb = mk('div', 'ep-vol-thumb');
      this.volTip   = mk('div', 'ep-vol-tip', { 'aria-hidden': 'true' });
      this.volTip.textContent = '100%';

      this.volInput = mk('input', 'ep-vol-input', {
        type: 'range', min: '0', max: '1', step: '0.01', value: '1',
        'aria-label': 'Volume level',
        'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '100',
      });

      /* Tooltip follows cursor up/down the track */
      track.addEventListener('mousemove', function (e) {
        var rect  = track.getBoundingClientRect();
        var ratio = clamp(1 - (e.clientY - rect.top) / rect.height, 0, 1);
        if (self.volTip) {
          self.volTip.textContent = Math.round(ratio * 100) + '%';
          self.volTip.style.top   = ((1 - ratio) * rect.height) + 'px';
        }
      });

      this.volInput.addEventListener('input', function () {
        if (!self.audio) return;
        self.audio.muted  = false;
        self.audio.volume = parseFloat(self.volInput.value);
      });

      track.appendChild(this.volFill);
      track.appendChild(this.volThumb);
      track.appendChild(this.volTip);
      track.appendChild(this.volInput);

      panel.appendChild(this.volPct);
      panel.appendChild(track);
      group.appendChild(this.btnMute);
      group.appendChild(panel);
      return group;
    },

    /* ── Speed wrap builder (shared) ── */
    _makeSpeedWrap: function () {
      var self = this;
      var wrap = mk('div', 'ep-speed-wrap');

      this.btnSpeed = mkBtn('ep-btn ep-btn-speed', 'Playback speed: 1\u00D7');
      this.btnSpeed.textContent = '1\u00D7';
      this.btnSpeed.setAttribute('aria-haspopup', 'listbox');
      this.btnSpeed.setAttribute('aria-expanded',  'false');
      this.btnSpeed.addEventListener('click', function (e) {
        e.stopPropagation();
        self.speedOpen ? self._closeSpeed() : self._openSpeed();
      });

      this.speedMenu = mk('div', 'ep-speed-menu', {
        role: 'listbox', 'aria-label': 'Playback speed'
      });

      for (var i = 0; i < SPEEDS.length; i++) {
        var s   = SPEEDS[i];
        var opt = mk('button', 'ep-speed-opt' + (s === 1 ? ' is-active' : ''), {
          type: 'button', 'data-speed': String(s),
          role: 'option', 'aria-selected': s === 1 ? 'true' : 'false',
        });
        opt.textContent = s + '\u00D7';
        this.speedMenu.appendChild(opt);
      }

      this.speedMenu.addEventListener('click', function (e) {
        var t = e.target;
        while (t && t !== wrap && !t.dataset.speed) t = t.parentElement;
        if (t && t.dataset.speed) self._setSpeed(parseFloat(t.dataset.speed));
      });

      wrap.appendChild(this.btnSpeed);
      wrap.appendChild(this.speedMenu);
      return wrap;
    },

    /* ── Transcript toggle ── */
    _bindTranscript: function () {
      var btn = this.trBtn;
      var pnl = this.trPanel;
      if (!btn || !pnl) return;

      btn.addEventListener('click', function () {
        var open = pnl.classList.contains('is-open');
        if (open) {
          pnl.classList.remove('is-open');
          setTimeout(function () { pnl.setAttribute('hidden', ''); }, 300);
          btn.setAttribute('aria-expanded', 'false');
          btn.querySelector('span').textContent = 'View transcript';
        } else {
          pnl.removeAttribute('hidden');
          pnl.getBoundingClientRect(); /* force reflow so transition fires */
          pnl.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
          btn.querySelector('span').textContent = 'Hide transcript';
        }
      });
    },

    /* ================================================================
       AUDIO INIT
       ================================================================ */
    _initAudio: function () {
      var self  = this;
      var audio = document.createElement('audio');
      audio.preload = 'metadata';
      audio.setAttribute('aria-hidden', 'true');

      audio.addEventListener('loadedmetadata', function () { self._onLoaded(); });
      audio.addEventListener('error',          function () { self._onAudioErr(); });
      audio.addEventListener('timeupdate',     function () { self._onTimeUpdate(); });
      audio.addEventListener('ended',          function () { self._onEnded(); });
      audio.addEventListener('play',           function () { self._syncPlay(); });
      audio.addEventListener('pause',          function () { self._syncPlay(); });
      audio.addEventListener('volumechange',   function () { self._syncVol(); });
      audio.addEventListener('waiting',        function () { if (self.btnPlay) self.btnPlay.disabled = true; });
      audio.addEventListener('canplay',        function () { if (self.btnPlay) self.btnPlay.disabled = false; });

      audio.src  = this.src;
      this.audio = audio;
    },

    _initAnalyser: function () {
      if (!AudioCtxCls) return;
      var self  = this;
      var probe = document.createElement('audio');
      probe.crossOrigin = 'anonymous';
      probe.preload     = 'none';
      probe.setAttribute('aria-hidden', 'true');

      onOnce(probe, 'canplay', function () {
        if (self.analyserReady) return;
        self.analyserReady = true;
        self.audio.addEventListener('play', function () { self._unlockCtx(); });
        self.audio.addEventListener('pause', function () {
          if (probe && !probe.paused) probe.pause();
        });
        self.audio.addEventListener('seeked', function () {
          if (probe) probe.currentTime = self.audio.currentTime;
        });
        self.audio.addEventListener('ratechange', function () {
          if (probe) probe.playbackRate = clamp(self.audio.playbackRate, 0.25, 2.0);
        });
      });
      onOnce(probe, 'error', function () { self.analyserReady = false; });

      probe.src = this.src;
      probe.load();
      this.probe = probe;
    },

    _unlockCtx: function () {
      var self  = this;
      var probe = this.probe;
      if (!this.analyserReady || this.ctxUnlocked || !probe) return;
      try {
        var ctx     = new AudioCtxCls();
        var analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.8;
        var src = ctx.createMediaElementSource(probe);
        src.connect(analyser);
        analyser.connect(ctx.destination);

        this.audioCtx    = ctx;
        this.analyser    = analyser;
        this.freqData    = new Uint8Array(analyser.frequencyBinCount);
        this.ctxUnlocked = true;

        var go = function () {
          probe.currentTime  = self.audio.currentTime;
          probe.playbackRate = clamp(self.audio.playbackRate, 0.25, 2.0);
          probe.play().catch(function () {});
        };
        if (ctx.state === 'suspended') ctx.resume().then(go);
        else go();
      } catch (e) {
        this.audioCtx    = null;
        this.ctxUnlocked = true; /* don't retry */
      }
    },

    /* ================================================================
       AUDIO EVENT HANDLERS
       ================================================================ */
    _onLoaded: function () {
      if (this.timeDur) this.timeDur.textContent = fmt(this.audio.duration || 0);
      this._initAnalyser();
    },

    _onAudioErr: function () {
      var code = this.audio && this.audio.error ? this.audio.error.code : 0;
      var msgs = { 1: 'Playback aborted.', 2: 'Network error.', 3: 'Decode error.', 4: 'Audio not found.' };
      var msg  = msgs[code] || 'Audio failed to load.';
      if (this.slot && this._bp === 'desktop') {
        var box = mk('div', 'ep-error', { role: 'alert' });
        box.textContent = '\u26A0 ' + msg;
        this.slot.innerHTML = '';
        this.slot.appendChild(box);
      }
    },

    _onTimeUpdate: function () {
      if (!this.audio || !this.audio.duration) return;
      var cur = this.audio.currentTime;
      var dur = this.audio.duration;
      var rem = dur - cur;
      var pct = cur / dur;

      if (this.timeCur) {
        this.timeCur.textContent = this.showRemaining ? ('-' + fmt(rem)) : fmt(cur);
      }
      if (this.timeDur) {
        this.timeDur.textContent = this.showRemaining ? fmt(cur) : fmt(dur);
      }

      this._setProgress(pct);
      if (this.progInput) {
        this.progInput.value = String(pct * 100);
        this.progInput.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
      }
    },

    _onEnded: function () {
      this._stopSpectrum();

      /* Reset progress */
      this._setProgress(0);
      if (this.progInput) this.progInput.value = '0';
      if (this.timeCur)   this.timeCur.textContent = '0:00';
      if (this.timeDur)   this.timeDur.textContent = fmt(this.audio ? this.audio.duration : 0);

      /* Update play button */
      if (this.btnPlay) {
        this.btnPlay.innerHTML = ICO.play;
        this.btnPlay.setAttribute('aria-label', 'Play');
      }

      /* Show dots, hide bars (paused state after end) */
      this._showDots();
      this._hideBars();

      /* Mobile: controls stay, no play button returns */
      this._say('Playback ended');
    },

    /* ================================================================
       PLAYBACK CONTROL
       ================================================================ */
    _togglePlay: function () {
      var self = this;
      if (!this.audio) return;
      if (this.audio.paused) {
        this.audio.play().catch(function () { self._say('Playback failed.'); });
      } else {
        this.audio.pause();
      }
    },

    /*
      _syncPlay — called on every play/pause audio event.

      Exact state machine:
        Playing:
          - Update btn icon to pause
          - Desktop: nothing to do for controls visibility
          - Mobile:  controls already permanently visible after first press
          - Hide dots → show bars → start spectrum animation
        Paused:
          - Update btn icon to play
          - Desktop: nothing to do for controls visibility
          - Mobile:  controls stay visible (permanent)
          - Stop spectrum animation → hide bars → show dots
    */
    _syncPlay: function () {
      var playing = !!(this.audio && !this.audio.paused);

      /* Mark that the player has been interacted with at least once */
      if (playing) this.everPlayed = true;

      /* Update play/pause button */
      if (this.btnPlay) {
        this.btnPlay.innerHTML = playing ? ICO.pause : ICO.play;
        this.btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      }

      /*
        Mobile controls: permanently shown after first play.
        _buildMobilePlayBtn click handler already adds .ep-controls--on.
        But if play is triggered via keyboard shortcut before that click,
        we also add it here.
      */
      if (this._bp === 'mobile' && playing && this.ctrlsEl) {
        /* Hide the big play button if somehow still visible */
        if (this.mobBtn) {
          this.mobBtn.classList.remove('ep-mobplay--on');
          this.mobBtn.style.display = 'none';
        }
        this.ctrlsEl.classList.add('ep-controls--on');
      }

      /* Spectrum */
      if (playing) {
        this._hideDots();
        this._showBars();
        this._startSpectrum();
      } else {
        this._stopSpectrum();
        this._hideBars();
        /* Only show dots if audio has been played at least once */
        if (this.everPlayed) {
          this._showDots();
        }
      }

      this._say(playing ? 'Playing' : 'Paused');
    },

    _skip: function (sec) {
      if (!this.audio) return;
      this.audio.currentTime = clamp(
        this.audio.currentTime + sec, 0, this.audio.duration || 0
      );
      this._say((sec > 0 ? 'Forward' : 'Back') + ' ' + Math.abs(sec) + ' seconds');
    },

    _toggleTime: function () {
      this.showRemaining = !this.showRemaining;
      this._onTimeUpdate();
      this._say(this.showRemaining ? 'Showing remaining time' : 'Showing elapsed time');
    },

    /* ================================================================
       VOLUME
       ================================================================ */
    _toggleMute: function () {
      if (this.audio) this.audio.muted = !this.audio.muted;
    },

    _syncVol: function () {
      if (!this.btnMute || !this.audio) return;
      var muted = this.audio.muted || this.audio.volume === 0;
      var vol   = this.audio.volume;
      this.btnMute.innerHTML = muted ? ICO.volMute : (vol < 0.5 ? ICO.volLo : ICO.volHi);
      this.btnMute.setAttribute('aria-label',   muted ? 'Unmute' : 'Mute');
      this.btnMute.setAttribute('aria-pressed',  muted ? 'true' : 'false');

      var pct = muted ? 0 : vol * 100;
      if (this.volFill)  this.volFill.style.height  = pct + '%';
      if (this.volThumb) this.volThumb.style.bottom  = pct + '%';
      if (this.volPct)   this.volPct.textContent     = Math.round(pct) + '%';
      if (this.volInput) {
        this.volInput.value = muted ? '0' : String(vol);
        this.volInput.setAttribute('aria-valuenow', String(Math.round(pct)));
      }
    },

    /* ================================================================
       SPEED
       ================================================================ */
    _openSpeed: function () {
      if (this.speedMenu) this.speedMenu.classList.add('is-open');
      if (this.btnSpeed)  this.btnSpeed.setAttribute('aria-expanded', 'true');
      this.speedOpen = true;
    },
    _closeSpeed: function () {
      if (this.speedMenu) this.speedMenu.classList.remove('is-open');
      if (this.btnSpeed)  this.btnSpeed.setAttribute('aria-expanded', 'false');
      this.speedOpen = false;
    },
    _setSpeed: function (s) {
      var safe = clamp(s, 0.25, 2.0);
      if (this.audio) this.audio.playbackRate = safe;
      if (this.btnSpeed) {
        this.btnSpeed.textContent = safe + '\u00D7';
        this.btnSpeed.setAttribute('aria-label', 'Playback speed: ' + safe + '\u00D7');
      }
      if (this.speedMenu) {
        var opts = this.speedMenu.querySelectorAll('.ep-speed-opt');
        for (var i = 0; i < opts.length; i++) {
          var active = parseFloat(opts[i].dataset.speed) === safe;
          if (active) opts[i].classList.add('is-active');
          else        opts[i].classList.remove('is-active');
          opts[i].setAttribute('aria-selected', active ? 'true' : 'false');
        }
      }
      this._closeSpeed();
      this._say('Speed ' + safe + '\u00D7');
    },

    _handleDocClick: function (e) {
      if (this.speedMenu &&
          !this.speedMenu.contains(e.target) &&
          this.btnSpeed && !this.btnSpeed.contains(e.target)) {
        this._closeSpeed();
      }
    },

    /* ================================================================
       PROGRESS UI
       ================================================================ */
    _setProgress: function (fraction) {
      var pct = clamp(fraction * 100, 0, 100);
      if (this.progFill)  this.progFill.style.width = pct + '%';
      if (this.progThumb) this.progThumb.style.left  = pct + '%';
    },

    /* ================================================================
       SPECTRUM HELPERS — dots + bars state
       ================================================================ */
    _showDots: function () {
      if (!this.dotsEl) return;
      this.dotsEl.classList.remove('ep-dots--off');
      this.dotsEl.classList.add('ep-dots--on');
    },
    _hideDots: function () {
      if (!this.dotsEl) return;
      this.dotsEl.classList.remove('ep-dots--on');
      this.dotsEl.classList.add('ep-dots--off');
    },
    _showBars: function () {
      if (!this.barsEl) return;
      this.barsEl.classList.remove('ep-bars--off');
      this.barsEl.classList.add('ep-bars--on');
    },
    _hideBars: function () {
      if (!this.barsEl) return;
      this.barsEl.classList.remove('ep-bars--on');
      this.barsEl.classList.add('ep-bars--off');
    },

    /* ================================================================
       SPECTRUM ANIMATION  — scaleY from center
       JS sets style.transform = "scaleY(n)" on each bar.
       transform-origin:50% 50% in CSS ensures growth is
       symmetric: equal amounts upward AND downward.
       ================================================================ */
    _startSpectrum: function () {
      if (this.rafId) return; /* already running */
      if (this.barsEl) this.barsEl.classList.add('ep-bars--js');
      if (this.analyser && this.ctxUnlocked) {
        this._drawReal();
      } else {
        this._drawFake();
      }
    },

    _stopSpectrum: function () {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.barsEl) this.barsEl.classList.remove('ep-bars--js');
      /* Reset bars to collapsed position at center */
      for (var i = 0; i < this.barEls.length; i++) {
        this.barEls[i].style.transform = 'scaleY(0.06)';
      }
    },

    /* Real Web Audio API frequency data → scaleY */
    _drawReal: function () {
      var self = this;
      if (!this.analyser || !this.audio || this.audio.paused) {
        this.rafId = null;
        return;
      }
      this.analyser.getByteFrequencyData(this.freqData);
      var total = this.freqData.length;
      var step  = Math.max(1, Math.floor(total / BAR_COUNT));

      for (var i = 0; i < BAR_COUNT; i++) {
        var sum = 0;
        for (var j = 0; j < step; j++) {
          sum += this.freqData[(i * step) + j] || 0;
        }
        /* Map 0-255 → scaleY 0.06 to 0.95 */
        var scale = Math.max(0.06, (sum / step / 255) * 0.95);
        this.barEls[i].style.transform = 'scaleY(' + scale + ')';
      }
      this.rafId = requestAnimationFrame(function () { self._drawReal(); });
    },

    /* Fake sine-wave animation — used when Web Audio unavailable */
    _drawFake: function () {
      var self = this;
      if (!this.audio || this.audio.paused) {
        this.rafId = null;
        return;
      }
      var t = Date.now() / 1000;
      for (var i = 0; i < BAR_COUNT; i++) {
        /* Two overlapping sine waves give organic movement */
        var a = (Math.sin(t * 3.1 + i * 0.55) + 1) / 2;  /* 0-1 */
        var b = (Math.sin(t * 1.7 + i * 0.38) + 1) / 2;  /* 0-1 */
        var scale = 0.06 + (a * 0.5 + b * 0.4) * 0.85;    /* 0.06 to ~0.89 */
        this.barEls[i].style.transform = 'scaleY(' + scale + ')';
      }
      this.rafId = requestAnimationFrame(function () { self._drawFake(); });
    },

    /* ================================================================
       SCREEN READER ANNOUNCER
       ================================================================ */
    _say: function (msg) {
      var sr = this.srEl;
      if (!sr) return;
      sr.textContent = '';
      requestAnimationFrame(function () { sr.textContent = msg; });
    },

    /* ================================================================
       DESTROY
       ================================================================ */
    destroy: function () {
      document.removeEventListener('click', this._onDocClick);
      window.removeEventListener('resize',  this._onResize);
      this._stopSpectrum();
      if (this.audio)    { this.audio.pause(); this.audio.src = ''; }
      if (this.probe)    { this.probe.pause(); this.probe.src = ''; }
      if (this.audioCtx) { this.audioCtx.close(); }
    },
  };

  /* ================================================================
     KEYBOARD SHORTCUTS (Space=play/pause, Left/Right=skip, M=mute)
     ================================================================ */
  document.addEventListener('keydown', function (e) {
    /* Only act if focus is inside an episode card */
    var col = e.target;
    while (col && col.nodeType === 1) {
      if (col._ap) { break; }
      col = col.parentNode;
    }
    if (!col || !col._ap) return;
    var ap = col._ap;

    switch (e.key) {
      case ' ':
      case 'Spacebar':
        e.preventDefault();
        ap._togglePlay();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        ap._skip(-10);
        break;
      case 'ArrowRight':
        e.preventDefault();
        ap._skip(10);
        break;
      case 'm':
      case 'M':
        ap._toggleMute();
        break;
      default:
        break;
    }
  });

  /* ================================================================
     AUTO-INIT
     ================================================================ */
  function initAll() {
    var els = document.querySelectorAll('.ep-image-col[data-src]:not([data-ap-init])');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      el.setAttribute('data-ap-init', '1');
      var ap = new AudioPlayer(el);
      /* Walk up to mark the episode for keyboard shortcut detection */
      var ep = ap.episode;
      if (ep) ep._ap = ap;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }

  window.AudioPlayer      = AudioPlayer;
  window.initAudioPlayers = initAll;

}());
