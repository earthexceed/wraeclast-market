// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {afterEach, beforeEach, describe, it} from 'mocha';
import sinon from 'sinon';

// Subject
import PoeNinja, {parsePoe2Ratios, poe2LeagueName} from 'better-trading/services/poe-ninja';

describe('Unit | Services | PoeNinja | parsePoe2Ratios', () => {
  it('joins lines and items by id, keyed by slugified item name, with the id and an absolute icon URL', () => {
    const result = parsePoe2Ratios({
      lines: [
        {id: 'exalted', primaryValue: 0.005276, volumePrimaryValue: 144189, maxVolumeCurrency: 'divine', maxVolumeRate: 189.5},
        {id: 'divine', primaryValue: 1},
        {id: 'annul', primaryValue: 0.6248},
      ],
      items: [
        {id: 'exalted', name: 'Exalted Orb', image: '/gen/image/exalted/CurrencyAddModToRare.png', category: 'Currency', detailsId: 'exalted-orb'},
        {id: 'divine', name: 'Divine Orb', image: '/gen/image/divine/CurrencyModValues.png', category: 'Currency', detailsId: 'divine-orb'},
        {id: 'annul', name: 'Orb of Annulment', image: '/gen/image/annul/AnnullOrb.png', category: 'Currency', detailsId: 'orb-of-annulment'},
      ],
    });

    expect(result).to.deep.equal({
      'exalted-orb': {value: 0.005276, icon: 'https://web.poecdn.com/gen/image/exalted/CurrencyAddModToRare.png', id: 'exalted'},
      'divine-orb': {value: 1, icon: 'https://web.poecdn.com/gen/image/divine/CurrencyModValues.png', id: 'divine'},
      'orb-of-annulment': {value: 0.6248, icon: 'https://web.poecdn.com/gen/image/annul/AnnullOrb.png', id: 'annul'},
    });
  });

  it('keeps an icon that is already an absolute URL', () => {
    const result = parsePoe2Ratios({
      lines: [{id: 'chaos', primaryValue: 0.1016}],
      items: [{id: 'chaos', name: 'Chaos Orb', image: 'https://assets.poe.ninja/poe2/items/chaos.webp'}],
    });

    expect(result['chaos-orb'].icon).to.equal('https://assets.poe.ninja/poe2/items/chaos.webp');
  });

  it('skips lines without a matching item or without a value', () => {
    const result = parsePoe2Ratios({
      lines: [
        {id: 'chaos', primaryValue: 0.1016},
        {id: 'orphan', primaryValue: 99},
        {id: 'zero', primaryValue: 0},
      ],
      items: [
        {id: 'chaos', name: 'Chaos Orb', image: '/gen/image/chaos/CurrencyRerollRare.png', category: 'Currency', detailsId: 'chaos-orb'},
        {id: 'zero', name: 'Mystery Orb', image: '/gen/image/zero/Mystery.png', category: 'Currency', detailsId: 'mystery-orb'},
      ],
    });

    expect(result).to.deep.equal({
      'chaos-orb': {value: 0.1016, icon: 'https://web.poecdn.com/gen/image/chaos/CurrencyRerollRare.png', id: 'chaos'},
    });
  });
});

describe('Unit | Services | PoeNinja | a league without prices', () => {
  setupTest();

  const NO_PRICES = {lines: [], items: []};
  const PRICES = {
    lines: [{id: 'chaos', primaryValue: 0.1016}],
    items: [{id: 'chaos', name: 'Chaos Orb', image: '/gen/image/chaos/CurrencyRerollRare.png'}],
  };
  const FIVE_MINUTES = 300000;
  const ONE_MINUTE = 60000;

  let service: PoeNinja;
  let clock: sinon.SinonFakeTimers;
  let fetchPoe1: sinon.SinonStub;
  let fetchPoe2: sinon.SinonStub;
  let storeRatios: sinon.SinonStub;

  beforeEach(function () {
    service = this.owner.lookup('service:poe-ninja');
    // Only the clock the service reads: timers and promises keep running for the test itself.
    clock = sinon.useFakeTimers({now: 1700000000000, toFake: ['Date']});
    sinon.stub(service.storage, 'getValue').resolves(null);
    storeRatios = sinon.stub(service.storage, 'setEphemeralValue').resolves();
    fetchPoe1 = sinon.stub(service.extensionBackground, 'fetchPoeNinjaPoe1Resource');
    fetchPoe2 = sinon.stub(service.extensionBackground, 'fetchPoeNinjaPoe2Resource');
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
  });

  it('asks poe.ninja once, not for every batch of results', async () => {
    fetchPoe2.resolves(NO_PRICES);

    expect(await service.fetchExaltedRatiosFor('poe2/Standard')).to.deep.equal({});
    expect(await service.fetchExaltedRatiosFor('poe2/Standard')).to.deep.equal({});
    expect(await service.fetchExaltedRatiosFor('poe2/Standard')).to.deep.equal({});

    expect(fetchPoe2).to.have.been.calledOnce;
    expect(storeRatios).to.not.have.been.called;
  });

  it('asks again once five minutes have passed', async () => {
    fetchPoe2.resolves(NO_PRICES);
    await service.fetchExaltedRatiosFor('poe2/Standard');

    clock.tick(FIVE_MINUTES - 1);
    await service.fetchExaltedRatiosFor('poe2/Standard');
    expect(fetchPoe2).to.have.been.calledOnce;

    clock.tick(1);
    fetchPoe2.resolves(PRICES);
    const ratios = await service.fetchExaltedRatiosFor('poe2/Standard');

    expect(fetchPoe2).to.have.been.calledTwice;
    expect(ratios['chaos-orb'].value).to.equal(0.1016);
    expect(storeRatios).to.have.been.calledOnce;
  });

  it('leaves the league alone for a minute after a request that failed', async () => {
    fetchPoe2.rejects(new Error('poe-ninja-poe2 fetch failed'));

    expect(await service.fetchExaltedRatiosFor('poe2/Standard')).to.deep.equal({});
    expect(await service.fetchExaltedRatiosFor('poe2/Standard')).to.deep.equal({});
    clock.tick(ONE_MINUTE - 1);
    expect(await service.fetchExaltedRatiosFor('poe2/Standard')).to.deep.equal({});
    expect(fetchPoe2).to.have.been.calledOnce;

    clock.tick(1);
    fetchPoe2.resolves(PRICES);
    const ratios = await service.fetchExaltedRatiosFor('poe2/Standard');

    expect(fetchPoe2).to.have.been.calledTwice;
    expect(ratios['chaos-orb'].value).to.equal(0.1016);
  });

  it('treats an answer that is not a price list as a failed request', async () => {
    fetchPoe2.resolves({error: 'unexpected'});

    expect(await service.fetchExaltedRatiosFor('poe2/Standard')).to.deep.equal({});
    expect(await service.fetchExaltedRatiosFor('poe2/Standard')).to.deep.equal({});

    expect(fetchPoe2).to.have.been.calledOnce;
    expect(storeRatios).to.not.have.been.called;

    // … for the one minute of a failed request, not the five of a league without prices.
    clock.tick(ONE_MINUTE - 1);
    await service.fetchExaltedRatiosFor('poe2/Standard');
    expect(fetchPoe2).to.have.been.calledOnce;

    clock.tick(1);
    await service.fetchExaltedRatiosFor('poe2/Standard');
    expect(fetchPoe2).to.have.been.calledTwice;
  });

  it('keeps asking for the other leagues', async () => {
    fetchPoe2.resolves(NO_PRICES);
    await service.fetchExaltedRatiosFor('poe2/Standard');

    fetchPoe2.resolves(PRICES);
    const ratios = await service.fetchExaltedRatiosFor('poe2/Conquerors%20of%20Wraeclast');

    expect(fetchPoe2).to.have.been.calledTwice;
    expect(fetchPoe2.secondCall.args[0]).to.contain('league=Conquerors%20of%20Wraeclast');
    expect(ratios['chaos-orb'].value).to.equal(0.1016);
  });

  it('does the same for a Path of Exile 1 league, counted apart from the Path of Exile 2 one of that name', async () => {
    fetchPoe1.resolves(NO_PRICES);
    fetchPoe2.resolves(NO_PRICES);

    await service.fetchPoe1RatiosFor('Standard');
    await service.fetchPoe1RatiosFor('Standard');
    await service.fetchExaltedRatiosFor('Standard');

    expect(fetchPoe1).to.have.been.calledOnce;
    expect(fetchPoe2).to.have.been.calledOnce;
  });
});

describe('Unit | Services | PoeNinja | poe2LeagueName', () => {
  it('strips the poe2/ realm prefix the trade-location service prepends', () => {
    expect(poe2LeagueName('poe2/Runes of Aldur')).to.equal('Runes of Aldur');
  });

  it('leaves a league without the prefix untouched', () => {
    expect(poe2LeagueName('Standard')).to.equal('Standard');
  });

  it('decodes the URL-encoded league segment taken from location.pathname', () => {
    // location.pathname yields the league already percent-encoded, e.g.
    // "/trade2/search/poe2/Runes%20of%20Aldur/...". It must be decoded so the
    // caller's single encodeURIComponent does not double-encode it.
    expect(poe2LeagueName('poe2/Runes%20of%20Aldur')).to.equal('Runes of Aldur');
  });
});
