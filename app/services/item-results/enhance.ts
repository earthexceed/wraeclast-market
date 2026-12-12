// Vendor
import Service, {inject as service} from '@ember/service';
import {enqueueTask} from 'ember-concurrency-decorators';
import window from 'ember-window-mock';
import {debounce} from 'lodash';

// Types
import {ItemResultsEnhancerService} from 'better-trading/types/item-results';
import ItemResults from 'better-trading/services/item-results';
import {Task} from 'better-trading/types/ember-concurrency';

// Utilities
import {asyncLoop} from 'better-trading/utilities/async-loop';
import {detectTradeSite, isTradeAppOnPage} from 'better-trading/utilities/trade-site';

const RESULTS_MUTATION_DEBOUNCE_MS = 50;
// The PoE2 website's single-page app mounts here; the element is never replaced.
const POE2_APP_ROOT_ID = 'app';
// A result row that holds an item. The site also renders a row for an item it could not load
// (`.row.error`, same data-id): nothing to enhance there, and such rows all look alike — the
// similar-results regrouping took a run of them for duplicates and hid all but the first.
const UNENHANCED_ROW_SELECTOR = '.resultset > div.row[data-id]:not([bt-enhanced]):not(.error)';

export default class ItemResultsEnhance extends Service {
  @service('item-results')
  itemResults: ItemResults;

  private resultsObserver: MutationObserver;
  // Watches the body for the trade app (#trade) to mount when the content script runs before it.
  private bootObserver: MutationObserver;
  private enhancerServices: ItemResultsEnhancerService[] = [];
  // PoE2 website only: the trade app is off the page (the visitor is elsewhere on the site) and
  // the enhancers have had their last pass.
  private isAwayFromTrade = false;

  @enqueueTask
  *enhanceTask() {
    const itemElementsCount = window.document.querySelectorAll('.resultset > div.row').length;
    const unenhancedElements = Array.prototype.slice.call(
      window.document.querySelectorAll(UNENHANCED_ROW_SELECTOR)
    );

    if (unenhancedElements.length) {
      yield this.enhanceItems(unenhancedElements);
    } else if (itemElementsCount === 0) {
      yield this.clearEnhancedItems();
    }
  }

  getEnhancerSlugs() {
    return this.enhancerServices.map((enhancerService) => enhancerService.slug || '').filter(Boolean);
  }

  async initialize() {
    // PoE2 website (pathofexile2.com/trade): there is no #trade. The trade app is one route of the
    // site's single-page app, rendered somewhere under #app, and it is torn down and rebuilt when
    // the visitor leaves the route and comes back, changes tab or switches language. #app itself
    // is part of the static page and outlives all of that, so watch from there — for good, with
    // no give-up timer: the trade app may show up long after the page loaded.
    if (detectTradeSite(window.location.hostname) === 'poe2') {
      const appElement = window.document.getElementById(POE2_APP_ROOT_ID);
      if (appElement) await this.setup(appElement, true);
      return;
    }

    const tradeAppElement = window.document.getElementById('trade');
    if (tradeAppElement && tradeAppElement.parentElement) {
      await this.setup(tradeAppElement.parentElement);
      return;
    }

    // The content script can run before the trade app (#trade) has mounted. Rather than give up —
    // which left the results un-enhanced until a manual refresh — watch the body and set up as soon
    // as #trade appears. Fire-and-forget so app boot isn't blocked; self-disconnects once found, and
    // a safety timeout drops it if this isn't actually a trade page.
    this.bootObserver = new MutationObserver(() => {
      const element = window.document.getElementById('trade');
      if (element && element.parentElement) {
        this.bootObserver.disconnect();
        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        this.setup(element.parentElement);
      }
    });
    this.bootObserver.observe(window.document.body, {childList: true, subtree: true});
    window.setTimeout(() => this.bootObserver && this.bootObserver.disconnect(), 15000);
  }

  // `observedElement` is the element whose subtree holds the results: the parent of #trade on the
  // legacy site; #app on the PoE2 website (`isPoe2Site`), where it holds every page of the site.
  private async setup(observedElement: HTMLElement, isPoe2Site = false) {
    if (this.resultsObserver) return; // already set up (e.g. boot observer raced with a present #trade)

    // Debounced: the enhancers mutate the same subtree this observer watches
    // (appending buttons, toggling [bt-enhanced]), so an undebounced callback
    // re-fires on our own writes and queues redundant enhance passes. Collapse
    // bursts into a single trailing perform().
    const handleResultsMutation = debounce(() => {
      // On the PoE2 website the observer also sees every other page of the site. Stay out of
      // those: one last pass when the trade app goes away (it finds no results, so the enhancers
      // drop what they held), then nothing until the trade app is back.
      if (isPoe2Site && !isTradeAppOnPage(window.document, 'poe2')) {
        if (this.isAwayFromTrade) return;
        this.isAwayFromTrade = true;
      } else {
        this.isAwayFromTrade = false;
      }

      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      (this.enhanceTask as Task).perform();
    }, RESULTS_MUTATION_DEBOUNCE_MS);

    this.resultsObserver = new MutationObserver(handleResultsMutation);

    this.resultsObserver.observe(observedElement, {
      childList: true,
      subtree: true,
    });

    await asyncLoop<ItemResultsEnhancerService>(
      this.enhancerServices,
      (enhancer) => enhancer.initialize && enhancer.initialize()
    );

    // Enhance any results already on the page before the observer attached (e.g. opening a saved
    // search directly) — otherwise they'd stay un-enhanced until the next DOM mutation, which is the
    // main reason the toolkit "sometimes didn't load".
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    (this.enhanceTask as Task).perform();
  }

  registerEnhancerService(enhancerService: ItemResultsEnhancerService) {
    this.enhancerServices.push(enhancerService);
  }

  private async enhanceItems(unenhancedElements: HTMLDivElement[]) {
    if (unenhancedElements.length === 0) return;
    if (unenhancedElements[0].classList.contains('exchange')) return;

    await asyncLoop<ItemResultsEnhancerService>(this.enhancerServices, (enhancer) => {
      if (enhancer.slug && this.itemResults.disabledEnhancerSlugs.includes(enhancer.slug)) return;
      if (!enhancer.prepare) return;
      return enhancer.prepare();
    });

    await asyncLoop<HTMLDivElement>(unenhancedElements, async (unenhancedElement) => {
      const parsedItem = this.itemResults.parseItemElement(unenhancedElement);

      await asyncLoop<ItemResultsEnhancerService>(this.enhancerServices, (enhancer) => {
        if (enhancer.slug && this.itemResults.disabledEnhancerSlugs.includes(enhancer.slug)) return;

        return enhancer.enhance(unenhancedElement, parsedItem);
      });

      unenhancedElement.toggleAttribute('bt-enhanced', true);
    });
  }

  private async clearEnhancedItems() {
    await asyncLoop<ItemResultsEnhancerService>(
      this.enhancerServices,
      (enhancer) => enhancer.clear && enhancer.clear()
    );
  }
}

declare module '@ember/service' {
  interface Registry {
    'item-results/enhance': ItemResultsEnhance;
  }
}
