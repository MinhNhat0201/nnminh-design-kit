# Site motion: scroll and load animation with Motion

Status: approved by the owner on 2026-12-05 (short design, small change).

## Intent and why
The landing page (`site/index.html`) is static. The owner's portfolio (`nnminh-portfolio`) feels alive: content blurs in and rises on load, and blocks reveal in sequence as you scroll. The kit site should feel the same, so the page reads as one product family with the portfolio. The portfolio hand-writes this with CSS plus a small `IntersectionObserver`; the owner chose the library **Motion** for the kit site.

## Goals
- Hero elements appear in sequence on load.
- Blocks inside each section reveal once when scrolled into view.
- The Skill flow diagram reveals its cards in step order (1 to 17).
- Same look as the portfolio: from blur 12px and 10px lower to sharp in 0.8s, easing `cubic-bezier(0.22, 1, 0.36, 1)`; 70ms stagger on load, 80ms between blocks on scroll.

## Non-goals
Parallax, custom cursor, particles, smooth-scroll library, hover effects, anything that changes layout or copy.

## Anti-goals (failure even if it "works")
- Content stays hidden when JS or the library fails.
- Motion runs for visitors who set `prefers-reduced-motion`.
- Layout shifts, or EN/VI, theme switch or FAQ behave differently.

## Approaches considered
1. Motion from CDN (`motion@15` `+esm` or `dist/motion.js`): the single-file build is 205 KB raw / 70 KB gzip; the `+esm` entry pulls more modules. Rejected: heavy and a runtime dependency.
2. Hand-written CSS + `IntersectionObserver` like the portfolio: zero dependency. Not chosen because the owner picked Motion.
3. **Chosen:** Motion 15.0.1 (MIT), bundled with esbuild from `motion/mini` `animate` + `inView` only: 9 KB raw / about 3.5 KB gzip. Self-hosted, no CDN.

## Design
- New file `site/assets/motion-mini.js` (IIFE, sets `window.Motion = { animate, inView }`), loaded with `defer`. The build recipe (entry file and esbuild command) is kept in a comment at the top of that file's section in `site/CONTENT.md` or a small `site/assets/motion-mini.README.md`.
- A tiny inline script in `<head>` adds `html.js-motion` only when motion is allowed (no `prefers-reduced-motion`, and no `?motion=off`). CSS hides the to-be-animated elements only under `html.js-motion`.
- Fail-safe: a timer (about 2.5s after load) removes the hidden state if Motion did not run, so content always shows.
- Targets: hero children (load), direct children of each `.sec` (scroll), `.flowmap` cards `.fm-n` (scroll, stagger by DOM order).
- Animations use `animate(el, { opacity, filter, transform }, { duration: 0.8, ease: [0.22, 1, 0.36, 1], delay })` with `inView(..., { once })`. Cleanup after finish: remove inline styles so hover, theme and layout rules are unaffected.

## Decisions that are the builder's call
- `?motion=off` URL switch (shows the final state, for screenshots and tests).
- File name and where the build recipe lives.
- Selector details and exact stagger caps (cap the flow-diagram stagger so the whole diagram finishes in about 1.5s).

## Verification
Chromium: with motion on, elements start hidden and end at final state; with `?motion=off` and with `prefers-reduced-motion`, final state at once; with the script blocked, content shows after the fail-safe; no horizontal overflow at 390px; EN/VI and theme switch work; no console errors.
