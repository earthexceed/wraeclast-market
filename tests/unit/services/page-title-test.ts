// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {afterEach, beforeEach, describe, it} from 'mocha';
import sinon from 'sinon';

// Types
import PageTitle from 'better-trading/services/page-title';
import TradeLocation from 'better-trading/services/trade-location';
import {ExactTradeLocationStruct} from 'better-trading/types/trade-location';

describe('Unit | Services | PageTitle', () => {
  setupTest();

  let service: PageTitle;
  let bookmarksMock: sinon.SinonMock;
  let searchPanelMock: sinon.SinonMock;
  let currentLocationStub: Partial<ExactTradeLocationStruct>;

  beforeEach(function () {
    service = this.owner.lookup('service:page-title');
    service.baseSiteTitle = 'Base Site Title';
    bookmarksMock = sinon.mock(service.bookmarks);
    searchPanelMock = sinon.mock(service.searchPanel);
    currentLocationStub = {type: null};
    service.tradeLocation = {currentTradeLocation: currentLocationStub} as TradeLocation;
  });

  afterEach(() => {
    bookmarksMock.verify();
    searchPanelMock.verify();
  });

  describe('calculateTitle', () => {
    it('adds a ⚡ prefix to live searches', async () => {
      currentLocationStub.type = 'search';
      currentLocationStub.isLive = true;

      bookmarksMock.expects('fetchTradeByLocation').once().returns(Promise.resolve(null));
      searchPanelMock.expects('recommendTitle').once().returns('');

      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('⚡ Base Site Title');
    });

    it('uses the current bookmark title if available', async () => {
      currentLocationStub.type = 'search';
      currentLocationStub.isLive = false;

      bookmarksMock
        .expects('fetchTradeByLocation')
        .once()
        .withArgs(currentLocationStub)
        .returns(Promise.resolve({title: 'Bookmark Title'}));
      searchPanelMock.expects('recommendTitle').never();

      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('Bookmark Title - Base Site Title');
    });

    it('uses the search panel recommended title if there is no current bookmark', async () => {
      currentLocationStub.type = 'search';
      currentLocationStub.isLive = false;

      bookmarksMock.expects('fetchTradeByLocation').once().withArgs(currentLocationStub).returns(Promise.resolve(null));
      searchPanelMock.expects('recommendTitle').once().returns('Search Panel Recommendation');

      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('Search Panel Recommendation - Base Site Title');
    });

    it('falls back to the base site title', async () => {
      currentLocationStub.type = 'search';
      currentLocationStub.isLive = false;

      bookmarksMock.expects('fetchTradeByLocation').once().withArgs(currentLocationStub).returns(Promise.resolve(null));
      searchPanelMock.expects('recommendTitle').once().returns('');

      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('Base Site Title');
    });

    it('does not query the search panel for non-search locations', async () => {
      currentLocationStub.type = 'exchange';
      currentLocationStub.isLive = false;

      bookmarksMock.expects('fetchTradeByLocation').once().withArgs(currentLocationStub).returns(Promise.resolve(null));
      searchPanelMock.expects('recommendTitle').never();

      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('Base Site Title');
    });

    it('reflects woop counts if base site updates title as "(count) base title"', async () => {
      currentLocationStub.type = 'search';
      currentLocationStub.isLive = true;

      bookmarksMock.expects('fetchTradeByLocation').once().withArgs(currentLocationStub).returns(Promise.resolve(null));
      searchPanelMock.expects('recommendTitle').once().returns('Search Panel Recommendation');

      await service.recalculateTradeTitleSegment();

      document.title = '(32) Base Site Title';
      service.onDocumentTitleMutation();
      expect(document.title).to.equal('(32) ⚡ Search Panel Recommendation - Base Site Title');

      document.title = 'Base Site Title';
      service.onDocumentTitleMutation();

      expect(document.title).to.equal('⚡ Search Panel Recommendation - Base Site Title');
    });

    it('reflects woop counts if base site updates title by prepending "(count) " prefix to our title"', async () => {
      currentLocationStub.type = 'search';
      currentLocationStub.isLive = true;

      bookmarksMock.expects('fetchTradeByLocation').once().withArgs(currentLocationStub).returns(Promise.resolve(null));
      searchPanelMock.expects('recommendTitle').once().returns('Search Panel Recommendation');

      await service.recalculateTradeTitleSegment();

      document.title = '(32) ⚡ Search Panel Recommendation - Base Site Title';
      service.onDocumentTitleMutation();
      expect(document.title).to.equal('(32) ⚡ Search Panel Recommendation - Base Site Title');

      document.title = 'Base Site Title';
      service.onDocumentTitleMutation();

      expect(document.title).to.equal('⚡ Search Panel Recommendation - Base Site Title');
    });
  });

  // pathofexile2.com/trade: one document, and one title, for the trade app and every other page
  // of the website.
  describe('on the PoE2 website', () => {
    let page: HTMLElement;

    const showTradeApp = () => {
      page.innerHTML = '<main class="trade__main"><div class="top"><div class="search-panel"></div></div></main>';
    };
    const showShop = () => {
      page.innerHTML = '<main class="shop__main"><h1>Shop</h1></main>';
    };

    beforeEach(() => {
      page = document.createElement('div');
      page.id = 'app';
      page.style.display = 'none';
      document.body.appendChild(page);

      currentLocationStub.type = 'search';
      currentLocationStub.isLive = false;
      // The stand-in trade location of the outer setup, now on the PoE2 website.
      ((service.tradeLocation as unknown) as {site: string}).site = 'poe2';
      service.baseSiteTitle = 'Trade - Path of Exile 2';
    });

    afterEach(() => page.remove());

    it('titles the trade app like on the legacy site', async () => {
      showTradeApp();
      bookmarksMock.expects('fetchTradeByLocation').once().returns(Promise.resolve({title: 'Bookmark Title'}));

      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('Bookmark Title - Trade - Path of Exile 2');
    });

    it('takes the title back when the site rewrites it on the trade page', async () => {
      showTradeApp();
      bookmarksMock.expects('fetchTradeByLocation').once().returns(Promise.resolve({title: 'Bookmark Title'}));
      await service.recalculateTradeTitleSegment();

      document.title = '(2) Search Listed Items - Fate of the Vaal - Path of Exile 2';
      service.onDocumentTitleMutation();

      expect(document.title).to.equal('(2) Bookmark Title - Trade - Path of Exile 2');
    });

    it('leaves the title of every other page of the website alone', async () => {
      showTradeApp();
      bookmarksMock.expects('fetchTradeByLocation').twice().returns(Promise.resolve({title: 'Bookmark Title'}));
      await service.recalculateTradeTitleSegment();

      // The visitor moves on to the shop: the site titles that page, and it is not ours to change.
      showShop();
      document.title = 'Shop - Path of Exile 2';
      service.onDocumentTitleMutation();
      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('Shop - Path of Exile 2');
    });

    it('does not write while the trade route is still loading', async () => {
      page.innerHTML = '<main class="trade__main"><div class="trade__loader"></div></main>';
      document.title = 'Search Listed Items - Fate of the Vaal - Path of Exile 2';
      bookmarksMock.expects('fetchTradeByLocation').once().returns(Promise.resolve({title: 'Bookmark Title'}));

      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('Search Listed Items - Fate of the Vaal - Path of Exile 2');
    });

    // The site names every tab of the trade app in its title, and renames it on every change of
    // tab, league or language: nothing read from it once stays true.
    it('does not take its base from the tab the site happened to show first', async () => {
      const titleObserver = () => ((service as unknown) as {titleMutationObserver: MutationObserver}).titleMutationObserver;
      showTradeApp();
      ((service.tradeLocation as unknown) as {on: () => void}).on = () => undefined;
      document.title = 'Settings - Trade - Path of Exile 2';
      bookmarksMock.expects('fetchTradeByLocation').twice().returns(Promise.resolve({title: 'Bookmark Title'}));

      await service.initialize();
      titleObserver().disconnect();

      expect(service.baseSiteTitle).to.equal('Trade - Path of Exile 2');
      expect(document.title).to.equal('Bookmark Title - Trade - Path of Exile 2');

      // On to another tab: the site renames the page, and the title that goes back is the same.
      document.title = 'Bulk Item Exchange - Standard - Path of Exile 2';
      service.onDocumentTitleMutation();
      await service.recalculateTradeTitleSegment();

      expect(document.title).to.equal('Bookmark Title - Trade - Path of Exile 2');
    });
  });
});
