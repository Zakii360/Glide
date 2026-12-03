#!/bin/sh
# Runs every check. Needs Playwright with Chromium and xvfb-run (for the real-extension checks).
set -e
cd "$(dirname "$0")/.."
node build.js
export NODE_PATH=${NODE_PATH:-/opt/npm-tools/node_modules}
node test/t1.js     # caret position, glide, dialogs
node test/t2.js     # shake, skins, smoothing, trail, clean-up
xvfb-run -a node test/t4.js            # the built Chrome extension in real Chromium
xvfb-run -a node test/t_real_pointer.js
