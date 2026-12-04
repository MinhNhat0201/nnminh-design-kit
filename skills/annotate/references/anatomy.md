# Block anatomy: the adapter

`skills/annotate/scripts/anatomy/` measures an editable or interactive component of a running prototype (Playwright) and writes `anatomy/<unit>.json` plus a readable `.md`. The scripts know nothing about your app: a project file, the **adapter** `anatomy.config.js` (CommonJS), says where the prototype is, how to reach a sample state, how to add a block, and which selectors and button names to use.

```
NODE_PATH=$(npm root -g) node skills/annotate/scripts/anatomy/anatomy.js --config <project>/anatomy.config.js [--out <folder>] [--lang vi|en] <unit> [<unit> ...]
node skills/annotate/scripts/anatomy/render.js <unit> <anatomy folder> [--lang vi|en]
```

The prototype is served from `root` with `page.route` (no port). One run reaches the sample state once, then measures each unit; a unit takes a few minutes. `pkg.json > anatomy` names the output folder so `pkg.py finalize` copies it into the package.

## The adapter

| Key | Meaning |
|---|---|
| `app`, `lang`, `root`, `out`, `dsLabel` | App id for the data; language of the texts; project root (default cwd); output folder; label of the DS in the files (default `ds.json` label + version) |
| `ds` | path of `ds.json` (relative to `root`): `tokens.roles` and `tokens.scale` decide which token names are reported |
| `start`, `viewport`, `reset` | page opened first (`/apps/x/index.html`), viewport (default 1280×900), `false` to keep storage |
| `scale` | `{ selector, unit, ref }`: converts px to the reference unit of the design (1 pt = 1/960 of the slide width: `ref: 960`); leave out for px only |
| `sel` | selectors, see below |
| `act` | names of the toolbar buttons (`data-action` values), see below |
| `units` | `{ '<unit>': { title, variants: [{ id, label, cls?, search?, from?, fromLabel?, how? }], extra?: ['<probe>'] } }`. `id` is what `addBlock` receives; `cls` is the class key when it differs; `from` + `fromLabel`: a variant reachable only by changing the type of another (the engine picks it in the type menu) |
| `setup(page, helpers)` | once: reach a state with sample content |
| `closeAll(page)` | close dialogs, menus and popovers between probes |
| `addBlock(page, variant, H)` | add the block the way a user does, on a clean page. `H` = `{ page, W (wait), toastOff, pickType, tryDo, snap, ... }` |
| `extra` | `{ '<probe>': async (H, unit) => ... }` unit-specific probes; call `H.rec(id, text, result)` to record |

`sel` (`{k}` = the class key of the block): `block` (`.x-blk.x-blk-{k}`), `blocks`, `item`, `itemAttr`, `itemTitle`, `text`, `selClass`, `itemSelClass`, `stateClass` (regex of state classes ignored when comparing classes), `bar` (the toolbar of the selected block), `overlay` (regex of the block's overlay children, left out of the tree), `undo`, `redo`, `menu`, `menuAlt`, `toast`, `toastBox`, `dialog`, `hover` (the floating layer shown when hovering an item), `keepAttrs` (attributes recorded in the tree).

`act`: `menu` (a button with `data-k` opens a menu: `<menu>:<k>`), `typeMenu` (the `data-k` of the menu that changes the block type), `itemAdd`, `itemDel`, `itemDup`, `dup`, `del`, `grow` (regex of the labels of buttons pressed until they stop), `after`, `before` (regexes of the add-item labels). The controls are read through `data-action`, `data-k` and `data-id`.

## What is measured

Per variant: root attributes; element tree (editable, draggable, hidden, styles in the reference unit with token names); toolbar buttons; options of each menu; for each button pressed once on a new block, the change in counts (rows, cells, items, images, text length, class, grid) and the dialog or toast it opens, add and increase buttons repeated until they stop (at most 12); controls hidden with `display:none` inside the block. Per block: double-click edits in place, typing and clearing text, duplicate then undo, delete then undo then redo, Delete key. Blocks with items: select an item, add before and after, add to the limit (at most 30), delete to the minimum, Alt+arrow, Delete on an item, duplicate an item, hover layer. Warnings: controls visible but outside the viewport or at the corner.

## Rules
- Only measured values. A probe that could not run is `incomplete` in the data and in the `.md`; say it in the report.
- One sample state, one viewport, light mode: say it. The files are not a specification; they sit under the BA rules and a difference is a question.
- Not covered yet: drag and drop, state that depends on a multi-step flow (the adapter's `extra` probes can add them).
