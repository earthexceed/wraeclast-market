# Path of Exile 2 fork

## New in 2.8.0 🆕

- **Works on the new Path of Exile 2 trade site** — pathofexile2.com/trade. The side panel, Apply, **Ø**, the Corrupted toggle and the tools on each result all run there; the older pathofexile.com/trade and /trade2 keep working as before.
- Your **bookmarks, folders and search history** are shared across all three trade sites. Small per-site settings (panel collapsed, tools switched off) start fresh on the new site — the browser keeps those per website.
- Browsing the site in another language (/th/trade, /de/trade, …)? The panel, bookmarks, Apply and **Ø** work there; tools that read an item's text (Corrupted toggle, charm-slot colours, Mageblood tooltips, quality simulator, equivalent prices, PoB / CoE copy) are built for English item text and may not work.
- **Live search** in a bookmark's menu is not offered on the new site.

## New features ✨

- **Apply stat filters from results** — inline min/max boxes next to each mod, with a per-mod enable checkbox. Tick the mods you want, hit Apply, and the search filters update + re-run. Reads each mod's exact stat id, so local/global variants are correct; mods with no number (e.g. "Cannot be Ignited") are filterable by presence.

## Bug fixes 🐛

- **Equivalent pricings** work again on PoE 2 (poe.ninja currency-exchange endpoint, league handling, and currency icons fixed).
- **Highlight searched mods** matches the new trade2 mod markup.
- **Regroup similar results** dedupes correctly again.
- **Apply stat filters** now also detects scalable "Adds X to Y" rolls (e.g. "Adds 1 to 232 Lightning Damage"), which previously showed no min/max boxes.
- Bookmark-folder icon picker: ascendancy portraits now fill a clean, even grid instead of ragged per-class columns.
- The bookmark-folder modal stays within the viewport and scrolls internally, so the Save button is always reachable.
- **Apply stat filters** no longer fetches the current search on every page load. It now reads the active filters lazily — only the first time you actually use a filter control — so normal browsing adds no extra trade requests and is far less likely to trip Path of Exile's "Rate limit exceeded" warning.
- Silenced the harmless "Extension context invalidated" console spam on reload/auto-update.
