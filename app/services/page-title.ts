// Vendor
import Service from '@ember/service';
import {inject as service} from '@ember/service';
import {throttle} from 'lodash';
// Types
import Bookmarks from './bookmarks';
import SearchPanel from './search-panel';
import TradeLocation from './trade-location';

// Utilities
import {isTradeAppOnPage} from 'better-trading/utilities/trade-site';
import {tradePresence} from 'better-trading/utilities/trade-presence';

const TITLE_MUTATION_THROTTLE_SPACING_MS = 100;
const WOOP_PREFIX_REGEX = /^\((\d+)\) /;
// What the PoE2 website's trade pages are titled under, here. The site itself names each tab of
// the trade app ("Search Listed Items - <league> - Path of Exile 2", "Bulk Item Exchange - …",
// "Settings - Trade - …") and rewrites that whenever the tab, the league or the language changes
// — so nothing read from its title once would stay true. A fixed name does, like the legacy
// site's "Trade - Path of Exile".
const POE2_SITE_TITLE = 'Trade - Path of Exile 2';

export default class PageTitle extends Service {
  @service('bookmarks')
  bookmarks: Bookmarks;

  @service('trade-location')
  tradeLocation: TradeLocation;

  @service('search-panel')
  searchPanel: SearchPanel;

  // The base site uses a title like "Trade - Path of Exile" (but translated),
  // except that if you have an unread woop, it will instead be like
  // "(3) Trade - Path of Exile" where "3" is the unread woop count.
  // baseSiteTitle is always the normal form (without the woop count).
  baseSiteTitle: string = '';
  lastWoopCount: number | null = null;

  // null implies "uncontrolled by the service"
  private title: string | null = null;
  private titleMutationObserver: MutationObserver;

  async initialize(): Promise<void> {
    const titleElement = document.querySelector('title');
    if (!titleElement) {
      return;
    }
    // Strip any existing woop prefix so baseSiteTitle holds the normal form
    // (the invariant the rest of this service relies on).
    this.baseSiteTitle = this.isPoe2Site ? POE2_SITE_TITLE : document.title.replace(WOOP_PREFIX_REGEX, '');

    // The observer is to counteract the trade site's native behavior of regularly
    // resetting the document title in response to various UI interactions.
    //
    // The throttling is to prevent infinite busy loops/sad tabs in the event that some
    // other extension/userscript happens to be trying to fight us to change the title.
    const throttledTitleMutationHandler = throttle(
      () => this.onDocumentTitleMutation(),
      TITLE_MUTATION_THROTTLE_SPACING_MS,
      {leading: true, trailing: true}
    );
    this.titleMutationObserver = new MutationObserver(throttledTitleMutationHandler);
    this.titleMutationObserver.observe(titleElement, {childList: true});

    // It's okay for multiple floating recalculateTitle() promises to race each other
    this.bookmarks.on('change', () => {
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      this.recalculateTradeTitleSegment();
    });
    this.tradeLocation.on('change', () => {
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      this.recalculateTradeTitleSegment();
    });

    // PoE2 website: the title is left to the site while the visitor is on another of its pages
    // (see updateTitle), so take it back when the trade app returns.
    if (this.isPoe2Site) {
      tradePresence.onChange((isPresent) => {
        if (!isPresent) return;

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        this.recalculateTradeTitleSegment();
      });
    }

    await this.recalculateTradeTitleSegment();
  }

  // The trade route of the PoE2 website (pathofexile2.com/trade), where the trade app shares the
  // document — and its title — with every other page of the site.
  private get isPoe2Site(): boolean {
    return this.tradeLocation.site === 'poe2';
  }

  // Whether the document title is ours to write. On the legacy site, always. On the PoE2 website
  // it belongs to whatever page of the site is showing: only while that is the trade app — never
  // over the title of the shop, the news or the login page.
  private get isTitleOurs(): boolean {
    return !this.isPoe2Site || isTradeAppOnPage(document, 'poe2');
  }

  async recalculateTradeTitleSegment(): Promise<void> {
    const currentLocation = this.tradeLocation.currentTradeLocation;
    const activeBookmark = await this.bookmarks.fetchTradeByLocation(currentLocation);

    let activeTradeTitle = '';
    if (activeBookmark) activeTradeTitle = activeBookmark.title;
    else if (currentLocation.type === 'search') activeTradeTitle = this.searchPanel.recommendTitle();

    const isLiveSegment = currentLocation.isLive ? '⚡ ' : '';
    const tradeTitleSegment = activeTradeTitle ? `${activeTradeTitle} - ` : '';

    this.title = `${isLiveSegment}${tradeTitleSegment}${this.baseSiteTitle}`;
    this.updateTitle();
  }

  updateTitle(): void {
    if (this.title === null || !this.isTitleOurs) {
      return;
    }

    const woopPrefix = this.lastWoopCount !== null ? `(${this.lastWoopCount}) ` : '';
    const newTitle = woopPrefix + this.title;
    if (document.title !== newTitle) {
      document.title = newTitle;
    }
  }

  // null indicates "doesn't seem to have a woop count prefix"
  parseWoopCount(title: string): number | null {
    const woopTitleMatch = WOOP_PREFIX_REGEX.exec(title);
    if (woopTitleMatch) {
      const parsedWoopCount = parseInt(woopTitleMatch[1], 10);
      return isNaN(parsedWoopCount) ? null : parsedWoopCount;
    }
    return null;
  }

  onDocumentTitleMutation(): void {
    this.lastWoopCount = this.parseWoopCount(document.title);
    this.updateTitle();
  }
}

declare module '@ember/service' {
  interface Registry {
    'page-title': PageTitle;
  }
}
