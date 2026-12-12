// Utilities
import {isTradeAppOnPage, TradeSite} from 'better-trading/utilities/trade-site';

type PresenceListener = (isPresent: boolean) => void;

// While the trade app is NOT on the page the observer sees every other page of the site, so the
// check for its arrival is coalesced: at most one lookup per this many milliseconds. (Its leaving
// is looked for at once — see scheduleCheck.)
const PRESENCE_CHECK_DELAY_MS = 100;
// The PoE2 website's single-page app mounts here. The element itself is part of the static page
// and is never replaced (unlike <main>, which the site re-creates when the language changes), so
// it is the one safe place to watch from.
const POE2_APP_ROOT_ID = 'app';

// Whether the trade app is on the page, and when that changes.
//
// On the legacy site that is settled once and for all when the page loads: it is a trade page, or
// it is the maintenance page. On the PoE2 website the trade app is one route of a single-page app,
// so it comes and goes without a page load: the visitor arrives from another page of the site,
// logs in, switches language, or leaves for the shop — and the extension has to follow.
export class TradePresence {
  isPresent = false;

  private site: TradeSite = 'legacy';
  private pageDocument: Document | null = null;
  private listeners: PresenceListener[] = [];
  private observer: MutationObserver | null = null;
  private pendingCheck: number | null = null;

  // Starts following the page. Calling it again starts over.
  start(pageDocument: Document, site: TradeSite) {
    this.stop();

    this.site = site;
    this.pageDocument = pageDocument;
    this.isPresent = isTradeAppOnPage(pageDocument, site);

    if (site !== 'poe2') return;

    // No app root: not a page of the site's app at all (a bot-check or error document). There is
    // nothing to follow; the real page comes with its own load, and its own content script.
    const appRoot = pageDocument.getElementById(POE2_APP_ROOT_ID);
    if (!appRoot) return;

    this.observer = new MutationObserver(() => this.scheduleCheck());
    this.observer.observe(appRoot, {childList: true, subtree: true});
  }

  stop() {
    if (this.observer) this.observer.disconnect();
    if (this.pendingCheck !== null) window.clearTimeout(this.pendingCheck);

    this.observer = null;
    this.pendingCheck = null;
  }

  // Calls back on every change, until the returned function is called.
  onChange(listener: PresenceListener): () => void {
    this.listeners.push(listener);

    return () => {
      this.listeners = this.listeners.filter((candidate) => candidate !== listener);
    };
  }

  // Resolves once the trade app is on the page (right away when it already is).
  async whenPresent(): Promise<void> {
    if (this.isPresent) return;

    await new Promise((resolve) => {
      const unsubscribe = this.onChange((isPresent) => {
        if (!isPresent) return;

        unsubscribe();
        resolve();
      });
    });
  }

  // Looks at the page now, rather than at the next coalesced check.
  refresh(): boolean {
    if (!this.pageDocument) return this.isPresent;

    const isPresent = isTradeAppOnPage(this.pageDocument, this.site);
    if (isPresent !== this.isPresent) {
      this.isPresent = isPresent;
      this.listeners.slice().forEach((listener) => listener(isPresent));
    }

    return this.isPresent;
  }

  private scheduleCheck() {
    // While the trade app is showing, look at once. The visitor leaving it has to take the side
    // panel and the narrowed page with them in the same frame — not a moment later, over the next
    // page of the site. The observer reports after the site's own rendering pass, so the page is
    // already in its final state; and the lookup is cheap here: what it looks for sits at the top
    // of a trade page.
    if (this.isPresent) {
      this.refresh();
      return;
    }
    if (this.pendingCheck !== null) return;

    this.pendingCheck = window.setTimeout(() => {
      this.pendingCheck = null;
      this.refresh();
    }, PRESENCE_CHECK_DELAY_MS);
  }
}

// The page's one instance: started by app.js as soon as the content script runs.
export const tradePresence = new TradePresence();
