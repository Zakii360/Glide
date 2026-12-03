// Shared settings and helpers for the content scripts and the popup.
(() => {
  if (globalThis.Glide) return;
  const api = globalThis.browser || globalThis.chrome;

  const THEMES = {
    aurora: { name: 'Aurora', a: '#3b82f6', b: '#06b6d4' },   // the 360 pair
    sunset: { name: 'Sunset', a: '#f97316', b: '#ec4899' },
    neon:   { name: 'Neon',   a: '#10e07a', b: '#00d4ff' },
    violet: { name: 'Violet', a: '#8b5cf6', b: '#ec4899' },
    mono:   { name: 'Mono',   a: '#1f2937', b: '#94a3b8' }
  };

  const DEFAULTS = {
    enabled: true,
    theme: 'aurora',
    caret: {
      on: true,
      style: 'bar',          // bar | block | underline
      width: 2,              // px, for the bar
      color: 'auto',         // auto = the text colour, theme = the theme colour, or a #hex
      glide: 70,             // ms the caret takes to catch up (0 = snap)
      stretch: true,         // the caret stretches while it travels
      blink: 'smooth',       // smooth | classic | breathe | solid
      pauseWhileTyping: true,
      glow: false,           // a soft glow in the caret colour
      sparks: false          // tiny sparks when you type
    },
    pointer: {
      on: false,             // draw our own pointer instead of the system one
      skin: 'arrow',         // arrow | classic | dot | ring | orb | cross
      size: 1,               // times normal
      smooth: 0,             // ms the pointer takes to catch up (0 = exact)
      color: 'theme',        // theme | a #hex
      morph: true,           // changes shape over links, text and while pressed
      override: false        // draw ours even on sites that hide the pointer and draw their own
    },
    shake: {
      on: true,              // shake the mouse and the pointer grows
      size: 4,               // biggest size, times normal
      sensitivity: 'medium'  // low | medium | high
    },
    trail: { mode: 'off', length: 450 },   // off | comet | dots | sparkle, length in ms
    click: { ripple: false },
    halo: { on: false, size: 64 },
    focus: { glide: false },
    respectReducedMotion: true,
    pausedSites: []
  };

  const merge = (base, over) => {
    const out = Array.isArray(base) ? base.slice() : { ...base };
    for (const k of Object.keys(base)) {
      const b = base[k], o = over && over[k];
      if (o === undefined || o === null) continue;
      out[k] = (b && typeof b === 'object' && !Array.isArray(b)) ? merge(b, o) : o;
    }
    return out;
  };

  const load = async () => {
    try {
      const got = await api.storage.local.get('glide');
      return merge(DEFAULTS, got && got.glide);
    } catch (e) { return merge(DEFAULTS, null); }
  };
  const save = (s) => api.storage.local.set({ glide: s });
  const watch = (cb) => {
    try {
      api.storage.onChanged.addListener((ch, area) => {
        if (area === 'local' && ch.glide) cb(merge(DEFAULTS, ch.glide.newValue));
      });
    } catch (e) { /* page was unloaded */ }
  };
  const paused = (s, host) => !s.enabled || s.pausedSites.includes(host);
  const colors = (s) => THEMES[s.theme] || THEMES.aurora;

  // Our overlays sit in the browser's top layer, so a modal <dialog> or a full screen video
  // can't cover them. If that isn't supported the callers step aside near those elements.
  const hasTopLayer = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';
  const layer = (host) => {
    if (!hasTopLayer) return { ok: false, promote() {} };
    host.setAttribute('popover', 'manual');
    const show = () => { try { host.showPopover(); } catch (e) { /* not connected yet */ } };
    show();
    return {
      ok: true,
      promote() { try { host.hidePopover(); } catch (e) { /* not open */ } show(); }
    };
  };
  const topLayerSig = () => {
    try { return document.querySelectorAll(':modal, :popover-open, :fullscreen').length; } catch (e) { return 0; }
  };
  const inModal = (el) => { try { return !!(el && el.closest && el.closest(':modal')); } catch (e) { return false; } };

  // CSS for a root element that fills the page and can sit in the top layer.
  const ROOT_CSS = 'all:initial;position:fixed;inset:0;display:block;width:100vw;height:100vh;margin:0;padding:0;' +
    'border:0;background:none;overflow:visible;pointer-events:none;z-index:2147483647;contain:strict;';

  globalThis.Glide = { DEFAULTS, THEMES, load, save, watch, paused, merge, colors, layer, topLayerSig, inModal, hasTopLayer, ROOT_CSS, api };
})();
