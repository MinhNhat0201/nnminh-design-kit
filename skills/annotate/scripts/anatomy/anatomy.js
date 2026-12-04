#!/usr/bin/env node
/* Block anatomy: measures the structure and behaviour of the blocks (or any editable component) of a running prototype with
   Playwright, so a handoff package gives developers and their agents facts instead of guesses: the element tree, which
   elements edit in place, drag or are hidden, styles with DS token names, the toolbar and its menus, and the result of each
   action (counts, limits, dialogs, keys). Only measured values; nothing is inferred.

     NODE_PATH=$(npm root -g) node anatomy.js --config <anatomy.config.js> [--out <folder>] [--lang vi|en] <unit> [<unit> ...]

   The adapter (anatomy.config.js, CommonJS, in the project) says where the prototype is and how to reach and operate a block:
   see skills/annotate/references/anatomy.md. The prototype is served from the project folder with page.route (no port is
   opened). One run reaches the sample state once (adapter.setup), then measures the units named. Writes <out>/<unit>.json;
   render.js writes the .md from it. */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const install = require('./page-fns.js');
const { makeT } = require('./text.js');
const argv = process.argv.slice(2);
const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const cfgPath = opt('--config');
if (!cfgPath) { console.error('Usage: node anatomy.js --config <anatomy.config.js> [--out <folder>] [--lang vi|en] <unit> ...'); process.exit(1); }
const C = require(path.resolve(cfgPath));
const ROOT = path.resolve(C.root || process.cwd()), ORIGIN = 'http://app.local';
const S = C.sel, A = C.act, UNITS = C.units;
const OUT = path.resolve(opt('--out') || C.out || path.join(path.dirname(path.resolve(cfgPath)), 'anatomy'));
const T = makeT(opt('--lang') || C.lang || 'en');
const skip = new Set(['--config', '--out', '--lang'].flatMap(n => argv.indexOf(n) >= 0 ? [argv.indexOf(n) + 1] : []));
const unitIds = argv.filter((a, i) => !a.startsWith('--') && !skip.has(i));
if (!unitIds.length || unitIds.some(u => !UNITS[u])) { console.error('Units: ' + Object.keys(UNITS).join(', ')); process.exit(1); }
const ds = JSON.parse(fs.readFileSync(path.resolve(ROOT, C.ds), 'utf8'));
const DS_LABEL = C.dsLabel || ((ds.label || ds.name || '') + ' ' + (ds.version || '')).trim();
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const log = (...a) => console.error(...a);

async function openApp() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: C.viewport || { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url()); if (u.origin !== ORIGIN) return r.abort();
    let f = path.join(ROOT, decodeURIComponent(u.pathname)); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(ORIGIN + C.start);
  if (C.reset !== false) { await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.reload(); await page.waitForTimeout(1500); }
  await C.setup(page, { W: ms => page.waitForTimeout(ms), origin: ORIGIN });
  await page.evaluate(install, { T: ds.tokens, S });
  return { browser, page, errors };
}

(async () => {
  const { browser, page, errors } = await openApp(); const W = ms => page.waitForTimeout(ms);
  const H = { page, W, T, log };   // helpers handed to the adapter (addBlock, extra probes)
  const toastOff = () => page.evaluate(() => document.querySelectorAll(__anat.S.toastBox).forEach(t => t.remove()));
  const closeAll = () => C.closeAll(page);
  async function tryDo(fn) { try { return await fn(); } catch (e) { return { error: String(e.message).split('\n')[0].slice(0, 160) }; } }
  const KK = v => v.cls || v.id;                         // class của khối: x-blk-<KK>
  const SEL = kk => S.block.replace('{k}', kk);
  const ITEMS = kk => SEL(kk) + ' ' + S.item;

  // a clean state with the block added the way a user adds it (adapter.addBlock); a block reachable only by changing the type of another: v.from
  async function fresh(v) {
    await closeAll(); await C.addBlock(page, v, H); await toastOff();
    if (v.from) { if (!(await pickType(v.label))) throw new Error(T('err.pickType', { label: v.label })); }
  }
  const snap = kk => page.evaluate(kk => {
    const e = document.querySelector(__anat.sel(kk)); const its = e ? [...e.querySelectorAll(__anat.S.item)] : [];
    const dis = x => x.disabled || x.getAttribute('aria-disabled') === 'true';
    const bar = document.querySelector(__anat.S.bar);
    const u = document.querySelector(__anat.S.undo), r = document.querySelector(__anat.S.redo);
    const txt = i => ((i.querySelector(__anat.S.itemTitle) || i.querySelector(__anat.S.text) || {}).textContent || '').trim();
    return {
      blockOnPage: !!e, blocks: document.querySelectorAll(__anat.S.blocks).length, selected: !!(e && e.classList.contains(__anat.S.selClass)), items: its.map(txt),
      itemSelected: e ? its.findIndex(i => i.classList.contains(__anat.S.itemSelClass)) : -1,
      toast: [...document.querySelectorAll(__anat.S.toast)].map(t => t.textContent).join(' | '),
      bar: bar ? [...bar.querySelectorAll('[data-action]')].map(x => ({ action: x.dataset.action + (x.dataset.k ? ':' + x.dataset.k : ''), label: x.getAttribute('aria-label') || '', ...(dis(x) ? { disabled: true } : {}) })) : [],
      undo: !!u && !dis(u), redo: !!r && !dis(r),
    };
  }, kk);
  const compact = s => ({ items: s.items.length, titles: s.items, itemSelected: s.itemSelected, toast: s.toast || undefined, undo: s.undo, redo: s.redo, blockOnPage: s.blockOnPage });
  // numbers to compare before / after an action
  const metrics = kk => page.evaluate(kk => {
    const e = document.querySelector(__anat.sel(kk)); if (!e) return { gone: true };
    const n = s => e.querySelectorAll(s).length;
    return { blocks: document.querySelectorAll(__anat.S.blocks).length, hang: n('tr'), o: n('td,th'), li: n('li'), muc: n(__anat.S.item), anh: n('img'), svg: n('svg:not(.ico)'), chu: (e.innerText || '').trim().length, lop: e.className.replace(new RegExp('\\s*' + __anat.S.stateClass + '\\b', 'g'), '').trim(), kieu: e.getAttribute('style') || '', cot: getComputedStyle(e.querySelector(__anat.S.item) || e).gridTemplateColumns || '' };
  }, kk);
  const diff = (a, b) => { const d = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) d[k] = a[k] + ' → ' + b[k]; return d; };
  const barBtn = (action, label, k) => page.evaluate(([a, l, kk]) => { const bar = document.querySelector(__anat.S.bar); if (!bar) return 'no-bar'; const b = [...bar.querySelectorAll('[data-action="' + a + '"]')].find(x => (!l || (x.getAttribute('aria-label') || '').startsWith(l)) && (!kk || x.dataset.k === kk)); if (!b) return 'none'; if (b.disabled || b.getAttribute('aria-disabled') === 'true') return 'disabled'; b.click(); return 'ok'; }, [action, label, k]);
  // select the whole block (no item): try a few points near its edge
  const selectBlock = async kk => {
    await closeAll(); const loc = page.locator(SEL(kk)).first(); const box = await loc.boundingBox();
    for (const [x, y] of [[3, 3], [box.width - 3, 3], [3, box.height - 3], [box.width - 3, box.height - 3], [box.width / 2, 2]]) {
      await loc.click({ position: { x, y }, force: true }); await W(250);
      const s = await snap(kk); if (s.selected && s.itemSelected < 0) return;
    }
  };
  const selectItem = async (kk, i) => {
    const it = page.locator(ITEMS(kk)).nth(i); const t = it.locator(__anat.S.text).first();
    if (await t.count()) { await t.dblclick({ force: true }); await W(250); await page.keyboard.press('Escape'); await W(200); } else { await it.click({ force: true, position: { x: 4, y: 4 } }); await W(200); }
  };
  const pickType = async label => {
    await barBtn(A.menu, '', A.typeMenu); await W(500);
    const ok = await page.evaluate(l => { const m = document.querySelector(__anat.S.menu); if (!m) return false; const els = [...m.querySelectorAll('button,[role=menuitem],[data-action]')].filter(x => x.offsetParent !== null); const t = x => (x.getAttribute('aria-label') || x.textContent || '').trim(); const b = els.find(x => t(x) === l) || els.find(x => t(x).startsWith(l)); if (!b) return false; b.click(); return true; }, label);
    await W(700); return ok;
  };
  const menuOptions = async k => {
    await closeAll(); const r = await barBtn(A.menu, '', k); if (r !== 'ok') return { error: r }; await W(500);
    const o = await page.evaluate(() => { const m = document.querySelector(__anat.S.menu) || document.querySelector(__anat.S.menuAlt || __anat.S.menu); if (!m) return null;
      const all = [...m.querySelectorAll('button,[role=menuitem],[role=option],[data-action]')].filter(x => x.offsetParent !== null);
      const lab = x => (x.getAttribute('aria-label') || x.getAttribute('data-mtip') || x.title || x.innerText || x.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50);
      const list = all.map(x => ({ label: lab(x), action: x.dataset.action, id: x.dataset.id || x.dataset.k || x.dataset.v || undefined, on: x.getAttribute('aria-checked') === 'true' || x.getAttribute('aria-pressed') === 'true' || x.classList.contains('is-on') || x.classList.contains('on') || undefined })).filter(x => x.label);
      return { total: list.length, options: list.slice(0, 40) }; });
    await closeAll(); return o;
  };
  const dialogInfo = () => page.evaluate(() => { const d = document.querySelector(__anat.S.dialog); if (!d || d.offsetParent === null && getComputedStyle(d).display === 'none') return null; const t = d.querySelector('h1,h2,h3,.dlg-t,.dlg-h'); return { title: ((t || d).textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70) }; });
  const ptPerPxNow = () => C.scale ? page.evaluate(sc => { const s = document.querySelector(sc.selector); return s ? sc.ref / s.getBoundingClientRect().width : null; }, C.scale) : Promise.resolve(null);

  // K5: controls that are visible but sit outside the viewport or at the corner (0,0): a floating layer that lost its anchor
  const offscreen = sel => page.evaluate(sel => [...document.querySelectorAll(sel)].filter(x => { const q = x.getBoundingClientRect(); return q.width > 0 && q.height > 0 && getComputedStyle(x).visibility !== 'hidden' && x.offsetParent !== null && (q.right <= 0 || q.bottom <= 0 || q.left >= innerWidth || q.top >= innerHeight || (q.left <= 1 && q.top <= 1)); }).map(x => (x.getAttribute('aria-label') || x.textContent || x.className).trim().slice(0, 40) + ' @' + Math.round(x.getBoundingClientRect().left) + ',' + Math.round(x.getBoundingClientRect().top)), sel);
  Object.assign(H, { toastOff, closeAll, tryDo, KK, SEL, ITEMS, fresh, snap, metrics, barBtn, selectBlock, selectItem, pickType, offscreen });

  for (const unitId of unitIds) {
    const U = UNITS[unitId]; log('#### ' + unitId + ' ' + U.title);
    const out = { unit: unitId, title: U.title, app: C.app || '', ds: DS_LABEL, generated: new Date().toISOString().slice(0, 10), variants: [], interactions: [], warnings: [], stateClass: S.stateClass };
    const IA = out.interactions; const rec = (id, doText, result) => { IA.push({ id, do: doText, result }); log('  ' + id, JSON.stringify(result).slice(0, 150)); };
    H.rec = rec; H.warn = (where, list) => { if (list && list.length) out.warnings.push({ where, items: list }); };
    try {
      for (const v of U.variants) {
        const kk = KK(v), V = { id: v.id, label: v.label, how: v.how || (v.from ? T('how.from', { label: v.fromLabel }) : T('how.add')) };
        log('== ' + v.id);
        await fresh(v); await selectBlock(kk);
        const ppx = await ptPerPxNow();
        if (ppx) V.slide = { note: T('scaleNote', { unit: C.scale.unit, ref: C.scale.ref }), unit: C.scale.unit, ref: C.scale.ref, ptPerPx: +ppx.toFixed(4) };
        V.root = await page.evaluate(([k, p]) => { const e = document.querySelector(__anat.sel(k)); return { class: e.className, role: e.getAttribute('role'), tabindex: e.getAttribute('tabindex'), draggable: e.draggable, ariaLabel: e.getAttribute('aria-label') }; }, [kk, ppx]);
        V.tree = await page.evaluate(([k, p]) => window.__anat.tree(document.querySelector(__anat.sel(k)), p), [kk, ppx]);
        const s0 = await snap(kk); V.initial = { items: s0.items.length, titles: s0.items }; V.barOnBlock = s0.bar;
        H.warn(v.id + ': block toolbar', await offscreen(S.bar + ' button'));
        V.hiddenControls = await page.evaluate(k => [...new Set([...document.querySelectorAll(__anat.sel(k) + ' button')].filter(b => getComputedStyle(b).display === 'none').map(b => b.className + ' [' + (b.dataset.action || '') + '] ' + (b.getAttribute('aria-label') || '')))], kk);
        // the menus of the block toolbar: list the options
        V.menus = {};
        for (const k of [...new Set(s0.bar.filter(b => b.action.startsWith(A.menu + ':')).map(b => b.action.slice(A.menu.length + 1)))]) {
          await selectBlock(kk); V.menus[k] = await tryDo(() => menuOptions(k));
        }
        // sweep each toolbar button (not menu, delete, duplicate): press once on a new block and measure; add / increase buttons repeat until disabled
        V.actions = [];
        const todo = []; const seen = new Set();
        for (const b of s0.bar) { if (new RegExp('^(' + [A.menu, A.del, A.dup].join('|') + ')').test(b.action) || seen.has(b.action + b.label)) continue; seen.add(b.action + b.label); todo.push(b); }
        for (const b of todo) {
          await tryDo(async () => {
            await fresh(v); await selectBlock(kk); await toastOff();
            const before = await metrics(kk); const grow = new RegExp(A.grow).test(b.label); let clicks = 0, last = 'ok', res;
            for (; clicks < (grow ? 12 : 1); clicks++) { last = await barBtn(b.action, b.label.slice(0, 12)); if (last !== 'ok') break; await W(350); if (await dialogInfo()) { clicks++; break; } if ((await snap(kk)).toast) { clicks++; break; } }
            const dlg = await dialogInfo(), s = await snap(kk), after = await metrics(kk);
            res = { action: b.action, label: b.label, clicks, stop: last !== 'ok' ? last : (grow && clicks >= 12 ? T('noLimit12') : undefined), effect: diff(before, after), dialog: dlg || undefined, toast: s.toast || undefined, barAfter: s.bar.filter(x => x.disabled).map(x => x.label) };
            await closeAll(); await toastOff(); V.actions.push(res); log('   act ' + b.action + ' ' + JSON.stringify(res.effect).slice(0, 100));
          }).then(r => r && r.error && V.actions.push({ action: b.action, label: b.label, error: r.error }));
        }
        out.variants.push(V);
      }
      // ---- generic actions on each block ----
      for (const v of U.variants) {
        const kk = KK(v); const P = id => id + '.' + v.id;
        // edit text in place (when the block has editable text)
        await fresh(v); await selectBlock(kk);
        const tx = page.locator(SEL(kk) + ' ' + S.text).first();
        if (await tx.count()) {
          await tx.dblclick({ force: true }); await W(300);
          const a = await page.evaluate(() => { const e = document.activeElement; return { editable: e.isContentEditable, field: e.dataset.bt, class: String(e.className).slice(0, 60) }; });
          rec(P('text.dblclick'), T('do.textDblclick', { label: v.label }), { ...a, bar: (await snap(kk)).bar.map(b => b.label) });
          await page.keyboard.press('Control+A'); await page.keyboard.type(T('sample')); await page.mouse.click(640, 70); await W(300);
          rec(P('text.type-blur'), T('do.textType', { text: T('sample') }), await page.evaluate(k => ({ text: (document.querySelector(__anat.sel(k) + ' ' + __anat.S.text) || {}).textContent, blockOnPage: !!document.querySelector(__anat.sel(k)) }), kk));
          await selectBlock(kk); await page.locator(SEL(kk) + ' ' + S.text).first().dblclick({ force: true }); await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace'); await page.mouse.click(640, 70); await W(300);
          rec(P('text.clear-blur'), T('do.textClear'), await page.evaluate(k => { const e = document.querySelector(__anat.sel(k) + ' ' + __anat.S.text); return e ? { text: e.textContent, placeholder: e.getAttribute('data-ph'), blockOnPage: true } : { blockOnPage: !!document.querySelector(__anat.sel(k)) }; }, kk));
        }
        // duplicate, delete by button and by key, undo, redo
        await fresh(v); await selectBlock(kk); const b0 = (await snap(kk)).blocks;
        const dr = await barBtn(A.dup); await W(400); const s1 = await snap(kk);
        if (dr === 'ok') { await page.keyboard.press('Control+z'); await W(400); const s2 = await snap(kk); rec(P('block.dup-undo'), T('do.dupUndo'), { click: dr, blocksBefore: b0, blocksAfterDup: s1.blocks, blocksAfterUndo: s2.blocks }); }
        else rec(P('block.dup-undo'), T('do.dup'), { click: dr === 'none' ? T('res.noDup') : dr });
        await fresh(v); await selectBlock(kk); const c0 = (await snap(kk)).blocks;
        const xr = await barBtn(A.del); await W(400); const t1 = await snap(kk);
        await page.keyboard.press('Control+z'); await W(500); const t2 = await snap(kk);
        await page.keyboard.press('Control+Shift+z'); await W(400); const t3 = await snap(kk);
        rec(P('block.delete-undo-redo'), T('do.delUndoRedo'), { click: xr, blocksBefore: c0, afterDelete: t1.blocks, afterUndo: t2.blocks, afterRedo: t3.blocks, blockOnPageAfterRedo: t3.blockOnPage });
        await fresh(v); await selectBlock(kk); await page.keyboard.press('Delete'); await W(400);
        rec(P('key.delete'), T('do.keyDelete'), { blockOnPage: (await snap(kk)).blockOnPage });
      }
      // ---- blocks with items: add, delete, duplicate, keys ----
      for (const v of U.variants) {
        const kk = KK(v); const P = id => id + '.' + v.id;
        await fresh(v); await selectBlock(kk); const n0 = (await snap(kk)).items.length; if (n0 < 2) continue;
        await selectItem(kk, 1); const sb = await snap(kk);
        rec(P('item.select'), T('do.itemSelect'), { itemSelected: sb.itemSelected, bar: sb.bar.map(b => b.label + (b.disabled ? T('off') : '')) });
        const add = async (dir, id) => { await fresh(v); await selectBlock(kk); await selectItem(kk, 1); const bar = (await snap(kk)).bar; const real = bar.find(b => b.action === A.itemAdd && new RegExp(dir).test(b.label)); const r = real ? await barBtn(A.itemAdd, real.label) : 'none'; await W(500); rec(P(id), T('do.itemAdd', { label: real ? real.label : T('addFallback', { dir }) }), { button: real ? real.label : null, click: r, ...compact(await snap(kk)) }); };
        await add(A.after, 'item.add-after'); await add(A.before, 'item.add-before');
        // up to the limit
        await fresh(v); await selectBlock(kk); await selectItem(kk, 0);
        let n = 0, res = 'ok', last; for (; n < 30; n++) {
          const bar = (await snap(kk)).bar; const ad = bar.find(b => b.action === A.itemAdd && new RegExp(A.after).test(b.label)); if (!ad) { res = T('res.noAdd'); break; }
          if (ad.disabled) { res = T('res.disabled'); last = ad.label; break; }
          await barBtn(A.itemAdd, ad.label); await W(300); const s = await snap(kk); if (s.toast) { res = T('res.toast'); last = s.toast; break; }
          if (s.itemSelected < 0) await selectItem(kk, s.items.length - 1);
        }
        const f = await snap(kk); rec(P('item.add-to-limit'), T('do.addToLimit'), { finalItems: f.items.length, clicks: n, stop: res === 'ok' ? T('res.noLimit', { n }) : res, detail: last, toast: f.toast || undefined });
        // delete items until it stops
        await fresh(v); await selectBlock(kk); const dl = [];
        for (let i = 0; i < 6; i++) { const s = await snap(kk); if (!s.blockOnPage) { dl.push({ blockRemoved: true }); break; } if (s.itemSelected < 0) { await selectBlock(kk); await selectItem(kk, 0); }
          const del = (await snap(kk)).bar.find(b => b.action === A.itemDel); if (!del) { dl.push({ step: i, noDeleteButton: true }); break; }
          const r = await barBtn(A.itemDel); await W(350); const t = await snap(kk); dl.push({ step: i, label: del.label, disabled: !!del.disabled, click: r, itemsAfter: t.items.length, toast: t.toast || undefined, blockOnPage: t.blockOnPage }); if (r !== 'ok') break; await toastOff(); }
        rec(P('item.delete-to-min'), T('do.delToMin'), dl);
        // keys and duplicate an item
        await fresh(v); await selectBlock(kk); await selectItem(kk, 1);
        await page.keyboard.press('Alt+ArrowRight'); await W(300); const k1 = (await snap(kk)).items; await page.keyboard.press('Alt+ArrowLeft'); await W(300); const k2 = (await snap(kk)).items;
        rec(P('key.alt-arrow'), T('do.altArrow'), { before: sb.items, afterAltRight: k1, afterAltLeft: k2 });
        await page.keyboard.press('Delete'); await W(300); rec(P('key.delete-item'), T('do.keyDeleteItem'), compact(await snap(kk)));
        await page.keyboard.press('Control+z'); await W(300); rec(P('undo.after-delete-item'), 'Ctrl+Z', compact(await snap(kk)));
        await fresh(v); await selectBlock(kk); await selectItem(kk, 0); const dr = await barBtn(A.itemDup); await W(400); rec(P('item.duplicate'), T('do.itemDup'), { click: dr, ...compact(await snap(kk)) });
        // hover over an item: the floating layer
        await fresh(v); await selectBlock(kk); await page.locator(ITEMS(kk)).nth(1).hover({ force: true }); await W(400);
        rec(P('item.hover'), T('do.hover'), await page.evaluate(() => { const r = document.querySelector(__anat.S.hover); return r ? [...r.querySelectorAll('button')].map(b => { const q = b.getBoundingClientRect(); return { label: b.getAttribute('aria-label'), disabled: b.disabled, at: Math.round(q.x) + ',' + Math.round(q.y) }; }) : null; }));
        H.warn(v.id + ': hover layer', await offscreen(S.hover + ' button'));
      }
      // ---- unit-specific probes: functions of the adapter (C.extra[name]) that return {do, result} or call H.rec ----
      for (const ex of U.extra || []) {
        if (!C.extra || !C.extra[ex]) { log('no probe ' + ex + ' in the adapter'); continue; }
        const r = await tryDo(() => C.extra[ex](H, U));
        if (r && r.error) rec(ex, ex, r);
      }
    } catch (e) { out.incomplete = String(e.message).split('\n')[0]; log('ERROR ' + unitId + ': ' + out.incomplete); }
    out.pageErrors = errors.filter(e => !/font/i.test(e));
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, unitId + '.json'), JSON.stringify(out, null, 1));
    log('Wrote ' + path.join(OUT, unitId + '.json') + (out.incomplete ? ' (' + T('incomplete') + ': ' + out.incomplete + ')' : ''));
  }
  await browser.close();
})().catch(e => { console.error('ERROR', e.stack || e.message); process.exit(1); });
