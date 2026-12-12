// Vendor
import {expect} from 'chai';
import {afterEach, beforeEach, describe, it} from 'mocha';

// Utilities
import {TradePresence} from 'better-trading/utilities/trade-presence';
import delay from 'better-trading/tests/helpers/delay';

const TRADE_APP = '<main class="trade__main"><div class="top"><div class="search-panel"></div></div></main>';
const TRADE_LOADER = '<main class="trade__main"><div class="trade__loader"></div></main>';
const SHOP = '<main class="shop__main"><h1>Shop</h1></main>';
// Longer than the presence check's coalescing delay.
const SETTLE_MS = 180;

describe('Unit | Utilities | TradePresence', () => {
  let presence: TradePresence;
  let page: Document;
  let appRoot: HTMLElement;
  let changes: boolean[];

  const startOn = (html: string) => {
    appRoot.innerHTML = html;
    presence.start(page, 'poe2');
    presence.onChange((isPresent) => changes.push(isPresent));
  };

  beforeEach(() => {
    presence = new TradePresence();
    page = document.implementation.createHTMLDocument('page');
    page.body.innerHTML = '<div id="app"></div>';
    appRoot = page.getElementById('app') as HTMLElement;
    changes = [];
  });

  afterEach(() => presence.stop());

  describe('on the PoE2 website', () => {
    it('should know right away when the trade app is already on the page', () => {
      startOn(TRADE_APP);

      expect(presence.isPresent).to.equal(true);
    });

    it('should notice the trade app arriving without a page load', async () => {
      startOn(SHOP);
      expect(presence.isPresent).to.equal(false);

      appRoot.innerHTML = TRADE_LOADER; // the route is there, the app is not
      await delay(SETTLE_MS);
      expect(presence.isPresent).to.equal(false);

      appRoot.innerHTML = TRADE_APP;
      await delay(SETTLE_MS);

      expect(presence.isPresent).to.equal(true);
      expect(changes).to.deep.equal([true]);
    });

    it('should notice the trade app leaving, and coming back', async () => {
      startOn(TRADE_APP);

      appRoot.innerHTML = SHOP;
      await delay(SETTLE_MS);
      appRoot.innerHTML = TRADE_APP;
      await delay(SETTLE_MS);

      expect(changes).to.deep.equal([false, true]);
    });

    it('should report the trade app leaving at once, not at the next coalesced check', async () => {
      startOn(TRADE_APP);

      appRoot.innerHTML = SHOP;
      await Promise.resolve(); // the observer reports in a microtask

      expect(presence.isPresent).to.equal(false);
      expect(changes).to.deep.equal([false]);
    });

    it('should not report a rebuild of the trade app it never saw gone', async () => {
      startOn(TRADE_APP);

      // A language switch replaces the whole page content in one go.
      appRoot.innerHTML = '';
      appRoot.innerHTML = TRADE_APP;
      await delay(SETTLE_MS);

      expect(presence.isPresent).to.equal(true);
      expect(changes).to.deep.equal([]);
    });

    it('should resolve whenPresent once the trade app shows up', async () => {
      startOn(SHOP);
      let isResolved = false;
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      presence.whenPresent().then(() => (isResolved = true));

      await delay(SETTLE_MS);
      expect(isResolved).to.equal(false);

      appRoot.innerHTML = TRADE_APP;
      await delay(SETTLE_MS);

      expect(isResolved).to.equal(true);
    });

    it('should stop calling a listener that unsubscribed', async () => {
      appRoot.innerHTML = SHOP;
      presence.start(page, 'poe2');
      const unsubscribe = presence.onChange((isPresent) => changes.push(isPresent));
      unsubscribe();

      appRoot.innerHTML = TRADE_APP;
      await delay(SETTLE_MS);

      expect(presence.isPresent).to.equal(true);
      expect(changes).to.deep.equal([]);
    });

    it('should have nothing to follow on a page that is not the site\'s app', async () => {
      page.body.innerHTML = '<h1>Just a moment…</h1>'; // a bot-check or error document: no #app
      presence.start(page, 'poe2');
      presence.onChange((isPresent) => changes.push(isPresent));

      page.body.insertAdjacentHTML('beforeend', `<div id="app">${TRADE_APP}</div>`);
      await delay(SETTLE_MS);

      expect(changes).to.deep.equal([]);
    });
  });

  describe('on the legacy site', () => {
    it('should settle it once, when the page loads', async () => {
      page.body.innerHTML = '<div id="app"><div id="trade"></div></div>';
      presence.start(page, 'legacy');
      presence.onChange((isPresent) => changes.push(isPresent));
      expect(presence.isPresent).to.equal(true);

      (page.getElementById('trade') as HTMLElement).remove();
      await delay(SETTLE_MS);

      expect(presence.isPresent).to.equal(true);
      expect(changes).to.deep.equal([]);
    });

    it('should say when the trade app is not there (maintenance)', async () => {
      page.body.innerHTML = '<div id="app"><h1>Maintenance</h1></div>';
      presence.start(page, 'legacy');

      expect(presence.isPresent).to.equal(false);
      const outcome = await Promise.race([
        presence.whenPresent().then(() => 'present'),
        delay(SETTLE_MS).then(() => 'never'),
      ]);
      expect(outcome).to.equal('never');
    });
  });
});
