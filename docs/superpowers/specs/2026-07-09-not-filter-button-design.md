# Per-mod "Not" (exclude) button — design

**Date:** 2026-07-09
**Status:** Approved (design)

## Goal

Add a per-mod **Not** toggle to the apply-stat-filter result-row controls. Clicking it instantly
**excludes** that mod from the search (adds its stat to a trade2 `not` group and re-runs the search
in place), separate from the Apply button — the same instant model as the Corrupted quick-filter.

## Mechanics (verified live 2026-07-09)

- trade2 represents exclusion as a stat **group** `{type:'not', filters:[{id, disabled:false}]}` in
  `query.stats`. The API accepts it (POST → 200); the Vue store keeps it presence-based (empty
  `value` omitted).
- The search **form** renders each group as a `.filter-group` whose
  `.filter-group-header .filter-title-clickable` text is the group type: **"Stat Filters"** = the
  And group, **"Not"** = a Not group. Filter rows live in `.filter-group-body .filter:not(.disabled)`.
- Latent bug this surfaces: `search-panel.getActiveStatFilters()` reads filter rows across **all**
  groups in the pane, so a Not-group mod would wrongly pre-tick the *include* checkbox. Must scope
  include reads to the And group.

## UI

- A small **red Ø (no-entry) icon** toggle, 18×18, placed just **left of the enable checkbox** in the
  `.bt-apply-stat-filter` control (before it, after min/max). Every filterable mod (the existing
  `MODS_SELECTOR` set) gets one. Inactive = muted outline; active (`.bt-is-not`) = red.
- Already hidden from PoB copy: it lives inside `.bt-apply-stat-filter`, which copy-item hides.

## Behavior

- **Click Not on** → mark active, **uncheck the include checkbox + clear its min/max** on that
  control (mutually exclusive: a mod is "want" or "don't want", never both), then instantly toggle
  the `not` group via the page-bridge and re-run in place. **Click again** → remove + re-run.
- **Query-level mutual exclusion** (in the bridge, authoritative regardless of UI):
  - `toggle-not(active)`: find/create the `not` group; add/remove the stat; when adding, also drop
    it from the `and` group; drop the `not` group if it becomes empty.
  - `applyStats(...)`: when adding include filters to the `and` group, also drop those ids from any
    `not` group (so Apply-ing an include clears a conflicting Not).
- **Pre-mark on render (network-free):** read the form's Not group (new
  `search-panel.getNotStatFilters()`); mark matching mods' Not buttons active by namespace + stat
  template needle (the same matcher the include pre-tick uses). Note most Not-ed mods vanish from
  results (they're excluded), so this mainly covers the brief pre-re-run window and residual cases.
- **Failure:** if the bridge is unavailable, revert the optimistic UI and flash an error (same as the
  Corrupted quick-filter). Bridge-only (no navigation fallback) — an instant toggle shouldn't reload.

## Components touched

- `extension/page-bridge.js` — `toggleNot()` + `toggle-not` message; `applyStats()` not-group cleanup.
- `app/services/search-panel.ts` — group-aware reads: `getActiveStatFilters()` (And only) +
  `getNotStatFilters()`.
- `app/services/item-results/enhancers/apply-stat-filter.ts` — Not button render + click handler
  (`toggle-not` bridge call, mutual exclusion) + `notFormFilters`/`backfillNotFromForm` pre-mark.
- `app/styles/globals/_apply-stat-filter.scss` — `.bt-apply-stat-filter-not` + `.bt-is-not`.
- `translations/item-results/en.yaml` — `apply-stat-filter.not` tooltip + `not-error`.

## Out of scope (v1)

- Not-with-value (exclude only above/below N) — presence-based only.
- A navigation fallback for the toggle (bridge-only, matching the Corrupted filter).
