/* Texts of the anatomy scripts: locales/<lang>/annotate.json, keys annotate.anatomy.*. Falls back to English. */
const fs = require('fs'), path = require('path');
const KIT = path.resolve(__dirname, '../../../..');
const load = l => { try { return JSON.parse(fs.readFileSync(path.join(KIT, 'locales', l, 'annotate.json'), 'utf8')); } catch (e) { return {}; } };
module.exports.makeT = function (lang) {
  const main = load(lang || 'en'), en = load('en');
  return (key, params) => String((main['annotate.anatomy.' + key] ?? en['annotate.anatomy.' + key] ?? key))
    .replace(/\{(\w+)\}/g, (m, k) => params && params[k] != null ? params[k] : m);
};
