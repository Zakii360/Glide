// Glide: the pointer.
// One engine for everything the mouse does: a custom pointer skin, smoothing, shake to grow,
// a trail, click ripples and a halo. The page's real pointer is only hidden while ours is drawn.
(() => {
  if (globalThis.__glidePointer) return;
  globalThis.__glidePointer = true;

  const G = globalThis.Glide;
  const host = location.hostname;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => S.respectReducedMotion && reducedQuery.matches;

  let S = G.DEFAULTS;
  let root = null, shadow = null, canvas = null, ctx2 = null, cur = null, haloEl = null, lyr = null, layerSig = 0;
  let hideStyle = null;
  let inside = false;                       // the pointer is inside this frame
  const real = { x: -100, y: -100 };        // where the mouse really is
  const pos = { x: -100, y: -100 };         // where our drawn pointer is
  let ctxKind = 'arrow';                    // what is under the pointer
  let lastTarget = null;
  let pressed = false;
  let raf = 0, last = 0, awakeUntil = 0;
  let drawn = false;                        // our pointer is on screen and the real one is hidden
  let skinKey = '';

  // ----- shake
  const SENS = { low: { need: 4, amp: 46, win: 450 }, medium: { need: 3, amp: 34, win: 520 }, high: { need: 2, amp: 24, win: 650 } };
  const axis = { x: { dir: 0, ext: 0, ev: [] }, y: { dir: 0, ext: 0, ev: [] } };
  let lastMoveT = 0;
  let intensity = 0;                        // 0 to 1, grows while shaking and fades after
  let shakeScale = 1, shakeVel = 0;

  // ----- trail
  const pts = [];                           // {x, y, t}
  const sparks = [];                        // {x, y, vx, vy, t, life, c}

  // Pointer shapes. Each has a hotspot (hx, hy) in a 24 unit box.
  const SKINS = {
    arrow:   { hx: 3,  hy: 2,  svg: (t) => `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.a}"/><stop offset="1" stop-color="${t.b}"/></linearGradient></defs><path d="M3 2v17.2l4.5-4 2.9 6.6 3-1.3-2.9-6.5H16.5z" fill="url(#g)" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>` },
    classic: { hx: 3,  hy: 2,  svg: () => `<path d="M3 2v17.2l4.5-4 2.9 6.6 3-1.3-2.9-6.5H16.5z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>` },
    dot:     { hx: 12, hy: 12, round: true, svg: (t) => `<circle cx="12" cy="12" r="5.5" fill="${t.a}" stroke="#fff" stroke-width="2"/>` },
    ring:    { hx: 12, hy: 12, round: true, svg: (t) => `<circle cx="12" cy="12" r="9" fill="none" stroke="${t.a}" stroke-width="2.4"/><circle cx="12" cy="12" r="2.4" fill="${t.b}"/>` },
    orb:     { hx: 12, hy: 12, round: true, glow: true, svg: (t) => `<defs><radialGradient id="o" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="${t.b}"/><stop offset="1" stop-color="${t.a}"/></radialGradient></defs><circle cx="12" cy="12" r="8" fill="url(#o)"/>` },
    cross:   { hx: 12, hy: 12, svg: (t) => `<path d="M12 2v7M12 15v7M2 12h7M15 12h7" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M12 2v7M12 15v7M2 12h7M15 12h7" stroke="${t.a}" stroke-width="2" stroke-linecap="round"/>` }
  };
  G.SKINS = SKINS;
  const IBEAM = { hx: 12, hy: 12, svg: () => `<path d="M9 3.5h6M9 20.5h6M12 3.5v17" stroke="#fff" stroke-width="4.4" stroke-linecap="round"/><path d="M9 3.5h6M9 20.5h6M12 3.5v17" stroke="#111" stroke-width="2" stroke-linecap="round"/>` };
  const HAND = { hx: 10, hy: 3, svg: (t) => `<path d="M8.6 4.4a1.5 1.5 0 0 1 3 0V11l.7-.2a1.5 1.5 0 0 1 1.9.9 1.5 1.5 0 0 1 2.1.8 1.5 1.5 0 0 1 2.2 1.2v3.7c0 3-2.1 5.1-5.1 5.1h-2c-1.8 0-3-.8-3.9-2.2l-3.3-5.2a1.5 1.5 0 0 1 2.4-1.8l1.6 1.9z" fill="${t.a}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>` };

  // ---------------------------------------------------------------- overlay
  function ensureOverlay() {
    if (root && root.isConnected) return;
    root = document.createElement('glide-pointer');
    root.style.cssText = G.ROOT_CSS;
    shadow = root.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `
      <style>
        canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; }
        .halo { position: fixed; left: 0; top: 0; border-radius: 50%; opacity: 0; transition: opacity .25s; will-change: transform; }
        .halo.on { opacity: 1; }
        .cur { position: fixed; left: 0; top: 0; width: 0; height: 0; display: none; will-change: transform; }
        .cur.on { display: block; }
        .cur svg { position: absolute; width: 24px; height: 24px; overflow: visible;
                   filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.35));
                   transition: transform .2s cubic-bezier(.34,1.56,.64,1), opacity .2s; }
        .cur.glow svg { filter: drop-shadow(0 0 5px var(--g1)) drop-shadow(0 0 12px var(--g2)); }
        .cur[data-down="1"] svg { transform: scale(.8); }
        .cur[data-ctx="hand"].round svg { transform: scale(1.55); opacity: .82; }
        .cur[data-ctx="text"].round svg { transform: scale(.34, 1.45); }
        .cur[data-ctx="hand"][data-down="1"].round svg { transform: scale(1.25); }
        .rip { position: fixed; left: 0; top: 0; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%;
               border: 2px solid var(--r); pointer-events: none; }
      </style>
      <canvas></canvas>
      <div class="halo"></div>
      <div class="cur"></div>`;
    canvas = shadow.querySelector('canvas');
    ctx2 = canvas.getContext('2d');
    haloEl = shadow.querySelector('.halo');
    cur = shadow.querySelector('.cur');
    sizeCanvas();
    (document.documentElement || document).appendChild(root);
    lyr = G.layer(root);
    layerSig = G.topLayerSig();
    skinKey = '';
  }

  function sizeCanvas() {
    if (!canvas) return;
    const d = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(innerWidth * d);
    canvas.height = Math.ceil(innerHeight * d);
    ctx2.setTransform(d, 0, 0, d, 0, 0);
  }

  function removeOverlay() {
    showNative();
    if (root) { root.remove(); root = null; canvas = ctx2 = cur = haloEl = lyr = null; }
    drawn = false;
  }

  function hideNative() {
    if (hideStyle && hideStyle.isConnected) return;
    hideStyle = document.createElement('style');
    hideStyle.textContent = 'html, html * { cursor: none !important; }';
    (document.head || document.documentElement).appendChild(hideStyle);
  }
  function showNative() {
    if (hideStyle) { hideStyle.remove(); hideStyle = null; }
  }

  // ---------------------------------------------------------------- the pointer shape
  function wantsCursor() {
    return S.enabled !== false && !G.paused(S, host) && (S.pointer.on || intensity > 0.01);
  }

  function themeColors() {
    const t = G.colors(S);
    const c = S.pointer.color;
    return (c && c !== 'theme') ? { a: c, b: c } : t;
  }

  function kindOf(t) {
    let k = 'arrow';
    const sheet = hideStyle && hideStyle.sheet;
    try {
      if (sheet) sheet.disabled = true;           // read the page's own cursor, not the one we forced
      const c = getComputedStyle(t).cursor || 'auto';
      if (/pointer|grab/.test(c)) k = 'hand';
      else if (/text/.test(c)) k = 'text';
      else if (/crosshair/.test(c)) k = 'cross';
      else if (/^none/.test(c)) k = 'none';     // the site hides the pointer and draws its own
    } catch (e) { /* element is gone */ }
    if (sheet) sheet.disabled = false;
    return k;
  }

  function buildSkin() {
    if (!cur) return;
    const name = SKINS[S.pointer.skin] ? S.pointer.skin : 'arrow';
    const t = themeColors();
    const key = [name, ctxKind, S.pointer.morph, t.a, t.b].join('|');
    if (key === skinKey) return;
    skinKey = key;
    let def = SKINS[name];
    let ctx = S.pointer.morph && ctxKind !== 'none' ? ctxKind : 'arrow';
    if (!def.round && ctx === 'text') def = IBEAM;
    else if (!def.round && ctx === 'hand') def = HAND;
    cur.className = 'cur on' + (def.round || SKINS[name].round ? ' round' : '') + (SKINS[name].glow ? ' glow' : '');
    cur.dataset.ctx = ctx;
    cur.style.setProperty('--g1', t.a);
    cur.style.setProperty('--g2', t.b);
    const svg = `<svg viewBox="0 0 24 24" style="left:${-def.hx}px;top:${-def.hy}px;transform-origin:${def.hx}px ${def.hy}px">${def.svg(t)}</svg>`;
    cur.innerHTML = svg;
    cur.dataset.down = pressed ? '1' : '0';
  }

  // ---------------------------------------------------------------- shake detection
  function feedAxis(a, p, now, amp, win) {
    let reversed = false;
    if (a.dir === 0) {
      if (p - a.ext > amp) { a.dir = 1; a.ext = p; }
      else if (a.ext - p > amp) { a.dir = -1; a.ext = p; }
      else if (Math.abs(p - a.ext) < 1) a.ext = p;
    } else if (a.dir > 0) {
      if (p > a.ext) a.ext = p;
      else if (a.ext - p > amp) { a.dir = -1; a.ext = p; reversed = true; }
    } else {
      if (p < a.ext) a.ext = p;
      else if (p - a.ext > amp) { a.dir = 1; a.ext = p; reversed = true; }
    }
    if (reversed) a.ev.push(now);
    while (a.ev.length && now - a.ev[0] > win) a.ev.shift();
    return reversed;
  }

  function detect(x, y, now) {
    if (!S.shake.on) return;
    if (now - lastMoveT > 220) {
      axis.x.dir = axis.y.dir = 0; axis.x.ext = x; axis.y.ext = y; axis.x.ev = []; axis.y.ev = [];
    }
    lastMoveT = now;
    const s = SENS[S.shake.sensitivity] || SENS.medium;
    const rx = feedAxis(axis.x, x, now, s.amp, s.win);
    const ry = feedAxis(axis.y, y, now, s.amp, s.win);
    if ((rx && axis.x.ev.length >= s.need) || (ry && axis.y.ev.length >= s.need) || ((rx || ry) && intensity > 0.02)) {
      intensity = Math.min(1, Math.max(intensity, 0.3) + 0.24);
    }
  }

  // ---------------------------------------------------------------- the frame loop
  const hex = (h, a) => {
    const n = parseInt(h.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  };

  function frame(now) {
    raf = 0;
    if (!root) return;
    const dt = Math.min(40, now - (last || now));
    last = now;
    const siteOwn = ctxKind === 'none' && !S.pointer.override;   // step aside where the site draws its own pointer
    const wantCur = wantsCursor() && inside && !siteOwn;

    // follow the real pointer
    const tau = (S.pointer.on && !reduced()) ? S.pointer.smooth : 0;
    if (tau > 0) {
      const k = 1 - Math.exp(-dt / tau);
      pos.x += (real.x - pos.x) * k;
      pos.y += (real.y - pos.y) * k;
    } else { pos.x = real.x; pos.y = real.y; }

    // shake: intensity fades, size follows with a bit of spring
    if (intensity > 0) intensity = Math.max(0, intensity - dt * 0.0011);
    const eased = 1 - Math.pow(1 - intensity, 2);
    const target = 1 + (S.shake.size - 1) * eased;
    if (reduced()) { shakeScale = target; shakeVel = 0; }
    else {
      const k = 300, c = 19, h = dt / 1000;
      shakeVel += (k * (target - shakeScale) - c * shakeVel) * h;
      shakeScale += shakeVel * h;
    }
    const growing = Math.abs(shakeScale - 1) > 0.015 || intensity > 0;

    // pointer
    if (wantCur) {
      if (!drawn) { drawn = true; hideNative(); buildSkin(); }
      const sc = S.pointer.size * (growing ? shakeScale : 1);
      cur.style.transform = `translate(${pos.x}px, ${pos.y}px) scale(${sc})`;
    } else if (drawn) {
      drawn = false; showNative();
      if (cur) cur.classList.remove('on');
      skinKey = '';
    }

    // halo
    if (haloEl) {
      const on = S.halo.on && inside && !G.paused(S, host);
      haloEl.classList.toggle('on', on);
      if (on) {
        const r = S.halo.size / 2, t = G.colors(S);
        haloEl.style.width = haloEl.style.height = S.halo.size + 'px';
        haloEl.style.background = `radial-gradient(circle, ${hex(t.a, 0.3)} 0%, ${hex(t.b, 0.12)} 55%, transparent 72%)`;
        haloEl.style.transform = `translate(${pos.x - r}px, ${pos.y - r}px)`;
      }
    }

    drawTrail(now);

    const trailing = pts.length > 0 || sparks.length > 0;
    if (now < awakeUntil || growing || trailing) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function drawTrail(now) {
    if (!ctx2) return;
    ctx2.clearRect(0, 0, innerWidth, innerHeight);
    const mode = S.trail.mode;
    const live = mode !== 'off' && !G.paused(S, host) && !reduced();
    if (live && inside && (Math.hypot(pos.x - (pts.length ? pts[pts.length - 1].x : -999), pos.y - (pts.length ? pts[pts.length - 1].y : -999)) > 2)) {
      pts.push({ x: pos.x, y: pos.y, t: now });
      if (mode === 'sparkle' && Math.random() < 0.7) {
        const t = G.colors(S);
        sparks.push({ x: pos.x, y: pos.y, vx: (Math.random() - 0.5) * 0.06, vy: (Math.random() - 0.2) * 0.07, t: now, life: 500 + Math.random() * 400, c: Math.random() < 0.5 ? t.a : t.b, r: 1.5 + Math.random() * 2.5 });
      }
    }
    const life = S.trail.length;
    while (pts.length && (now - pts[0].t > life || !live)) pts.shift();
    while (sparks.length && now - sparks[0].t > sparks[0].life) sparks.shift();
    if (!pts.length && !sparks.length) return;
    const t = G.colors(S);

    if (mode === 'comet' && pts.length > 1) {
      ctx2.lineCap = 'butt'; ctx2.lineJoin = 'round';
      for (let i = 1; i < pts.length; i++) {
        const age = 1 - (now - pts[i].t) / life;
        const a = Math.max(0, age);
        ctx2.strokeStyle = hex(i % 2 ? t.a : t.b, a * 0.75);
        ctx2.lineWidth = 1 + a * 7;
        ctx2.beginPath(); ctx2.moveTo(pts[i - 1].x, pts[i - 1].y); ctx2.lineTo(pts[i].x, pts[i].y); ctx2.stroke();
      }
    } else if (mode === 'dots') {
      let lastP = null;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (lastP && Math.hypot(p.x - lastP.x, p.y - lastP.y) < 11) continue;
        lastP = p;
        const a = Math.max(0, 1 - (now - p.t) / life);
        ctx2.fillStyle = hex(i % 2 ? t.a : t.b, a * 0.8);
        ctx2.beginPath(); ctx2.arc(p.x, p.y, 1 + a * 4.5, 0, 6.283); ctx2.fill();
      }
    } else if (mode === 'sparkle') {
      for (const s of sparks) {
        const age = (now - s.t), a = 1 - age / s.life;
        const x = s.x + s.vx * age, y = s.y + s.vy * age;
        const r = s.r * (0.5 + a);
        ctx2.fillStyle = hex(s.c, Math.max(0, a));
        ctx2.beginPath();
        ctx2.moveTo(x, y - r * 2); ctx2.lineTo(x + r * 0.55, y - r * 0.55); ctx2.lineTo(x + r * 2, y);
        ctx2.lineTo(x + r * 0.55, y + r * 0.55); ctx2.lineTo(x, y + r * 2); ctx2.lineTo(x - r * 0.55, y + r * 0.55);
        ctx2.lineTo(x - r * 2, y); ctx2.lineTo(x - r * 0.55, y - r * 0.55); ctx2.closePath(); ctx2.fill();
      }
    }
  }

  function wake(ms) {
    awakeUntil = Math.max(awakeUntil, performance.now() + (ms || 900));
    if (!raf && root) raf = requestAnimationFrame(frame);
  }

  function ripple(x, y) {
    if (!S.click.ripple || !shadow || reduced()) return;
    const t = G.colors(S);
    const d = document.createElement('div');
    d.className = 'rip';
    d.style.setProperty('--r', t.a);
    d.style.left = x + 'px'; d.style.top = y + 'px';
    shadow.appendChild(d);
    const a = d.animate([
      { transform: 'scale(1)', opacity: 0.9, borderColor: t.a },
      { transform: 'scale(7)', opacity: 0, borderColor: t.b }
    ], { duration: 650, easing: 'cubic-bezier(.2,.7,.3,1)' });
    a.onfinish = () => d.remove();
  }

  // ---------------------------------------------------------------- events
  function needsOverlay() {
    return !G.paused(S, host) && (S.pointer.on || S.shake.on || S.trail.mode !== 'off' || S.click.ripple || S.halo.on);
  }

  function onMove(e) {
    if (!needsOverlay()) return;
    const now = performance.now();
    real.x = e.clientX; real.y = e.clientY;
    inside = true;
    if (!root) { ensureOverlay(); pos.x = real.x; pos.y = real.y; }
    if (e.target !== lastTarget) {
      lastTarget = e.target;
      const k = kindOf(e.target);
      if (k !== ctxKind) { ctxKind = k; skinKey = ''; if (drawn) buildSkin(); }
    }
    if (lyr && lyr.ok) { const sig = G.topLayerSig(); if (sig !== layerSig) { layerSig = sig; lyr.promote(); } }
    else if (lyr && !lyr.ok && drawn && G.inModal(e.target)) { showNative(); }
    detect(e.clientX, e.clientY, now);
    wake(S.pointer.smooth > 0 ? 1200 : 700);
  }

  function onDown(e) {
    if (!needsOverlay()) return;
    if (!root) ensureOverlay();
    pressed = true;
    if (cur) cur.dataset.down = '1';
    ripple(e.clientX, e.clientY);
    wake(900);
  }
  function onUp() { pressed = false; if (cur) cur.dataset.down = '0'; }

  function onLeave(e) {
    if (e.relatedTarget === null || e.relatedTarget === undefined) {
      inside = false; intensity = 0;
      wake(300);
    }
  }

  function apply() {
    if (!needsOverlay()) { removeOverlay(); pts.length = 0; sparks.length = 0; return; }
    if (root) { skinKey = ''; if (drawn) buildSkin(); wake(600); }
  }

  function boot() {
    const o = { capture: true, passive: true };
    addEventListener('mousemove', onMove, o);
    addEventListener('mousedown', onDown, o);
    addEventListener('mouseup', onUp, o);
    document.addEventListener('mouseleave', onLeave, o);
    document.documentElement.addEventListener('mouseleave', onLeave, o);
    addEventListener('mouseout', onLeave, o);
    addEventListener('resize', sizeCanvas);
    addEventListener('blur', () => { inside = false; wake(200); });
    addEventListener('pagehide', showNative);
    document.addEventListener('fullscreenchange', () => { if (lyr && lyr.ok) { layerSig = -1; } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) showNative(); });
  }

  G.load().then((s) => { S = s; boot(); apply(); });
  G.watch((s) => { S = s; apply(); });

  if (globalThis.__GLIDE_TEST__) globalThis.__glidePointer = { state: () => ({ intensity, shakeScale, drawn, pos: { ...pos }, real: { ...real }, ctxKind, hidden: !!hideStyle }) };
})();
