// Vendor
import Service, {inject as service} from '@ember/service';
import window from 'ember-window-mock';

// Types
import TradeLocation from 'better-trading/services/trade-location';
import SearchPanel from 'better-trading/services/search-panel';
import {poe2LeagueName} from 'better-trading/services/poe-ninja';
import {ItemResultsEnhancerService} from 'better-trading/types/item-results';
import IntlService from 'ember-intl/services/intl';
import FlashMessages from 'ember-cli-flash/services/flash-messages';

// Utilities
import {buildGameIcon} from 'better-trading/utilities/game-icon';
import {escapeRegex} from 'better-trading/utilities/escape-regex';
import {BRIDGE_REFUSAL_MESSAGES, BridgeRefusal, toBridgeRefusal} from 'better-trading/utilities/bridge-refusal';

// Constants
// Filterable mods: the rolled prefix/suffix (explicit) mods, the pseudo "total"
// lines, and the mods that are permanently bound to the item and still carry a real,
// filterable trade stat id — fractured (Fracturing Orb), desecrated, and crafted
// (bench) mods, whose value spans use `stat.fractured.*` / `stat.desecrated.*` /
// `stat.crafted.*` ids (all verified filterable on trade2), plus enchant mods: a
// Megalomaniac's "Allocates X" lines are `item-mod--enchant` whose data-field is the
// EXACT filter id (`stat.enchant.stat_2954116742|<passive>` — the passive option is
// baked into the id after the `|`; value stays `{}`), verified to work in both the
// `and` and `not` groups. These render as presence-only controls (single "[1]" label,
// no range). "Mutated" mods (a corrupted Vaal unique's mods overwritten by a Vaal
// Cultivation Orb, rendered red by the site) are included too: their data-field is a
// plain `stat.explicit.stat_N` and min/max filtering matches them (verified live on
// Atziri's Step "+# to Evasion Rating"). We still exclude implicit / rune / veiled
// mods: runes are swappable (not the item's own rolls), implicits are
// base-determined, and veiled mods are unrevealed (no known stat yet).
const MODS_SELECTOR =
  '.explicitMod,.pseudoMod,.item-mod--explicit,.item-mod--pseudo,.item-mod--fractured,.item-mod--desecrated,.item-mod--crafted,.item-mod--enchant,.item-mod--mutated';
// trade2 tags each mod's value span with its exact stat id, e.g.
// data-field="stat.explicit.stat_2482852589" — this is the real id (correct
// local/global variant), far more reliable than matching on display text.
const STAT_FIELD_SELECTOR = '[data-field^="stat."]';
const ROLLED_VALUE_PATTERN = /[+\-]?\d+(?:\.\d+)?/;
// trade2 shows a rolled mod's value range in its left label as two numbers joined by
// an em/en dash, e.g. "P6 [6—13]", "S9 [3.1—4]", "P6 [6—13] + P7 [27—42]", and for
// "Adds X to Y" damage mods "[1 to 200—300]". The dash between two numbers is the
// scalability signal — match it anywhere in the label rather than requiring the range
// to hug the brackets (the "1 to" prefix on added-damage rolls broke the tighter form).
// A fixed mod (e.g. "[1] ... every 4 seconds") has a single number, no dash, so it
// stays presence-only.
const ROLL_RANGE_PATTERN = /\d+(?:\.\d+)?\s*[—–]\s*\d+(?:\.\d+)?/;
// Some rollable explicit affixes have a single-value tier, so their label shows one
// number with no dash — e.g. "+3 to Level of all Melee Skills" is labelled "S3 [3]".
// These still filter by min/max on the trade site. The "P#"/"S#" prefix marks a
// rolled prefix/suffix affix (vs. a fixed special mod like "[1] …every 4 seconds",
// which has no such prefix), so treat a tiered + numeric mod as scalable too.
const TIER_PREFIX_PATTERN = /^[PS]\d/;
// "magnifying-glass" icon by Lorc — game-icons.net, CC BY 3.0. Foreground path only.
const MAGNIFIER_ICON_PATH =
  'M333.78 20.188c-39.97 0-79.96 15.212-110.405 45.656-58.667 58.667-60.796 152.72-6.406 213.97l-15.782 15.748 13.25 13.25 15.75-15.78c61.248 54.39 155.3 52.26 213.968-6.407 60.887-60.886 60.888-159.894 0-220.78C413.713 35.4 373.753 20.187 333.78 20.187zm0 18.562c35.15 0 70.285 13.44 97.158 40.313 53.745 53.745 53.744 140.6 0 194.343-51.526 51.526-133.46 53.643-187.5 6.375l.218-.217c-2.35-2.05-4.668-4.17-6.906-6.407-2.207-2.206-4.288-4.496-6.313-6.812l-.218.22c-47.27-54.04-45.152-135.976 6.374-187.502C263.467 52.19 298.63 38.75 333.78 38.75zm0 18.813c-30.31 0-60.63 11.6-83.81 34.78-46.362 46.362-46.362 121.234 0 167.594 10.14 10.142 21.632 18.077 33.905 23.782-24.91-19.087-40.97-49.133-40.97-82.94 0-15.323 3.292-29.888 9.22-43-4.165 20.485.44 40.88 14.47 54.907 24.583 24.585 68.744 20.318 98.624-9.562 29.88-29.88 34.146-74.04 9.56-98.625-2.375-2.376-4.943-4.473-7.655-6.313 45.13 8.648 79.954 46.345 84.25 92.876 4.44-35.07-6.82-71.726-33.813-98.72-23.18-23.18-53.47-34.78-83.78-34.78zM176.907 297.688L42.094 432.5l34.562 34.563L211.47 332.25l-34.564-34.563zM40 456.813L24 472.78 37.22 486l15.968-16L40 456.812z';
// After an Apply we stash the applied filters (with a timestamp) under this fixed
// key so the post-reload page can pre-tick them WITHOUT an extra trade2 API call.
// We can't key by search id: loading a search by id makes the trade site re-run it
// and rewrite the URL to a *new* id, so a stored id would never match the slug.
// Instead we keep one "pending" entry and only honour it briefly after the Apply.
const APPLIED_STORAGE_KEY = 'bt-applied-pending';
const APPLIED_FRESH_MS = 20000;
// PoE2 website fallback only: the least time between two Applies that reload the page onto a new
// search. Each one makes the site load the search and run it — two requests against a limit of a
// few per five seconds, with a minute's ban behind it.
const STATE_NAVIGATION_MIN_INTERVAL_MS = 5000;
// The site's result container: it makes a new one for every search that actually runs, and for
// nothing else (see trade-location.ts).
const RESULT_SET_SELECTOR = '.resultset';
// The search form tags a stat that exists in several variants with its scope — "(Local)",
// "(Global)", "(Shields)", "(Staves)", "(Maps)", "(Legacy)", "(Jewel)", "(Gold Piles)", … — which
// the item's own mod line never shows ("+#% Chance to Block (Shields)" renders as "+24% Chance to
// Block"). A scope tag is words only; a trailing parenthetical that carries a value ("(Tier 1)",
// "(Difficulty #)") is part of the stat text itself and is left alone.
const SCOPE_TAG_PATTERN = /\s*\([A-Za-z]+(?: [A-Za-z]+)*\)\s*$/;
// Since its Vue 3 rewrite (late 2026) the trade site keeps no server-side search id: the URL slug
// IS the query — JSON, gzipped, base64url'd — so it always starts with the gzip magic bytes.
const GZIP_SLUG_PREFIX = 'H4sI';
const HTTP_TOO_MANY_REQUESTS = 429;
// Why the current search's query couldn't be resolved → the flash shown when Apply is cancelled.
const LOOKUP_FAILURE_MESSAGES = {
  'rate-limited': 'item-results.apply-stat-filter.rate-limited',
  unavailable: 'item-results.apply-stat-filter.query-unavailable',
};

// TS 3.9's lib.dom predates the Compression Streams API (Chrome 80+).
declare const DecompressionStream: new (format: 'gzip') => {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
};
declare const CompressionStream: new (format: 'gzip') => {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
};

interface InjectedControl {
  statId: string;
  // Absent for presence-only mods (no numeric value to scale, e.g. "Cannot be Ignited").
  minInput?: HTMLInputElement;
  maxInput?: HTMLInputElement;
  enabledInput: HTMLInputElement;
  // The red "Ø" toggle that excludes this mod (adds it to the search's `not` group) on click.
  notButton: HTMLButtonElement;
  wrapper: HTMLElement;
  // Whether the current search is known to filter on this stat: it was pre-ticked from the search,
  // or one of our own Applies put it there. Only such a stat is removed when Apply finds it unticked.
  inSearch?: boolean;
}

interface StatFilterValue {
  min?: number;
  max?: number;
}

interface StatFilterEntry {
  id: string;
  value: StatFilterValue;
  // Set by the trade site's form on a filter row the user switched off.
  disabled?: boolean;
}

interface StatGroup {
  type: string;
  filters: StatFilterEntry[];
  // Set by the trade site's form on a group the user switched off.
  disabled?: boolean;
}

interface TradeQuery {
  status?: object;
  stats: StatGroup[];
  filters?: object;
  type?: unknown;
  term?: unknown;
  name?: unknown;
}

// Variant-source mods (fractured / desecrated / crafted) carry the SAME stat number
// as the plain explicit version, just under a different namespace — and trade2's
// `explicit.*` filter is the BROAD one that matches the stat from ANY source
// (verified live: crafted-mod items show up under the explicit filter). So normalise
// these to `explicit.` for filtering; a `crafted.*`/`fractured.*` filter would match
// only that one source and miss most items. Every filterable variant stat also has an
// explicit entry (checked against /data/stats), so the normalised id is always valid.
export const normalizeStatId = (field: string): string =>
  field.replace(/^stat\./, '').replace(/^(?:fractured|desecrated|crafted)\./, 'explicit.');

// Same collapse as normalizeStatId, but on a bare namespace word (from the search
// form's `.mutate-type` badge): a fractured/desecrated/crafted filter targets the
// same broad `explicit` stat, so compare it against explicit-namespaced controls.
export const normalizeNamespace = (namespace: string): string =>
  /^(?:fractured|desecrated|crafted)$/.test(namespace) ? 'explicit' : namespace;

interface FormFilter {
  // null when the filter has no namespace badge (older PoE1 form rows); then we
  // fall back to text-only matching.
  namespace: string | null;
  needle: RegExp;
  value: StatFilterValue;
}

// Outcome of resolving the current search's query for the navigation fallback: the query, or why
// it couldn't be had. There is deliberately no "blank query" outcome for an existing search —
// Apply cancels rather than run a search that silently lost the item name and the other filters.
type QueryLookup = {query: TradeQuery} | {failure: keyof typeof LOOKUP_FAILURE_MESSAGES};

// Strip the search form's scope tag from a stat template so it lines up with the item's mod text.
export const stripScopeTag = (template: string): string => template.replace(SCOPE_TAG_PATTERN, '');

// Turn a search-form stat template into a matcher for an item's mod line: drop the scope tag and
// expand each `#` into a number — decimal-aware ("Leech 6.18% of …", crit chance, attack speed),
// since an integer-only pattern left those mods unticked.
//
// A template that carried a scope tag is, once stripped, the item's WHOLE mod line, so its end is
// pinned. Left open, "+#% Chance to Block (Shields)" would also match a longer sibling line such
// as "+12% Chance to Block Spell Damage" — a mod the search never filtered on would be ticked and
// the next Apply would add it. Untagged templates keep the open-ended match they always had.
export const templateNeedle = (text: string): RegExp => {
  const template = stripScopeTag(text);
  const source = escapeRegex(template).replace(/#/g, '[\\+\\-]?\\d+(?:\\.\\d+)?');

  return new RegExp(template === text ? source : `${source}\\s*$`, 'i');
};

// base64url → gzip → text.
const unpackSlug = async (slug: string): Promise<string> => {
  const binary = window.atob(slug.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);

  const packed = new Response(bytes).body as ReadableStream<Uint8Array>;
  return new Response(packed.pipeThrough(new DecompressionStream('gzip'))).text();
};

// Accept a parsed JSON value as a search query (null when it isn't an object), making sure it has
// the stat-group list mergeControls writes into.
const toQuery = (parsed: unknown): TradeQuery | null => {
  if (!parsed || typeof parsed !== 'object') return null;
  const query = parsed as Partial<TradeQuery>;

  return {...query, stats: Array.isArray(query.stats) ? query.stats : []};
};

// Read the search query straight out of a compressed-query URL slug — no request (the API's
// GET /search/<league>/<slug> 404s for these slugs anyway). Resolves null for a classic search id
// or anything else that doesn't unpack to a query object.
export const decodeQuerySlug = async (slug: string): Promise<TradeQuery | null> => {
  if (!slug.startsWith(GZIP_SLUG_PREFIX)) return null;
  try {
    return toQuery(JSON.parse(await unpackSlug(slug)));
  } catch (_error) {
    return null;
  }
};

// The inverse of decodeQuerySlug: pack a search query the way the trade site packs it into its
// address (JSON → gzip → base64url, no padding). Resolves null when it can't be done.
export const encodeQuerySlug = async (query: object): Promise<string | null> => {
  try {
    const raw = new Response(new TextEncoder().encode(JSON.stringify(query))).body as ReadableStream<Uint8Array>;
    const packed = new Uint8Array(await new Response(raw.pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    let binary = '';
    for (let index = 0; index < packed.length; index++) binary += String.fromCharCode(packed[index]);

    return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch (_error) {
    return null;
  }
};

// Flatten a query's and-group into a {statId: value} map. Used to persist the FULL
// applied search (pre-existing filters + the ones just enabled) for post-reload
// pre-ticking — storing only the toggled controls misses filters the search already
// carried (a prior Apply or a manual filter), so they wouldn't re-tick.
export const queryToFilterMap = (query: TradeQuery): Record<string, StatFilterValue> => {
  const filters: Record<string, StatFilterValue> = {};
  const andGroup = query.stats.find((group) => group.type === 'and');
  (andGroup?.filters || []).forEach((filter) => {
    filters[filter.id] = filter.value;
  });

  return filters;
};

// The stat filters a search really applies in its groups of one type ("and", "not"): the ones
// switched on, in groups that are switched on.
const activeGroupFilters = (query: TradeQuery, type: string): StatFilterEntry[] => {
  return query.stats
    .filter((group) => group && group.type === type && !group.disabled && Array.isArray(group.filters))
    .reduce((filters: StatFilterEntry[], group) => filters.concat(group.filters), [])
    .filter((filter) => filter && typeof filter.id === 'string' && !filter.disabled);
};

export default class ApplyStatFilter extends Service implements ItemResultsEnhancerService {
  @service('trade-location')
  tradeLocation: TradeLocation;

  @service('search-panel')
  searchPanel: SearchPanel;

  @service('intl')
  intl: IntlService;

  @service('flash-messages')
  flashMessages: FlashMessages;

  slug = 'apply-stat-filter';

  // The navigation-fallback endpoints differ per game: PoE1 searches under /api/trade/search
  // and /trade/search, PoE2 under /api/trade2/search/poe2 and /trade2/search/poe2. (The
  // preferred in-place path drives the page's own Search button, so it's version-agnostic.)
  private get searchApiBase(): string {
    return this.tradeLocation.version === '2' ? '/api/trade2/search/poe2' : '/api/trade/search';
  }

  private get searchUiBase(): string {
    return this.tradeLocation.version === '2' ? '/trade2/search/poe2' : '/trade/search';
  }

  private get encodedLeague(): string {
    return encodeURIComponent(poe2LeagueName(this.tradeLocation.league || ''));
  }

  // Active filters in the current search, keyed by stat id — used to pre-fill the
  // inputs and pre-check the enable box for mods already being filtered.
  activeFilters: Record<string, StatFilterValue> = {};

  // The current search's active stat filters, read network-free from the trade page's
  // own search form (namespace + stat template + min/max). Used to pre-tick matching
  // mods on render — so a plain top-bar Search (no Apply, no interaction) still shows
  // which mods it filters on, without an extra trade2 request.
  private formFilters: FormFilter[] = [];

  // Same, for the search's `not` group (excluded stats) — used to pre-mark the per-mod Not toggles.
  private notFormFilters: FormFilter[] = [];

  // PoE2 website only: the ids of the stats the search excludes, read from the trade app's own
  // state (see prepareFromStore).
  private notStatIds = new Set<string>();

  private cachedSlug: string | null = null;
  // Set when we changed the search in place (Apply / Not) — the state cached for `cachedSlug` no
  // longer describes it, whatever the URL says. The slug alone can't tell: a search that renders
  // no rows never reaches prepare(), and going back to the earlier query lands on the very slug
  // that is cached. The next prepare() therefore re-reads the form regardless.
  private stateDirty = false;
  // Whether the current search's active filters are already known (restored from our own
  // recent Apply via sessionStorage). All other pre-checking comes from the network-free
  // form matcher (buildFormFilters / backfillFromForm).
  private activeFiltersFetched = false;
  // Monotonic id to pair a query request with its page-bridge reply.
  private bridgeSeq = 0;
  // Why the page-bridge turned down the last in-place request, when the trade app was there but
  // could not search (see bridge-refusal.ts). Null when it went through, or failed outright.
  private bridgeRefusal: BridgeRefusal | null = null;
  // PoE2 website: when the page last showed the results of a search not seen before — the one it
  // loaded with, or one the visitor ran — and the result containers already counted (the site
  // makes a new one for every search that runs). See noteSiteSearch.
  private lastSiteSearchAt = 0;
  private seenResultSets = new WeakSet<Element>();

  // The trade route of the PoE2 website (pathofexile2.com/trade), as opposed to the legacy
  // pathofexile.com/trade and /trade2.
  private get isPoe2Site(): boolean {
    return this.tradeLocation.site === 'poe2';
  }

  // NOTE: the render path is intentionally network-free. The trade2 page already fetches
  // the current search on load and GGG's rate limits are strict, so we never issue our own
  // GET just to render — pre-checking reads the search form's filters straight from the DOM
  // (buildFormFilters), and right after our own Apply from a sessionStorage snapshot. The
  // only trade2 request we make is the GET+POST inside handleApply, on explicit user action.
  prepare(): Promise<void> | void {
    this.noteSiteSearch();

    const slug = this.tradeLocation.slug || null;
    if (slug === this.cachedSlug && !this.stateDirty) return; // same search, untouched — keep state

    this.cachedSlug = slug;
    this.stateDirty = false;

    // Read the active stat filters straight from the search form (network-free) so we
    // can pre-tick matching mods on render — covers a plain top-bar Search.
    this.formFilters = this.buildFormFilters();
    // And the excluded ("Not") stats, to pre-mark the Not toggles the same network-free way.
    this.notFormFilters = this.buildNotFormFilters();

    this.restoreStoredApplied();
    this.notStatIds = new Set();

    // The enhance pass waits for this (on the legacy site prepare() stays synchronous, as before).
    return this.isPoe2Site ? this.prepareFromStore() : undefined;
  }

  // PoE2 website: remembers when the site last ran a search, as far as the page shows it. A DOM
  // read only. The fallback Apply (openMergedSearch) reloads the page, which makes the site load
  // and run a search of its own — on top of whatever it has just done, against a rate limit of
  // about three searches in five seconds. So that Apply keeps its distance from the site's last
  // search, not just from the last Apply.
  private noteSiteSearch() {
    if (!this.isPoe2Site) return;

    const resultSet = window.document.querySelector(RESULT_SET_SELECTOR);
    if (!resultSet || this.seenResultSets.has(resultSet)) return;

    this.seenResultSets.add(resultSet);
    this.lastSiteSearchAt = Date.now();
  }

  // PoE2 website: also take the search's stat filters from the trade app's own state, through the
  // page-bridge (no request). The form reader above goes by the form's English labels ("Stat
  // Filters", "Not", "min", "max"), and that site serves the same form in ten languages
  // (/th/trade, /de/trade, …) — where it reads nothing, no mod is pre-ticked, and the next Apply
  // takes every unticked mod for one to drop. The state says the same thing in no language at all:
  // which stats the search requires and which it excludes, by id. When the bridge can't answer,
  // what the form reader found stands.
  private async prepareFromStore() {
    const query = await this.readStoreQuery();
    if (!query) return;

    // Same collapse as the controls' own ids: a fractured / desecrated / crafted filter targets
    // the stat the explicit-namespaced control stands for.
    const required: Record<string, StatFilterValue> = {};
    activeGroupFilters(query, 'and').forEach((filter) => {
      required[normalizeStatId(filter.id)] = filter.value || {};
    });
    const excluded = activeGroupFilters(query, 'not').map((filter) => normalizeStatId(filter.id));

    // What our own recent Apply stored wins: it is what the search on screen was run with.
    this.activeFilters = {...required, ...this.activeFilters};
    this.activeFiltersFetched = true;
    this.notStatIds = new Set(excluded);
  }

  // If we just applied (a fresh "pending" entry exists), restore those filters so the controls
  // pre-tick on render — no network call. Otherwise pre-checking relies on the network-free form
  // matcher.
  private restoreStoredApplied() {
    const stored = this.readStoredApplied();
    this.activeFilters = stored || {};
    this.activeFiltersFetched = Boolean(stored);
  }

  private readStoredApplied(): Record<string, StatFilterValue> | null {
    try {
      const raw = window.sessionStorage.getItem(APPLIED_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {filters?: Record<string, StatFilterValue>; ts?: number};
      // Only honour a recent Apply (covers the apply → re-run → URL-rewrite hops);
      // ignore stale entries so unrelated later searches aren't pre-ticked.
      if (!parsed.ts || Date.now() - parsed.ts > APPLIED_FRESH_MS) return null;
      return parsed.filters || null;
    } catch (_error) {
      return null;
    }
  }

  // Build the matchers for the search form's active stat filters: turn each stat
  // template into a needle (the same `#` → number expansion highlight-stat-filters
  // uses) and parse its min/max bounds.
  private buildFormFilters(): FormFilter[] {
    return this.searchPanel.getActiveStatFilters().map((filter) => {
      const value: StatFilterValue = {};
      const min = parseFloat(filter.min);
      const max = parseFloat(filter.max);
      if (!Number.isNaN(min)) value.min = min;
      if (!Number.isNaN(max)) value.max = max;

      // Stats with several variants carry a scope tag in the search FORM template ("# to Armour
      // (Local)", "+#% Chance to Block (Shields)") that the item's mod display text ("+262 to
      // Armour") doesn't have; templateNeedle strips it. Otherwise those mods never pre-tick — and
      // an unticked mod is one Apply REMOVES from the search.
      return {namespace: filter.namespace, needle: templateNeedle(filter.text), value};
    });
  }

  // The search's excluded ("Not") stats as needle matchers, so the per-mod Not toggle pre-marks any
  // mod the current search already excludes. Presence-based, so no min/max — same needle as
  // buildFormFilters.
  private buildNotFormFilters(): FormFilter[] {
    return this.searchPanel
      .getNotStatFilters()
      .map((filter) => ({namespace: filter.namespace, needle: templateNeedle(filter.text), value: {}}));
  }

  // Pre-tick + pre-fill a control from the search form's active filters (network-free):
  // match by namespace + stat template text — the same signal that highlights the mod.
  // So a plain top-bar Search reflects which mods it filters on, with no API call and
  // no interaction needed. Skips controls already handled by the id-based backfill, and
  // never clobbers a value the user has typed.
  private backfillFromForm(control: InjectedControl, statText: string) {
    if (control.enabledInput.checked) return;

    const controlNamespace = control.statId.split('.')[0];
    const match = this.formFilters.find(
      (filter) =>
        (filter.namespace === null || normalizeNamespace(filter.namespace) === controlNamespace) &&
        filter.needle.test(statText)
    );
    if (!match) return;

    if (control.minInput && match.value.min !== undefined && control.minInput.dataset.btTouched !== 'true') {
      control.minInput.value = String(match.value.min);
    }
    if (control.maxInput && match.value.max !== undefined && control.maxInput.dataset.btTouched !== 'true') {
      control.maxInput.value = String(match.value.max);
    }
    control.enabledInput.checked = true;
    control.wrapper.classList.add('bt-is-enabled');
    control.inSearch = true;
  }

  // Pre-mark the Not toggle from the search form's `not` group (network-free): match by namespace +
  // stat template, the same signal the include pre-tick uses. So a search that already excludes this
  // mod shows the toggle active on render, with no API call.
  private backfillNotFromForm(control: InjectedControl, statText: string) {
    if (control.notButton.classList.contains('bt-is-not')) return;

    // PoE2 website: the trade app's own state names the excluded stats by id.
    if (this.notStatIds.has(control.statId)) {
      this.setNot(control, true);
      return;
    }

    const controlNamespace = control.statId.split('.')[0];
    const match = this.notFormFilters.find(
      (filter) =>
        (filter.namespace === null || normalizeNamespace(filter.namespace) === controlNamespace) &&
        filter.needle.test(statText)
    );
    if (!match) return;

    this.setNot(control, true);
  }

  // Pre-tick + pre-fill a single control from this.activeFilters (the current
  // search's filters, sourced either from sessionStorage after our own Apply or
  // lazily from the API). Never clobbers a value the user has already typed.
  private backfillControl(control: InjectedControl) {
    const active = this.activeFilters[control.statId];
    if (!active) return;

    if (control.minInput && active.min !== undefined && control.minInput.dataset.btTouched !== 'true') {
      control.minInput.value = String(active.min);
    }
    if (control.maxInput && active.max !== undefined && control.maxInput.dataset.btTouched !== 'true') {
      control.maxInput.value = String(active.max);
    }
    control.enabledInput.checked = true;
    control.wrapper.classList.add('bt-is-enabled');
    control.inSearch = true;
  }

  enhance(itemElement: HTMLElement) {
    const modElements = itemElement.querySelectorAll<HTMLElement>(MODS_SELECTOR);
    const controls: InjectedControl[] = [];
    let lastControlledMod: HTMLElement | null = null;
    let firstWrapper: HTMLElement | null = null;

    modElements.forEach((modElement) => {
      const valueSpan = modElement.querySelector<HTMLElement>(STAT_FIELD_SELECTOR);
      const field = valueSpan && valueSpan.dataset.field;
      if (!valueSpan || !field) return;

      const statId = normalizeStatId(field);
      const statText = valueSpan.textContent || '';
      // Scalable (gets min/max) when the mod is a pseudo total, a rolled affix whose
      // label shows a value range, OR a tiered explicit affix (P#/S# prefix) that has
      // a numeric value but a single-value tier label (e.g. "+3 to Level of all Melee
      // Skills" / "S3 [3]") — these still filter by min/max on the trade site. Fixed
      // mods (e.g. "Cannot be Ignited", or "[1] …every 4 seconds" — no prefix, or no
      // numeric value) get a presence-only checkbox.
      const leftLabel = modElement.querySelector<HTMLElement>('.lc.l')?.textContent || '';
      const isPseudo = modElement.classList.contains('item-mod--pseudo') || modElement.classList.contains('pseudoMod');
      const scalable =
        isPseudo ||
        ROLL_RANGE_PATTERN.test(leftLabel) ||
        (TIER_PREFIX_PATTERN.test(leftLabel.trim()) && ROLLED_VALUE_PATTERN.test(statText));

      // Leave min empty by default, mirroring the trade site's own filter rows where the user
      // opts into a bound. Mods already part of the current search still get their value
      // back-filled (backfillFromForm + the post-Apply snapshot), network-free.
      const minValue = '';

      const control = this.renderControl(scalable, minValue, '');

      // Mark inputs as touched on edit so back-fill never overwrites a value the user typed.
      [control.minInput, control.maxInput].forEach((input) => {
        if (input) input.addEventListener('input', () => (input.dataset.btTouched = 'true'));
      });

      modElement.style.position = 'relative'; // anchor the right-aligned control
      modElement.classList.add('bt-has-stat-filter'); // taller row so controls don't overlap
      modElement.appendChild(control.wrapper);
      const injected: InjectedControl = {
        statId,
        minInput: control.minInput,
        maxInput: control.maxInput,
        enabledInput: control.enabledInput,
        notButton: control.notButton,
        wrapper: control.wrapper,
      };
      controls.push(injected);
      // The Not toggle excludes this mod from the search the instant it's clicked (separate from
      // Apply) — same in-place, page-bridge re-run as the Corrupted quick-filter.
      control.notButton.addEventListener('click', () => {
        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        this.handleNotToggle(injected);
      });
      // If the active filters are already known (restored from our own Apply), tick
      // this control immediately — no need to wait for the user to interact.
      if (this.activeFiltersFetched) this.backfillControl(injected);
      // And tick anything the search form already filters on (network-free) — this is
      // what makes a plain top-bar Search pre-check its mods without an Apply.
      this.backfillFromForm(injected, statText);
      // Pre-mark the Not toggle if the search already excludes this mod (network-free).
      this.backfillNotFromForm(injected, statText);
      lastControlledMod = modElement;
      if (!firstWrapper && scalable) firstWrapper = control.wrapper; // size the button to a full control
    });

    if (controls.length === 0 || !lastControlledMod) return;
    const anchorMod = lastControlledMod as HTMLElement;

    // Place the Apply button in the right-hand control column, just below the last
    // mod's controls, and match its width to the column.
    const modContainer = (modElements[0].parentElement as HTMLElement) || itemElement;
    modContainer.style.position = 'relative';

    const button = this.renderApplyButton(controls);
    if (firstWrapper) button.style.width = `${(firstWrapper as HTMLElement).offsetWidth}px`;
    const offsetTop = anchorMod.getBoundingClientRect().bottom - modContainer.getBoundingClientRect().top;
    button.style.top = `${offsetTop + 4}px`;
    modContainer.appendChild(button);

    // A small toggle just above the first control that collapses/shows the whole filter
    // column, so the right-aligned controls can be tucked away when they cover long mod
    // text. Anchored to the first controlled mod (the first control's parent) so it sits
    // right by the controls and shifts with the mods — e.g. when quality-simulator inserts
    // its box above them.
    const firstControlledMod = controls[0].wrapper.parentElement;
    if (firstControlledMod) firstControlledMod.appendChild(this.renderFilterToggle());
  }

  // Eye-icon button pinned to the top-right of each result. Clicking any one toggles
  // `bt-filters-collapsed-all` on <body>, which (via CSS) hides every injected control +
  // the Apply button across ALL results at once so the underlying mod text is readable.
  // The eyes themselves stay visible and all reflect the shared collapsed state.
  private renderFilterToggle(): HTMLButtonElement {
    const button = window.document.createElement('button');
    button.type = 'button';
    button.classList.add('bt-filter-toggle');
    button.title = this.intl.t('item-results.apply-stat-filter.toggle');

    const svgNs = 'http://www.w3.org/2000/svg';
    const icon = window.document.createElementNS(svgNs, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    const path = window.document.createElementNS(svgNs, 'path');
    path.setAttribute(
      'd',
      'M12 5C6.5 5 2.7 9.6 1.5 12c1.2 2.4 5 7 10.5 7s9.3-4.6 10.5-7C21.3 9.6 17.5 5 12 5zm0 12a5 5 0 110-10 5 5 0 010 10zm0-2.3a2.7 2.7 0 100-5.4 2.7 2.7 0 000 5.4z'
    );
    icon.appendChild(path);
    button.appendChild(icon);

    button.addEventListener('click', () => {
      window.document.body.classList.toggle('bt-filters-collapsed-all');
    });

    return button;
  }

  private renderControl(
    scalable: boolean,
    minValue: string,
    maxValue: string
  ): {
    wrapper: HTMLElement;
    minInput?: HTMLInputElement;
    maxInput?: HTMLInputElement;
    enabledInput: HTMLInputElement;
    notButton: HTMLButtonElement;
  } {
    const wrapper = window.document.createElement('span');
    wrapper.classList.add('bt-apply-stat-filter');

    let minInput: HTMLInputElement | undefined;
    let maxInput: HTMLInputElement | undefined;
    if (scalable) {
      const min = this.renderField('min', minValue);
      const max = this.renderField('max', maxValue);
      minInput = min.input;
      maxInput = max.input;
      wrapper.appendChild(min.field);
      wrapper.appendChild(max.field);
    }

    // "Ø" exclude toggle: sits just right of the enable checkbox (appended after it below) and, on
    // click, adds this mod to the search's Not group instantly (wired in enhance()). Red while active.
    const notButton = window.document.createElement('button');
    notButton.type = 'button';
    notButton.classList.add('bt-apply-stat-filter-not');
    // data-tooltip (not `title`) so it renders the same themed hover tooltip as the copy buttons.
    notButton.dataset.tooltip = this.intl.t('item-results.apply-stat-filter.not');
    notButton.appendChild(this.buildNotIcon());

    // Opt-in toggle: only enabled mods are applied, so Apply doesn't filter every mod.
    // The wrapper carries `bt-is-enabled` so the fields can dim while disabled.
    const enabledInput = window.document.createElement('input');
    enabledInput.type = 'checkbox';
    enabledInput.classList.add('bt-apply-stat-filter-enabled');
    enabledInput.title = this.intl.t('item-results.apply-stat-filter.enable');
    enabledInput.addEventListener('change', () => {
      wrapper.classList.toggle('bt-is-enabled', enabledInput.checked);
      // Include and Not are mutually exclusive — ticking include clears the Not marking (the actual
      // not-group entry is dropped when Apply runs; see page-bridge applyStats).
      if (enabledInput.checked) {
        notButton.classList.remove('bt-is-not');
        wrapper.classList.remove('bt-is-not');
      }
    });

    wrapper.appendChild(enabledInput);
    wrapper.appendChild(notButton);

    return {wrapper, minInput, maxInput, enabledInput, notButton};
  }

  // A small "no entry" glyph (circle + diagonal) for the exclude toggle, drawn with currentColor so
  // it inherits the button's muted → red state.
  private buildNotIcon(): SVGSVGElement {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = window.document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const circle = window.document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '9');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', 'currentColor');
    circle.setAttribute('stroke-width', '2.4');
    const line = window.document.createElementNS(ns, 'line');
    line.setAttribute('x1', '5.6');
    line.setAttribute('y1', '5.6');
    line.setAttribute('x2', '18.4');
    line.setAttribute('y2', '18.4');
    line.setAttribute('stroke', 'currentColor');
    line.setAttribute('stroke-width', '2.4');
    svg.appendChild(circle);
    svg.appendChild(line);
    return svg;
  }

  private renderField(bound: 'min' | 'max', value: string): {field: HTMLElement; input: HTMLInputElement} {
    const field = window.document.createElement('span');
    field.classList.add('bt-apply-stat-filter-field');

    const input = window.document.createElement('input');
    input.type = 'number';
    input.placeholder = bound;
    input.dataset.bound = bound;
    input.value = value;

    const spinners = window.document.createElement('span');
    spinners.classList.add('bt-apply-stat-filter-spinners');
    spinners.appendChild(this.renderSpinner('up', () => this.stepValue(input, 1)));
    spinners.appendChild(this.renderSpinner('down', () => this.stepValue(input, -1)));

    field.appendChild(input);
    field.appendChild(spinners);

    return {field, input};
  }

  private renderSpinner(direction: 'up' | 'down', onClick: () => void): HTMLButtonElement {
    const button = window.document.createElement('button');
    button.type = 'button';
    button.classList.add('bt-apply-stat-filter-spinner', `bt-apply-stat-filter-spinner-${direction}`);
    button.addEventListener('click', onClick);

    return button;
  }

  private stepValue(input: HTMLInputElement, delta: number) {
    const current = parseInt(input.value, 10);
    const next = (Number.isNaN(current) ? 0 : current) + delta;
    input.value = String(Math.max(0, next));
  }

  private renderApplyButton(controls: InjectedControl[]): HTMLElement {
    const button = window.document.createElement('button');
    button.classList.add('btn', 'btn-default', 'bt-apply-stat-filter-button');
    button.appendChild(buildGameIcon(MAGNIFIER_ICON_PATH));
    button.appendChild(window.document.createTextNode(this.intl.t('item-results.apply-stat-filter.apply')));
    button.addEventListener('click', () => {
      if (button.classList.contains('bt-is-loading')) return; // block double-apply / spam
      button.classList.add('bt-is-loading');
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      this.handleApply(controls).then(() => {
        // In-place search re-renders the results (replacing this button); the navigation
        // fallback reloads. Either way, clear the spinner once Apply resolves.
        button.classList.remove('bt-is-loading');
      });
    });
    this.bindEnterToApply(controls, button);

    return button;
  }

  // Enter in any min/max box applies right away, mirroring the trade site's own filter rows where
  // Enter runs the search. The mod whose box has focus is ticked first when it holds a value — the
  // user just typed a bound there, so Enter means "filter by it"; an empty box just applies whatever
  // is already ticked. Goes through the button's click so the loading guard + spinner still apply.
  private bindEnterToApply(controls: InjectedControl[], button: HTMLElement) {
    controls.forEach((control) => {
      const onKeydown = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        this.enableIfValued(control);
        button.click();
      };
      if (control.minInput) control.minInput.addEventListener('keydown', onKeydown);
      if (control.maxInput) control.maxInput.addEventListener('keydown', onKeydown);
    });
  }

  // Tick a control whose min or max box holds a value. Fires change so the wrapper picks up
  // `bt-is-enabled` and any Not marking is cleared (same path as a manual tick).
  private enableIfValued(control: InjectedControl) {
    const hasValue = Boolean(control.minInput?.value || control.maxInput?.value);
    if (!hasValue || control.enabledInput.checked) return;
    control.enabledInput.checked = true;
    control.enabledInput.dispatchEvent(new Event('change'));
  }

  // Returns true once the new search has been initiated (success), false on any bail
  // (nothing enabled, rate-limited, error) so the caller can drop the loading state.
  private async handleApply(controls: InjectedControl[]): Promise<boolean> {
    const enabled = controls.filter((control) => control.enabledInput.checked);
    if (enabled.length === 0) {
      this.flashMessages.alert(this.intl.t('item-results.apply-stat-filter.none-enabled'));
      return false;
    }

    // Preferred path: merge the filters into the trade app's live search and trigger its own
    // Search button — an in-place search, ONE request, no full-page reload. The old path POSTed
    // our own search AND navigated to it, which made the trade site re-run the search on load:
    // two search requests per Apply, doubling rate-limit pressure (a 429 on the reload blanked
    // the results — the "item disappears" bug). It also keeps type/term/name/existing-filters
    // automatically, since it mutates the store rather than rebuilding the query.
    const filters = enabled.map((control) => ({id: control.statId, value: this.controlValue(control)}));
    // Stats whose control the user UNticked: drop them from the search so unchecking a mod and
    // applying actually removes that filter (otherwise it lingers in the search and re-ticks).
    // Only the ones the search is known to filter on, though — a mod that was never ticked has
    // nothing to remove, and if it is in the search after all (its pre-tick missed: a translated
    // form, a stat template we failed to match) then dropping it is not what the user asked for.
    const removeIds = controls
      .filter((control) => !control.enabledInput.checked && control.inSearch)
      .map((control) => control.statId);
    this.bridgeRefusal = null;
    if (await this.applyInPlace(filters, removeIds)) {
      // No reload happens. The trade site's form now carries the new filters (it renders from the
      // store we just wrote), so have the next prepare() re-read it: the re-rendered results then
      // pre-tick exactly what this search filters on. We don't keep our own copy of what was
      // applied — it would outlive the search if that one came back empty.
      this.stateDirty = true;
      // Should these very controls outlive the search (the rows normally get rebuilt): what is
      // ticked is in the search now, what is not is out of it.
      controls.forEach((control) => (control.inSearch = control.enabledInput.checked));
      return true;
    }

    // The trade app is there, but its Search button can't be pressed right now (a search is still
    // running, or a live search is on). Nothing was changed: say so and leave it at that. The
    // fallback would start a second search behind the first one's back.
    if (this.bridgeRefusal) {
      this.flashMessages.alert(this.intl.t(BRIDGE_REFUSAL_MESSAGES[this.bridgeRefusal]));
      return false;
    }

    // Fallback (page-bridge unavailable / failed). On the PoE2 website: open the address of the new
    // search, no request of ours. On the legacy site: build the query and navigate, as before.
    if (this.isPoe2Site) return this.applyViaStateUrl(enabled, removeIds);

    return this.applyViaNavigation(enabled, removeIds);
  }

  // Ask the page-bridge (main world) to sync our stat filters into the trade app's store (set
  // the enabled ones, drop the removed ones) and click its native Search — searching in place
  // with no reload. Resolves false when the bridge isn't present or fails, so the caller falls
  // back to the API path.
  private applyInPlace(filters: StatFilterEntry[], removeIds: string[]): Promise<boolean> {
    return new Promise((resolve) => {
      const requestId = `bt-apply-${++this.bridgeSeq}`;
      const onMessage = (event: MessageEvent) => {
        const data = event.data as {__btBridge?: string; requestId?: string; ok?: boolean; reason?: unknown} | null;
        if (event.source !== window || !data || data.__btBridge !== 'apply-done' || data.requestId !== requestId) return;
        window.clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        this.bridgeRefusal = toBridgeRefusal(data.reason); // only a failed reply carries one
        resolve(Boolean(data.ok));
      };
      const timer = window.setTimeout(() => {
        window.removeEventListener('message', onMessage);
        resolve(false);
      }, 600);
      window.addEventListener('message', onMessage);
      window.postMessage({__btBridge: 'apply-stats', requestId, filters, removeIds}, '*');
    });
  }

  // Toggle this mod's exclusion: mark the Ø optimistically, then ask the page-bridge to add/remove
  // it from the search's `not` group and re-run in place. Take the mark back + warn if the bridge
  // isn't available or turns it down (same instant, no-Apply model as the Corrupted quick-filter).
  //
  // Only the Ø mark is optimistic. The mod's tick and bounds are left alone until the search has
  // really changed: a refusal is an everyday answer (a live search, the site still busy), and it
  // must leave the row exactly as it was — a mod the search still requires, shown unticked with
  // its bounds wiped, would be dropped from the search by the next Apply.
  private async handleNotToggle(control: InjectedControl) {
    const active = !control.notButton.classList.contains('bt-is-not');
    this.markNot(control, active);

    this.bridgeRefusal = null;
    const ok = await this.applyNot(control.statId, active);
    if (!ok) {
      this.markNot(control, !active);
      // A search that is still running (or a live one) gets its own, truthful message.
      const message = this.bridgeRefusal
        ? BRIDGE_REFUSAL_MESSAGES[this.bridgeRefusal]
        : 'item-results.apply-stat-filter.not-error';
      this.flashMessages.alert(this.intl.t(message));
      return;
    }
    this.stateDirty = true; // the search changed in place — re-read the form on the next render
    if (!active) return;

    // The search excludes the stat now, which took it out of the required ones.
    this.clearInclude(control);
    control.inSearch = false;
  }

  // Reflect the Not state of the search on a control. On also clears the include filter on the
  // same mod — a mod can't be both required and excluded.
  private setNot(control: InjectedControl, active: boolean) {
    this.markNot(control, active);
    if (active) this.clearInclude(control);
  }

  private markNot(control: InjectedControl, active: boolean) {
    control.notButton.classList.toggle('bt-is-not', active);
    control.wrapper.classList.toggle('bt-is-not', active);
  }

  // Unticks a mod and empties its min/max.
  private clearInclude(control: InjectedControl) {
    control.enabledInput.checked = false;
    control.wrapper.classList.remove('bt-is-enabled');
    if (control.minInput) control.minInput.value = '';
    if (control.maxInput) control.maxInput.value = '';
  }

  // Ask the page-bridge to add (active) / remove (!active) this stat in the search's `not` group and
  // click the native Search — an in-place re-run, no reload. Resolves false when the bridge is
  // missing or fails, so the caller can revert the optimistic toggle.
  private applyNot(statId: string, active: boolean): Promise<boolean> {
    return new Promise((resolve) => {
      const requestId = `bt-not-${++this.bridgeSeq}`;
      const onMessage = (event: MessageEvent) => {
        const data = event.data as {__btBridge?: string; requestId?: string; ok?: boolean; reason?: unknown} | null;
        if (event.source !== window || !data || data.__btBridge !== 'not-done' || data.requestId !== requestId) return;
        window.clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        this.bridgeRefusal = toBridgeRefusal(data.reason); // only a failed reply carries one
        resolve(Boolean(data.ok));
      };
      const timer = window.setTimeout(() => {
        window.removeEventListener('message', onMessage);
        resolve(false);
      }, 600);
      window.addEventListener('message', onMessage);
      window.postMessage({__btBridge: 'toggle-not', requestId, statId, active}, '*');
    });
  }

  // The fallback on the PoE2 website (pathofexile2.com/trade), with no request of ours at all.
  // There a search's address IS its query — gzipped into the last path segment — and the site
  // loads whatever query it is opened on. So: unpack the current address, merge the ticked mods,
  // pack it again and open that address. The site then loads the query and runs the search itself.
  //
  // Nothing of the legacy fallback below can be used there. Its search POST and its GET-by-id go to
  // endpoints that are not this host's, the host's own need the site's session token (which the
  // extension must never touch), and a search id is not something that site can be opened on.
  //
  // The query is read from the address only — never from the bridge's snapshot of the form, which
  // is the form's state and not quite the query the site would send (toApiQuery papers over that
  // for the legacy POST; an address built from it would not be the site's own).
  private async applyViaStateUrl(enabled: InjectedControl[], removeIds: string[]): Promise<boolean> {
    const failure = await this.openMergedSearch(enabled, removeIds);
    if (failure) this.flashMessages.alert(this.intl.t(failure));

    return !failure;
  }

  // Opens the address of the current search with Apply's changes merged in. Resolves with the
  // message of what stood in the way, or null once the new address is being opened.
  private async openMergedSearch(enabled: InjectedControl[], removeIds: string[]): Promise<string | null> {
    // Opening another address would silently end a running live search.
    if (this.tradeLocation.isLive) return BRIDGE_REFUSAL_MESSAGES.live;

    const current = await this.readAddressQuery();
    if (!current) return LOOKUP_FAILURE_MESSAGES.unavailable;

    this.mergeIntoQuery(current.query, enabled, removeIds);
    const nextSlug = await encodeQuerySlug(current.query);
    if (!nextSlug) return LOOKUP_FAILURE_MESSAGES.unavailable;

    // Every one of these reloads makes the site load and run a search; two in a row — or one right
    // after the site's own — can already be more than its rate limit allows.
    const lastSearchAt = Math.max(this.lastAppliedAt(), this.lastSiteSearchAt);
    if (Date.now() - lastSearchAt < STATE_NAVIGATION_MIN_INTERVAL_MS) return BRIDGE_REFUSAL_MESSAGES.busy;

    // Pre-ticks the mods on the page that comes next, and stamps the time for the guard above.
    this.storeAppliedFilters(current.query);

    // Same address, new search: the locale, realm and league stay exactly as the site wrote them.
    window.location.assign(`${current.pathPrefix}${nextSlug}`);
    return null;
  }

  // The query the page address holds, and the address up to it. Null when the address does not
  // end in a search we can read (no search yet, a tab without one, an address we do not
  // understand) — such an address is left alone.
  private async readAddressQuery(): Promise<{query: TradeQuery; pathPrefix: string} | null> {
    const slug = this.tradeLocation.slug;
    const path = window.location.pathname.replace(/\/+$/, '');
    if (!slug || !path.endsWith(`/${slug}`)) return null;

    const query = await decodeQuerySlug(slug);

    return query ? {query, pathPrefix: path.slice(0, -slug.length)} : null;
  }

  // Apply's changes, written into a query the way the page-bridge writes them into the trade
  // app's own state.
  private mergeIntoQuery(query: TradeQuery, enabled: InjectedControl[], removeIds: string[]) {
    this.mergeControls(query, enabled);

    const enabledIds = enabled.map((control) => control.statId);
    query.stats.forEach((group) => {
      if (!Array.isArray(group.filters)) return;

      if (group.type === 'and') {
        // Drop the unticked stats, and switch back on a ticked one the form had switched off.
        group.filters = group.filters.filter((filter) => !removeIds.includes(filter.id));
        group.filters.forEach((filter) => {
          if (filter.disabled && enabledIds.includes(filter.id)) filter.disabled = false;
        });
      } else if (group.type === 'not') {
        // A stat can't be both required and excluded.
        group.filters = group.filters.filter((filter) => !enabledIds.includes(filter.id));
      }
    });
  }

  // Legacy site (pathofexile.com/trade, /trade2) fallback: POST the merged query, open the result.
  private async applyViaNavigation(enabled: InjectedControl[], removeIds: string[]): Promise<boolean> {
    // Never on the PoE2 website — see applyViaStateUrl.
    if (this.isPoe2Site) return this.applyViaStateUrl(enabled, removeIds);

    const encodedLeague = this.encodedLeague;

    const lookup = await this.loadQuery();
    if ('failure' in lookup) {
      // The current search couldn't be read (rate-limited, or not available at all). Cancel rather
      // than POST the ticked mods on their own: that search would silently lose the item name,
      // type and every other filter — the results turn into unrelated items.
      this.flashMessages.alert(this.intl.t(LOOKUP_FAILURE_MESSAGES[lookup.failure]));
      return false;
    }
    const query = lookup.query;
    this.mergeControls(query, enabled);
    // Drop the unticked stats from the and-group too, so they don't carry into the new search.
    if (removeIds.length) {
      const andGroup = query.stats.find((group) => group.type === 'and');
      if (andGroup) andGroup.filters = andGroup.filters.filter((filter) => !removeIds.includes(filter.id));
    }

    let searchId: string | null = null;
    let rateLimited = false;
    try {
      const response = await window.fetch(`${this.searchApiBase}/${encodedLeague}`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        credentials: 'include',
        body: JSON.stringify({query, sort: {price: 'asc'}}),
      });
      if (response.status === HTTP_TOO_MANY_REQUESTS) rateLimited = true;
      else if (response.ok) searchId = ((await response.json()) as {id?: string}).id || null;
    } catch (_error) {
      searchId = null;
    }

    if (rateLimited) {
      this.flashMessages.alert(this.intl.t('item-results.apply-stat-filter.rate-limited'));
      return false;
    }
    if (!searchId) {
      this.flashMessages.alert(this.intl.t('general.generic-alert-flash'));
      return false;
    }

    // Remember the FULL applied query (pre-existing filters + the ones we just
    // enabled) so the post-reload page pre-ticks every mod the search filters on,
    // not only the controls toggled this time — consumed in prepare(). Not keyed by
    // search id: the site rewrites the id on load, so a single "pending" entry is used.
    this.storeAppliedFilters(query);

    window.location.href = `${this.searchUiBase}/${encodedLeague}/${searchId}`;
    return true;
  }

  private storeAppliedFilters(query: TradeQuery) {
    try {
      const payload = {filters: queryToFilterMap(query), ts: Date.now()};
      window.sessionStorage.setItem(APPLIED_STORAGE_KEY, JSON.stringify(payload));
    } catch (_error) {
      // sessionStorage unavailable — pre-tick falls back to the lazy API fetch.
    }
  }

  // When the last Apply that left the page was made, in this tab (0 when there was none).
  private lastAppliedAt(): number {
    try {
      const raw = window.sessionStorage.getItem(APPLIED_STORAGE_KEY);
      const stamp = raw ? (JSON.parse(raw) as {ts?: unknown}).ts : null;

      return typeof stamp === 'number' ? stamp : 0;
    } catch (_error) {
      return 0;
    }
  }

  // Ask the page-bridge (main world) for the trade app's current query — no network, so it
  // doesn't count against GGG's rate limit. Resolves null if the bridge isn't present or the
  // store can't be read, so the caller falls back to the API GET.
  private readStoreQuery(): Promise<TradeQuery | null> {
    return new Promise((resolve) => {
      const requestId = `bt-query-${++this.bridgeSeq}`;
      const onMessage = (event: MessageEvent) => {
        const data = event.data as {__btBridge?: string; requestId?: string; query?: unknown} | null;
        if (event.source !== window || !data || data.__btBridge !== 'query' || data.requestId !== requestId) return;
        window.clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        resolve(this.toApiQuery(data.query));
      };
      const timer = window.setTimeout(() => {
        window.removeEventListener('message', onMessage);
        resolve(null); // no reply (bridge missing / store not ready) → fall back to the GET
      }, 250);
      window.addEventListener('message', onMessage);
      window.postMessage({__btBridge: 'get-query', requestId}, '*');
    });
  }

  // Convert the trade app's stored query (Vue store `persistent`) into the API POST shape.
  // The store keeps stats/filters already in API form; only `status` differs (a bare option
  // string vs `{option}`). Returns null when the snapshot doesn't look like a usable query.
  private toApiQuery(persistent: unknown): TradeQuery | null {
    const p = persistent as
      | {status?: unknown; stats?: unknown; filters?: object; type?: unknown; term?: unknown; name?: unknown}
      | null;
    if (!p || !Array.isArray(p.stats)) return null;
    const query: TradeQuery = {
      status: {option: typeof p.status === 'string' ? p.status : 'online'},
      stats: p.stats as StatGroup[],
    };
    if (p.filters) query.filters = p.filters;
    // Preserve the search's scope so the navigation fallback doesn't silently widen Apply to
    // every item type/name (the in-place path keeps these automatically by mutating the store).
    if (p.type !== undefined && p.type !== null && p.type !== '') query.type = p.type;
    if (p.term !== undefined && p.term !== null && p.term !== '') query.term = p.term;
    if (p.name !== undefined && p.name !== null && p.name !== '') query.name = p.name;
    return query;
  }

  // Resolve the current search's query from its URL slug — the fallback for when the page-bridge
  // can't provide it. No slug means there is no search yet, so start from an empty query. A
  // compressed-query slug (the Vue 3 site) decodes locally with no request; a classic search id is
  // fetched from the API. Anything else is a failure — never an empty query: merging Apply's mods
  // into a blank one searched for every item carrying them, dropping the item name and the rest.
  private async fetchQuery(slug: string | null): Promise<QueryLookup> {
    if (!slug) return {query: {status: {option: 'online'}, stats: [{type: 'and', filters: []}]}};

    const decoded = await decodeQuerySlug(slug);
    if (decoded) return {query: decoded};
    // The PoE2 website has no searches stored under an id, and its API is not ours to call.
    if (this.isPoe2Site) return {failure: 'unavailable'};

    return this.fetchStoredQuery(slug);
  }

  // GET a search stored server-side under a classic id (the pre-Vue-3 site). Legacy site only —
  // fetchQuery keeps the PoE2 website away from it.
  private async fetchStoredQuery(slug: string): Promise<QueryLookup> {
    try {
      const url = `${this.searchApiBase}/${this.encodedLeague}/${slug}`;
      const response = await window.fetch(url, {credentials: 'include'});
      if (response.status === HTTP_TOO_MANY_REQUESTS) return {failure: 'rate-limited'};

      const current = response.ok ? toQuery(((await response.json()) as {query?: unknown}).query) : null;
      if (current) return {query: current};
    } catch (_error) {
      // network error / malformed body — reported as unavailable below
    }
    return {failure: 'unavailable'};
  }

  // Resolve the current search query to merge Apply's filters into. Prefer the in-page query
  // (via the bridge — no network); fall back to the URL slug only when that fails. Clones the
  // result so mergeControls never mutates the source.
  private async loadQuery(): Promise<QueryLookup> {
    const stored = await this.readStoreQuery();
    const lookup: QueryLookup = stored ? {query: stored} : await this.fetchQuery(this.tradeLocation.slug);
    if ('failure' in lookup) return lookup;

    return {query: JSON.parse(JSON.stringify(lookup.query)) as TradeQuery};
  }

  private mergeControls(query: TradeQuery, controls: InjectedControl[]) {
    let andGroup = query.stats.find((group) => group.type === 'and');
    if (!andGroup) {
      andGroup = {type: 'and', filters: []};
      query.stats.unshift(andGroup);
    }

    controls.forEach((control) => {
      // Empty value is intentional for presence-only mods ("must have this mod").
      const value = this.controlValue(control);

      // Scope the lookup to the and-group we write into; searching across all
      // groups could overwrite a weight/count/if/not group's filter value.
      const existing = (andGroup as StatGroup).filters.find((filter) => filter.id === control.statId);

      if (existing) {
        existing.value = value;
      } else {
        (andGroup as StatGroup).filters.push({id: control.statId, value});
      }
    });
  }

  // Reads a control's numeric min/max into a StatFilterValue (empty = presence-only).
  private controlValue({minInput, maxInput}: InjectedControl): StatFilterValue {
    const value: StatFilterValue = {};
    const min = minInput ? parseFloat(minInput.value) : NaN;
    const max = maxInput ? parseFloat(maxInput.value) : NaN;
    if (!Number.isNaN(min)) value.min = min;
    if (!Number.isNaN(max)) value.max = max;
    return value;
  }
}

declare module '@ember/service' {
  interface Registry {
    'item-results/enhancers/apply-stat-filter': ApplyStatFilter;
  }
}
