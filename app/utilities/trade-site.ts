// Types
import {ExactTradeLocationStruct, TradeSiteVersion} from 'better-trading/types/trade-location';

// Utilities
import {isCompressedSlug} from 'better-trading/utilities/trade-slug';

// The trade app lives in two places:
//  - 'legacy': www.pathofexile.com — /trade (PoE1) and /trade2 (PoE2). A standalone page whose
//    Vue app is mounted on #trade.
//  - 'poe2': pathofexile2.com/trade — since the PoE2 full release (2026-12) the same trade app is
//    one route of the PoE2 website's single-page app: rendered inside <main class="trade__main">
//    under #app (there is no #trade), behind a login, reachable without a page load from any
//    other page of that site, and with an optional locale segment in front (/th/trade, …).
// Everything that depends on which of the two the extension is running on goes through here.
export type TradeSite = 'legacy' | 'poe2';

export const LEGACY_SITE_ORIGIN = 'https://www.pathofexile.com';

const POE2_SITE_HOSTNAMES = ['pathofexile2.com', 'www.pathofexile2.com'];
// The locale segments the PoE2 website's router accepts in front of a path
// (`/:lang(en|br|ru|th|de|fr|es|jp|tr|kr)?`). English normally has none.
const POE2_SITE_LOCALES = ['en', 'br', 'ru', 'th', 'de', 'fr', 'es', 'jp', 'tr', 'kr'];
const POE2_REALM = 'poe2';
// Realms that show up as their own path segment in front of the league.
const TRADE_REALMS = ['xbox', 'sony', POE2_REALM];
const TRADE_SEGMENT = 'trade';
const LEGACY_POE2_SEGMENT = 'trade2';
const LIVE_SEGMENT = 'live';
// The tabs of the trade app whose address carries a league and a search. The others (about,
// settings, history — new site only) are a bare /trade/<tab>.
const SEARCH_TYPES = ['search', 'exchange'];

// The trade app as rendered on the PoE2 website. `main.trade__main` alone only says the trade
// route is active — it is there while the app is still loading, and on its error page; these are
// the trade app's own elements, present once it has mounted (on every one of its tabs).
const POE2_TRADE_APP_SELECTOR = [
  '#app main.trade__main .search-panel',
  '#app main.trade__main .search-bar',
  '#app main.trade__main > .top',
].join(',');
const LEGACY_TRADE_APP_SELECTOR = '#trade';

export interface ParsedTradePath extends ExactTradeLocationStruct {
  site: TradeSite;
  // Whether the path is inside the trade app. Always true on the legacy host (its content script
  // only loads on trade pages); on the new site it tells the trade route from the rest of the site.
  isTradePath: boolean;
  // New site only: the locale segment in front of /trade ("th" in /th/trade/search/…).
  localePrefix: string | null;
}

export interface TradeSiteContext {
  site: TradeSite;
  // The origin to build new-site links on (the page's own).
  origin: string;
  localePrefix: string | null;
}

interface TradeSegments {
  type: string | null;
  league: string | null;
  slug: string | null;
  isLive: boolean;
}

const NO_SEARCH: TradeSegments = {type: null, league: null, slug: null, isLive: false};

export const detectTradeSite = (hostname: string): TradeSite => {
  return POE2_SITE_HOSTNAMES.includes((hostname || '').toLowerCase()) ? 'poe2' : 'legacy';
};

// Whether the trade app is on the page right now.
export const isTradeAppOnPage = (pageDocument: Document, site: TradeSite): boolean => {
  return Boolean(pageDocument.querySelector(site === 'poe2' ? POE2_TRADE_APP_SELECTOR : LEGACY_TRADE_APP_SELECTOR));
};

// A league under its realm — "xbox/Legion", "poe2/Standard" — the form bookmarks and history have
// always stored, and what goes back into a URL unchanged.
const leagueInRealm = (realm: string | null, league: string | undefined): string | null => {
  if (!league) return null;

  return realm ? `${realm}/${league}` : league;
};

// What follows the tab in a search address, read by position: [<realm>/]<league>[/<slug>][/live].
const parsePositionalSegments = (rest: string[]): Omit<TradeSegments, 'type'> => {
  const realm = TRADE_REALMS.includes(rest[0]) ? rest[0] : null;
  const [league, slug, live] = realm ? rest.slice(1) : rest;

  return {
    league: leagueInRealm(realm, league),
    slug: slug || null,
    isLive: live === LIVE_SEGMENT,
  };
};

// Legacy site: /<trade|trade2>/<type>[/<realm>]/<league>[/<slug>][/live].
const parseLegacySitePath = (pathname: string): ParsedTradePath => {
  const [prefix, type, ...rest] = pathname.split('/').slice(1);

  return {
    site: 'legacy',
    version: prefix === LEGACY_POE2_SEGMENT ? '2' : '1',
    isTradePath: true,
    localePrefix: null,
    type: type || null,
    ...parsePositionalSegments(rest),
  };
};

// The league of an address that carries a state, from what stands in front of the state: realm
// and league (whatever the realm is called), or a lone league. A lone realm is not a league.
const leagueBeforeState = (before: string[]): string | null => {
  if (before.length >= 2) return leagueInRealm(before[0], before[1]);
  if (before.length === 1 && !TRADE_REALMS.includes(before[0])) return before[0];

  return null;
};

const tabOf = (segment: string | undefined): string | null => (segment || '').toLowerCase() || null;

// New site: <search|exchange>[/<realm>][/<league>][/<state>][/live]. Every one of them is optional
// in the site's router and a missing one simply closes the gap, so position alone is not enough:
// the site writes /trade/search/poe2/<state> when it has no league (an ended league, say), which
// by position reads as a league. The state is always the gzipped query, which gives it away.
const parsePoe2Segments = (segments: string[]): TradeSegments => {
  const type = tabOf(segments[0]);
  // The other tabs (about, settings, history) are a bare /trade/<tab>: no league, no search.
  if (!type || !SEARCH_TYPES.includes(type)) return {...NO_SEARCH, type};

  const rest = segments.slice(1);
  const stateIndex = rest.findIndex((segment) => isCompressedSlug(segment));
  if (stateIndex < 0) return {type, ...parsePositionalSegments(rest)};

  return {
    type,
    league: leagueBeforeState(rest.slice(0, stateIndex)),
    slug: rest[stateIndex],
    isLive: rest[stateIndex + 1] === LIVE_SEGMENT,
  };
};

// The locale segment an address of the PoE2 website starts with, if it does.
const localePrefixOf = (pathParts: string[]): string | null => {
  const [first] = pathParts;

  return first && POE2_SITE_LOCALES.includes(first.toLowerCase()) ? first : null;
};

const parsePoe2SitePath = (pathname: string): ParsedTradePath => {
  // The site's router ignores case and a trailing slash.
  const pathParts = pathname.split('/').filter(Boolean);
  const localePrefix = localePrefixOf(pathParts);
  const tradeParts = localePrefix ? pathParts.slice(1) : pathParts;
  const isTradePath = tabOf(tradeParts[0]) === TRADE_SEGMENT;

  return {
    site: 'poe2',
    version: '2',
    isTradePath,
    localePrefix,
    ...(isTradePath ? parsePoe2Segments(tradeParts.slice(1)) : NO_SEARCH),
  };
};

// What a page address says about the trade app: which site and game, and the search it shows.
export const parseTradePath = (hostname: string, pathname: string): ParsedTradePath => {
  return detectTradeSite(hostname) === 'poe2' ? parsePoe2SitePath(pathname) : parseLegacySitePath(pathname);
};

// A PoE2 league as the new site's address needs it: under its realm. A realm segment is required
// there — without it the site reads the league as the realm and the state as the league.
const withRealm = (league: string): string => {
  return league.includes('/') ? league : `${POE2_REALM}/${league}`;
};

// A PoE2 search on the PoE2 website, in the language the visitor browses in. Null when there is
// no address to give: a search cannot be addressed there without its league. The site reads its
// address by position, so with the league left out it takes the search for the league and loads
// a blank form — better no link than that one.
const buildPoe2SiteUrl = (context: TradeSiteContext, type: string, slug: string, league: string | null) => {
  if (!league) return null;

  const localePath = context.localePrefix ? `/${context.localePrefix}` : '';

  return [`${context.origin}${localePath}`, TRADE_SEGMENT, type, withRealm(league), slug].join('/');
};

// The address of a stored search (a bookmark, a history entry). A PoE2 search opens on the site
// the user is on right now: the new site when that is where they are (null when it cannot be
// addressed there, see above), the legacy /trade2 otherwise — its addresses are built exactly as
// they always were. PoE1 only exists on the legacy site. In non-PC realms, league is of the form
// "realm/LeagueName" ("xbox/Legion").
export const buildTradeUrl = (
  context: TradeSiteContext,
  version: TradeSiteVersion,
  type: string,
  slug: string,
  league: string | null
): string | null => {
  if (version === '2' && context.site === 'poe2') return buildPoe2SiteUrl(context, type, slug, league);

  const basePath = version === '2' ? LEGACY_POE2_SEGMENT : TRADE_SEGMENT;

  return [LEGACY_SITE_ORIGIN, basePath, type, league, slug].join('/');
};
