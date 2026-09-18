# Wraeclast Market — Session Handoff

Last updated: 2026-09-18

PoE & PoE2 fork of **Better Trading** (Chrome MV3 extension enhancing pathofexile.com **trade** + **trade2**). Code in `better-trading-poe2/`. Rebranded **Wraeclast Market**. Released **v2.7.0** — Enter-to-Apply in the stat-filter boxes, a cleaner PoB copy, and the "disable the original Better Trading" notice (2.4.0→2.6.0 added roll-quality %, the Corrupted quick-filter, per-mod **Ø Not** exclude, and "Allocates …" / Mutated mod filtering — see `CHANGELOG.md`). 2.3.0 was the **Mageblood Legacy effects** tooltip; 2.2.0 carried CoE export + in-place Apply + PoE1 support.

## Current state (TL;DR)

- On branch **`master`**, `master...origin/master [ahead 17]` — NOT pushed (push only when the user asks).
- **Released as 2.7.0 (2026-09-18 session) — what went in:**
  1. `feat(apply-stat-filter)`: **Enter in any stat-filter min/max box runs Apply** (goes through the button's own click → loading guard/spinner intact; `bindEnterToApply` + `enableIfValued` in `apply-stat-filter.ts`). The mod whose box has focus is **ticked first when it holds a value** (change event fired so `bt-is-enabled` + Not-exclusivity apply); an empty box just applies what's already ticked. Plus a **"disable the original Better Trading first" compatibility notice** on 5 surfaces: `extension/changelog.html` (amber `.notice` callout under the intro + a footer line), About panel (`page.about.whats-new.compat` → `.section-note`), `README.md`, `CHANGELOG.md` (blockquote + `[Unreleased]` section), `docs/store-listing.md` ("BEFORE YOU START" paragraph).
  2. `test(apply-stat-filter)`: repaired 3 stale tests (presence-mod wrappers asserted `an('HTMLElement')` — chai reports `HTMLSpanElement`, now `instanceOf`; the spinner test still expected min pre-filled, but min starts empty since 2.2.0). `ember test --filter ApplyStatFilter` → **19/19 pass**.
  3. `fix(copy-item)` (an earlier session's WIP, committed on the user's "commit everything"): the PoB copy hides **pseudo mods** and an **"Allocates …" notable's stat block** (`findPassiveDescriptions`: class-less `<br>`-bearing child of `.item-popup__content`) so PoB doesn't double-count them. `ember test --filter CopyItem` → **10/10** (its stale "no button without Apply" test was rewritten to assert the 2.5.0 bottom-left fallback bar). CHANGELOG `[Unreleased]` → Fixed.
- Working tree is **clean** — all work is committed.
- `dist/dev` is current with master. **Live-tested by the user on the trade site 2026-09-18 — passed** (Enter→Apply with auto-tick, About-panel compat note, What's New callout, PoB copy fix).
- **Store-ready build:** **`C:\Project\BetterTradingPOE2\wraeclast-market-2.7.0.zip`** (manifest 2.7.0, production build of master from this session) — ready to upload. Re-zip after any change: prod build → scaffold prod → Compress-Archive `dist/staged/*` (see Build). **Gotcha: scaffolding `production` does NOT update `dist/dev` — run `scaffold-extension.js dev` too if testing static `extension/*` files (e.g. changelog.html, the shots) in the unpacked dev build.**
- **Web Store listing text:** `docs/store-listing.md` (title / summary / description).
- **Public landing page (live 2026-09-19): https://codex-wiki.com/wraeclast-market/** — lives in the user's portal repo `C:\Project\codex-wiki\portal\wraeclast-market\` (plain HTML + Tailwind Play CDN, EN + TH; read that repo's `CLAUDE.md`), plus a `#wraeclast-market` showcase section on the portal home page. Deploy = `git push origin main` there (Render, ~30 s) — only when the user asks. The page names no version on purpose, so releases need no portal edit; refresh its WebP screenshots (converted from `extension/shot-*`) only when the UI changes. Good candidate for the store listing's Website / homepage field.
- Verify via `npx tsc --noEmit` (only 2 known `@types` ChaiPlugin errors OK) + `ember build` + `ember test --filter` + live browser. (The old "tests can't run on Node 24" note was wrong — that's `ember exam`; `ember test` works.)

## PoE1 support (2026-06-23 session — committed, awaiting reload-test)

GGG migrated PoE1 `/trade` to PoE2's modern DOM, so most enhancers already worked on PoE1; the broken ones were fixed (see [[reference_poe1-trade-dom-and-poeninja]]):
- **equivalent-pricings**: poe.ninja retired the legacy PoE1 `currencyoverview` API; switched to the unified `/poe1/api/economy/exchange/current/overview` (same payload as PoE2 → reuses `parsePoe2Ratios`). Background query `poe-ninja-poe1`. PoE1 refs = Divine + Chaos.
- **quality-simulator**: detected jewellery by icon art path (`app/utilities/icon-category.ts`) because PoE1's first `.item-property` is "Item Level", not the base type. Added PoE1 catalyst categories (10 groups) + 20% cap; version-aware via `trade-location.version`.
- **apply-stat-filter**: navigation/fetch fallback made version-aware (`/api/trade/search` on PoE1); in-place path already worked. **item-element** ilvl now reads `[data-field="ilvl"]` (restores PoE1 max-sockets input).
- Verified each piece by running the new logic in-page against the 3 live PoE1 test searches (Mirage). **Still pending: user reloads the unpacked extension + refreshes a `/trade` tab to confirm end-to-end** (the Chrome MCP can't reload the extension).

## What v2.1.0 added (this session)

- **Quality simulator for rings & amulets** — `app/services/item-results/enhancers/quality-simulator.ts`. Dropdown of 13 Breach-catalyst categories + a quality-% preset row (amulet `0/20/40`, ring `0/20/40/60`); matched mods scale live green in place. Mechanic + caps in memory [[reference_poe2-jewellery-quality]]. Spec/plan in `docs/superpowers/`.
- **Changelog + "what's new" tab** — `extension/changelog.html` (self-contained, has `logo.png` + `shot-quality-simulator.png`); `extension/background.js` opens it on install/update via `runtime.onInstalled`. Repo `CHANGELOG.md`.
- **apply-stat-filter upgrades** — hide/show eye toggle (collapses the control column when it covers long mods, anchored above the first control); loading spinner + click-block on Apply; quality-projection (weapons/armour) and copy-for-PoB already present.
- **Apply rate-limit rework (important — see below).**
- **Orphaned-content-script error suppression** broadened in `app/app.js` (catches the `chrome.storage` undefined TypeError after reload, not just "Extension context invalidated").
- **Production build fixed for Node 24:** `ember-cli-build.js` polyfills the legacy `util.is*` checkers (Node 22+ removed them; `clean-css` needs `util.isRegExp`).

## GGG trade2 rate limits + Apply design (hard-won)

- Read live from response headers (`x-rate-limit-account`/`-ip`, format `hits:period:penalty`). **Binding rule: Account = 3 requests / 5 seconds → 60s ban.** IP looser (8/10s, 15/60s, 60/300s). The search GET + POST share the `trade-search-request-limit` policy; `/fetch/` is separate.
- Apply used to fire **GET (fetch query to merge) + POST + the navigation's reload-GET = 3** in one window → tripped the 3/5s limit. Fixes: removed a duplicate on-focus GET; then **eliminated the merge GET entirely** — Apply now reads the current query straight from the page's Vue store, so it only POSTs (+ the unavoidable reload). Net ~2 requests/Apply, none while browsing.
- **page-bridge** (`extension/page-bridge.js`, registered as a `content_scripts` entry with `world: "MAIN"` in `scripts/scaffold-extension.js`): the isolated content script can't see page JS (`document.querySelector('#trade').__vue__.$store.state.persistent`), so this main-world script reads it and relays via `window.postMessage`. apply-stat-filter `readStoreQuery()` requests it (250ms timeout) → `toApiQuery()` transforms (only `status` string → `{option}`; stats/filters are already API-shaped) → falls back to the API GET (`fetchQuery`) if the bridge can't answer. A 429 on the fallback shows a "wait ~60s" flash; Apply blocks repeat clicks while running.

## Build / run / test

- **Dev:** `node ./scripts/scaffold-extension.js dev && NODE_OPTIONS=--openssl-legacy-provider npx ember build --environment development --output-path ./dist/dev/ember-build` — load unpacked from `dist/dev` (manifest at `dist/dev/manifest.json`).
- **Prod (store):** `NODE_OPTIONS=--openssl-legacy-provider TARGET_BROWSER=chrome npx ember build --environment production --output-path ./dist/staged` THEN `node ./scripts/scaffold-extension.js production` (ember first — it cleans the dir — then scaffold copies extension/* + writes the manifest). Zip: `powershell.exe -NoProfile -Command "Compress-Archive -Path '<repo>\dist\staged\*' -DestinationPath '<parent>\wraeclast-market-<ver>.zip' -Force"`.
- **Tests (work on Node 24):** `NODE_OPTIONS=--openssl-legacy-provider npx ember test --filter "<Describe name>" > test.log 2>&1` (~3 min, builds + headless Chrome). **Pipe to a file and read the TAP `# fail N` + `not ok` lines** — a trailing `| tail` cuts off the failure details; the exit code has been unreliable.
- **Full suite at the 2.7.0 release (2026-09-18): 154/158.** The 4 failures are STALE TESTS in code untouched since June, not regressions: EquivalentPricings "should display PoE2 equivalents for the other reference currencies" (expects "=" but the separator has been "≈" since ed05024, 2026-06-20) and QualitySimulator ×3 — "injects the box below the type line…" (chai `an('HTMLElement')` never matches a div; use `instanceOf`), "repositions apply-stat-filter's Apply button…" (the fixture lacks `.item-popup__content`, so the test's own `appendChild` hits null), "scales mods whose value span has no inner wrapper span" (expects 32→38). ApplyStatFilter 19/19 and CopyItem 10/10 are green. Fixing the 4 is an open follow-up.
- **Lint:** `npx eslint <file>`. Rules that bite: `max-nested-callbacks` 2, `complexity` 5, `promise-function-async` + `require-await` (a promise-returning stub needs `async` AND `// eslint-disable-next-line @typescript-eslint/require-await`), `no-magic-numbers`. `apply-stat-filter.ts` has **19 pre-existing** errors — compare counts against `git show HEAD:<file>` rather than expecting zero.
- **To test a new build: reload the unpacked extension at chrome://extensions THEN close+reopen (refresh) the trade tab** (a stale content script otherwise lingers; the page-bridge also needs the refresh to inject into the main world). See [[project_build-run-load]].
- The built-in browser pane renders `file:///…/dist/dev/changelog.html` as a blank snapshot — use `get_page_text` to check content, not screenshots.
- Bash-tool gotcha: a long `<<'EOF'` heredoc whose body has apostrophes failed to parse ("unexpected EOF while looking for matching `'`") — write big files via the Write tool into the scratchpad and copy them with a short node script instead.
- ImageMagick 7 (`magick`) is available for icon/logo work; AI "transparent" PNGs often have a baked white bg (no alpha) — flood-fill from the corner (`-fuzz 15% -fill none -floodfill +0+0 "#fdfdfd"`).

## Pending / next

1. ~~Live-check Enter→Apply, the compat notice and the copy-item fix~~ — **done, the user tested the dev build live 2026-09-18 and reported it passing.**
2. **Upload `wraeclast-market-2.7.0.zip`** to the Chrome Web Store + paste `docs/store-listing.md` into the listing (the user does this). Release recipe for next time: bump `package.json`; rename the CHANGELOG `[Unreleased]` heading to the version; bump the badge + add a NEW card on `extension/changelog.html`; refresh `docs/store-listing.md`; prod build → scaffold prod → zip; rebuild dev. No git tag (tags stopped at v2.4.0) and `package-lock.json`'s version is never bumped (still 1.9.1).
3. **Push to GitHub only when the user asks** (master is 17 ahead).
4. Not live-verified (low risk — shared modern DOM): quality-projection on a PoE1 weapon/armour, and the PoE1 max-sockets warning on an armour-with-sockets page. Copy-for-CoE produces output on PoE1 but its CoE-PoE1 import wasn't tested.
5. Open question (pre-existing): whether the trade site's *displayed* jewellery mod values already include existing quality (only matters when adjusting % on an item that already has quality; the no-quality case is exact).
