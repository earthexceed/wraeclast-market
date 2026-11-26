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

// Config
import config from 'better-trading/config/environment';

// Constants
const BASE_URL = 'https://www.pathofexile.com';

// Selectors
// The site's result container. The site re-creates it every time a search actually runs (its
// results block unmounts while the request is in flight) — a search with no results and the bulk
// exchange included — and nothing else replaces it: not an edit of the form, not "load more", not
// a layout switch, not showing or hiding the form. Read live on the rebuilt site, 2026-11-21.
const RESULT_SET_SELECTOR = '.resultset';

export default class TradeLocation extends Service.extend(Evented) {
  @service('trade-location/history')
  tradeLocationHistory: TradeLocationHistory;

  lastTradeLocation: ExactTradeLocationStruct = this.currentTradeLocation;

  // The result sets the history has already been offered, so that a search counts once.
  private offeredResultSets = new WeakSet<Element>();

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
  getTradeUrl(version: TradeSiteVersion, type: string, slug: string, league: string) {
    const basePath = version === '2' ? 'trade2' : 'trade';
    return [BASE_URL, basePath, type, league, slug].join('/');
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

  private parseVersion(tradePathPrefix: string) {
    return tradePathPrefix === 'trade2' ? '2' : '1';
  }

  private parseCurrentPath(): ExactTradeLocationStruct {
    const tradeRealms = ['xbox', 'sony', 'poe2'];
    const pathParts = window.location.pathname.split('/').slice(1);
    let versionPart, type, league, slug, live;
    if (tradeRealms.includes(pathParts[2])) {
      let realm, leagueInRealm;
      [versionPart, type, realm, leagueInRealm, slug, live] = pathParts;
      league = `${realm}/${leagueInRealm}`;
    } else {
      [versionPart, type, league, slug, live] = pathParts;
    }

    return {
      version: this.parseVersion(versionPart),
      type: type || null,
      league: league || null,
      slug: slug || null,
      isLive: live === 'live',
    };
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
