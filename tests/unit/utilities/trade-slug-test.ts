// Vendor
import {expect} from 'chai';
import {describe, it} from 'mocha';

// Utilities
import {describeTradeLocation, isCompressedSlug} from 'better-trading/utilities/trade-slug';

// A real slug of the rebuilt (Vue 3) trade site: the gzipped query of a blank trade2 search form.
const COMPRESSED_SLUG =
  'H4sIAAAAAAAACqtWKi5JLCktVrKqVsovKMnMz1OyUipOTS4tSkzKSVWq1QHLFytZRVcrlVQWpCpZKSXmpSjpKKVl5pSkFoEkYmtjawH6Jta0RwAAAA';

describe('Unit | Utilities | TradeSlug', () => {
  describe('isCompressedSlug', () => {
    it('should recognize the compressed query of the rebuilt trade site', () => {
      expect(isCompressedSlug(COMPRESSED_SLUG)).to.be.true;
    });

    it('should not take a classic short id for one', () => {
      expect(isCompressedSlug('q1w2e3r4t5')).to.be.false;
      expect(isCompressedSlug('Ab3LSL')).to.be.false;
    });

    it('should handle the absence of a slug', () => {
      expect(isCompressedSlug(null)).to.be.false;
      expect(isCompressedSlug(undefined)).to.be.false;
      expect(isCompressedSlug('')).to.be.false;
    });
  });

  describe('describeTradeLocation', () => {
    it('should keep a classic short id', () => {
      expect(describeTradeLocation({type: 'search', league: 'Legion', slug: 'q1w2e3r4t5'})).to.equal(
        'search/Legion/q1w2e3r4t5'
      );
    });

    it('should leave a compressed slug out', () => {
      expect(describeTradeLocation({type: 'search', league: 'Covens', slug: COMPRESSED_SLUG})).to.equal(
        'search/Covens'
      );
    });

    it('should print the league the way it reads, not the way the URL encodes it', () => {
      expect(
        describeTradeLocation({type: 'exchange', league: 'poe2/Forbidden%20Rites', slug: COMPRESSED_SLUG})
      ).to.equal('exchange/poe2/Forbidden Rites');
    });

    it('should fall back to the raw league when it cannot be decoded', () => {
      expect(describeTradeLocation({type: 'search', league: '100%/League', slug: 'q1w2e3r4t5'})).to.equal(
        'search/100%/League/q1w2e3r4t5'
      );
    });
  });
});
