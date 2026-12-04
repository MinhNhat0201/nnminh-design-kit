#!/usr/bin/env node
/* Writes anatomy/<unit>.md from anatomy/<unit>.json (same data, quick to read for people and agents).
     node render.js <unit> [<anatomy folder>] [--lang vi|en]   (default folder: ./anatomy; the language of the data's locale) */
const fs = require('fs'), path = require('path');
const { makeT } = require('./text.js');
const argv = process.argv.slice(2);
const li = argv.indexOf('--lang'); const lang = li >= 0 ? argv[li + 1] : 'en';
const rest = argv.filter((a, i) => !(a === '--lang' || (li >= 0 && i === li + 1)));
const id = rest[0]; const dir = path.resolve(rest[1] || 'anatomy');
if (!id) { console.error('Usage: node render.js <unit> [<anatomy folder>] [--lang vi|en]'); process.exit(1); }
const T = makeT(lang);
const d = JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8'));
const esc = s => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const tokenText = t => t ? Object.entries(t).map(([k, v]) => k + ': ' + v.map(x => '`' + x + '`').join(' / ')).join('; ') : '';
const styleText = s => {
  if (!s) return '';
  const p = [];
  if (s.fontSizePt != null) p.push(T('s.font', { n: s.fontSizePt }));
  if (s.fontWeight) p.push(T('s.bold', { n: s.fontWeight }));
  if (s.color) p.push(T('s.color', { v: s.color }));
  if (s.background) p.push(T('s.bg', { v: s.background }));
  if (s.border) p.push(T('s.border', { v: s.border + (s.borderColor ? ' ' + s.borderColor : '') }));
  if (s.radius) p.push(T('s.radius', { n: s.radiusPt != null ? s.radiusPt + 'pt' : s.radius }));
  if (s.gap) p.push(T('s.gap', { n: s.gapPt != null ? s.gapPt + 'pt' : s.gap }));
  if (s.padding) p.push(T('s.pad', { n: s.paddingPt != null ? s.paddingPt + 'pt' : s.padding }));
  p.push(s.sizePt || s.size);
  return p.join(', ');
};
const L = [];
const attrs = a => a ? Object.entries(a).map(([k, v]) => k + '=' + JSON.stringify(v)).join(' ') : '';
function tree(n, depth) {
  const flags = [n.editable && T('f.edit'), n.draggable && T('f.drag'), n.hidden && T('f.hidden'), n.icon && T('f.icon'), n.count && '×' + n.count].filter(Boolean).join(', ');
  L.push('  '.repeat(depth) + '- `' + n.tag + (n.class ? '.' + n.class.split(' ').join('.') : '') + '`' + (attrs(n.attr) ? ' ' + attrs(n.attr) : '') + (n.text ? ' "' + esc(n.text) + '"' : '') + (flags ? ' — ' + flags : '') + (n.style && !n.hidden ? ' — ' + styleText(n.style) : ''));
  if (n.style && n.style.tokens && !n.hidden) L.push('  '.repeat(depth + 1) + '- ' + T('f.token') + ': ' + tokenText(n.style.tokens));
  for (const c of n.children || []) tree(c, depth + 1);
}
const slide = ((d.variants[0] || {}).slide) || null;
L.push('# ' + T('r.title') + ' · ' + d.unit + ' ' + d.title, '');
L.push(T('r.intro', { date: d.generated, ds: d.ds, unit: d.unit }), '');
L.push('- ' + (slide ? T('r.legendUnit', { unit: slide.unit, ref: slide.ref }) : T('r.legendUnit', { unit: 'px', ref: '—' })), '- ' + T('r.legendHidden'), '');
const short = o => esc(JSON.stringify(o).replace(/"/g, "'"));
const IA = d.interactions || [];
const vid = i => i.id.slice(i.id.lastIndexOf('.') + 1);
const ids = new Set(d.variants.map(v => v.id));
const mine = v => IA.filter(i => vid(i) === v.id);
const extra = IA.filter(i => !ids.has(vid(i)));
const stateRx = d.stateClass ? new RegExp('\\b' + d.stateClass + '\\b', 'g') : null;
const norm = x => String(x).replace(stateRx || /$^/, '').split(' → ').map(s => s.replace(/\s+/g, ' ').trim());
const eff = e => Object.entries(e || {}).filter(([k, x]) => !(k === 'lop' && new Set(norm(x)).size === 1)).map(([k, x]) => k + ': ' + x).join('; ');
for (const v of d.variants) {
  L.push('## ' + v.label + ' (`' + v.id + '`)', '');
  L.push(T('r.how', { how: v.how }) + (v.initial.items ? ' ' + T('r.initial', { n: v.initial.items, titles: v.initial.titles.map(t => '"' + t + '"').join(', ') }) : ''), '');
  L.push(T('r.root', { class: v.root.class, role: v.root.role, tabindex: v.root.tabindex, draggable: v.root.draggable, aria: esc(v.root.ariaLabel) }), '');
  L.push(T('r.tree'), '');
  tree(v.tree, 0); L.push('');
  L.push(T('r.bar', { list: v.barOnBlock.map(b => b.label + (b.disabled ? T('off') : '')).join(' · ') }), '');
  const mk = Object.entries(v.menus || {});
  if (mk.length) { L.push(T('r.menus'), ''); for (const [k, m] of mk) L.push('- `' + k + '`: ' + (m && m.options ? m.options.map(o => o.label + (o.on ? ' ✓' : '')).join(' · ') + (m.total > m.options.length ? ' ' + T('r.menuMore', { n: m.total }) : '') : esc(JSON.stringify(m)))); L.push(''); }
  if (v.hiddenControls && v.hiddenControls.length) L.push(T('r.hidden', { list: v.hiddenControls.map(x => '`' + x + '`').join('; ') }), '');
  if (v.actions && v.actions.length) {
    L.push(T('r.actions'), '', T('r.actCols'), '|---|---|---|---|---|---|');
    const dis0 = new Set((v.barOnBlock || []).filter(b => b.disabled).map(b => b.label));
    const STOP = { none: T('r.stopNone'), disabled: T('r.stopDisabled') };
    for (const a of v.actions) {
      const more = (a.barAfter || []).filter(l => !dis0.has(l));
      L.push('| ' + esc(a.label) + ' | `' + a.action + '` | ' + (a.clicks == null ? '' : a.clicks) + ' | ' + (a.error ? T('r.measureErr', { e: esc(a.error) }) : esc(eff(a.effect) || T('r.noChange'))) + ' | ' + esc(a.dialog ? a.dialog.title : '') + ' | ' +
        esc([STOP[a.stop] || a.stop, a.toast && 'toast: ' + a.toast, more.length ? T('r.disabledMore', { list: more.join(', ') }) : ''].filter(Boolean).join('; ')) + ' |');
    }
    L.push('', T('r.legendCols'), '');
  }
  const im = mine(v);
  if (im.length) { L.push(T('r.probes'), '', T('r.probeCols'), '|---|---|---|'); for (const i of im) L.push('| `' + i.id + '` | ' + esc(i.do) + ' | ' + short(i.result) + ' |'); L.push(''); }
}
if (extra.length) { L.push('## ' + T('r.extra'), '', T('r.probeCols'), '|---|---|---|'); for (const i of extra) L.push('| `' + i.id + '` | ' + esc(i.do) + ' | ' + short(i.result) + ' |'); L.push(''); }
if (d.warnings && d.warnings.length) { L.push('## ' + T('r.warnTitle'), ''); for (const w of d.warnings) L.push('- ' + w.where + ': ' + T('r.warnOffscreen', { list: w.items.join('; ') })); L.push(''); }
if (d.incomplete) L.push('', '> ' + T('r.incomplete', { e: d.incomplete }));
if (d.caveats && d.caveats.length) { L.push('', '## ' + T('r.caveats'), ''); for (const c of d.caveats) L.push('- ' + c); }
fs.writeFileSync(path.join(dir, id + '.md'), L.join('\n') + '\n');
console.log('Wrote ' + path.join(dir, id + '.md') + ' (' + L.length + ' lines)');
