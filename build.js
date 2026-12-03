// Builds dist/firefox and dist/chrome (folders you can load unpacked) and a zip of each.
// Usage: node build.js [firefox|chrome]   (no argument builds both)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = __dirname, dist = path.join(root, 'dist');
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true }); };

fs.rmSync(dist, { recursive: true, force: true });
const only = process.argv[2];
const targets = ['firefox', 'chrome'].filter((t) => !only || t === only);
if (only && !targets.length) throw new Error('Unknown target: ' + only + ' (use firefox or chrome)');
for (const target of targets) {
  const out = path.join(dist, target);
  for (const d of ['src', 'popup', 'fonts', 'icons']) copy(path.join(root, d), path.join(out, d));
  fs.rmSync(path.join(out, 'icons', 'icon.svg'), { force: true });
  for (const f of ['LICENSE', 'README.md']) if (fs.existsSync(path.join(root, f))) copy(path.join(root, f), path.join(out, f));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifests', target + '.json'), 'utf8'));
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  // every file the manifest points at has to exist
  const refs = [...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon), manifest.action.default_popup,
    ...manifest.content_scripts.flatMap(c => c.js)];
  for (const r of refs) if (!fs.existsSync(path.join(out, r))) throw new Error(target + ': missing ' + r);
  const zip = path.join(dist, `glide-${target}.zip`);
  execFileSync('zip', ['-qr', zip, '.'], { cwd: out });
  console.log('built', path.relative(root, zip));
}
