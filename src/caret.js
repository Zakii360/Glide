// Glide: the smooth caret.
// The real caret is hidden on the focused field and a drawn one takes its place.
// It glides between positions, can stretch while it travels, and blinks with a fade.
// If the position can't be worked out, the real caret is left alone.
(() => {
  if (globalThis.__glideCaret) return;
  globalThis.__glideCaret = true;

  const G = globalThis.Glide;
  const host = location.hostname;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');

  let S = G.DEFAULTS;
  let root = null, shadow = null, wrap = null, caretEl = null, mirror = null, fx = null, lyr = null, layerSig = 0;
  let el = null;                 // the field or editing host we are drawing for
  let hiddenEl = null, hiddenPrev = null, origCaret = 'auto';
  let shown = false;
  let head = { x: 0, y: 0, h: 16, w: 2 };
  let tail = { x: 0 };
  let tgt = null;
  let raf = 0, last = 0;
  let pending = '', pendingRaf = 0, typingTimer = 0;

  const TEXT_TYPES = ['text', 'search', 'url', 'tel', 'password', 'email', ''];
  const MIRROR_PROPS = [
    'direction', 'boxSizing', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'borderStyle', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontStyle', 'fontVariant',
    'fontWeight', 'fontStretch', 'fontSize', 'fontSizeAdjust', 'fontFamily', 'fontKerning',
    'fontFeatureSettings', 'textAlign', 'textTransform', 'textIndent', 'letterSpacing', 'wordSpacing',
    'tabSize', 'wordBreak', 'overflowWrap', 'textRendering'
  ];

  const paused = () => G.paused(S, host);
  const reduced = () => S.respectReducedMotion && reducedQuery.matches;

  // ---------------------------------------------------------------- overlay
  function ensureOverlay() {
    if (root && root.isConnected) return;
    root = document.createElement('glide-caret');
    root.style.cssText = G.ROOT_CSS;
    shadow = root.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `
      <style>
        .wrap { position: fixed; inset: 0; overflow: hidden; }
        .c { position: absolute; left: 0; top: 0; width: 2px; height: 16px; border-radius: 1px;
             background: var(--g, var(--c, #000)); will-change: transform, width, height; }
        .c.glow { filter: drop-shadow(0 0 3px var(--c)) drop-shadow(0 0 8px var(--c)); }
        .fx { position: absolute; inset: 0; overflow: hidden; }
        .sp { position: absolute; left: 0; top: 0; width: 4px; height: 4px; border-radius: 50%; background: var(--c); }
        .c.off { display: none; }
        .c.s-block { background: color-mix(in srgb, var(--c) 36%, transparent); box-shadow: inset 2px 0 0 var(--c); border-radius: 2px; }
        .c.s-underline { border-radius: 1px; }
        .c.b-smooth  { animation: smooth 1.1s ease-in-out infinite; }
        .c.b-classic { animation: classic 1.06s step-end infinite; }
        .c.b-breathe { animation: breathe 1.6s ease-in-out infinite; }
        .c.typing { animation: none !important; opacity: 1; }
        @keyframes smooth  { 0%, 28% { opacity: 1 } 66%, 80% { opacity: 0 } 100% { opacity: 1 } }
        @keyframes classic { 0% { opacity: 1 } 50% { opacity: 0 } }
        @keyframes breathe { 0%, 100% { opacity: 1 } 50% { opacity: .22 } }
        .mir { position: fixed; left: -99999px; top: 0; visibility: hidden; overflow: hidden; pointer-events: none; }
        .mir span { position: static; }
      </style>
      <div class="wrap"><div class="c off"></div></div>
      <div class="fx"></div>
      <div class="mir"></div>`;
    wrap = shadow.querySelector('.wrap');
    caretEl = shadow.querySelector('.c');
    mirror = shadow.querySelector('.mir');
    fx = shadow.querySelector('.fx');
    (document.documentElement || document).appendChild(root);
    lyr = G.layer(root);
    layerSig = G.topLayerSig();
  }

  // ---------------------------------------------------------------- finding the caret
  function activeEditable() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    if (!a) return null;
    if (a.tagName === 'TEXTAREA') return (a.readOnly || a.disabled) ? null : a;
    if (a.tagName === 'INPUT') {
      const t = (a.getAttribute('type') || '').toLowerCase();
      return (TEXT_TYPES.includes(t) && !a.readOnly && !a.disabled) ? a : null;
    }
    if (a.isContentEditable) return a;
    return null;
  }

  const px = (v) => parseFloat(v) || 0;

  // Text fields: copy the field's text into a hidden mirror and measure where the caret would sit.
  function fieldCaret(f) {
    let start, end;
    try { start = f.selectionStart; end = f.selectionEnd; } catch (e) { return null; }
    if (start === null || start !== end) return start === null ? null : { none: true };
    const isInput = f.tagName === 'INPUT';
    const cs = getComputedStyle(f);
    const m = mirror;
    m.textContent = '';
    for (const p of MIRROR_PROPS) m.style[p] = cs[p];
    m.style.boxSizing = 'border-box';
    m.style.width = (f.clientWidth + px(cs.borderLeftWidth) + px(cs.borderRightWidth)) + 'px';
    m.style.height = 'auto';
    if (isInput) {
      const content = f.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom);
      m.style.whiteSpace = 'pre';
      m.style.lineHeight = Math.max(content, 0) + 'px';
    } else {
      m.style.whiteSpace = 'pre-wrap';
      m.style.overflowWrap = 'break-word';
      m.style.lineHeight = cs.lineHeight;
    }
    const mask = (s) => f.type === 'password' ? '•'.repeat(s.length) : s;
    const value = mask(f.value);
    const before = value.slice(0, start);
    const rest = value.slice(start, start + 400);
    m.appendChild(document.createTextNode(before));
    const mark = document.createElement('span');
    mark.textContent = rest.length ? rest[0] : '​';
    m.appendChild(mark);
    if (rest.length > 1) m.appendChild(document.createTextNode(rest.slice(1)));

    const mr = m.getBoundingClientRect();
    const sr = mark.getBoundingClientRect();
    const fr = f.getBoundingClientRect();
    const bl = px(cs.borderLeftWidth), bt = px(cs.borderTopWidth);
    const x = fr.left + bl + (sr.left - mr.left - px(cs.borderLeftWidth)) - f.scrollLeft;
    const y = fr.top + bt + (sr.top - mr.top - px(cs.borderTopWidth)) - f.scrollTop;
    const charW = rest.length ? sr.width : px(cs.fontSize) * 0.55;
    // Visible part of the field, used to clip the caret.
    const clip = {
      l: fr.left + bl + px(cs.paddingLeft) * 0,
      t: fr.top + bt,
      r: fr.right - px(cs.borderRightWidth),
      b: fr.bottom - px(cs.borderBottomWidth)
    };
    return { x, y, h: sr.height || px(cs.fontSize) * 1.15, charW, clip };
  }

  const lastRect = (r) => { const l = r.getClientRects(); for (let i = l.length - 1; i >= 0; i--) if (l[i].height > 0) return l[i]; return null; };
  const firstRect = (r) => { const l = r.getClientRects(); for (let i = 0; i < l.length; i++) if (l[i].height > 0) return l[i]; return null; };

  // Rich text: ask the range, then fall back to the letters on either side.
  function rangePoint(r) {
    const n = r.startContainer, o = r.startOffset;
    const direct = lastRect(r);
    if (direct) return { x: direct.left, y: direct.top, h: direct.height, charW: 0 };

    const textAround = (node, off) => {
      const len = node.data.length;
      const t = document.createRange();
      if (off > 0 && node.data[off - 1] !== '\n') {
        t.setStart(node, off - 1); t.setEnd(node, off);
        const b = lastRect(t);
        if (b) {
          let charW = 0;
          if (off < len) { const a = document.createRange(); a.setStart(node, off); a.setEnd(node, off + 1); const ar = firstRect(a); if (ar) charW = ar.width; }
          return { x: b.right, y: b.top, h: b.height, charW };
        }
      }
      if (off < len) {
        t.setStart(node, off); t.setEnd(node, off + 1);
        const a = firstRect(t);
        if (a) return { x: a.left, y: a.top, h: a.height, charW: a.width };
      }
      return null;
    };

    if (n.nodeType === 3) {
      const p = textAround(n, o);
      if (p) return p;
    } else if (n.nodeType === 1) {
      const prev = n.childNodes[o - 1], next = n.childNodes[o];
      if (prev && prev.nodeType === 3 && prev.data.length) { const p = textAround(prev, prev.data.length); if (p) return p; }
      if (next && next.nodeType === 3 && next.data.length) { const p = textAround(next, 0); if (p) return p; }
    }
    // Empty line: use the box of the element the caret is in.
    const box = n.nodeType === 1 ? n : n.parentElement;
    if (!box) return null;
    const cs = getComputedStyle(box);
    const b = box.getBoundingClientRect();
    const fs = px(cs.fontSize) || 16;
    const h = fs * 1.15;
    const lh = px(cs.lineHeight) || fs * 1.3;
    let x = b.left + px(cs.paddingLeft) + px(cs.borderLeftWidth);
    if (cs.textAlign === 'center') x = b.left + b.width / 2;
    else if (cs.textAlign === 'right' || cs.textAlign === 'end') x = b.right - px(cs.paddingRight) - px(cs.borderRightWidth);
    const y = b.top + px(cs.paddingTop) + px(cs.borderTopWidth) + Math.max(0, (lh - h) / 2);
    return { x, y, h, charW: fs * 0.55 };
  }

  function richCaret(h) {
    const sel = (h.ownerDocument.defaultView || window).getSelection();
    if (!sel || !sel.rangeCount) return null;
    if (!sel.isCollapsed) return { none: true };
    const r = sel.getRangeAt(0);
    const doc = h.ownerDocument;
    const inside = h === doc.body || h === doc.documentElement || h.contains(r.startContainer);
    if (!inside) return null;
    const p = rangePoint(r);
    if (!p) return null;
    const hr = h.getBoundingClientRect();
    const full = h === doc.body || h === doc.documentElement;
    p.clip = full
      ? { l: 0, t: 0, r: innerWidth, b: innerHeight }
      : { l: hr.left, t: hr.top, r: hr.right, b: hr.bottom };
    return p;
  }

  function locate(e) {
    return (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') ? fieldCaret(e) : richCaret(e);
  }

  // ---------------------------------------------------------------- real caret on / off
  function hideReal(e) {
    if (hiddenEl === e) return;
    showReal();
    const cs = getComputedStyle(e);
    origCaret = cs.caretColor;
    hiddenPrev = [e.style.getPropertyValue('caret-color'), e.style.getPropertyPriority('caret-color')];
    e.style.setProperty('caret-color', 'transparent', 'important');
    hiddenEl = e;
  }
  function showReal() {
    if (!hiddenEl) return;
    try {
      if (hiddenPrev[0]) hiddenEl.style.setProperty('caret-color', hiddenPrev[0], hiddenPrev[1]);
      else hiddenEl.style.removeProperty('caret-color');
    } catch (err) { /* element is gone */ }
    hiddenEl = null;
  }

  function hideCaret() {
    shown = false;
    if (caretEl) caretEl.classList.add('off');
    showReal();
  }

  // ---------------------------------------------------------------- drawing
  function caretColor(e) {
    if (S.caret.color === 'theme') return G.colors(S).a;
    if (S.caret.color && S.caret.color !== 'auto') return S.caret.color;
    if (origCaret && origCaret !== 'auto' && origCaret !== 'transparent') return origCaret;
    return getComputedStyle(e).color;
  }

  function look() {
    const c = S.caret;
    const motionOff = reduced();
    const blink = motionOff ? 'solid' : c.blink;
    caretEl.className = 'c s-' + c.style + (blink === 'solid' ? '' : ' b-' + blink) + (shown ? '' : ' off') +
      (c.glow ? ' glow' : '') +
      (caretEl.classList.contains('typing') ? ' typing' : '');
  }

  function bodyOf(p) {
    // Final size of the drawn caret for the current style.
    if (S.caret.style === 'block') return { w: Math.max(p.charW || p.h * 0.5, 4), h: p.h, dy: 0 };
    if (S.caret.style === 'underline') return { w: Math.max(p.charW || p.h * 0.5, 4), h: 2, dy: p.h - 2 };
    return { w: S.caret.width, h: p.h, dy: 0 };
  }

  function render() {
    const b = bodyOf(head);
    const stretch = S.caret.stretch && !reduced() && S.caret.style === 'bar';
    let left = head.x, width = b.w;
    if (stretch) {
      const l = Math.min(head.x, tail.x), r = Math.max(head.x, tail.x) + b.w;
      left = l; width = r - l;
    }
    caretEl.style.width = width + 'px';
    caretEl.style.height = b.h + 'px';
    caretEl.style.transform = `translate3d(${left}px, ${head.y + b.dy}px, 0)`;
  }

  function applyClip(c) {
    const t = Math.max(0, c.t), l = Math.max(0, c.l);
    const r = Math.max(0, innerWidth - c.r), b = Math.max(0, innerHeight - c.b);
    wrap.style.clipPath = `inset(${t}px ${r}px ${b}px ${l}px)`;
  }

  function nextFrame() {
    const id = raf = requestAnimationFrame(loop);
    // headless test browsers can park animation frames, so the tests also get a timer
    if (globalThis.__GLIDE_TEST__) setTimeout(() => { if (raf === id) { cancelAnimationFrame(id); loop(performance.now()); } }, 80);
  }

  function loop(now) {
    raf = 0;
    const dt = Math.max(0, Math.min(48, now - (last || now)));
    last = now;
    const tau = reduced() ? 0 : S.caret.glide;
    if (!tgt) return;
    let moving = false;
    if (tau <= 0) {
      head = { x: tgt.x, y: tgt.y, h: tgt.h, w: tgt.charW || 0, charW: tgt.charW };
      tail.x = tgt.x;
    } else {
      const k = 1 - Math.exp(-dt / tau);
      const kt = 1 - Math.exp(-dt / (tau * 2.6));
      head.x += (tgt.x - head.x) * k;
      head.y += (tgt.y - head.y) * k;
      head.h += (tgt.h - head.h) * k;
      head.charW = tgt.charW;
      tail.x += (tgt.x - tail.x) * kt;
      moving = Math.abs(tgt.x - head.x) > 0.15 || Math.abs(tgt.y - head.y) > 0.15 ||
               Math.abs(tgt.h - head.h) > 0.15 || Math.abs(tgt.x - tail.x) > 0.15;
      if (!moving) { head.x = tgt.x; head.y = tgt.y; head.h = tgt.h; tail.x = tgt.x; }
    }
    render();
    if (moving) nextFrame();
    else last = 0;
  }

  function setTarget(p, snap) {
    const lineChange = tgt && Math.abs(p.y - head.y) > p.h * 0.6;
    tgt = p;
    if (snap || !shown) {
      head = { x: p.x, y: p.y, h: p.h, w: p.charW || 0, charW: p.charW };
      tail.x = p.x;
      shown = true;
      caretEl.classList.remove('off');
      render();
      return;
    }
    if (lineChange) tail.x = head.x;
    head.charW = p.charW;
    if (!raf) { last = 0; nextFrame(); }
  }

  // ---------------------------------------------------------------- the update cycle
  function update(cause) {
    if (paused() || !S.caret.on) { teardown(); return; }
    const e = activeEditable();
    if (!e) { el = null; hideCaret(); return; }
    ensureOverlay();
    if (!lyr.ok && G.inModal(e)) { el = e; hideCaret(); return; }   // no top layer here: leave the real caret
    if (lyr.ok) { const sig = G.topLayerSig(); if (sig !== layerSig) { layerSig = sig; lyr.promote(); } }
    const changed = e !== el;
    el = e;
    let p = null;
    try { p = locate(e); } catch (err) { p = null; }
    if (!p) { hideCaret(); return; }          // could not work it out: leave the real caret
    if (p.none) { hideCaret(); return; }       // a range is selected: no caret at all
    hideReal(e);
    if (origCaret === 'transparent') { hideCaret(); return; }   // the page hides its caret on purpose
    const col = caretColor(e);
    caretEl.style.setProperty('--c', col);
    if (S.caret.color === 'theme' && S.caret.style === 'bar') {
      const t = G.colors(S);
      caretEl.style.setProperty('--g', `linear-gradient(180deg, ${t.a}, ${t.b})`);
    } else caretEl.style.removeProperty('--g');
    applyClip(p.clip);
    look();
    if (cause !== 'scroll' && cause !== 'poll') poke();
    if (cause === 'poll' && tgt && Math.abs(tgt.x - p.x) < 0.5 && Math.abs(tgt.y - p.y) < 0.5 && shown) return;
    const snap = changed || cause === 'scroll' || reduced() || S.caret.glide <= 0;
    setTarget(p, snap);
  }

  function sparks() {
    if (!S.caret.sparks || reduced() || !fx || !shown) return;
    const t = G.colors(S);
    const cx = head.x + 1, cy = head.y + head.h * 0.55;
    for (let i = 0; i < 5; i++) {
      const d = document.createElement('div');
      d.className = 'sp';
      d.style.background = i % 2 ? t.a : t.b;
      fx.appendChild(d);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const dist = 14 + Math.random() * 18;
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 4;
      const sc = 0.6 + Math.random() * 0.9;
      const a = d.animate([
        { transform: `translate(${cx}px, ${cy}px) scale(${sc})`, opacity: 1 },
        { transform: `translate(${cx + dx}px, ${cy + dy}px) scale(0)`, opacity: 0 }
      ], { duration: 420 + Math.random() * 260, easing: 'cubic-bezier(.2,.7,.3,1)' });
      a.onfinish = () => d.remove();
    }
  }

  function poke() {
    if (!S.caret.pauseWhileTyping || !caretEl) return;
    caretEl.classList.add('typing');
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => caretEl && caretEl.classList.remove('typing'), 560);
  }

  function schedule(cause) {
    if (!pending || cause !== 'scroll' && cause !== 'poll') pending = cause;
    if (pendingRaf) return;
    const fire = () => {
      if (!pendingRaf) return;
      pendingRaf = 0;
      const c = pending; pending = '';
      update(c);
    };
    pendingRaf = requestAnimationFrame(fire);
    // headless test browsers can park animation frames, so the tests also get a timer
    if (globalThis.__GLIDE_TEST__) setTimeout(fire, 60);
  }

  function teardown() {
    el = null;
    tgt = null;
    hideCaret();
    if (root) { root.remove(); root = null; caretEl = null; wrap = null; mirror = null; fx = null; lyr = null; }
  }

  function boot() {
    const opts = { capture: true, passive: true };
    document.addEventListener('focusin', () => schedule('focus'), opts);
    document.addEventListener('focusout', () => setTimeout(() => schedule('focus'), 0), opts);
    document.addEventListener('selectionchange', () => schedule('sel'), opts);
    document.addEventListener('input', () => schedule('input'), opts);
    document.addEventListener('keydown', (ev) => {
      poke(); schedule('key');
      if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) requestAnimationFrame(() => requestAnimationFrame(sparks));
    }, opts);
    document.addEventListener('keyup', () => schedule('key'), opts);
    document.addEventListener('mousedown', () => schedule('mouse'), opts);
    document.addEventListener('mouseup', () => schedule('mouse'), opts);
    document.addEventListener('compositionupdate', () => schedule('input'), opts);
    addEventListener('scroll', () => schedule('scroll'), opts);
    addEventListener('resize', () => schedule('scroll'), opts);
    setInterval(() => { if (el) schedule('poll'); }, 120);
    addEventListener('pagehide', () => showReal());
    reducedQuery.addEventListener && reducedQuery.addEventListener('change', () => schedule('scroll'));
    schedule('focus');
  }

  G.load().then((s) => {
    S = s;
    boot();
  });
  G.watch((s) => {
    S = s;
    if (paused() || !S.caret.on) teardown(); else schedule('scroll');
  });

  if (globalThis.__GLIDE_TEST__) globalThis.__glideCaret = { locate, activeEditable, state: () => ({ head, tail, tgt, shown, el, raf, pendingRaf, pending }) };
})();
