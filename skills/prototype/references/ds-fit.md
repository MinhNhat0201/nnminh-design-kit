# DS fit: match levels and component options

One place for how an element is matched to the DS and what to do when the DS does not have it. `define` (planning), `prototype` (building) and the project `CLAUDE.md` point here.

The source of the match is `catalog.md` (or `catalog.json`) and the DS CSS, never memory.

## Match levels

| Match level | Meaning | Action |
|---|---|---|
| Available | The DS has it | Use it as is |
| Close | Compose it from existing components and variants | Use the nearest variant or compose existing components; record the remaining difference |
| Tokens only | The DS has tokens for it but no component or CSS | Gate |
| Missing | Nothing in the DS | Gate |

A layout the DS lists as a page pattern (`catalog.py patterns`) is Available.

The gate: `prototype` step 4 (for building) asks before the part is built; `define` step 5 only warns early so the user knows the workload.

## Classify what is not Available

- (a) **Missing component:** a new role (stepper, timeline, kanban card).
- (b) **Missing variant or state** of an existing component (tag with close button, input with prefix).
- (c) **Layout or interaction pattern** built only from existing components (list-detail split, command bar, drop zone).

Try composing before you call something missing. Type (c) is almost always buildable from DS components plus spacing, radius and surface tokens. Only (a) and (b) really need the DS to grow.

## Options

| Option | What you do |
|---|---|
| **A. Compose existing** (first; mark "Recommended" when the gap is small or the element is type (c)) | Use the nearest DS component or compose DS components. Nothing new. |
| **B. Local block** | Class prefix `local.prefix`, tokens only, inside a `/* <local.marker>: <name> */` block (one name per block; file location per stack in `prototype` step 5). Register it: `python3 <kit>/skills/contribute/scripts/registry.py update` (it runs `local.command.update` when the project sets one), then fill every **new and changed** entry in `local.registry` (title, kind, status, summary, where, vs_ds, decision with reason, decided_on; for a changed block also what changed and why). |
| **C. Local + proposal to the DS** | Build as B, set `status: "propose"` and fill the `proposal` block `contribute` requires (name, type, purpose, anatomy, usage rules, tokens used and missing, version bump; variants, states, reused DS components, what is really missing). Then `registry.py ack <id>`. Each later change to the block: review the proposal and `ack` again. Unverified facts → "Unconfirmed: …", never empty, never guessed. |

Accepting a proposal into the DS is not the building skill's job: `contribute` reviews it, `document` adds it to the DS, `sync` replaces the local block in apps.
