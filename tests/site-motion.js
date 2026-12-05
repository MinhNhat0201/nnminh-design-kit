// Site motion checks: node tests/site-motion.js   (needs playwright + chromium)
// Exit 0 when every check passes, 1 otherwise. One PASS/FAIL line per check.
const { chromium } = require('playwright');
const path = require('path');

const URL = 'file://' + path.resolve(__dirname, '..', 'site', 'index.html');
const results = [];

async function check(name, fn) {
  try { await fn(); results.push([true, name]); console.log('PASS ' + name); }
  catch (e) { results.push([false, name]); console.log('FAIL ' + name + ' :: ' + String(e.message || e).split('\n')[0]); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// True when every element matching sel is fully shown (opacity 1, no filter)
const shown = (page, sel) => page.$$eval(sel, (els) => els.length > 0 && els.every((e) => {
  const cs = getComputedStyle(e); return cs.opacity === '1' && cs.filter === 'none';
}));
async function waitShown(page, sel, timeout = 4000) {
  await page.waitForFunction((s) => {
    const els = [...document.querySelectorAll(s)];
    return els.length > 0 && els.every((e) => { const cs = getComputedStyle(e); return cs.opacity === '1' && cs.filter === 'none'; });
  }, sel, { timeout });
}
const jump = (page, sel) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ behavior: 'instant', block: 'start' }), sel);

(async () => {
  const browser = await chromium.launch();
  const open = async (opts = {}, url = URL, pre) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
    if (pre) await pre(page);
    await page.goto(url);
    return page;
  };

  await check('bundle exposes animate and inView', async () => {
    const p = await open();
    await p.waitForFunction(() => window.Motion && typeof window.Motion.animate === 'function' && typeof window.Motion.inView === 'function', null, { timeout: 3000 });
    await p.context().close();
  });

  await check('motion on: below-fold block starts hidden', async () => {
    const p = await open();
    await p.waitForTimeout(300);
    assert(await p.evaluate(() => document.documentElement.classList.contains('js-motion')), 'html has no js-motion class');
    assert(await p.$eval('#faq .head', (e) => getComputedStyle(e).opacity) === '0', '#faq .head is not hidden before scroll');
    await p.context().close();
  });

  await check('motion on: hero animates in and is marked mo-in', async () => {
    const p = await open();
    await p.waitForFunction(() => { const els = [...document.querySelectorAll('.hero > .wrap > *')]; return els.length === 3 && els.every((e) => e.classList.contains('mo-in')); }, null, { timeout: 4000 });
    await waitShown(p, '.hero > .wrap > *');
    await p.context().close();
  });

  await check('scroll reveals sections', async () => {
    const p = await open();
    await jump(p, '#faq');
    await waitShown(p, '#faq .head, #faq .faq');
    await p.context().close();
  });

  await check('flow cards reveal in step order', async () => {
    const p = await open();
    await jump(p, '.flowmap');
    const sel = '.flowmap .fm-grid > li, .flowmap .fm-loop > li';
    await waitShown(p, sel, 7000);
    const [first, last] = await p.evaluate(() => {
      const order = (name) => Number([...document.querySelectorAll('.fm-name')].find((n) => n.textContent === name).closest('.fm-grid > li, .fm-loop > li').dataset.moOrder);
      return [order('brief'), order('verify')];
    });
    assert(Number.isFinite(first) && Number.isFinite(last) && first < last, 'data-mo-order missing or out of order: ' + first + ', ' + last);
    await p.context().close();
  });

  await check('motion=off: final state at once', async () => {
    const p = await open({}, URL + '?motion=off');
    assert(!(await p.evaluate(() => document.documentElement.classList.contains('js-motion'))), 'js-motion present');
    assert(await shown(p, '#faq .head'), '#faq .head not shown');
    await p.context().close();
  });

  await check('reduced motion: final state at once', async () => {
    const p = await open({ reducedMotion: 'reduce' });
    assert(!(await p.evaluate(() => document.documentElement.classList.contains('js-motion'))), 'js-motion present');
    assert(await shown(p, '#faq .head'), '#faq .head not shown');
    assert(await p.evaluate(() => document.getAnimations().length === 0), 'animations are running');
    await p.context().close();
  });

  await check('bundle blocked: fail-safe shows content, no errors', async () => {
    const p = await open({}, URL, (pg) => pg.route('**/motion-mini.js', (r) => r.abort()));
    await p.waitForTimeout(3500);
    assert(await shown(p, '#faq .head'), '#faq .head still hidden after fail-safe');
    assert(await shown(p, '.hero > .wrap > *'), 'hero still hidden after fail-safe');
    assert(p.errors.filter((e) => !/ERR_FAILED|Failed to load resource/i.test(e)).length === 0, 'page errors: ' + p.errors.join(' | '));
    await p.context().close();
  });

  await check('slow bundle: fail-safe shows content before it arrives, and it stays shown after', async () => {
    const p = await open({}, URL, (pg) => pg.route('**/motion-mini.js', async (r) => { await new Promise((res) => setTimeout(res, 6000)); try { await r.continue(); } catch (e) {} }));
    await p.waitForTimeout(3500);
    assert(await shown(p, '.hero > .wrap > *'), 'hero still hidden 3.5 s into a slow bundle');
    assert(await shown(p, '#faq .head'), '#faq .head still hidden 3.5 s into a slow bundle');
    await p.waitForTimeout(4500);
    assert(await shown(p, '.hero > .wrap > *') && await shown(p, '#faq .head'), 'content hidden again after the late bundle arrived');
    assert(await p.evaluate(() => document.getAnimations().length === 0), 'late bundle started animations after the fail-safe');
    await p.context().close();
  });

  await check('deep link /#faq shows the target section', async () => {
    const p = await open({}, URL + '#faq');
    await waitShown(p, '#faq .head', 3000);
    await p.context().close();
  });

  await check('print shows everything', async () => {
    const p = await open();
    await p.emulateMedia({ media: 'print' });
    assert(await p.$eval('#faq .head', (e) => getComputedStyle(e).opacity) === '1', 'hidden in print');
    await p.context().close();
  });

  await check('language switch keeps content visible', async () => {
    const p = await open();
    await jump(p, '#faq');
    await waitShown(p, '#faq .head');
    const before = await p.$eval('#faq h2', (e) => e.textContent);
    await p.click('button[data-lang="vi"]');
    await p.waitForFunction((t) => document.querySelector('#faq h2').textContent !== t, before, { timeout: 2000 });
    await p.waitForTimeout(1000);
    assert(await shown(p, '#faq .head'), '#faq .head hidden after language switch');
    await p.context().close();
  });

  await check('no horizontal overflow at 390px and no console errors', async () => {
    const p = await open({ viewport: { width: 390, height: 800 } });
    for (const s of ['#features', '#process', '#console', '#skills', '#install', '#faq']) { await jump(p, s); await p.waitForTimeout(150); }
    await p.waitForTimeout(1500);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'horizontal overflow');
    assert(p.errors.length === 0, 'errors: ' + p.errors.join(' | '));
    await p.context().close();
  });

  await browser.close();
  const failed = results.filter((r) => !r[0]).length;
  console.log(failed ? failed + ' of ' + results.length + ' checks failed' : 'all ' + results.length + ' checks passed');
  process.exit(failed ? 1 : 0);
})();
