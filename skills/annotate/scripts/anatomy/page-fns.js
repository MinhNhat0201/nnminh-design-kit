/* Runs in the page (page.evaluate): builds the short element tree and measures styles with their token names.
   The token part follows capture.js (tokenStyle): same token table, same pick rules.
   Argument: { T: ds.json > tokens, S: selectors of the adapter (block, item, text, ...) }. Installs window.__anat. */
module.exports = function install(arg) {
  const T = arg.T, S = arg.S;
  const tokenizer = function (T) {
    const rs = getComputedStyle(document.documentElement);
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;display:block';
    document.body.appendChild(probe);
    const norm = (prop, v) => { probe.style[prop] = ''; probe.style[prop] = v; return getComputedStyle(probe)[prop]; };
    const names = new Set();
    for (const sh of document.styleSheets) {
      let rules; try { rules = sh.cssRules; } catch (e) { continue; }
      const walk = list => { for (const r of list) { if (r.style) for (const n of r.style) if (n.startsWith(T.prefix)) names.add(n); if (r.cssRules) walk(r.cssRules); } };
      walk(rules);
    }
    for (const n of [...names]) if ((T.ignorePrefixes || []).some(p => n.startsWith(p))) names.delete(n);
    const color = {}, length = {};
    for (const n of names) {
      const v = rs.getPropertyValue(n).trim(); if (!v) continue;
      if (/^(0(px|rem|em)?|none|normal|auto|transparent)$/.test(v)) continue;
      let map, key;
      if (/^(#|rgb|hsl|oklch|oklab|lab|lch|color-mix|color\()/.test(v)) { map = color; key = norm('color', v); }
      else if (/^-?[\d.]+(px|rem|em)$/.test(v)) { map = length; key = norm('width', v); }
      else continue;
      if (!key || key === 'auto' || key === 'none') continue;
      (map[key] = map[key] || []).push(n);
    }
    probe.remove();
    const roles = T.roles || {}, scale = T.scale || {};
    const roleList = Object.values(roles).concat(Object.values(scale));
    const isPrimitive = n => !roleList.some(p => n.startsWith(p));
    const EMPTY = /^(0(px|rem|em)?|none|normal|auto|transparent|rgba\(0, 0, 0, 0\))$/;
    const pick = (map, v, rl) => {
      if (v == null || EMPTY.test(String(v).trim())) return [];
      const all = map[v] || [];
      const pre = rl.map(r => roles[r] || scale[r]).filter(Boolean);
      const sem = all.filter(n => pre.some(p => n.startsWith(p)));
      return (sem.length ? sem : all.filter(isPrimitive)).slice(0, 3);
    };
    return { color, length, pick };
  };
  // measure one element; ptPerPx converts px to the project's reference unit (adapter.scale), null for none
  const styleOf = function (el, tk, ptPerPx) {
    const c = getComputedStyle(el), b = el.getBoundingClientRect(), o = {}, t = {};
    const pt = px => ptPerPx ? +(parseFloat(px) * ptPerPx).toFixed(1) : undefined;
    const set = (k, v, tok) => { if (v != null && v !== '' && !/^(0px|normal|none|auto)$/.test(v) && v !== 'rgba(0, 0, 0, 0)') { o[k] = v; if (tok && tok.length) t[k] = tok; } };
    if ((el.innerText || '').trim()) {
      set('fontSize', c.fontSize, tk.pick(tk.length, c.fontSize, ['fontSize'])); if (ptPerPx) o.fontSizePt = pt(c.fontSize);
      set('fontWeight', c.fontWeight); set('color', c.color, tk.pick(tk.color, c.color, ['text', 'icon']));
      set('lineHeight', c.lineHeight, tk.pick(tk.length, c.lineHeight, ['lineHeight']));
    }
    set('background', c.backgroundColor, tk.pick(tk.color, c.backgroundColor, ['bg']));
    if (c.borderTopWidth !== '0px') { set('border', c.borderTopWidth + ' ' + c.borderTopStyle); set('borderColor', c.borderTopColor, tk.pick(tk.color, c.borderTopColor, ['stroke'])); }
    set('radius', c.borderTopLeftRadius, tk.pick(tk.length, c.borderTopLeftRadius, ['radius']));
    if (c.display.includes('flex') || c.display.includes('grid')) { const g = c.rowGap !== 'normal' ? c.rowGap : c.columnGap; set('gap', g, tk.pick(tk.length, g, ['spacing'])); if (o.gap && ptPerPx) o.gapPt = pt(g); }
    set('padding', c.padding, tk.pick(tk.length, c.paddingTop, ['spacing'])); if (o.padding && ptPerPx) o.paddingPt = pt(c.paddingTop);
    if (o.radius && ptPerPx) o.radiusPt = pt(c.borderTopLeftRadius);
    o.size = Math.round(b.width) + '×' + Math.round(b.height) + 'px'; if (ptPerPx) o.sizePt = pt(b.width) + '×' + pt(b.height) + 'pt';
    return Object.keys(t).length ? { ...o, tokens: t } : o;
  };
  // short tree of a block
  const tree = function (root, tk, ptPerPx) {
    const KEEP = S.keepAttrs || ['data-action', 'data-k', 'data-id', 'role', 'tabindex', 'aria-label'];
    const SKIP = S.overlay ? new RegExp(S.overlay) : null;   // toolbars and handles that belong to the block overlay: recorded apart
    const cls = e => (e.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    const sig = e => e.tagName + '|' + cls(e).join('.') + '|' + KEEP.filter(a => e.hasAttribute(a) && !/^(data-ii|data-ci|data-id|aria-label)$/.test(a) && !(S.itemAttr && a === S.itemAttr)).join(',');
    const hidden = e => { const c = getComputedStyle(e); return c.display === 'none' || c.visibility === 'hidden'; };
    const walk = (e, depth) => {
      const n = { tag: e.tagName.toLowerCase() };
      const cl = cls(e); if (cl.length) n.class = cl.join(' ');
      const at = {}; for (const a of KEEP) if (e.hasAttribute(a)) at[a.replace('data-', '')] = e.getAttribute(a);
      if (Object.keys(at).length) n.attr = at;
      if (e.isContentEditable && e.getAttribute('contenteditable') !== 'false' && !e.parentElement.isContentEditable) n.editable = true;
      if (e.draggable) n.draggable = true;
      if (hidden(e)) n.hidden = true;
      if (e.tagName.toLowerCase() === 'svg') { n.icon = true; return n; }
            const kids = [...e.children].filter(k => k.tagName.toLowerCase() !== 'script' && !(depth === 0 && SKIP && SKIP.test(k.getAttribute('class') || '')));
      if (!kids.length) { const tx = (e.textContent || '').trim(); if (tx) n.text = tx.slice(0, 60); }
      const bg = getComputedStyle(e);
      const visual = n.text || (bg.backgroundColor !== 'rgba(0, 0, 0, 0)') || bg.borderTopWidth !== '0px' || n.editable;
      if (!n.hidden && visual) n.style = module_styleOf(e);
      if (kids.length) {
        const groups = new Map();
        for (const k of kids) { const s = sig(k); if (!groups.has(s)) groups.set(s, { first: k, list: [] }); groups.get(s).list.push(k); }
        n.children = [...groups.values()].map(g => { const c = walk(g.first, depth + 1); if (g.list.length > 1) { c.count = g.list.length; } return c; });
      }
      return n;
    };
    const module_styleOf = e => styleOf(e, tk, ptPerPx);
    return walk(root, 0);
  };
  const tk = tokenizer(T);
  window.__anat = { S, tk, sel: k => S.block.replace('{k}', k), blk: k => document.querySelector(S.block.replace('{k}', k)),
                    styleOf: (e, ppx) => styleOf(e, tk, ppx), tree: (e, ppx) => tree(e, tk, ppx) };
};
