# Changelog

All notable changes to **Wraeclast Market** are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/).

> **Using the original Better Trading (or another fork of it) too?** Disable it before enabling
> Wraeclast Market. Both are built from the same code and inject the same panels, buttons and filter
> controls into the trade site, so running them together overlaps and duplicates everything. Keep
> only one enabled.

## [Unreleased]

## [2.8.1] — Path of Exile 2 1.0 follow-ups

### Added

- **Bookmark folder icons for the two new Path of Exile 2 classes** — the Duelist's **Master at
  Arms** and **Knight** and the Shadow's **Assassin** and **Infiltrator**, added to the game in
  1.0, join the ascendancy portraits you can pick for a bookmark folder on the PoE2 trade sites.

### Changed

- **Equivalent prices no longer depend on the English currency name (PoE2)** — a listing's
  currency is recognised by the currency's own id, which the trade site attaches to the price
  icon, before its displayed name. The converted prices can therefore also show when you browse
  the PoE2 trade site in another language. PoE1 keeps matching by name.
- **Quality simulator: PoE2 rings stop at 50%** — the presets were 0 / 20 / 40 / 60, but since 1.0
  the game caps an item's own quality at 50%. They are now 0 / 20 / 40 / 50.

### Fixed

- **The bookmark folder window fits the screen** — with the new class portraits, the window that
  opens on *New folder* (or when you edit a folder) became taller than an ordinary screen has room
  for below the spot it was placed at: its last row of portraits and the Save button ended up
  under the bottom edge, out of reach. On a low screen (a 768-pixel laptop) that already happened
  before the new portraits. Every window of the toolkit now stays inside the browser window — in
  its usual place when there is room, centred when there is not, and scrolling inside when the
  screen is lower than the window itself. The folder window shows seven portraits to a row, so
  the PoE2 ascendancies take four rows as before, and its Save button stays in view while the
  icons scroll.
- **Copy for Craft of Exile keeps fractured, crafted and desecrated mods** — these were left out
  of the copied item, so Craft of Exile showed open prefix / suffix slots the item does not have.
  Fractured mods are more common in 1.0: the league's Forgemark crafting and Essence of the Breach
  both add them.
- **Copy for Craft of Exile no longer marks an item as corrupted by mistake** — the copied text
  gained a "Corrupted" line whenever the word appeared anywhere on the item, for example in the
  mod "Corrupted Blood cannot be inflicted on you". It now follows the item's own Corrupted line.
- **Roll quality % with Defence, Attribute, Caster or Minion catalyst quality** — on jewellery
  whose quality boosts a group that the mods themselves do not name (Defence is "Energy Shield",
  Attribute is "Strength", …), the boosted values were compared with the unboosted tier range, so
  the pill read too high — up to a false over-roll. The quality is now taken out first for every
  group, as it already was for Physical, Fire and the others that the mod text names.
- **Roll quality % and the quality simulator ignore mods that only sound like the group** — a
  catalyst boosts a mod by what the mod is, not by the words in it. "+16% to all Elemental
  Resistances" on a PoE1 ring with Elemental quality (which is elemental *damage*) showed 0%
  instead of its real roll; the same went for Chaos Resistance under Physical and Chaos quality.
  Block chance is no longer counted as a Defence, Caster or Attack mod (PoE1), penetration counts
  as elemental damage rather than a resistance (PoE1), and Armour Break mods are no longer counted
  as Defence mods (PoE2). The groups were checked mod by mod against the tags each catalyst
  boosts.
- **Quality simulator leaves the item's own values alone** — opening the box on an item that
  already has quality re-rounded two-decimal values (0.48 became 0.5). Nothing changes now until
  you pick another quality.
- **No repeated poe.ninja requests for a league without prices** — in a league poe.ninja has no
  data for (the new PoE2 Standard and Hardcore, at the time of writing) the toolkit asked
  poe.ninja again for every batch of results. It now waits five minutes before asking again, and
  one minute after a request that failed.

## [2.8.0] — The new Path of Exile 2 trade site

> **Updating will ask you to re-enable the extension once.** This version also runs on
> `pathofexile2.com`, and Chrome asks for your OK whenever an extension starts working on a new
> site. Nothing else about its permissions changes.

### Added

- **Works on the new Path of Exile 2 trade site** — `pathofexile2.com/trade`, the trade site of the
  new PoE2 website. The side panel, the bookmarks, the History tab and the result tools all follow
  the trade page as you move around the site, and stay out of the way on its other pages (news,
  shop, account). The older `pathofexile.com/trade` and `/trade2` keep working exactly as before.
  - It also loads under the site's language addresses (`/th/trade`, `/de/trade`, …): the panel,
    bookmarks, history, Apply and **Ø** work there, but the tools that read an item's text (the
    Corrupted toggle, charm-slot colours, Mageblood tooltips, the quality simulator, equivalent
    prices, the PoB / CoE copy) are built for English item text and may not work on a translated
    page.
  - Not offered on the new site: **Live search** in a bookmark's menu — that site does not start
    a live search from a link.
  - Bookmarks saved under the old short search ids (before the trade site's November 2026
    rebuild) may not open on the new site.
- **A clear message when the site is not ready** — if you press Apply, **Ø** or a Corrupted option
  while the trade site is still finishing its last search, or while a live search is running, the
  toolkit now says so instead of doing nothing.

### Changed

- **Apply only removes filters it knows are in your search** — unticking a mod removes its filter
  as before, but a mod that was never ticked (or that the toolkit could not match to the search
  form) is left alone. A filter can no longer disappear from the search just because it was not
  recognised on the item.
- On `pathofexile2.com` the toolkit's per-site settings (panel collapsed, tools switched off in
  the About panel, which bookmark folders are open) start fresh: the browser keeps them per
  website. The "New version … is now installed" banner shows there once more for the same
  reason. Bookmarks, folders and search history are shared across all three sites.

### Fixed

- **Pinning works on the new result cards** — the pin picks up the item box used by the new site.
- **A refused Ø leaves the mod alone** — when the site turns an exclude down, the mod keeps its
  tick and its min/max instead of being shown as unfiltered.

## [2.7.1] — Fix for the rebuilt trade site & charm slot colours

### Added

- **Charm slots coloured on belts** — a belt's "Has N Charm Slots" line is coloured by the count:
  one slot red, two orange, three green, so the number reads at a glance while scrolling. It only
  recolours the existing line, so nothing moves and the PoB/CoE copies are unchanged. Toggle it in
  the About panel.

### Fixed

- **Apply no longer loses the item you searched for** — the trade site was rebuilt on Vue 3 (both
  PoE1 and PoE2), which cut the toolkit off from the site's live search. Apply then fell back to a
  path that could not read the search either and ran one with only the ticked mods: the item name,
  type, price and every other filter were gone, so a search for one unique turned into unrelated
  items. Apply, the **Corrupted** quick-filter and the per-mod **Ø** button drive the new site
  in place again, and the address bar now follows the search they run.
- **Apply cancels instead of guessing** — if the current search ever can't be read, Apply now stops
  with a message rather than searching with a blank query. The new site's URLs (which hold the
  whole search) are read directly, with no extra request.
- **Mods with a scope tag pre-tick** — a filter the search form lists with a tag such as
  "(Shields)", "(Staves)" or "(Jewel)" (e.g. "+#% Chance to Block (Shields)") was never ticked on
  the item, so the next Apply quietly removed it from the search.
- **A tagged filter no longer ticks a look-alike mod** — a "(Local)" filter such as "Adds # to #
  Fire Damage (Local)" also ticked a longer line that starts the same way ("Adds 30 to 55 Fire
  Damage to Spells"), and the next Apply added that mod to the search. Tagged filters now match
  the whole mod line.
- **Ticks no longer go stale after an empty search** — when an Apply, a **Ø** or a Corrupted click
  returned no results, the controls could keep showing that failed attempt after you went back to
  the previous search. They are re-read from the live search after every in-place change.
- **Search history lists your searches again** — on the rebuilt site the History tab wrote an entry
  for every edit of the search form (and a blank one each time the page opened) instead of one per
  search, so real searches were pushed out of the list, and each entry printed a long unreadable
  code under its title. It now adds an entry when a search actually runs — bulk exchange and
  searches with no results included — and shows just the search type and league.

## [2.7.0] — Enter to Apply & a cleaner PoB copy

### Added

- **Enter applies** — pressing Enter in any stat-filter min/max box runs Apply on the spot (same
  loading guard as the button). The mod you typed in is ticked for you when its box holds a value;
  an empty box just applies whatever is already ticked.

### Changed

- **Compatibility notice** — the What's New page, About panel, README and store listing now say to
  disable the original Better Trading (or any other fork) before using Wraeclast Market, since both
  inject the same controls and overlap.

### Fixed

- **Copy for PoB skips search-only blocks** — pseudo totals ("+84 total maximum Mana", printed only
  when the search carries a pseudo filter) and the stat block the site prints under an "Allocates …"
  notable (its name + the stats it grants) are hidden during the copy. PoB applies both from the real
  mods already, so pasting them doubled every one of those stats.

## [2.6.0] — "Allocates …" & Mutated mod filtering

### Added

- **Filter controls on "Allocates …" mods** — a Megalomaniac's (and other enchant-mod items')
  "Allocates X" lines now get the checkbox + **Ø** controls too, so you can require or exclude
  specific notables straight from the results.
- **Roll quality % + filter controls on "Mutated" mods** — the red mods a Vaal Cultivation Orb
  writes onto a corrupted Vaal unique now show their roll % pill and get the full min/max +
  checkbox + **Ø** controls (they filter like ordinary explicit stats).

## [2.5.0] — Per-mod "Not" exclude & fixes

### Added

- **Per-mod "Not" (exclude) button** — every filterable mod row gets a small **Ø** button next to
  its checkbox. Click it and that mod is instantly added to the search's **Not** group and the
  search re-runs in place (no Apply needed) — click again to un-exclude. Excluded mods glow red,
  survive the re-run, and a search that already has Not filters shows them pre-marked. Hovering the
  button shows the same themed tooltip as the copy buttons.

### Fixed

- **Copy buttons now appear on items with no filterable stats** — unique jewels whose only lines are
  "Allocates …" (Megalomaniac, Grand Spectrum) and other items without rollable mods were missing
  the Copy for PoB / CoE buttons, because the buttons were anchored to the Apply button (which those
  items don't get). The copy bar now places itself at the same card bottom-left spot when there's no
  Apply button.
- **Roll quality % accounts for catalyst quality** — a quality-boosted mod's displayed value is now
  de-qualified before computing its roll, so e.g. a 40%-quality Breach Ring's "Adds 21 to 40
  Physical Damage" no longer reads as an impossible 154%.
- **The toolkit sometimes didn't load** when opening a saved search directly — the enhancers now
  wait for the trade app to mount and run an initial pass over results that are already on the page.
- **Stat-filter checkboxes pre-tick reliably** — mods whose search-form template carries a
  "(Local)"/"(Global)" suffix (e.g. "# to Armour (Local)") and mods with decimal values (e.g.
  "Leech 6.18% of Physical Attack Damage as Mana") were never re-ticked after an Apply.

## [2.4.0] — Roll quality %, Corrupted quick-filter & copy fixes

### Added

- **Roll quality %** — every rolled prefix/suffix now shows how good its roll is within the mod's
  tier range, as a small colour-graded pill in the margin beside the item: **red = low → green =
  high**. A corrupted **over-roll** (a value past the normal tier max) animates **rainbow**.
  Combined desecrated affixes and item-level-scaled mods show an approximate %, and fixed mods show
  none. Fully network-free — the tier range is read straight from the trade card.
- **Corrupted / Twice Corrupted quick-filter** — corrupted items get a 3-state **Any / Yes / No**
  toggle right below the red Corrupted line. Click one and the search-wide *Corrupted* (or *Twice
  Corrupted*) filter is set and the search re-runs in place — no digging into the Miscellaneous
  panel.

### Changed

- **Copy for Craft of Exile** is disabled on items carrying a "± Prefix/Suffix Modifier allowed"
  mod, which Craft of Exile can't import yet — hovering the greyed button explains why. Copy for PoB
  is unaffected.
- The **quality simulator** no longer appears on corrupted rings & amulets: a corrupted item can't
  take catalysts, so its quality is locked.

### Fixed

- **Copy for PoB** no longer leaks a stray "+" onto duplicated mods (e.g. a Mageblood with two of
  the same Legacy — their combined tier label was bleeding a "+" into the mod name), and no longer
  includes our own UI (the Quality box, the Corrupted quick-filter, the roll-quality pills) in the
  pasted text.

## [2.3.0] — Mageblood Legacy effects (PoE 2)

### Added

- **Mageblood Legacy effects** (PoE 2) — a Mageblood's trade card only prints "Legacy of X", so
  **hovering a Legacy** now pops a tooltip right beside it (it never covers the other mods) with
  what it does. When the belt has the corrupted **"increased effect per duplicate"** mod, the
  tooltip shows the maths (matching Path of Building): a small "Base +60% · +80% increased effect ="
  line, then the result in orange ("+108% to Fire Resistance"). The multiplier applies to **every**
  Legacy (not just the duplicated ones), and duplicate copies don't stack their value — the extra
  copy only raises the multiplier. A duplicate-maths summary stays visible under the corrupted mod,
  and duplicated Legacies + the active duplicate-effect mod are highlighted **green**.

## [2.2.0] — Craft of Exile export, in-place Apply, PoE 1 support & polish

### Added

- **Copy for Craft of Exile** — a new **CoE** button (beside Copy for PoB) copies the item in
  Craft of Exile's import format; paste it into [craftofexile.com](https://www.craftofexile.com/)
  (PoE2) to load the base and have the craftable mods matched automatically.
- The two copy buttons are now compact **PoB** / **CoE** side by side, each showing its full
  name in a tooltip on hover.
- **Equivalent pricing on PoE 1** — Path of Exile now serves its trade site (`/trade`) with the
  same modern layout as PoE 2, so each listing's price is converted and shown in **Divine** and
  **Chaos**, powered by poe.ninja's current economy data. (poe.ninja retired the old PoE 1
  currency endpoint this extension used; it now reads the new unified exchange data.)
- **Quality simulator on PoE 1 rings & amulets** — pick a **Catalyst** group (Attack, Caster,
  Life and Mana, Defence, Resistance, Elemental, Attribute, Physical and Chaos, Critical,
  Speed) and a quality %, and the matched mods rescale live in green. Sized to the PoE 1 cap
  (**20%**).

### Changed

- **Apply now searches in place** — it adds your filters to the current search and re-runs it
  without a full-page reload. It's faster, far lighter on the trade site's rate limit, and the
  result you filtered from no longer "disappears" (the reload was being rate-limited and
  blanking the page). It also keeps the search's item type / name.
- **Unticking a mod and pressing Apply now removes that filter** (it used to linger and
  re-tick).
- **The min input starts empty**, mirroring the trade site's own filters — tick a mod to search
  for its presence, or type a value.
- **The hide/show eye toggles the filter controls on every result at once**, not just one.
- **Pinned items** show the clean item card (the extension's own controls are stripped) with the
  listing **Fee** + coin, and pinning plays a quick "fly to the panel" animation.
- **Currency-equivalent prices** sit on their own line, clearly separated from the trade site's
  gold **Fee**.

### Fixed

- The Copy-for-PoB button no longer floats over the mods on rings & amulets.
- **Copy for PoB / CoE now appear on PoE 2 off-hand items** (Talismans, Foci, …) — they were
  skipped because PoE 2 nests those under a different art category.
- Apply, Copy for PoB, mod highlighting and the rest already worked on PoE 1 (shared layout);
  tidied Apply's fallback and the item-level read so the PoE 1 max-sockets warning works again.

## [2.1.0] — Quality tools, PoB copy & filter upgrades

### Added

- **Quality simulator for rings & amulets** — a Quality box below each ring/amulet: pick a
  modifier category (Defence, Fire, Attribute, …) and a quality %, and the affected mods
  rescale live in green. Quick-pick presets sized to the real caps (amulet **40%**, ring
  **60%** via a Breach Ring + Essence of the Breach); auto-fills an item's existing quality.
- **Quality projection** — weapon Physical Damage and armour defences shown projected to
  **20% quality** for at-a-glance comparison.
- **Copy for Path of Building** — one-click PoB import string per result.
- **Apply stat filters — upgrades:** mods already in the search are pre-checked (including
  right after a plain Search); fractured / desecrated / crafted mods are filterable via the
  broad explicit stat; +Level (single-value tier) affixes get min/max; controls are compact
  and non-overlapping; a hide/show toggle tucks the filter column away when it covers a long
  mod.
- **"What's New" page** that opens automatically on install and update.

### Fixed

- Apply is much lighter on the trade site's rate limit: it reads the current search
  straight from the page (no extra fetch) and only POSTs the new search, instead of
  fetching the query first. It also blocks repeated clicks (with a spinner) while running,
  and if the site still rate-limits a request, shows a clear "wait ~60s" message instead
  of failing silently.
- Suppress the benign "orphaned content script" console errors that appear after the
  extension is reloaded or updated while a trade page is open.

## [2.0.0] — Path of Exile 2 support (Wraeclast Market)

Rebrand of Better Trading into **Wraeclast Market**, with full Path of Exile 2 support.

### Added

- **Path of Exile 2 support** — the whole toolkit works on the PoE2 trade site
  (`pathofexile.com/trade2`) alongside PoE1. New logo & icons; patch-0.5 ascendancies and
  classes in the bookmarks picker.
- **Apply stat filters from results** — min/max inputs + an Apply button on every rolled
  mod that builds and re-runs a stat search; reads each mod's exact stat id; presence-only
  filtering for mods with no number.
- **Equivalent pricing** via poe.ninja.
- **Highlight searched mods**, **regroup similar results**, **bookmarks** (folders with
  class/ascendancy + currency icons), and **pin items**.

[2.3.0]: https://github.com/earthexceed/wraeclast-market
[2.2.0]: https://github.com/earthexceed/wraeclast-market
[2.1.0]: https://github.com/earthexceed/wraeclast-market
[2.0.0]: https://github.com/earthexceed/wraeclast-market
