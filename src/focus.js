// Glide: a focus ring that glides from one control to the next when you tab around.
(() => {
  if (globalThis.__glideFocus) return;
  globalThis.__glideFocus = true;

  const G = globalThis.Glide;
  const host = location.hostname;
  let S = G.DEFAULTS;
  let root = null, ring = null, lyr = null, layerSig = 0, target = null, hideT = 0;

  const on = () => !G.paused(S, host) && S.focus.glide;

  function ensure() {
    if (root && root.isConnected) return;
    root = document.createElement('glide-focus');
    root.style.cssText = G.ROOT_CSS;
    const sh = root.attachShadow({ mode: 'closed' });
    sh.innerHTML = `
      <style>
        .ring { position: fixed; left: 0; top: 0; width: 10px; height: 10px; box-sizing: border-box; opacity: 0;
                border: 2px solid var(--a); border-radius: 8px;
                box-shadow: 0 0 0 4px color-mix(in srgb, var(--a) 22%, transparent), 0 0 18px color-mix(in srgb, var(--b) 35%, transparent);
                transition: transform .26s cubic-bezier(.2,.8,.2,1), width .26s cubic-bezier(.2,.8,.2,1),
                            height .26s cubic-bezier(.2,.8,.2,1), border-radius .26s, opacity .18s; }
        .ring.snap { transition: opacity .18s; }
        .ring.on { opacity: 1; }
      </style><div class="ring"></div>`;
    ring = sh.querySelector('.ring');
    (document.documentElement || document).appendChild(root);
    lyr = G.layer(root);
    layerSig = G.topLayerSig();
  }

  function place(snap) {
    if (!target || !ring) return;
    const r = target.getBoundingClientRect();
    if (!r.width || !r.height) { ring.classList.remove('on'); return; }
    const pad = 5;
    const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 4;
    const t = G.colors(S);
    ring.style.setProperty('--a', t.a);
    ring.style.setProperty('--b', t.b);
    ring.classList.toggle('snap', !!snap);
    ring.style.width = (r.width + pad * 2) + 'px';
    ring.style.height = (r.height + pad * 2) + 'px';
    ring.style.borderRadius = (radius + pad) + 'px';
    ring.style.transform = `translate(${r.left - pad}px, ${r.top - pad}px)`;
    ring.classList.add('on');
  }

  function onFocus(e) {
    if (!on()) return;
    const t = e.target;
    if (!(t instanceof Element) || t === document.body || t === document.documentElement) return;
    let visible = false;
    try { visible = t.matches(':focus-visible'); } catch (err) { visible = true; }
    clearTimeout(hideT);
    if (!visible) { if (ring) ring.classList.remove('on'); return; }
    ensure();
    if (lyr.ok) { const sig = G.topLayerSig(); if (sig !== layerSig) { layerSig = sig; lyr.promote(); } }
    const first = !ring.classList.contains('on');
    target = t;
    place(first);
  }

  function onBlur() {
    clearTimeout(hideT);
    hideT = setTimeout(() => { if (ring) ring.classList.remove('on'); target = null; }, 90);
  }

  function boot() {
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('focusout', onBlur, true);
    addEventListener('scroll', () => place(true), true);
    addEventListener('resize', () => place(true));
  }

  G.load().then((s) => { S = s; boot(); });
  G.watch((s) => {
    S = s;
    if (!on() && root) { root.remove(); root = ring = lyr = null; }
  });
})();
