# Site motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add load and scroll animation to the landing page (`site/index.html`) with Motion, in the style of the owner's portfolio.

**Architecture:** A self-hosted 9 KB bundle of Motion's `animate` (from `motion/mini`) and `inView` sets `window.Motion`. A head script adds `html.js-motion` only when motion is allowed; CSS hides the animated elements only under that class; one inline script at the end of `<body>` animates them in and marks each finished element with `.mo-in` so the hidden rule no longer matches. A timer removes `js-motion` if the bundle never loaded, so content always shows.

**Tech Stack:** Motion 15.0.1 (MIT), esbuild (build only, not committed), plain HTML/CSS/JS, Playwright (`require('playwright')`) for tests.

**Spec:** `docs/superpowers/specs/2026-12-05-site-motion-design.md`

## Global Constraints

- Motion version: exactly `motion@15.0.1`; bundle uses `animate` from `motion/mini` and `inView` from `motion` only; target size 9 KB raw / about 3.5 KB gzip (fail above 12 KB raw).
- Look: from `opacity 0`, `filter blur(12px)`, `translateY(10px)` to sharp and in place; duration `0.8` s; ease `[0.22, 1, 0.36, 1]`; hero stagger `0.07` s per element; scroll blocks stagger `0.08` s among blocks entering in the same frame; scroll trigger margin `"0px 0px -6% 0px"`, each element once.
- Skill flow cards reveal in DOM order (equals step order 1 to 17), per-card delay `min(0.09, 1.5 / n)` s so the whole diagram finishes within about 1.5 s plus 0.8 s.
- Motion is off (final state at once, no `js-motion`) when `prefers-reduced-motion: reduce`, or the URL has `motion=off`, or `IntersectionObserver` is missing.
- Fail-safe: `2500` ms after `DOMContentLoaded`, if `window.Motion` is undefined, remove `js-motion`.
- No change to layout, copy, i18n keys, theme switch or FAQ. No CDN. No new files under `site/` other than `site/assets/motion-mini.js`.

## Review Focus

- Deep link `/#faq` (page opens scrolled to the bottom): the target section must be visible, earlier sections must reveal when scrolled back to.
- Print: all content visible (`@media print` overrides the hidden state).
- Bundle blocked or failing to load: content visible after the fail-safe, no console error.
- Reduced motion: final state immediately, no running animations.
- Switching EN/VI after reveal: text changes, nothing re-hides or re-animates.

---

### Task 1: Test harness (failing first)

**Files:**
- Create: `tests/site-motion.js`

**Interfaces:**
- Produces: `node tests/site-motion.js` exits 0 when all checks pass, 1 otherwise; prints one `PASS`/`FAIL name` line per check. URL under test: `file://<repo>/site/index.html` (optionally `?motion=off`).

- [ ] **Step 1: Write the checks** (Playwright chromium, `require('playwright')`, helper `visible(page, sel)` returns true when every matching element has computed opacity `1` and filter `none`):
  - `bundle exposes animate and inView`: `typeof window.Motion.animate === 'function' && typeof window.Motion.inView === 'function'`.
  - `motion on: below-fold block starts hidden`: with motion allowed, 300 ms after load `#faq .head` has opacity `0` (a `js-motion` class is on `<html>`).
  - `motion on: hero animates in`: within 3 s `.hero .wrap > h1`, `.lede`, `.actions` are `visible` and carry class `mo-in`.
  - `scroll reveals sections`: scroll `#faq` into view, within 3 s `#faq .head` and `#faq .faq` are `visible`.
  - `flow cards reveal in order`: scroll `.flowmap` into view; within 5 s all `.flowmap .fm-grid > li` and `.flowmap .fm-loop > li` are `visible`; `.fm-n` of step 1 starts before step 13 (compare `getAnimations()` start or recorded reveal order via `data-mo-order` set by the init script).
  - `motion=off: final state at once`: `?motion=off` has no `js-motion` and `visible` for `#faq .head` immediately.
  - `reduced motion: final state at once`: context with `reducedMotion: 'reduce'`, same assertion.
  - `bundle blocked: fail-safe`: route `**/motion-mini.js` to abort; after 3.5 s `#faq .head` is `visible`; no `pageerror`.
  - `deep link /#faq`: open `index.html#faq`; within 3 s `#faq .head` is `visible`.
  - `print shows everything`: `page.emulateMedia({ media: 'print' })` then `#faq .head` opacity `1`.
  - `language switch keeps content`: after reveal, click the VI button; `#faq .head` stays `visible` and its text changes.
  - `no horizontal overflow at 390px` and `no console errors` on the motion-on load.
- [ ] **Step 2: Run it to verify it fails**

Run: `node tests/site-motion.js`
Expected: exit 1; `bundle exposes animate and inView` and `motion on: below-fold block starts hidden` print `FAIL`.

- [ ] **Step 3: Commit**

```bash
git add tests/site-motion.js
git commit -m "test: site motion checks (failing)"
```

### Task 2: Vendor the Motion bundle

**Files:**
- Create: `site/assets/motion-mini.js`

**Interfaces:**
- Produces: global `window.Motion = { animate, inView }` (IIFE, minified, no other globals). `animate(el, keyframes, options)` returns controls with a `finished` promise; `inView(el, onStart, { margin })` returns a `stop()` function.

- [ ] **Step 1: Build it** in a scratch directory: `npm i motion@15.0.1 esbuild`, entry `import { animate } from "motion/mini"; import { inView } from "motion"; window.Motion = { animate, inView };`, then `npx esbuild entry.js --bundle --minify --format=iife --banner:js="/* motion@15.0.1 (MIT) animate+inView. Rebuild: esbuild entry.js --bundle --minify --format=iife; entry: animate from motion/mini, inView from motion, assigned to window.Motion */" --outfile=<repo>/site/assets/motion-mini.js`.
- [ ] **Step 2: Verify size**

Run: `wc -c site/assets/motion-mini.js`
Expected: under 12000 bytes.

- [ ] **Step 3: Commit**

```bash
git add site/assets/motion-mini.js
git commit -m "site: vendor Motion animate + inView (9 KB)"
```

### Task 3: Wire up the page

**Files:**
- Modify: `site/index.html` (head: after the theme/lang script at line 15 to 25; CSS: before the `@media (prefers-reduced-motion: reduce)` line 169 block; end of `<body>`: before the existing inline script that defines `VI`)

**Interfaces:**
- Consumes: `window.Motion` from Task 2.
- Produces: `html.js-motion` (present only when motion allowed); class `.mo-in` on every finished element; attribute `data-mo-order="<n>"` on flow items, set when each starts.

- [ ] **Step 1: Head gate** (new inline script): add `js-motion` to `<html>` unless `matchMedia("(prefers-reduced-motion: reduce)").matches`, or `location.search` matches `/[?&]motion=off\b/`, or `!("IntersectionObserver" in window)`; wrap in try/catch and treat an error as "off".
- [ ] **Step 2: CSS** (single block): under `html.js-motion`, `opacity: 0` for these selectors when not `.mo-in`: `.hero > .wrap > *`, `.sec > .wrap > *:not(:has(.flowmap))`, `.flowmap .fm-ctx`, `.flowmap .fm-zone-h`, `.flowmap .fm-grid > li`, `.flowmap .fm-loop > li`. Add `@media print { html.js-motion … { opacity: 1 !important; } }` with the same selectors.
- [ ] **Step 3: Script tag and init.** Add `<script src="assets/motion-mini.js" defer></script>` and an inline script that on `DOMContentLoaded`:
  - defines `reveal(el, delay)`: `Motion.animate(el, { opacity: [0, 1], filter: ["blur(12px)", "blur(0px)"], transform: ["translateY(10px)", "none"] }, { duration: 0.8, ease: [0.22, 1, 0.36, 1], delay })`, and on `finished` adds `mo-in` and removes inline `opacity`, `filter`, `transform`;
  - hero: reveals `.hero > .wrap > *` with delay `i * 0.07`;
  - blocks: for each `.sec > .wrap > *:not(:has(.flowmap))`, `inView(el, …, { margin: "0px 0px -6% 0px" })`, reveal once with delay `n++ * 0.08` where `n` resets in the next `requestAnimationFrame`; call the returned `stop()` after the first start;
  - flow: `inView` on `.flowmap`; on first entry reveal its targets (selector list from Step 2) in DOM order with delay `i * Math.min(0.09, 1.5 / count)` and set `data-mo-order`;
  - fail-safe: `setTimeout(() => { if (!window.Motion) document.documentElement.classList.remove("js-motion") }, 2500)`; do nothing at all when `js-motion` is absent.
- [ ] **Step 4: Run the checks**

Run: `node tests/site-motion.js`
Expected: every line `PASS`, exit 0.

- [ ] **Step 5: Commit**

```bash
git add site/index.html
git commit -m "site: load and scroll reveal with Motion"
```

### Task 4: Docs and final verification

**Files:**
- Modify: `site/CONTENT.md` (add a short "Motion" note under the layout notes: what animates, the `?motion=off` switch, reduced-motion behaviour, bundle location and rebuild comment)

- [ ] **Step 1: Write the note** (about six lines, no new copy strings).
- [ ] **Step 2: Visual check** with Playwright screenshots at 1280 px and 390 px, dark and light, EN and VI, with `?motion=off` for final state and mid-animation (about 300 ms after scrolling the flow into view); confirm no layout shift between mid and final state and the diagram looks identical to before once finished.
- [ ] **Step 3: Run** `node tests/site-motion.js` and `python3 tests/e2e.py` (the latter must be unaffected; if it needs unavailable tools, say so).
- [ ] **Step 4: Commit and push**

```bash
git add site/CONTENT.md
git commit -m "docs: site motion note"
git push -u origin claude/wizardly-galileo-goiwpl
```
