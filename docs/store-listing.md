# Chrome Web Store listing — Wraeclast Market

Copy-paste into the Web Store "Product details" fields. (Title/Summary come from the
package `manifest`; the Description is pasted into the store.)

## Title (from package, ≤75 chars)

Wraeclast Market — PoE & PoE2 Trade Tool

## Summary (from package, ≤132 chars)

PoE & PoE2 trade tools: stat filters, quality simulator, PoB export, poe.ninja prices, mod highlighting, bookmarks & more.

## Description (≤16,000 chars)

Wraeclast Market enhances the official Path of Exile and Path of Exile 2 trade sites with quality-of-life tools that make searching, pricing and organizing items faster.

BEFORE YOU START — if you already have the original Better Trading extension (or another fork of it) installed, disable or remove it before enabling Wraeclast Market. Both are built from the same code and add the same panels, buttons and filter controls to the trade site, so running them together overlaps and duplicates everything. Keep only one enabled.

FEATURES

• Roll quality % — every rolled prefix/suffix shows how high it rolled within its tier range, as a colour-graded pill beside the item (red = low to green = high). A corrupted over-roll (a value past the normal tier max) shows up as an animated rainbow, and the red Mutated mods on Vaal-cultivated uniques get their roll % too. It's read straight from the trade card, so it adds no extra requests.

• Corrupted quick-filter — corrupted items get a 3-state Any / Yes / No toggle right below the Corrupted line. Click one and the search's Corrupted (or Twice Corrupted) filter is set and your search re-runs in place — no digging into the Miscellaneous panel.

• Apply stat filters from results — inline min/max boxes next to every mod. Tick the mods you care about, hit Apply, and your search re-runs in place (no page reload) — fast and light on the trade site's rate limit. Reads each mod's exact stat id, so local/global and fractured/desecrated/crafted variants are matched correctly, and mods with no number (e.g. "Cannot be Ignited") are filterable by presence. Untick a mod to drop its filter; a hide/show eye tucks the controls away when they cover a long mod. Press Enter in any min/max box to Apply on the spot.

• Per-mod "Not" exclude — every mod row also gets a small Ø button: click it and that mod is instantly added to the search's Not group and the search re-runs in place (no Apply needed); click again to un-exclude. Excluded mods glow red and stay marked across re-runs. Works on "Allocates …" notables (e.g. Megalomaniac) and Mutated mods too — require or exclude specific passives right from the results.

• Quality simulator (rings & amulets) — pick a quality category and a quality %, and the affected mods rescale live in green so you can see the item at any quality. On PoE 2 it uses the Breach-catalyst categories with presets sized to the real caps (amulet up to 40%, ring up to 50% — the game's cap on an item's quality); on PoE 1 it uses the Catalyst groups (Attack, Life and Mana, Resistance, …) with the 20% cap.

• Quality projection (weapons & armour) — see weapon Physical Damage and armour defences projected to 20% quality for at-a-glance comparison.

• Copy for Path of Building — one click copies a listing in PoB import format; paste straight into Path of Building. Search-only lines (pseudo totals, the stat block under an "Allocates …" notable) are left out, so nothing gets counted twice.

• Copy for Craft of Exile — one click copies a listing in Craft of Exile's import format; paste into craftofexile.com (PoE2) to load the item's base with its mods matched, ready to plan crafts.

• Mageblood Legacy effects (PoE 2) — a Mageblood's card only prints "Legacy of X"; hover a Legacy to see what it actually does, with the "increased effect per duplicate" maths worked out (base → +N% increased effect → final, applied to every Legacy), matching Path of Building. Duplicated Legacies are highlighted green.

• Charm slot colours (PoE 2) — a belt's "Has N Charm Slots" line is coloured by the count (one red, two orange, three green), so you can pick out the good belts at a glance while scrolling.

• Equivalent pricing — see each listing's price converted via poe.ninja's currency-exchange rates, right on the results (PoE 1 prices shown in Divine and Chaos).

• Highlight searched mods — instantly spot the mods you searched for on each result.

• Regroup similar results — collapse duplicate listings so the page is easier to scan.

• Bookmarks — save your searches into folders, complete with class/ascendancy and currency icons (including the classes added in PoE2 1.0).

• Pin items — keep an item card floating for quick reference.

Works on both Path of Exile and Path of Exile 2 trade sites — pathofexile.com/trade, pathofexile.com/trade2 and the new pathofexile2.com/trade.

UPDATING FROM A VERSION OLDER THAN 2.8.0 — since 2.8.0 the extension also runs on pathofexile2.com, so Chrome switches the extension off once after the update and asks you to accept the new site. Open Chrome's menu (or chrome://extensions) and accept to turn it back on; nothing else about its permissions changes.

Wraeclast Market is a fan-made, open-source fork of Better Trading. It is not affiliated with or endorsed by Grinding Gear Games. All data stays on your machine — the extension only talks to pathofexile.com, pathofexile2.com and poe.ninja.

## Privacy practices — host permission justification (changed in 2.8.0)

2.8.0 adds `pathofexile2.com` to the sites the extension runs on. The host permission
justification on the dashboard's Privacy practices tab is already filled in from earlier
releases, so do not wait to be asked: before pressing "Submit for review", replace it with the
paragraph below (it covers every host in the manifest):

The extension adds its tools to the official Path of Exile trade pages. It runs on pathofexile.com (the /trade and /trade2 pages) and on pathofexile2.com, where the Path of Exile 2 trade page now lives. pathofexile2.com is a single-page site: the trade page can be reached from any other page of it without a page load, so the content script is declared for the whole site and stays idle and invisible until the trade page is on screen. poe.ninja is contacted only to read public currency-exchange rates for the price conversion. No data leaves the user's browser.

Existing users are asked by Chrome to re-enable the extension once after this update (new site =
new permission warning). The What's New page and the CHANGELOG explain it.
