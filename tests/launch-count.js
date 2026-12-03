// Preload (NODE_OPTIONS=--require): log every chromium.launch() with the script that called it.
const Module = require('module'), fs = require('fs');
const LOG = process.env.LAUNCH_LOG;
const orig = Module._load;
Module._load = function (req, ...rest) {
  const m = orig.call(this, req, ...rest);
  if (req === 'playwright' && m && m.chromium && !m.chromium.__counted) {
    const l = m.chromium.launch.bind(m.chromium);
    m.chromium.launch = (...a) => { try { fs.appendFileSync(LOG, require('path').basename(process.argv[1] || '?') + '\n'); } catch (e) {} return l(...a); };
    m.chromium.__counted = true;
  }
  return m;
};
