(() => {
  const G = globalThis.Glide, api = G.api;
  let S = G.DEFAULTS;
  let host = '';

  const get = (o, p) => p.split('.').reduce((a, k) => a && a[k], o);
  const set = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  async function commit(mutate) {
    mutate(S);
    await G.save(S);
    paint();
  }

  // ---------------------------------------------------------------- painting
  function paint() {
    document.documentElement.style.setProperty('--a', G.colors(S).a);
    document.documentElement.style.setProperty('--b', G.colors(S).b);
    $('#enabled').checked = S.enabled;
    document.body.classList.toggle('off', !S.enabled);

    for (const el of $$('input[type=checkbox][data-k]')) el.checked = !!get(S, el.dataset.k);
    for (const el of $$('input[type=range][data-k]')) { el.value = get(S, el.dataset.k); fillRange(el); }
    for (const el of $$('[data-out]')) {
      const v = get(S, el.dataset.out);
      el.textContent = (el.dataset.out === 'caret.glide' && +v === 0 ? 'snap' : v) + (el.dataset.suffix || (el.dataset.out === 'caret.glide' ? (+v === 0 ? '' : ' ms') : el.dataset.out === 'caret.width' ? ' px' : ''));
    }
    for (const seg of $$('.seg[data-k]')) {
      const v = get(S, seg.dataset.k);
      for (const b of $$('button', seg)) b.setAttribute('aria-pressed', String(b.dataset.v === v));
    }
    for (const b of $$('#skins button')) b.setAttribute('aria-pressed', String(b.dataset.v === S.pointer.skin));
    for (const b of $$('#themes button')) b.setAttribute('aria-pressed', String(b.dataset.v === S.theme));
    for (const b of $$('#caretColors button')) b.setAttribute('aria-pressed', String(b.dataset.v === S.caret.color));
    const custom = $('#caretCustom');
    if (custom) {
      const isCustom = /^#/.test(S.caret.color) && !$$('#caretColors button[data-v]').some(b => b.dataset.v === S.caret.color);
      custom.parentElement.setAttribute('aria-pressed', String(isCustom));
      if (/^#/.test(S.caret.color)) custom.value = S.caret.color;
    }
    // site row
    const paused = host && S.pausedSites.includes(host);
    $('#sitePause').textContent = paused ? 'Resume here' : 'Pause here';
    $('#sitePause').classList.toggle('on', !!paused);
    $('#siteRow').classList.toggle('paused', !!paused);
    for (const el of $$('.dim-when-off')) el.hidden = false;
  }

  function fillRange(el) {
    const min = +el.min || 0, max = +el.max || 100;
    el.style.setProperty('--p', ((+el.value - min) / (max - min) * 100) + '%');
  }

  // ---------------------------------------------------------------- building the pieces that come from data
  function build() {
    const colors = [['auto', 'Text colour', null], ['theme', 'Theme', 'grad'], ['#111827', 'Ink', '#111827'], ['#ef4444', 'Red', '#ef4444'], ['#22c55e', 'Green', '#22c55e'], ['#3b82f6', 'Blue', '#3b82f6'], ['#a855f7', 'Purple', '#a855f7']];
    const wrap = $('#caretColors');
    for (const [v, label, sw] of colors) {
      const b = document.createElement('button');
      b.dataset.v = v; b.title = label; b.setAttribute('aria-label', label);
      if (v === 'auto') { b.className = 'auto'; b.textContent = 'Aa'; }
      else if (sw === 'grad') b.className = 'grad';
      else b.style.background = sw;
      b.addEventListener('click', () => commit(s => { s.caret.color = v; }));
      wrap.appendChild(b);
    }
    const cl = document.createElement('label');
    cl.className = 'custom'; cl.title = 'Pick any colour';
    cl.innerHTML = '<input type="color" id="caretCustom" value="#3b82f6">';
    cl.firstChild.addEventListener('input', (e) => commit(s => { s.caret.color = e.target.value; }));
    wrap.appendChild(cl);

    const sk = $('#skins');
    for (const name of ['arrow', 'classic', 'dot', 'ring', 'orb', 'cross']) {
      const b = document.createElement('button');
      b.dataset.v = name; b.title = name[0].toUpperCase() + name.slice(1);
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${G.SKINS[name].svg({ a: '#3b82f6', b: '#06b6d4' })}</svg>`;
      b.addEventListener('click', () => commit(s => { s.pointer.skin = name; s.pointer.on = true; }));
      sk.appendChild(b);
    }

    const th = $('#themes');
    for (const [id, t] of Object.entries(G.THEMES)) {
      const b = document.createElement('button');
      b.dataset.v = id; b.title = t.name; b.setAttribute('aria-label', t.name);
      b.style.background = `linear-gradient(135deg, ${t.a}, ${t.b})`;
      b.addEventListener('click', () => commit(s => { s.theme = id; }));
      th.appendChild(b);
    }
  }

  const PRESETS = {
    word: (s) => { Object.assign(s.caret, { on: true, style: 'bar', width: 1, color: 'auto', glide: 90, stretch: false, blink: 'smooth', pauseWhileTyping: true, glow: false, sparks: false }); },
    calm: (s) => { const d = G.DEFAULTS; s.caret = { ...d.caret }; s.pointer = { ...d.pointer }; s.shake = { ...d.shake }; s.trail = { ...d.trail }; s.click = { ...d.click }; s.halo = { ...d.halo }; s.focus = { ...d.focus }; },
    showcase: (s) => {
      Object.assign(s.caret, { on: true, style: 'bar', width: 2, color: 'theme', glide: 95, stretch: true, blink: 'smooth', glow: true, sparks: true });
      Object.assign(s.pointer, { on: true, skin: 'arrow', size: 1.15, smooth: 25, morph: true });
      Object.assign(s.shake, { on: true, size: 4 });
      s.trail = { mode: 'comet', length: 450 }; s.click = { ripple: true }; s.halo = { on: true, size: 64 }; s.focus = { glide: true };
    },
    reset: (s) => { const keep = s.pausedSites; Object.assign(s, JSON.parse(JSON.stringify(G.DEFAULTS)), { pausedSites: keep }); }
  };

  // ---------------------------------------------------------------- wiring
  function wire() {
    $('#enabled').addEventListener('change', (e) => commit(s => { s.enabled = e.target.checked; }));
    for (const el of $$('input[type=checkbox][data-k]')) el.addEventListener('change', () => commit(s => set(s, el.dataset.k, el.checked)));
    for (const el of $$('input[type=range][data-k]')) {
      el.addEventListener('input', () => { fillRange(el); commit(s => set(s, el.dataset.k, +el.value)); });
    }
    for (const seg of $$('.seg[data-k]')) for (const b of $$('button', seg)) b.addEventListener('click', () => commit(s => set(s, seg.dataset.k, b.dataset.v)));
    for (const b of $$('[data-preset]')) b.addEventListener('click', () => commit(PRESETS[b.dataset.preset]));
    for (const t of $$('.tabs button')) t.addEventListener('click', () => {
      for (const o of $$('.tabs button')) o.setAttribute('aria-selected', String(o === t));
      for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== t.dataset.tab;
      try { localStorage.setItem('glide-tab', t.dataset.tab); } catch (e) { /* private window */ }
    });
    $('#sitePause').addEventListener('click', () => commit(s => {
      const i = s.pausedSites.indexOf(host);
      if (i >= 0) s.pausedSites.splice(i, 1); else s.pausedSites.push(host);
    }));
  }

  async function findHost() {
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      const u = new URL(tab.url);
      if (/^https?:$/.test(u.protocol) || u.protocol === 'file:') host = u.hostname;
    } catch (e) { /* no tab, or a page the browser keeps private */ }
    if (host) $('#siteName').textContent = host;
    else { $('#siteName').textContent = 'This page is off limits to extensions'; $('#sitePause').hidden = true; }
  }

  (async () => {
    S = await G.load();
    build(); wire();
    await findHost();
    paint();
    G.watch((s) => { S = s; paint(); });
    try {
      const t = localStorage.getItem('glide-tab');
      if (t) $(`.tabs button[data-tab="${t}"]`).click();
    } catch (e) { /* nothing saved */ }
  })();
})();
