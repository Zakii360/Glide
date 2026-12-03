// Loads the content scripts into a Chromium page with a fake extension API.
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'src');
exports.SRC = SRC;
exports.setup = async (page, settings = {}, opts = {}) => {
  const stub = (s) => {
    window.__GLIDE_TEST__ = true;
    const store = { glide: s };
    const listeners = [];
    window.browser = { storage: {
      local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { for (const [k, v] of Object.entries(o)) { const old = store[k]; store[k] = v; listeners.forEach(l => l({ [k]: { oldValue: old, newValue: v } }, 'local')); } } },
      onChanged: { addListener: (f) => listeners.push(f) } } };
  };
  return async () => {
    await page.evaluate(stub, settings);
    for (const f of (opts.files || ['common.js', 'caret.js', 'pointer.js', 'focus.js'])) await page.addScriptTag({ content: fs.readFileSync(path.join(SRC, f), 'utf8') });
    await page.waitForTimeout(150);
  };
};
