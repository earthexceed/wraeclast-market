// Vendor
import Service, {inject as service} from '@ember/service';
import window from 'ember-window-mock';
import {restartableTask} from 'ember-concurrency-decorators';
import {timeout} from 'ember-concurrency';
import Evented from '@ember/object/evented';

// Types
import {
  ExactTradeLocationStruct,
  TradeLocationChangeEvent,
  TradeLocationStruct,
  TradeSiteVersion,
} from 'better-trading/types/trade-location';
import {Task} from 'better-trading/types/ember-concurrency';
import TradeLocationHistory from 'better-trading/services/trade-location/history';

// Utilities
import {isCompressedSlug} from 'better-trading/utilities/trade-slug';
import {buildTradeUrl, parseTradePath, ParsedTradePath, TradeSite} from 'better-trading/utilities/trade-site';

// Config
import config from 'better-trading/config/environment';

// Selectors
// The site's result container. The site re-creates it every time a search actually runs (its
// results block unmounts while the request is in flight) — a search with no results and the bulk
// exchange included — and nothing else replaces it: not an edit of the form, not "load more", not
// a layout switch, not showing or hiding the form. Read live on the rebuilt site, 2026-11-21.
const RESULT_SET_SELECTOR = '.resultset';

export default class TradeLocation extends Service.extend(Evented) {
  @service('trade-location/history')
  tradeLocationHistory: TradeLocationHistory;

  // The last league the address showed, per game. On the PoE2 website some trade pages have none
  // in their address (the About / Settings / History tabs, the page before the site has picked a
  // league) while the bookmarks stay on screen and still need one to link to — see getTradeUrl.
  // Declared first — and so, not private — because the initial read of the address just below
  // already fills it.
  lastSeenLeagues: Partial<Record<TradeSiteVersion, string>> = {};

  lastTradeLocation: ExactTradeLocationStruct = this.currentTradeLocation;

  // PoE2 website: the locale segment the address started with at the last look ("th" in
  // /th/trade/…). Always null on the legacy site.
  private lastLocalePrefix: string | null = this.parsedPath.localePrefix;

  // The result sets the history has already been offered, so that a search counts once.
  private offeredResultSets = new WeakSet<Element>();

  // Which of the two homes of the trade app this page is: the legacy pathofexile.com/trade(2), or
  // the trade route of the PoE2 website (pathofexile2.com/trade).
  get site(): TradeSite {
    return this.parsedPath.site;
  }

  // Whether the address is inside the trade app. Always true on the legacy site; on the PoE2
  // website it tells the trade route from the rest of the site.
  get isTradePath(): boolean {
    return this.parsedPath.isTradePath;
  }

  // PoE2 website only: the locale segment in front of the trade route ("th" in /th/trade/…).
  get localePrefix(): string | null {
    return this.parsedPath.localePrefix;
  }

  get version(): TradeSiteVersion {
    return this.currentTradeLocation.version;
  }

  get type(): string | null {
    return this.currentTradeLocation.type;
  }

  get league(): string | null {
    return this.currentTradeLocation.league;
  }

  get slug(): string | null {
    return this.currentTradeLocation.slug;
  }

  get isLive(): boolean {
    return this.currentTradeLocation.isLive;
  }

  get currentTradeLocation(): ExactTradeLocationStruct {
    return this.parseCurrentPath();
  }

  @restartableTask
  *locationPollingTask() {
    this.followLocalePrefix();

    const currentTradeLocation = this.currentTradeLocation;
    const hasLocationChanged = !this.compareExactTradeLocations(this.lastTradeLocation, currentTradeLocation);
    const newResultSet = this.findNewResultSet();

    if (this.isSearchToLog(currentTradeLocation, hasLocationChanged, Boolean(newResultSet))) {
      yield this.tradeLocationHistory.maybeLogTradeLocation(currentTradeLocation);
      this.trigger('history-change');
    }
    // Only once the history has been offered it: a tick cancelled above (the task restarts on every
    // window focus) then finds the same result set again instead of losing the search.
    if (newResultSet) this.offeredResultSets.add(newResultSet);

    if (hasLocationChanged) {
      const changeEvent: TradeLocationChangeEvent = {
        oldTradeLocation: this.lastTradeLocation,
        newTradeLocation: currentTradeLocation,
      };

      this.trigger('change', changeEvent);
      this.lastTradeLocation = currentTradeLocation;
    }

    yield timeout(config.APP.locationPollingIntervalInMilliseconds);

    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    (this.locationPollingTask as Task).perform();
  }

  initialize() {
    window.addEventListener('focus', this.startLocationPolling.bind(this));
    window.addEventListener('blur', this.stopLocationPolling.bind(this));

    this.startLocationPolling();
  }

  // in non-PC realms, league should be of form "realm/LeagueName", eg "xbox/Legion"
  getTradeUrl(version: TradeSiteVersion, type: string, slug: string, league: string | null): string | null {
    const {site, localePrefix} = this.parsedPath;
    // PoE2 website only: the legacy sites build their addresses from exactly what they are given,
    // as they always did.
    const fallbackLeague = site === 'poe2' ? this.lastSeenLeagues[version] : null;

    return buildTradeUrl(
      {site, localePrefix, origin: window.location.origin},
      version,
      type,
      slug,
      league || fallbackLeague || null
    );
  }

  compareTradeLocations(locationA: TradeLocationStruct, locationB: TradeLocationStruct) {
    return (
      locationA.version === locationB.version &&
      locationA.league === locationB.league &&
      locationA.slug === locationB.slug &&
      locationA.type === locationB.type
    );
  }

  compareExactTradeLocations(locationA: ExactTradeLocationStruct, locationB: ExactTradeLocationStruct) {
    return this.compareTradeLocations(locationA, locationB) && locationA.isLive === locationB.isLive;
  }

  async fetchHistoryEntries() {
    return this.tradeLocationHistory.fetchHistoryEntries();
  }

  async clearHistoryEntries() {
    return this.tradeLocationHistory.clearHistoryEntries();
  }

  // Whether this tick saw a search worth a history entry.
  //
  // A classic short id is minted by the server when a search runs, so a new one in the URL IS a new
  // search. A compressed slug is the query itself and the rebuilt site pushes a new one after every
  // edit of its form (and gives a blank form one on page load), while running the search leaves the
  // URL alone — logging those by URL wrote an entry per edit and none per search. For them, the
  // search is the moment its results render.
  private isSearchToLog(tradeLocation: TradeLocationStruct, hasLocationChanged: boolean, hasNewResultSet: boolean) {
    if (isCompressedSlug(tradeLocation.slug)) return hasNewResultSet;

    return hasLocationChanged;
  }

  // The result container on the page, when it is one the history was not offered yet. A read of
  // the DOM only: this runs on every polling tick, so it must never touch the trade API.
  private findNewResultSet(): Element | null {
    const resultSet = window.document.querySelector(RESULT_SET_SELECTOR);
    if (!resultSet || this.offeredResultSets.has(resultSet)) return null;

    return resultSet;
  }

  // Everything the page address says, site included. Read anew on every use: the address changes
  // under us (the site rewrites it after every edit of its form).
  private get parsedPath(): ParsedTradePath {
    return parseTradePath(window.location.hostname, window.location.pathname);
  }

  // The trade location, and nothing else: it is compared, stored in the history and handed to
  // listeners as is, so it must not grow the site-specific fields of the parsed path.
  private parseCurrentPath(): ExactTradeLocationStruct {
    const {version, type, league, slug, isLive} = this.parsedPath;
    if (league) this.lastSeenLeagues[version] = league;

    return {version, type, league, slug, isLive};
  }

  // PoE2 website: switching the site's language moves the trade route under another locale
  // segment. That changes every address getTradeUrl gives and nothing about the trade location,
  // so 'change' does not fire — this does, for whoever is showing such an address.
  private followLocalePrefix() {
    const {localePrefix} = this.parsedPath;
    if (localePrefix === this.lastLocalePrefix) return;

    this.lastLocalePrefix = localePrefix;
    this.trigger('locale-change');
  }

  private startLocationPolling() {
    if (!window.document.hasFocus()) return;

    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    (this.locationPollingTask as Task).perform();
  }

  private stopLocationPolling() {
    (this.locationPollingTask as Task).cancelAll();
  }
}

declare module '@ember/service' {
  interface Registry {
    'trade-location': TradeLocation;
  }
}
