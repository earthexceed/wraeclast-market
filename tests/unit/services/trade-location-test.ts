// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {default as window, reset} from 'ember-window-mock';
import {beforeEach, afterEach, describe, it} from 'mocha';
import sinon from 'sinon';

// Types
import TradeLocation from 'better-trading/services/trade-location';
import {Task} from 'better-trading/types/ember-concurrency';
import delay from 'better-trading/tests/helpers/delay';

// Real slugs of the rebuilt (Vue 3) trade site, where the slug is the gzipped query itself: a blank
// trade2 search form, and the same form after typing an item level.
const BLANK_QUERY_SLUG =
  'H4sIAAAAAAAACqtWKi5JLCktVrKqVsovKMnMz1OyUipOTS4tSkzKSVWq1QHLFytZRVcrlVQWpCpZKSXmpSjpKKVl5pSkFoEkYmtjawH6Jta0RwAAAA';
const EDITED_QUERY_SLUG =
  'H4sIAAAAAAAACk2KQQqAIBRE7zJrV63iXyUkrAw-mIp-gxDvHtbG2cw83lRkMVIyqCJE4eBByHYvyWzOoqnPZ9BSIU-0IBh_QOFkJzZ1oZse8L-tAw-T3e16X-xB89R6XlgGv0aCAAAA';

describe('Unit | Services | TradeLocation', () => {
  setupTest();

  let service: TradeLocation;
  let tradeLocationHistoryMock: sinon.SinonMock;

  beforeEach(function () {
    window.location.pathname = '/trade/search/initial-league/initial-trade';
    service = this.owner.lookup('service:trade-location');
    tradeLocationHistoryMock = sinon.mock(service.tradeLocationHistory);
  });

  afterEach(() => {
    reset();
    tradeLocationHistoryMock.verify();
  });

  describe('get version', () => {
    it('should return 1 from the base URL', () => {
      window.location.pathname = '/trade/search/Legion';

      expect(service.version).to.equal('1');
    });

    it('should return 2 from the base URL', () => {
      window.location.pathname = '/trade2/search/poe2/Standard';

      expect(service.version).to.equal('2');
    });
  });

  describe('get type', () => {
    it('should return null from the unresolved redirect URL', () => {
      window.location.pathname = '/trade';

      expect(service.type).to.be.null;
    });

    it('should return search from the base URL', () => {
      window.location.pathname = '/trade/search/Legion';

      expect(service.type).to.equal('search');
    });

    it('should return search from a trade URL', () => {
      window.location.pathname = '/trade/search/Legion/q1w2e3r4t5';

      expect(service.type).to.equal('search');
    });

    it('should return exchange from a bulk exchange URL', () => {
      window.location.pathname = '/trade/exchange/Legion/q1w2e3r4t5';

      expect(service.type).to.equal('exchange');
    });

    it('should return search from a live search URL', () => {
      window.location.pathname = '/trade/search/Legion/q1w2e3r4t5/live';

      expect(service.type).to.equal('search');
    });
  });

  describe('get isLive', () => {
    it('should return false from the base URL', () => {
      window.location.pathname = '/trade/search/Legion';

      expect(service.isLive).to.be.false;
    });

    it('should return false from a trade URL', () => {
      window.location.pathname = '/trade/search/Legion/q1w2e3r4t5';

      expect(service.isLive).to.be.false;
    });

    it('should return false from a bulk exchange URL', () => {
      window.location.pathname = '/trade/exchange/Legion/q1w2e3r4t5';

      expect(service.isLive).to.be.false;
    });

    it('should return true from a live search URL', () => {
      window.location.pathname = '/trade/search/Legion/q1w2e3r4t5/live';

      expect(service.isLive).to.be.true;
    });
  });

  describe('get league (PC poe1 realm)', () => {
    it('should returns the active league from the base URL', () => {
      window.location.pathname = '/trade/search/Legion';

      expect(service.league).to.equal('Legion');
    });

    it('should returns the active league from a trade URL', () => {
      window.location.pathname = '/trade/search/Legion/q1w2e3r4t5';

      expect(service.league).to.equal('Legion');
    });

    it('should returns the active league from a bulk exchange URL', () => {
      window.location.pathname = '/trade/exchange/Legion/q1w2e3r4t5';

      expect(service.league).to.equal('Legion');
    });

    it('should returns the active league from a live search URL', () => {
      window.location.pathname = '/trade/search/Legion/q1w2e3r4t5/live';

      expect(service.league).to.equal('Legion');
    });
  });

  describe('get league (non-PC poe1 realm)', () => {
    it('should returns the active league from the base URL', () => {
      window.location.pathname = '/trade/search/xbox/Legion';

      expect(service.league).to.equal('xbox/Legion');
    });

    it('should returns the active league from a trade URL', () => {
      window.location.pathname = '/trade/search/sony/Legion/q1w2e3r4t5';

      expect(service.league).to.equal('sony/Legion');
    });

    it('should returns the active league from a bulk exchange URL', () => {
      window.location.pathname = '/trade/exchange/xbox/Legion/q1w2e3r4t5';

      expect(service.league).to.equal('xbox/Legion');
    });

    it('should returns the active league from a live search URL', () => {
      window.location.pathname = '/trade/search/sony/Legion/q1w2e3r4t5/live';

      expect(service.league).to.equal('sony/Legion');
    });
  });

  describe('get league (PoE 2 realm)', () => {
    it('should returns the active league from the base URL', () => {
      window.location.pathname = '/trade/search/poe2/Standard';

      expect(service.league).to.equal('poe2/Standard');
    });

    it('should returns the active league from a trade URL', () => {
      window.location.pathname = '/trade/search/poe2/Hardcore/q1w2e3r4t5';

      expect(service.league).to.equal('poe2/Hardcore');
    });
  });

  describe('get slug', () => {
    it('should handle the absence of a current trade', () => {
      window.location.pathname = '/trade/search/Legion';

      expect(service.slug).to.be.null;
    });

    it('should returns the active trade slug from a trade URL', () => {
      window.location.pathname = '/trade/search/Legion/q1w2e3r4t5';

      expect(service.slug).to.equal('q1w2e3r4t5');
    });

    it('should returns the active trade slug from a bulk exchange URL', () => {
      window.location.pathname = '/trade/exchange/Legion/q1w2e3r4t5';

      expect(service.slug).to.equal('q1w2e3r4t5');
    });

    it('should returns the active trade slug from a live search URL', () => {
      window.location.pathname = '/trade/search/Legion/q1w2e3r4t5/live';

      expect(service.slug).to.equal('q1w2e3r4t5');
    });

    it('should returns the active trade slug from an poe2 realm trade URL', () => {
      window.location.pathname = '/trade2/search/poe2/standard/q1w2e3r4t5/live';

      expect(service.slug).to.equal('q1w2e3r4t5');
    });

    it('should returns the active trade slug from an Xbox realm trade URL', () => {
      window.location.pathname = '/trade/search/xbox/Legion/q1w2e3r4t5/live';

      expect(service.slug).to.equal('q1w2e3r4t5');
    });

    it('should returns the active trade slug from a Playstation realm live search URL', () => {
      window.location.pathname = '/trade/search/sony/Legion/q1w2e3r4t5/live';

      expect(service.slug).to.equal('q1w2e3r4t5');
    });
  });

  describe('getTradeUrl', () => {
    describe('for PoE 1', () => {
      it('should forge the proper URL', () => {
        expect(service.getTradeUrl('1', 'search', 'foobar', 'some-league')).to.be.equal(
          'https://www.pathofexile.com/trade/search/some-league/foobar'
        );
      });

      it('should support Xbox realm', () => {
        expect(service.getTradeUrl('1', 'search', 'foobar', 'xbox/some-league')).to.be.equal(
          'https://www.pathofexile.com/trade/search/xbox/some-league/foobar'
        );
      });

      it('should support Playstation realm', () => {
        expect(service.getTradeUrl('1', 'search', 'foobar', 'sony/some-league')).to.be.equal(
          'https://www.pathofexile.com/trade/search/sony/some-league/foobar'
        );
      });
    });

    describe('for PoE 2', () => {
      it('should forge the proper URL', () => {
        expect(service.getTradeUrl('2', 'search', 'foobar', 'poe2/Standard')).to.be.equal(
          'https://www.pathofexile.com/trade2/search/poe2/Standard/foobar'
        );
      });
    });
  });

  // pathofexile2.com/trade: the trade app as one route of the PoE2 website.
  describe('on the PoE2 website', () => {
    const SITE = 'https://pathofexile2.com';

    it('should be PoE2 although the route is called /trade', () => {
      window.location.href = `${SITE}/trade/search/poe2/Standard/${BLANK_QUERY_SLUG}`;

      expect(service.site).to.equal('poe2');
      expect(service.isTradePath).to.equal(true);
      expect(service.currentTradeLocation).to.deep.equal({
        version: '2',
        type: 'search',
        league: 'poe2/Standard',
        slug: BLANK_QUERY_SLUG,
        isLive: false,
      });
    });

    it('should read the same search behind a locale prefix', () => {
      window.location.href = `${SITE}/th/trade/search/poe2/Standard/${BLANK_QUERY_SLUG}/live`;

      expect(service.localePrefix).to.equal('th');
      expect(service.currentTradeLocation).to.deep.equal({
        version: '2',
        type: 'search',
        league: 'poe2/Standard',
        slug: BLANK_QUERY_SLUG,
        isLive: true,
      });
    });

    it('should tell the other pages of the website from the trade route', () => {
      window.location.href = `${SITE}/shop`;

      expect(service.isTradePath).to.equal(false);
      expect(service.currentTradeLocation).to.deep.equal({
        version: '2',
        type: null,
        league: null,
        slug: null,
        isLive: false,
      });
    });

    it('should open a PoE2 search on the website, in the language the user browses in', () => {
      window.location.href = `${SITE}/th/trade/search/poe2/Standard`;

      expect(service.getTradeUrl('2', 'search', 'foobar', 'poe2/Standard')).to.equal(
        `${SITE}/th/trade/search/poe2/Standard/foobar`
      );
    });

    it('should have no address to give while it has never seen a league', () => {
      window.location.href = `${SITE}/trade/history`;

      expect(service.getTradeUrl('2', 'search', 'foobar', null)).to.be.null;
    });

    it('should say when the visitor switches the language of the site', () => {
      tradeLocationHistoryMock.expects('maybeLogTradeLocation').atLeast(0).returns(Promise.resolve());
      const localeChangeSpy = sinon.spy();
      service.on('locale-change', localeChangeSpy);
      // One look at the address (the task is restartable: each look replaces the one before).
      const tick = () => {
        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
      };

      window.location.href = `${SITE}/trade/search/poe2/Standard`;
      tick();
      expect(localeChangeSpy).to.not.have.been.called;

      window.location.href = `${SITE}/th/trade/search/poe2/Standard`;
      tick();
      tick(); // still Thai: said once
      expect(localeChangeSpy).to.have.been.calledOnce;

      window.location.href = `${SITE}/trade/search/poe2/Standard`;
      tick();
      expect(localeChangeSpy).to.have.been.calledTwice;

      (service.locationPollingTask as Task).cancelAll();
    });

    it('should still send a PoE1 search to the legacy site', () => {
      window.location.href = `${SITE}/trade/search/poe2/Standard`;

      expect(service.getTradeUrl('1', 'search', 'foobar', 'some-league')).to.equal(
        'https://www.pathofexile.com/trade/search/some-league/foobar'
      );
    });

    it('should fall back on the last league it saw on the tabs whose address has none', () => {
      window.location.href = `${SITE}/trade/search/poe2/Fate%20of%20the%20Vaal`;
      expect(service.league).to.equal('poe2/Fate%20of%20the%20Vaal');

      window.location.href = `${SITE}/trade/history`;
      expect(service.league).to.be.null;

      expect(service.getTradeUrl('2', 'search', 'foobar', null)).to.equal(
        `${SITE}/trade/search/poe2/Fate%20of%20the%20Vaal/foobar`
      );
    });
  });

  describe('on the legacy site', () => {
    it('should say so', () => {
      window.location.pathname = '/trade2/search/poe2/Standard';

      expect(service.site).to.equal('legacy');
      expect(service.isTradePath).to.equal(true);
      expect(service.localePrefix).to.be.null;
    });

    it('should build an address from the league it is given, and from nothing else', () => {
      window.location.pathname = '/trade2/search/poe2/Standard';
      expect(service.league).to.equal('poe2/Standard');

      // No league given: the address has none, as it always was — not the one seen a moment ago.
      window.location.pathname = '/trade2';
      expect(service.getTradeUrl('2', 'search', 'foobar', null)).to.equal(
        'https://www.pathofexile.com/trade2/search//foobar'
      );
    });

    it('should not add anything to the trade location', () => {
      window.location.pathname = '/trade2/search/poe2/Standard/q1w2e3r4t5';

      expect(Object.keys(service.currentTradeLocation).sort()).to.deep.equal([
        'isLive',
        'league',
        'slug',
        'type',
        'version',
      ]);
    });
  });

  describe('locationPollingTask', () => {
    let resultSet: HTMLElement | null = null;

    // What the trade site does when a search has run: it mounts a brand new result container.
    const renderResultSet = () => {
      if (resultSet) resultSet.remove();

      resultSet = document.createElement('div');
      resultSet.className = 'resultset';
      document.body.appendChild(resultSet);
    };

    afterEach(() => {
      (service.locationPollingTask as Task).cancelAll();

      if (resultSet) resultSet.remove();
      resultSet = null;
    });

    describe(`when the location switches to a new trade`, () => {
      beforeEach(() => {
        window.location.pathname = '/trade/search/new-league/new-trade';
      });

      it('should fires the event and log the history change', async () => {
        tradeLocationHistoryMock
          .expects('maybeLogTradeLocation')
          .once()
          .withArgs({
            version: '1',
            type: 'search',
            slug: 'new-trade',
            league: 'new-league',
            isLive: false,
          })
          .returns(Promise.resolve());

        const changeSpy = sinon.spy();
        const historyChangeSpy = sinon.spy();
        service.on('change', changeSpy);
        service.on('history-change', historyChangeSpy);

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
        await delay(150);

        expect(historyChangeSpy).to.have.been.calledOnce;
        expect(changeSpy).to.have.been.calledOnceWith({
          oldTradeLocation: {
            version: '1',
            type: 'search',
            slug: 'initial-trade',
            league: 'initial-league',
            isLive: false,
          },
          newTradeLocation: {
            version: '1',
            type: 'search',
            slug: 'new-trade',
            league: 'new-league',
            isLive: false,
          },
        });
      });
    });

    describe(`when the location toggles to live search mode`, () => {
      beforeEach(() => {
        window.location.pathname = '/trade/search/initial-league/initial-trade/live';
      });

      it('should fires the event and log the history change', async () => {
        // It's TradeLocationHistory's responsibility to ignore this case
        tradeLocationHistoryMock
          .expects('maybeLogTradeLocation')
          .once()
          .withArgs({
            version: '1',
            type: 'search',
            slug: 'initial-trade',
            league: 'initial-league',
            isLive: true,
          })
          .returns(Promise.resolve());

        const changeSpy = sinon.spy();
        service.on('change', changeSpy);

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
        await delay(150);

        expect(changeSpy).to.have.been.calledOnceWith({
          oldTradeLocation: {
            version: '1',
            type: 'search',
            slug: 'initial-trade',
            league: 'initial-league',
            isLive: false,
          },
          newTradeLocation: {
            version: '1',
            type: 'search',
            slug: 'initial-trade',
            league: 'initial-league',
            isLive: true,
          },
        });
      });
    });

    describe('when the location stays the same', () => {
      it('should not do anything', async () => {
        tradeLocationHistoryMock.expects('maybeLogTradeLocation').never();
        const changeSpy = sinon.spy();
        service.on('change', changeSpy);

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
        await delay(150);

        expect(changeSpy).to.not.have.been.called;
      });

      it('should not log a classic id again just because its results are on the page', async () => {
        renderResultSet();
        tradeLocationHistoryMock.expects('maybeLogTradeLocation').never();

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
        await delay(150);
      });
    });

    // The rebuilt site pushes a new slug after every edit of its form and leaves the URL alone when
    // the search runs, so there a history entry follows the results, not the URL.
    describe('when the slug is the compressed query of the rebuilt trade site', () => {
      const blankLocation = {
        version: '2',
        type: 'search',
        slug: BLANK_QUERY_SLUG,
        league: 'poe2/Standard',
        isLive: false,
      };

      beforeEach(() => {
        window.location.pathname = `/trade2/search/poe2/Standard/${BLANK_QUERY_SLUG}`;
        service.lastTradeLocation = service.currentTradeLocation;
      });

      it('should not log an edit of the form, only fire the change event', async () => {
        window.location.pathname = `/trade2/search/poe2/Standard/${EDITED_QUERY_SLUG}`;
        tradeLocationHistoryMock.expects('maybeLogTradeLocation').never();

        const changeSpy = sinon.spy();
        const historyChangeSpy = sinon.spy();
        service.on('change', changeSpy);
        service.on('history-change', historyChangeSpy);

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
        await delay(150);

        expect(changeSpy).to.have.been.calledOnce;
        expect(historyChangeSpy).to.not.have.been.called;
      });

      it('should log a search once when its results render, though the URL did not move', async () => {
        renderResultSet();
        tradeLocationHistoryMock
          .expects('maybeLogTradeLocation')
          .once()
          .withArgs(blankLocation)
          .returns(Promise.resolve());

        const changeSpy = sinon.spy();
        const historyChangeSpy = sinon.spy();
        service.on('change', changeSpy);
        service.on('history-change', historyChangeSpy);

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
        await delay(150);

        expect(historyChangeSpy).to.have.been.calledOnce;
        expect(changeSpy).to.not.have.been.called;
      });

      it('should not log the edits made while the results of the last search stay on the page', async () => {
        renderResultSet();
        tradeLocationHistoryMock
          .expects('maybeLogTradeLocation')
          .once()
          .withArgs(blankLocation)
          .returns(Promise.resolve());

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
        await delay(150);

        window.location.pathname = `/trade2/search/poe2/Standard/${EDITED_QUERY_SLUG}`;
        await delay(150);
      });

      it('should log the next search, which renders a new result set', async () => {
        renderResultSet();
        const logExpectation = tradeLocationHistoryMock
          .expects('maybeLogTradeLocation')
          .twice()
          .returns(Promise.resolve());

        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        (service.locationPollingTask as Task).perform();
        await delay(150);

        window.location.pathname = `/trade2/search/poe2/Standard/${EDITED_QUERY_SLUG}`;
        renderResultSet();
        await delay(150);

        const loggedSlugs = logExpectation.args.map(([tradeLocation]: [{slug: string}]) => tradeLocation.slug);
        expect(loggedSlugs).to.deep.equal([BLANK_QUERY_SLUG, EDITED_QUERY_SLUG]);
      });
    });
  });
});
