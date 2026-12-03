const { chromium } = require('playwright'); const { setup } = require('./harness');
const FIXTURE = `<!doctype html><meta charset=utf-8><body style="margin:0;font:18px/1.5 Georgia,serif;padding:30px;width:700px">
<div id=ce contenteditable style="border:1px solid #888;padding:12px;width:420px;min-height:120px;white-space:pre-wrap">The quick brown fox jumps over the lazy dog and keeps running across the wide open field until night falls.
Second paragraph here.

After blank line.</div>
<br><textarea id=ta style="font:18px/1.5 Georgia,serif;width:420px;height:150px;padding:12px;border:1px solid #888">The quick brown fox jumps over the lazy dog and keeps running across the wide open field until night falls.
Second paragraph here.

After blank line.</textarea>
<br><input id=inp value="Single line input text" style="font:18px Georgia,serif;width:300px;height:40px;padding:0 12px;border:1px solid #888">
<dialog id=dlg style="padding:40px"><input id=din placeholder="in dialog" style="font:18px sans-serif;padding:8px"></dialog>`;
(async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] }); const page = await b.newPage({ viewport: { width: 900, height: 900 } });
  const inject = await setup(page, {});
  await page.setContent(FIXTURE); await inject();
  let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };

  // 1. rich text, with collapsed-range rects removed to mimic Firefox
  const rich = await page.evaluate(() => {
    const ce = document.getElementById('ce'); ce.focus();
    const tn = ce.firstChild; const out = [];
    const orig = Range.prototype.getClientRects;
    const truth = (n, o) => { const r = document.createRange(); r.setStart(n, o); r.collapse(true); const l = orig.call(r); return l.length ? { x: l[0].left, y: l[0].top, h: l[0].height } : null; };
    const offs = [0, 1, 10, 25, 44, 60, 104];
    const truths = offs.map(o => truth(tn, o));
    window.__origRects = orig;
    Range.prototype.getClientRects = function () { return this.collapsed ? [] : orig.call(this); };
    const res = offs.map((o, i) => {
      const s = getSelection(); s.collapse(tn, o);
      const p = __glideCaret.locate(ce);
      return { o, truth: truths[i], got: p && { x: p.x, y: p.y, h: p.h } };
    });
    // empty line (offset in the blank paragraph)
    const text = tn.data; const blank = text.indexOf('\n\n') + 1;
    const s = getSelection(); s.collapse(tn, blank); const pe = __glideCaret.locate(ce);
    res.push({ o: 'blank', truth: null, got: pe && { x: pe.x, y: pe.y, h: pe.h } });
    Range.prototype.getClientRects = orig;
    return res;
  });
  for (const r of rich) {
    if (!r.truth) { ok(!!r.got, 'rich blank line gets a position ' + JSON.stringify(r.got)); continue; }
    const dx = Math.abs(r.truth.x - r.got.x), dy = Math.abs(r.truth.y - r.got.y);
    ok(dx < 2 && dy < 6, `rich offset ${r.o}: dx=${dx.toFixed(1)} dy=${dy.toFixed(1)} (truth ${r.truth.x.toFixed(1)},${r.truth.y.toFixed(1)} got ${r.got.x.toFixed(1)},${r.got.y.toFixed(1)})`);
  }

  // 2. textarea mirror vs an identical div
  const ta = await page.evaluate(() => {
    const t = document.getElementById('ta'); t.focus();
    const cs = getComputedStyle(t); const r = t.getBoundingClientRect();
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;left:${r.left + scrollX}px;top:${r.top + scrollY + 600}px;width:${t.clientWidth}px;box-sizing:content-box;padding:12px;border:1px solid transparent;font:18px/1.5 Georgia,serif;white-space:pre-wrap;overflow-wrap:break-word;`;
    d.style.width = (t.clientWidth - 24) + 'px';
    d.textContent = t.value; document.body.appendChild(d);
    const out = [];
    for (const o of [0, 5, 30, 60, 100, 105, 112, 130, 140]) {
      t.setSelectionRange(o, o);
      const p = __glideCaret.locate(t);
      const rr = document.createRange(); rr.setStart(d.firstChild, o); rr.collapse(true);
      const l = rr.getClientRects(); const dr = d.getBoundingClientRect();
      const tr = l[0];
      out.push({ o, got: { x: p.x - r.left, y: p.y - r.top }, truth: { x: tr.left - dr.left - 1 + 1, y: tr.top - dr.top } });
    }
    return out;
  });
  for (const r of ta) { const dx = Math.abs(r.got.x - r.truth.x), dy = Math.abs(r.got.y - r.truth.y); ok(dx < 2.5 && dy < 4, `textarea offset ${r.o}: dx=${dx.toFixed(1)} dy=${dy.toFixed(1)}`); }

  // 3. overlay appears, native caret hidden, restored on blur
  await page.evaluate(() => { const t = document.getElementById('ta'); t.focus(); t.setSelectionRange(10, 10); });
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => ({ s: __glideCaret.state(), cc: document.getElementById('ta').style.caretColor }));
  ok(st.s.shown && st.cc === 'transparent', 'overlay shown and native caret hidden: ' + JSON.stringify({ shown: st.s.shown, cc: st.cc }));
  await page.screenshot({ path: 'caret-ta.png', clip: { x: 20, y: 250, width: 480, height: 200 } });
  await page.evaluate(() => document.getElementById('ta').blur());
  await page.waitForTimeout(300);
  const cc2 = await page.evaluate(() => document.getElementById('ta').style.caretColor);
  ok(cc2 === '', 'native caret restored after blur (' + JSON.stringify(cc2) + ')');

  // 4. glide: type and watch the head lag behind the target
  await page.focus('#inp'); await page.keyboard.press('End');
  await page.keyboard.type('abc', { delay: 0 });
  const mid = await page.evaluate(() => { const s = __glideCaret.state(); return { head: s.head.x, tgt: s.tgt.x }; });
  // slow machines run fewer frames, so wait for it to settle instead of for a fixed time
  // headless Chromium sometimes parks rAF until something asks for a frame, so keep asking while we wait
  await page.evaluate(() => new Promise(done => {
    const t0 = performance.now();
    const tick = () => {
      const s = __glideCaret.state();
      if ((s.tgt && s.tgt.x > 100 && Math.abs(s.head.x - s.tgt.x) < 0.2) || performance.now() - t0 > 10000) return done();
      requestAnimationFrame(tick);
      setTimeout(tick, 100);
    };
    tick();
  }));
  const end = await page.evaluate(() => { const s = __glideCaret.state(); return { head: s.head.x, tgt: s.tgt.x }; });
  ok(mid.head < mid.tgt - 1 || Math.abs(mid.head - mid.tgt) < 0.5, `glide lags then settles (mid ${mid.head.toFixed(1)}/${mid.tgt.toFixed(1)}, end ${end.head.toFixed(1)}/${end.tgt.toFixed(1)})`);
  ok(end.tgt > 100, 'typing moved the caret target (' + end.tgt.toFixed(1) + ', input value ' + JSON.stringify(await page.inputValue('#inp')) + ')');
  ok(Math.abs(end.head - end.tgt) < 0.2, 'glide settles exactly');
  if (Math.abs(end.head - end.tgt) >= 0.2) console.log('STATE', JSON.stringify(await page.evaluate(() => { const s = __glideCaret.state(); return { head: s.head, tail: s.tail, tgt: s.tgt, raf: s.raf, pr: s.pendingRaf, pend: s.pending, shown: s.shown, active: document.activeElement.id, sel: document.activeElement.selectionStart, hidden: document.hidden }; })));

  // 5. modal dialog: overlay must sit above the dialog (top layer)
  await page.evaluate(() => { document.getElementById('dlg').showModal(); document.getElementById('din').focus(); });
  await page.keyboard.type('hi'); await page.waitForTimeout(500);
  const top = await page.evaluate(() => { const o = document.querySelector('glide-caret'); return { open: o.matches(':popover-open'), modalOpen: document.getElementById('dlg').matches(':modal') }; });
  ok(top.open, 'caret overlay is in the top layer with a modal dialog open ' + JSON.stringify(top));
  await page.screenshot({ path: 'caret-dialog.png' });
  console.log(fail ? fail + ' FAILED' : 'ALL PASSED');
  await b.close(); process.exit(fail ? 1 : 0);
})();
