// Vendor
import {expect} from 'chai';
import {describe, it} from 'mocha';

// Utilities
import {
  buildTradeUrl,
  detectTradeSite,
  isTradeAppOnPage,
  parseTradePath,
  TradeSiteContext,
} from 'better-trading/utilities/trade-site';

const LEGACY_HOST = 'www.pathofexile.com';
const POE2_HOST = 'pathofexile2.com';

// A real slug of the rebuilt trade site: the gzipped query of a blank PoE2 search form.
const COMPRESSED_SLUG =
  'H4sIAAAAAAAACqtWKi5JLCktVrKqVsovKMnMz1OyUipOTS4tSkzKSVWq1QHLFytZRVcrlVQWpCpZKSXmpSjpKKVl5pSkFoEkYmtjawH6Jta0RwAAAA';

describe('Unit | Utilities | TradeSite', () => {
  describe('detectTradeSite', () => {
    it('should take pathofexile.com for the legacy site', () => {
      expect(detectTradeSite('www.pathofexile.com')).to.equal('legacy');
      expect(detectTradeSite('pathofexile.com')).to.equal('legacy');
    });

    it('should take pathofexile2.com for the PoE2 website', () => {
      expect(detectTradeSite('pathofexile2.com')).to.equal('poe2');
      expect(detectTradeSite('www.pathofexile2.com')).to.equal('poe2');
      expect(detectTradeSite('PathOfExile2.com')).to.equal('poe2');
    });

    it('should fall back to the legacy site for anything else', () => {
      expect(detectTradeSite('localhost')).to.equal('legacy');
      expect(detectTradeSite('')).to.equal('legacy');
    });
  });

  describe('parseTradePath', () => {
    describe('on the legacy site', () => {
      it('should read a PoE1 search', () => {
        expect(parseTradePath(LEGACY_HOST, '/trade/search/Legion/q1w2e3r4t5')).to.deep.equal({
          site: 'legacy',
          version: '1',
          isTradePath: true,
          localePrefix: null,
          type: 'search',
          league: 'Legion',
          slug: 'q1w2e3r4t5',
          isLive: false,
        });
      });

      it('should read a PoE1 console realm live search', () => {
        expect(parseTradePath(LEGACY_HOST, '/trade/search/xbox/Legion/q1w2e3r4t5/live')).to.deep.include({
          version: '1',
          league: 'xbox/Legion',
          slug: 'q1w2e3r4t5',
          isLive: true,
        });
      });

      it('should read a PoE2 search under /trade2', () => {
        expect(parseTradePath(LEGACY_HOST, `/trade2/search/poe2/Standard/${COMPRESSED_SLUG}`)).to.deep.include({
          site: 'legacy',
          version: '2',
          type: 'search',
          league: 'poe2/Standard',
          slug: COMPRESSED_SLUG,
        });
      });

      it('should read a bulk exchange', () => {
        expect(parseTradePath(LEGACY_HOST, '/trade2/exchange/poe2/Standard/Ab3LSL')).to.deep.include({
          version: '2',
          type: 'exchange',
          league: 'poe2/Standard',
          slug: 'Ab3LSL',
        });
      });

      it('should handle a page with no search yet', () => {
        expect(parseTradePath(LEGACY_HOST, '/trade')).to.deep.include({type: null, league: null, slug: null});
        expect(parseTradePath(LEGACY_HOST, '/trade/search/Legion')).to.deep.include({
          type: 'search',
          league: 'Legion',
          slug: null,
        });
        expect(parseTradePath(LEGACY_HOST, '/trade/search/Legion/')).to.deep.include({league: 'Legion', slug: null});
      });

      it('should not make up a league out of a lone realm segment', () => {
        expect(parseTradePath(LEGACY_HOST, '/trade/search/xbox')).to.deep.include({league: null, slug: null});
      });

      it('should read what the address says and nothing more', () => {
        // The legacy content script only loads on trade pages: every path counts as one, and a
        // PoE2 search under a locale-looking league is still read by position.
        expect(parseTradePath(LEGACY_HOST, '/trade/search/th/q1w2e3r4t5')).to.deep.equal({
          site: 'legacy',
          version: '1',
          isTradePath: true,
          localePrefix: null,
          type: 'search',
          league: 'th',
          slug: 'q1w2e3r4t5',
          isLive: false,
        });
        expect(parseTradePath('localhost', '/trade2/search/poe2/Standard/q1w2e3r4t5')).to.deep.include({
          site: 'legacy',
          version: '2',
          league: 'poe2/Standard',
        });
      });
    });

    describe('on the PoE2 website', () => {
      it('should always be PoE2, whatever the path looks like', () => {
        expect(parseTradePath(POE2_HOST, '/trade/search/poe2/Standard').version).to.equal('2');
        expect(parseTradePath(POE2_HOST, '/trade').version).to.equal('2');
        expect(parseTradePath(POE2_HOST, '/').version).to.equal('2');
      });

      it('should read a search with its realm segment', () => {
        expect(
          parseTradePath(POE2_HOST, `/trade/search/poe2/Conquerors%20of%20Wraeclast/${COMPRESSED_SLUG}`)
        ).to.deep.equal({
          site: 'poe2',
          version: '2',
          isTradePath: true,
          localePrefix: null,
          type: 'search',
          league: 'poe2/Conquerors%20of%20Wraeclast',
          slug: COMPRESSED_SLUG,
          isLive: false,
        });
      });

      it('should read a search without a realm segment', () => {
        expect(parseTradePath(POE2_HOST, `/trade/search/Standard/${COMPRESSED_SLUG}`)).to.deep.include({
          type: 'search',
          league: 'Standard',
          slug: COMPRESSED_SLUG,
        });
      });

      it('should read a live search', () => {
        expect(parseTradePath(POE2_HOST, `/trade/search/poe2/Standard/${COMPRESSED_SLUG}/live`)).to.deep.include({
          slug: COMPRESSED_SLUG,
          isLive: true,
        });
      });

      it('should not take the search for a league when the address has no league', () => {
        // What the site writes when it has no league to put there.
        expect(parseTradePath(POE2_HOST, `/trade/search/poe2/${COMPRESSED_SLUG}`)).to.deep.include({
          type: 'search',
          league: null,
          slug: COMPRESSED_SLUG,
          isLive: false,
        });
        expect(parseTradePath(POE2_HOST, `/trade/search/${COMPRESSED_SLUG}/live`)).to.deep.include({
          league: null,
          slug: COMPRESSED_SLUG,
          isLive: true,
        });
      });

      it('should read a page with no search yet', () => {
        expect(parseTradePath(POE2_HOST, '/trade/search')).to.deep.include({type: 'search', league: null, slug: null});
        expect(parseTradePath(POE2_HOST, '/trade/search/poe2')).to.deep.include({league: null, slug: null});
        expect(parseTradePath(POE2_HOST, '/trade/search/poe2/Standard')).to.deep.include({
          league: 'poe2/Standard',
          slug: null,
          isLive: false,
        });
      });

      it('should ignore case and a trailing slash, as the site does', () => {
        expect(parseTradePath(POE2_HOST, `/TH/Trade/Search/poe2/Standard/${COMPRESSED_SLUG}/`)).to.deep.include({
          isTradePath: true,
          localePrefix: 'TH',
          type: 'search',
          league: 'poe2/Standard',
          slug: COMPRESSED_SLUG,
        });
      });

      it('should read a bulk exchange', () => {
        expect(parseTradePath(POE2_HOST, `/trade/exchange/poe2/Standard/${COMPRESSED_SLUG}`)).to.deep.include({
          type: 'exchange',
          league: 'poe2/Standard',
          slug: COMPRESSED_SLUG,
        });
      });

      it('should skip a locale prefix', () => {
        expect(parseTradePath(POE2_HOST, `/th/trade/search/poe2/Standard/${COMPRESSED_SLUG}`)).to.deep.equal({
          site: 'poe2',
          version: '2',
          isTradePath: true,
          localePrefix: 'th',
          type: 'search',
          league: 'poe2/Standard',
          slug: COMPRESSED_SLUG,
          isLive: false,
        });
      });

      it('should read the tabs that carry no search', () => {
        expect(parseTradePath(POE2_HOST, '/trade')).to.deep.include({isTradePath: true, type: null, slug: null});
        expect(parseTradePath(POE2_HOST, '/trade/history')).to.deep.include({
          isTradePath: true,
          type: 'history',
          league: null,
          slug: null,
        });
        expect(parseTradePath(POE2_HOST, '/de/trade/settings')).to.deep.include({
          isTradePath: true,
          localePrefix: 'de',
          type: 'settings',
        });
        // Nothing after such a tab is a league or a search.
        expect(parseTradePath(POE2_HOST, `/trade/about/poe2/Standard/${COMPRESSED_SLUG}`)).to.deep.include({
          type: 'about',
          league: null,
          slug: null,
        });
      });

      it('should tell the rest of the website from the trade route', () => {
        const elsewhere = ['/', '/home', '/shop', '/th', '/th/shop/trade-packs/trade', '/account/trade', '/tradeskills'];

        // `/xx/trade` and `/login/trade`: only the site's own locales may stand in front.
        [...elsewhere, '/xx/trade/search/poe2/Standard', '/login/trade', '/th/th/trade'].forEach((path) => {
          expect(parseTradePath(POE2_HOST, path), path).to.deep.include({
            isTradePath: false,
            type: null,
            league: null,
            slug: null,
            isLive: false,
          });
        });
      });
    });
  });

  describe('buildTradeUrl', () => {
    const onLegacySite: TradeSiteContext = {site: 'legacy', origin: 'https://www.pathofexile.com', localePrefix: null};
    const onPoe2Site: TradeSiteContext = {site: 'poe2', origin: 'https://pathofexile2.com', localePrefix: null};
    const onThaiPoe2Site: TradeSiteContext = {site: 'poe2', origin: 'https://pathofexile2.com', localePrefix: 'th'};

    it('should send a PoE1 search to the legacy site from anywhere', () => {
      const expected = 'https://www.pathofexile.com/trade/search/xbox/some-league/foobar';

      expect(buildTradeUrl(onLegacySite, '1', 'search', 'foobar', 'xbox/some-league')).to.equal(expected);
      expect(buildTradeUrl(onPoe2Site, '1', 'search', 'foobar', 'xbox/some-league')).to.equal(expected);
    });

    it('should keep a PoE2 search on /trade2 when that is where the user is', () => {
      expect(buildTradeUrl(onLegacySite, '2', 'search', 'foobar', 'poe2/Standard')).to.equal(
        'https://www.pathofexile.com/trade2/search/poe2/Standard/foobar'
      );
    });

    it('should open a PoE2 search on the PoE2 website when that is where the user is', () => {
      expect(buildTradeUrl(onPoe2Site, '2', 'search', 'foobar', 'poe2/Standard')).to.equal(
        'https://pathofexile2.com/trade/search/poe2/Standard/foobar'
      );
      expect(buildTradeUrl(onPoe2Site, '2', 'exchange', 'foobar', 'poe2/Standard')).to.equal(
        'https://pathofexile2.com/trade/exchange/poe2/Standard/foobar'
      );
    });

    it('should keep the locale the user browses in', () => {
      expect(buildTradeUrl(onThaiPoe2Site, '2', 'search', 'foobar', 'poe2/Standard')).to.equal(
        'https://pathofexile2.com/th/trade/search/poe2/Standard/foobar'
      );
    });

    it('should put a league stored without its realm under it on the PoE2 website', () => {
      expect(buildTradeUrl(onPoe2Site, '2', 'search', 'foobar', 'Standard')).to.equal(
        'https://pathofexile2.com/trade/search/poe2/Standard/foobar'
      );
    });

    it('should have no address to give on the PoE2 website while no league is known', () => {
      // /trade/search/poe2/foobar is not it: the site would read "foobar" as the league.
      expect(buildTradeUrl(onPoe2Site, '2', 'search', 'foobar', null)).to.equal(null);
      expect(buildTradeUrl(onPoe2Site, '2', 'search', 'foobar', '')).to.equal(null);
    });

    it('should build legacy addresses exactly as before: the parts, joined', () => {
      const legacy = (version: '1' | '2', type: string, slug: string, league: string | null) =>
        ['https://www.pathofexile.com', version === '2' ? 'trade2' : 'trade', type, league, slug].join('/');

      const cases: Array<['1' | '2', string, string, string | null]> = [
        ['1', 'search', 'foobar', 'Standard'],
        ['1', 'exchange', 'foobar', 'sony/some-league'],
        ['2', 'search', 'foobar', 'poe2/Standard'],
        ['2', 'search', 'foobar', 'Standard'],
        ['2', 'exchange', 'foobar', 'poe2/Fate%20of%20the%20Vaal'],
        ['1', 'search', 'foobar', null],
        ['2', 'search', 'foobar', null],
      ];

      cases.forEach(([version, type, slug, league]) => {
        expect(buildTradeUrl(onLegacySite, version, type, slug, league)).to.equal(legacy(version, type, slug, league));
      });
    });
  });

  describe('isTradeAppOnPage', () => {
    const pageWith = (html: string): Document => {
      const page = document.implementation.createHTMLDocument('page');
      page.body.innerHTML = html;

      return page;
    };

    it('should find the legacy trade app by its root element', () => {
      expect(isTradeAppOnPage(pageWith('<div id="app"><div id="trade"></div></div>'), 'legacy')).to.equal(true);
      expect(isTradeAppOnPage(pageWith('<div id="app"><h1>Maintenance</h1></div>'), 'legacy')).to.equal(false);
    });

    it('should find the trade app on the PoE2 website once it has rendered', () => {
      const searchTab =
        '<div id="app"><main class="trade__main"><div class="top"><div class="search-panel"></div></div></main></div>';
      const settingsTab =
        '<div id="app"><main class="trade__main"><div class="top"><div class="search-bar settings"></div></div></main></div>';

      expect(isTradeAppOnPage(pageWith(searchTab), 'poe2')).to.equal(true);
      expect(isTradeAppOnPage(pageWith(settingsTab), 'poe2')).to.equal(true);
    });

    it('should not take the trade route for the trade app while it is still loading', () => {
      const empty = '<div id="app"><main class="trade__main"></main></div>';
      const loading = '<div id="app"><main class="trade__main"><div class="trade__loader"></div></main></div>';

      expect(isTradeAppOnPage(pageWith(empty), 'poe2')).to.equal(false);
      expect(isTradeAppOnPage(pageWith(loading), 'poe2')).to.equal(false);
    });

    it('should not find it on the other pages of the PoE2 website', () => {
      const shop = '<div id="app"><main class="shop__main"><div class="top"><div class="search-bar"></div></div></main></div>';

      expect(isTradeAppOnPage(pageWith(shop), 'poe2')).to.equal(false);
      expect(isTradeAppOnPage(pageWith(''), 'poe2')).to.equal(false);
      // A legacy-looking element means nothing there.
      expect(isTradeAppOnPage(pageWith('<div id="trade"></div>'), 'poe2')).to.equal(false);
    });
  });
});
