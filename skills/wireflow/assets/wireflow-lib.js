// Drawing helpers shared by the board template and the update code (`figma_wireflow.py build` / `update` put this file
// in place of __LIB__). Needs D (data): D.L labels, D.C colours, D.imgSuffix, D.scale, D.width, D.screens.
// Layer names stay fixed ('<id> · image', 'Edge · <label>', 'Back · <id>', 'Out of scope', 'Row', 'Flow header',
// 'Off-flow screens'): wireflow-read.js finds the board structure by them.
const L = D.L, C = D.C, IMG = D.imgSuffix;
const S = D.scale || 0.5; // image size on the board relative to the capture viewport
await Promise.all([{ family: 'Inter', style: 'Regular' }, { family: 'Inter', style: 'Semi Bold' }].map(f => figma.loadFontAsync(f)));
const solid = c => [{ type: 'SOLID', color: c }];
const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
function txt(s, size, bold, color, width, center) {
  const t = figma.createText();
  t.fontName = { family: 'Inter', style: bold ? 'Semi Bold' : 'Regular' };
  t.characters = s; t.fontSize = size; t.fills = solid(color || C.text);
  if (center) t.textAlignHorizontal = 'CENTER';
  if (width) { t.textAutoResize = 'HEIGHT'; t.resize(width, t.height); }
  return t;
}
function box(dir, props) { return figma.createAutoLayout(dir, props); }
function add(parent, child, fill) { parent.appendChild(child); if (fill) child.layoutSizingHorizontal = 'FILL'; return child; }
function put(parent, child, index, fill) { // insert at index (-1 = last)
  if (index < 0 || index >= parent.children.length) parent.appendChild(child); else parent.insertChild(index, child);
  if (fill) child.layoutSizingHorizontal = 'FILL'; return child;
}
// demo button: text hyperlink (works when viewing the file, Dev Mode) + Open URL reaction (works in presentation)
async function linkButton(label, url, name, big) {
  const b = box('HORIZONTAL', { name, itemSpacing: 12 });
  b.counterAxisAlignItems = 'CENTER';
  b.set({ paddingLeft: big ? 40 : 32, paddingRight: big ? 40 : 32, paddingTop: big ? 22 : 18, paddingBottom: big ? 22 : 18,
    cornerRadius: 999, fills: solid(C.accent), strokes: solid(C.white), strokeWeight: 3,
    effects: [{ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: .25 }, offset: { x: 0, y: 6 }, radius: 16, spread: 0, visible: true, blendMode: 'NORMAL' }] });
  add(b, txt('▶', big ? 26 : 22, true, C.white));
  const t = add(b, txt(label + '  ↗', big ? 28 : 24, true, C.white));
  t.hyperlink = { type: 'URL', value: url };
  try { await b.setReactionsAsync([{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'URL', url, openInNewTab: true }] }]); } catch (e) {}
  return b;
}

const imageNodeIds = [], imageScreens = [], made = {};
let edges = 0;
// pins and click rings of one screen, in one 'Pins' layer inside its image frame (hide that layer to hide them all);
// also used by the redraw code (figma_wireflow.py redrawjs) after an image is replaced, so both draw the same marks.
// Nothing is drawn on the screenshot. Each mark has two halves outside the image:
//  - in the side gutter (left or right, the side nearer the element), at the element's height: the pin number (filled
//    circle) or the click mark (hollow ring), with a connector that runs only in the gutter to the image edge;
//  - in the top gutter, at the element's left-right position: a short tick down to the image edge, with the same
//    number (pin) or a small hollow ring (click mark) above it.
// The element is where the line from the side tick meets the line from the top tick. Side marks on one side and top
// labels are pushed apart so they never overlap. Returns the number of marks (pins + click marks).
const G = 40, T = 28; // gutters for marks: each side of an image, and above it (card padding)
function clearMarks(img) { let k = 0;
  for (const c of [...img.children]) if (c.type === 'ELLIPSE' || c.type === 'TEXT' || /^(Pin|Click ring)/.test(c.name)) { c.remove(); k++; }
  return k; }
function connector(pts, name) { // polyline through pts [[x, y], …] as an SVG node; every point is in a gutter or on the image edge
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const mx = Math.min(...xs) - 1, my = Math.min(...ys) - 1, lw = Math.max(...xs) - mx + 1, lh = Math.max(...ys) - my + 1;
  const d = pts.map((p, i) => (i ? 'L' : 'M') + (p[0] - mx) + ' ' + (p[1] - my)).join('');
  const l = figma.createNodeFromSvg('<svg width="' + lw + '" height="' + lh + '" viewBox="0 0 ' + lw + ' ' + lh + '" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="' + d + '" stroke="' + hex(C.accent) + '" stroke-width="1.5" stroke-linejoin="round"/></svg>');
  l.name = name; l.resize(lw, lh); l.x = mx; l.y = my; return l;
}
function drawMarks(img, s, w, h) {
  img.clipsContent = false; // the gutters are outside the image; the image fill still keeps its own bounds
  const card = img.parent;
  if (card && card.layoutMode === 'VERTICAL' && card.name !== 'Row') { card.paddingLeft = G; card.paddingRight = G; card.paddingTop = T; } // boards built before this change
  const layer = figma.createFrame(); layer.name = 'Pins'; layer.resize(w, h); layer.x = 0; layer.y = 0; layer.fills = []; layer.clipsContent = false;
  const marks = (s[5] || []).map((p, i) => p ? { pin: true, i, name: 'Pin', x: w * p[0] / 100, y: h * p[1] / 100 } : null).filter(Boolean); // 0 = pin not found
  const exits = !s[6] ? [] : Array.isArray(s[6][0]) ? s[6] : [s[6]];
  for (const q of exits) marks.push({ pin: false, name: 'Click ring', x: w * q[0] / 100, y: h * q[1] / 100 });
  const tag = m => m.pin ? ' ' + (m.i + 1) : '';
  const add = (n, name) => { n.name = name; layer.appendChild(n); return n; };
  const ring = (cx, cy, d, name) => { const r = figma.createEllipse(); r.resize(d, d); r.fills = solid(C.white); r.strokes = solid(C.accent); r.strokeWeight = 3; r.x = cx - d / 2; r.y = cy - d / 2; return add(r, name); };
  // side gutter: number or ring at the element's height, connector to the image edge
  for (const right of [false, true]) {
    let last = -Infinity;
    for (const m of marks.filter(q => (q.x >= w / 2) === right).sort((a, b) => a.y - b.y)) {
      const cy = Math.max(m.y, last + 24); last = cy; // 22 px marks, 2 px apart at least
      const cx = right ? w + G - 13 : -G + 13, nx = right ? cx - 11 : cx + 11, ex = right ? w + 1 : -1, bx = right ? w + 6 : -6; // stop 1 px off the edge
      add(connector(cy === m.y ? [[nx, cy], [ex, m.y]] : [[nx, cy], [bx, cy], [bx, m.y], [ex, m.y]], m.name + ' line' + tag(m)), m.name + ' line' + tag(m));
      if (m.pin) {
        const dot = figma.createEllipse(); dot.resize(22, 22); dot.fills = solid(C.accent); dot.strokes = solid(C.white); dot.strokeWeight = 2; dot.x = cx - 11; dot.y = cy - 11; add(dot, 'Pin' + tag(m));
        const n = txt(String(m.i + 1), 11, true, C.white); n.x = cx - n.width / 2; n.y = cy - n.height / 2; add(n, 'Pin number' + tag(m));
      } else ring(cx, cy, 18, 'Click ring');
    }
  }
  // top gutter: tick at the element's left-right position, label above it
  let lastX = -Infinity;
  for (const m of [...marks].sort((a, b) => a.x - b.x)) {
    add(connector([[m.x, -8], [m.x, -1]], m.name + ' tick' + tag(m)), m.name + ' tick' + tag(m));
    const lx = Math.max(m.x, lastX + 16); lastX = lx;
    if (lx !== m.x) add(connector([[lx, -16], [lx, -12], [m.x, -8]], m.name + ' tick bend' + tag(m)), m.name + ' tick bend' + tag(m));
    if (m.pin) { const n = txt(String(m.i + 1), 10, true, C.accent); n.x = lx - n.width / 2; n.y = -T + 1; add(n, 'Pin label' + tag(m)); }
    else ring(lx, -T + 8, 10, 'Click ring label');
  }
  img.appendChild(layer);
  return marks.length;
}
function screenNode(id) {
  const s = D.screens[id]; // [name, file#route, width, height, unit, pins[[left%,top%] | 0], exits [[left%,top%]…] | 0]
  const w = Math.round(s[2] * S), h = Math.round(s[3] * S);
  const card = box('VERTICAL', { name: id, itemSpacing: 8, paddingLeft: G, paddingRight: G, paddingTop: T }); // gutters for pin and click marks
  const img = figma.createFrame();
  img.name = id + IMG; img.resize(w, h); img.cornerRadius = 8;
  img.fills = solid(C.surface); img.strokes = solid(C.line); img.strokeWeight = 1;
  if (!made[id]) { imageNodeIds.push(img.id); imageScreens.push(id); made[id] = img.id; }
  drawMarks(img, s, w, h);
  card.appendChild(img);
  add(card, txt(id + ' · ' + s[0], 14, true, C.text, w));
  add(card, txt([s[4], s[1]].filter(Boolean).join(' · '), 12, false, C.sub, w));
  return card;
}
function edge(label, flag) {
  edges++;
  const e = box('VERTICAL', { name: 'Edge · ' + label, itemSpacing: 6 }); e.counterAxisAlignItems = 'CENTER';
  const col = flag === 'u' ? C.warn : C.sub;
  add(e, txt(label + (flag === 'u' ? ' · ' + L.toConfirm : ''), 12, false, col, 150, true));
  const dash = flag === 'u' ? ' stroke-dasharray="6 4"' : '';
  const a = figma.createNodeFromSvg('<svg width="140" height="16" viewBox="0 0 140 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 8H134"' + dash + ' stroke="' + hex(col) + '" stroke-width="2"/><path d="M126 2L136 8L126 14" stroke="' + hex(col) + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  a.name = 'Arrow'; e.appendChild(a);
  if (flag === 'x') { const tag = add(e, box('HORIZONTAL', { name: 'Page change' }));
    tag.set({ paddingLeft: 8, paddingRight: 8, paddingTop: 2, paddingBottom: 2, cornerRadius: 999, strokes: solid(C.sub), dashPattern: [4, 3], strokeWeight: 1 });
    add(tag, txt(L.pageChange, 11, false, C.sub)); }
  return e;
}
function chip(id) {
  const c = box('HORIZONTAL', { name: 'Back · ' + id });
  c.set({ paddingLeft: 12, paddingRight: 12, paddingTop: 6, paddingBottom: 6, cornerRadius: 999, strokes: solid(C.line), strokeWeight: 1, fills: solid(C.white) });
  add(c, txt('↩ ' + id + (D.screens[id] ? ' · ' + D.screens[id][0] : ''), 12, false, C.text)); return c;
}
function out(label) {
  const o = box('VERTICAL', { name: 'Out of scope', itemSpacing: 4 });
  o.set({ paddingLeft: 16, paddingRight: 16, paddingTop: 16, paddingBottom: 16, cornerRadius: 8, fills: solid(C.surface), strokes: solid(C.sub), dashPattern: [6, 4], strokeWeight: 1 });
  add(o, txt(label || L.outOfScope, 12, false, C.sub, 200, true)); return o;
}
const makeItem = it => it[0] === 'n' ? screenNode(it[1]) : it[0] === 'e' ? edge(it[1], it[2]) : it[0] === 'chip' ? chip(it[1]) : out(it[1]);
// flow frame with its header, no rows yet. f = [id, name, rows, demo url, start hint]
async function flowFrame(parent, index, f) {
  const fl = put(parent, box('VERTICAL', { name: f[0], itemSpacing: 16 }), index, true);
  fl.set({ paddingTop: 24, paddingBottom: 24, paddingLeft: 24, paddingRight: 24, cornerRadius: 12, strokes: solid(C.line), strokeWeight: 1 });
  const fh = add(fl, box('HORIZONTAL', { name: 'Flow header', itemSpacing: 24 }), true);
  fh.counterAxisAlignItems = 'CENTER';
  add(fh, txt(f[0] + ' · ' + f[1], 22, true));
  if (f[3]) { fh.appendChild(await linkButton(L.openFlow, f[3], 'Button · Open demo ' + f[0]));
    if (f[4]) add(fh, txt(L.start.replace('{start}', f[4]), 18, true, C.sub)); }
  return fl;
}
function rowLabel(label) { return txt(label, 14, true, C.sub, D.width - 160); }
function addRow(fl, label, before) { // optional label line, then a wrapping row; before = node to insert above (else last)
  let at = before ? fl.children.indexOf(before) : -1;
  if (label) { put(fl, rowLabel(label), at); if (at >= 0) at++; }
  const row = put(fl, box('HORIZONTAL', { name: 'Row', itemSpacing: 24 }), at, true);
  row.layoutWrap = 'WRAP'; row.counterAxisSpacing = 32; row.counterAxisAlignItems = 'CENTER';
  return row;
}
function offSection(parent) {
  const off = add(parent, box('VERTICAL', { name: 'Off-flow screens', itemSpacing: 16 }), true);
  add(off, txt(L.offflow, 22, true));
  const row = add(off, box('HORIZONTAL', { name: 'Row', itemSpacing: 24 }), true); row.layoutWrap = 'WRAP';
  return row;
}
