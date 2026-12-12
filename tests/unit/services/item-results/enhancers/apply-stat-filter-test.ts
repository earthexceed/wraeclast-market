// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {default as window, reset} from 'ember-window-mock';
import {beforeEach, afterEach, describe, it} from 'mocha';
import sinon from 'sinon';

// Types
import ApplyStatFilter, {
  queryToFilterMap,
  normalizeStatId,
  normalizeNamespace,
  decodeQuerySlug,
  encodeQuerySlug,
  stripScopeTag,
  templateNeedle,
} from 'better-trading/services/item-results/enhancers/apply-stat-filter';

// The Vue 3 trade site keeps no server-side search id: the URL slug IS the query (JSON → gzip →
// base64url). This is the real slug from the bug report — a "Dawnbreaker / Colossal Tower Shield"
// search with two stat filters and a price cap.
const DAWNBREAKER_SLUG =
  'H4sIAAAAAAAACm2OywoCMQxFf0XuukgdOyrd6h_oTkTiTMRibYe244Oh_y5VhFmYVTg3J8mAmCj1EXqA75LxDhqRmz7QyTKygKMbQ2NDD3cKTFcOEEivrsC1tz5GspOdf3CYbC-GbQvx2Rmh98NvkFzBZ2MTh29gWmjws7OmMWlahONMLqpKrpRSELiT7bl8dTMOulIyZ_HXUlU9V7VaSvnHyvmQD6PDA1Kglo8jMGq7YJqvTU_oOpd6A4gCrFYhAQAA';
// A search id as the trade site issued them before the Vue 3 rewrite.
const CLASSIC_SLUG = 'Kzn5MmlT5';

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | normalizeStatId', () => {
  it('normalizes variant-source namespaces to explicit (the broad filter that matches any source)', () => {
    // same stat number across sources; explicit.* is the broad filter on trade2
    expect(normalizeStatId('stat.fractured.stat_1940865751')).to.equal('explicit.stat_1940865751');
    expect(normalizeStatId('stat.desecrated.stat_1509134228')).to.equal('explicit.stat_1509134228');
    expect(normalizeStatId('stat.crafted.stat_3035140377')).to.equal('explicit.stat_3035140377');
  });

  it('leaves explicit and pseudo namespaces unchanged', () => {
    expect(normalizeStatId('stat.explicit.stat_123')).to.equal('explicit.stat_123');
    expect(normalizeStatId('stat.pseudo.stat_456')).to.equal('pseudo.stat_456');
  });
});

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | normalizeNamespace', () => {
  it('collapses variant-source namespaces to explicit (the broad filter), leaves the rest', () => {
    expect(normalizeNamespace('fractured')).to.equal('explicit');
    expect(normalizeNamespace('desecrated')).to.equal('explicit');
    expect(normalizeNamespace('crafted')).to.equal('explicit');
    expect(normalizeNamespace('explicit')).to.equal('explicit');
    expect(normalizeNamespace('pseudo')).to.equal('pseudo');
  });
});

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | queryToFilterMap', () => {
  it('captures the full and-group (pre-existing + newly applied) so all re-tick after Apply', () => {
    const query = {
      stats: [
        {
          type: 'and',
          filters: [
            {id: 'explicit.stat_518292764', value: {min: 4}}, // pre-existing (e.g. crit)
            {id: 'explicit.stat_1940865751', value: {min: 60}}, // newly enabled this Apply
          ],
        },
        // a non-'and' group is ignored (count/weight groups reuse ids with other semantics)
        {type: 'count', filters: [{id: 'explicit.stat_999', value: {}}]},
      ],
    };

    const map = queryToFilterMap(query);

    expect(Object.keys(map)).to.have.members(['explicit.stat_518292764', 'explicit.stat_1940865751']);
    expect(map['explicit.stat_518292764']).to.deep.equal({min: 4});
  });
});

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | stripScopeTag', () => {
  it('drops the scope tag the search form appends to a stat template', () => {
    expect(stripScopeTag('#% increased Armour (Local)')).to.equal('#% increased Armour');
    expect(stripScopeTag('# to Accuracy Rating (Global)')).to.equal('# to Accuracy Rating');
    expect(stripScopeTag('+#% Chance to Block (Shields)')).to.equal('+#% Chance to Block');
    expect(stripScopeTag('#% increased Rarity of Items found (Gold Piles)')).to.equal(
      '#% increased Rarity of Items found'
    );
  });

  it('keeps a parenthetical that carries a value — it is part of the stat, not a scope', () => {
    expect(stripScopeTag('#% increased Damage (Tier 1)')).to.equal('#% increased Damage (Tier 1)');
    expect(stripScopeTag('Lose # Resolve (Difficulty #)')).to.equal('Lose # Resolve (Difficulty #)');
    expect(stripScopeTag('#% increased maximum Life')).to.equal('#% increased maximum Life');
  });
});

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | templateNeedle', () => {
  it('pins a scope-tagged template to the whole mod line, so a longer sibling line does not match', () => {
    const block = templateNeedle('+#% Chance to Block (Shields)');
    expect(block.test('+24% Chance to Block')).to.equal(true);
    expect(block.test('+24% Chance to Block ')).to.equal(true); // trailing whitespace is fine
    expect(block.test('+12% Chance to Block Spell Damage')).to.equal(false);

    const fire = templateNeedle('Adds # to # Fire Damage (Local)');
    expect(fire.test('Adds 25 to 48 Fire Damage')).to.equal(true);
    expect(fire.test('Adds 30 to 55 Fire Damage to Spells')).to.equal(false);
  });

  it('expands # into signed and decimal numbers', () => {
    expect(templateNeedle('#% increased Armour (Local)').test('246% increased Armour')).to.equal(true);
    expect(templateNeedle('# to maximum Life').test('+12 to maximum Life')).to.equal(true);
    expect(
      templateNeedle('Leech #% of Physical Attack Damage as Mana').test('Leech 6.18% of Physical Attack Damage as Mana')
    ).to.equal(true);
  });
});

// prepare() caches what it read from the search form per URL slug. An in-place Apply / Not changes
// the search without necessarily changing what the cache is keyed on, so it must invalidate it.
describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | prepare cache', () => {
  setupTest();

  let service: ApplyStatFilter;
  let formRows: Array<{namespace: string; text: string; min: string; max: string}>;
  let notRows: Array<{namespace: string; text: string}>;

  const armourRow = (min: string) => ({namespace: 'explicit', text: '#% increased Armour (Local)', min, max: ''});
  const newControl = () => ({statId: 'explicit.stat_1062208444', ...(service as any).renderControl(true, '', '')});
  // On the legacy site prepare() has nothing to wait for and is done when it returns, as it always
  // was (only the PoE2 website's reads the trade app's state, which takes a moment). Every test
  // here leans on that, so it is checked each time.
  const prepareNow = () => expect(service.prepare()).to.equal(undefined);

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/apply-stat-filter');
    service.flashMessages = {alert: sinon.spy()} as any;
    window.location.pathname = `/trade/search/Covens/${CLASSIC_SLUG}`;
    formRows = [armourRow('240')];
    notRows = [];
    service.searchPanel = {getActiveStatFilters: () => formRows, getNotStatFilters: () => notRows} as any;
    prepareNow();
  });

  afterEach(() => reset());

  it('keeps what it read while the search is untouched and the slug is the same', () => {
    formRows = [armourRow('230')];

    prepareNow();

    expect((service as any).formFilters[0].value).to.deep.equal({min: 240});
  });

  it('re-reads the form after an in-place Apply even though the slug is the same', async () => {
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).applyInPlace = async () => true;
    const control = newControl();
    control.enabledInput.checked = true;
    formRows = [armourRow('230')]; // the trade site's form now shows what Apply wrote to the store

    const applied = await (service as any).handleApply([control]);
    prepareNow();

    expect(applied).to.equal(true);
    expect((service as any).formFilters[0].value).to.deep.equal({min: 230});
    expect(service.activeFilters).to.deep.equal({}); // no private copy of the applied filters lingers
  });

  it('re-reads the form after a Not toggle even though the slug is the same', async () => {
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).applyNot = async () => true;
    notRows = [{namespace: 'explicit', text: '#% increased Armour (Local)'}];

    await (service as any).handleNotToggle(newControl());
    prepareNow();

    expect((service as any).notFormFilters).to.have.length(1);
  });

  it('leaves the cache alone when the bridge refused the Not toggle', async () => {
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).applyNot = async () => false;
    notRows = [{namespace: 'explicit', text: '#% increased Armour (Local)'}];

    await (service as any).handleNotToggle(newControl());
    prepareNow();

    expect((service as any).notFormFilters).to.have.length(0);
  });
});

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | decodeQuerySlug', () => {
  it('decodes a compressed-query slug back into the search query', async () => {
    const query = (await decodeQuerySlug(DAWNBREAKER_SLUG)) as any;

    expect(query.name).to.equal('Dawnbreaker');
    expect(query.type).to.equal('Colossal Tower Shield');
    expect(query.status).to.deep.equal({option: 'securable'});
    expect(query.stats).to.deep.equal([
      {
        type: 'and',
        filters: [
          {id: 'explicit.stat_1062208444', value: {min: 240}},
          {id: 'explicit.stat_4253454700', value: {min: 24}},
        ],
      },
    ]);
    expect(query.filters.trade_filters.filters.price).to.deep.equal({max: 5});
  });

  it('returns null for a classic search id and for data that is not a gzipped query', async () => {
    expect(await decodeQuerySlug(CLASSIC_SLUG)).to.equal(null);
    expect(await decodeQuerySlug('H4sIAAAAAAAACnot-a-gzip-stream')).to.equal(null);
  });
});

// The fallback Apply takes when the page-bridge can't drive the search in place: read the current
// query, merge the ticked mods, POST it and navigate. There is no bridge in the test page, so
// readStoreQuery() times out and the query has to come from the URL slug.
describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | navigation fallback', () => {
  setupTest();

  let service: ApplyStatFilter;
  let fetchStub: sinon.SinonStub;
  let alertSpy: sinon.SinonSpy;

  const respond = (status: number, body: object = {}) =>
    new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/apply-stat-filter');
    fetchStub = sinon.stub();
    window.fetch = fetchStub;
    alertSpy = sinon.spy();
    service.flashMessages = {alert: alertSpy} as any;
  });

  afterEach(() => reset());

  it('reads the query from a compressed-query slug, keeping the item name — no request', async () => {
    window.location.pathname = `/trade/search/Covens/${DAWNBREAKER_SLUG}`;

    const lookup = await (service as any).loadQuery();

    expect(fetchStub).to.not.have.been.called; // GET /search/<league>/<slug> 404s for these slugs
    expect(lookup.query.name).to.equal('Dawnbreaker');
    expect(lookup.query.type).to.equal('Colossal Tower Shield');
    expect(lookup.query.stats[0].filters).to.have.length(2);
  });

  it('still fetches a classic search id from the API', async () => {
    window.location.pathname = `/trade/search/Covens/${CLASSIC_SLUG}`;
    const stored = {name: 'Dawnbreaker', stats: [{type: 'and', filters: []}]};
    fetchStub.resolves(respond(200, {id: CLASSIC_SLUG, query: stored}));

    const lookup = await (service as any).loadQuery();

    expect(fetchStub).to.have.been.calledOnce;
    expect(fetchStub.firstCall.args[0]).to.equal(`/api/trade/search/Covens/${CLASSIC_SLUG}`);
    expect(lookup).to.deep.equal({query: stored});
  });

  it('reports the query as unavailable — never a blank one — when it cannot be read', async () => {
    window.location.pathname = `/trade/search/Covens/${CLASSIC_SLUG}`;
    fetchStub.resolves(respond(404, {error: {code: 1, message: 'Resource not found'}}));

    const lookup = await (service as any).loadQuery();

    expect(lookup).to.deep.equal({failure: 'unavailable'});
  });

  it('reports a rate-limited query fetch', async () => {
    window.location.pathname = `/trade/search/Covens/${CLASSIC_SLUG}`;
    fetchStub.resolves(respond(429));

    const lookup = await (service as any).loadQuery();

    expect(lookup).to.deep.equal({failure: 'rate-limited'});
  });

  it('starts from an empty query only when there is no search yet', async () => {
    window.location.pathname = '/trade/search/Covens';

    const lookup = await (service as any).loadQuery();

    expect(fetchStub).to.not.have.been.called;
    expect(lookup).to.deep.equal({query: {status: {option: 'online'}, stats: [{type: 'and', filters: []}]}});
  });

  it('cancels Apply rather than searching without the item name when the query is unavailable', async () => {
    window.location.pathname = `/trade/search/Covens/${CLASSIC_SLUG}`;
    fetchStub.resolves(respond(404, {error: {code: 1, message: 'Resource not found'}}));

    const applied = await (service as any).applyViaNavigation([], []);

    expect(applied).to.equal(false);
    expect(fetchStub).to.have.been.calledOnce; // the query GET only — no search POST followed
    expect(fetchStub.firstCall.args[1].method).to.equal(undefined);
    expect(alertSpy).to.have.been.calledOnce;
    expect(window.location.pathname).to.equal(`/trade/search/Covens/${CLASSIC_SLUG}`); // no navigation
  });

  it('posts the merged query with the item name intact, then navigates to the new search', async () => {
    window.location.pathname = `/trade/search/Covens/${DAWNBREAKER_SLUG}`;
    fetchStub.resolves(respond(200, {id: 'next-search'}));

    const applied = await (service as any).applyViaNavigation([], ['explicit.stat_4253454700']);

    expect(applied).to.equal(true);
    expect(fetchStub).to.have.been.calledOnce; // the POST — the query came from the slug
    const [url, init] = fetchStub.firstCall.args;
    expect(url).to.equal('/api/trade/search/Covens');
    expect(init.method).to.equal('POST');
    const posted = JSON.parse(init.body).query;
    expect(posted.name).to.equal('Dawnbreaker');
    expect(posted.type).to.equal('Colossal Tower Shield');
    expect(posted.filters.trade_filters.filters.price).to.deep.equal({max: 5});
    // the unticked stat is dropped, the rest of the and-group survives
    expect(posted.stats[0].filters).to.deep.equal([{id: 'explicit.stat_1062208444', value: {min: 240}}]);
    expect(window.location.href).to.include('/trade/search/Covens/next-search');
  });
});

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | encodeQuerySlug', () => {
  it('packs a query into a slug that unpacks to the same query', async () => {
    const query = {
      status: {option: 'securable'},
      name: 'Dawnbreaker',
      term: 'ดาบ', // not only ASCII
      stats: [{type: 'and', filters: [{id: 'explicit.stat_1062208444', value: {min: 240}}]}],
    };

    const slug = await encodeQuerySlug(query);

    expect(slug).to.match(/^H4sI[A-Za-z0-9_-]+$/); // the gzip magic bytes, base64url, no padding
    expect(await decodeQuerySlug(slug as string)).to.deep.equal(query);
  });

  it('gives back a real slug of the trade site unchanged in content', async () => {
    const original = await decodeQuerySlug(DAWNBREAKER_SLUG);

    const repacked = await encodeQuerySlug(original as object);

    expect(await decodeQuerySlug(repacked as string)).to.deep.equal(original);
  });
});

// What the page-bridge would answer. There is no bridge in the test page (and the window the
// services see here is a mock, which no real message event names as its source), so the calls
// that talk to it are replaced.
const refuseInPlace = (service: ApplyStatFilter, method: 'applyInPlace' | 'applyNot', reason: string | null) => {
  // eslint-disable-next-line @typescript-eslint/require-await
  (service as any)[method] = async () => {
    (service as any).bridgeRefusal = reason;

    return false;
  };
};

const BUSY_MESSAGE = 'item-results.in-place-search.busy';
const LIVE_MESSAGE = 'item-results.in-place-search.live';

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | bridge refusals', () => {
  setupTest();

  let service: ApplyStatFilter;
  let alertSpy: sinon.SinonSpy;
  let fetchStub: sinon.SinonStub;

  const newControl = () => ({statId: 'explicit.stat_1062208444', ...(service as any).renderControl(true, '', '')});

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/apply-stat-filter');
    service.intl = {t: (key: string) => key} as any;
    alertSpy = sinon.spy();
    service.flashMessages = {alert: alertSpy} as any;
    fetchStub = sinon.stub();
    window.fetch = fetchStub;
    window.location.pathname = `/trade/search/Covens/${DAWNBREAKER_SLUG}`;
  });

  afterEach(() => reset());

  it('says the trade site is busy, and does not fall back to a search of its own', async () => {
    refuseInPlace(service, 'applyInPlace', 'busy');
    const control = newControl();
    control.enabledInput.checked = true;

    const applied = await (service as any).handleApply([control]);

    expect(applied).to.equal(false);
    expect(fetchStub).to.not.have.been.called;
    expect(alertSpy).to.have.been.calledOnceWith(BUSY_MESSAGE);
    expect(window.location.pathname).to.equal(`/trade/search/Covens/${DAWNBREAKER_SLUG}`);
  });

  it('says a live search is running', async () => {
    refuseInPlace(service, 'applyInPlace', 'live');
    const control = newControl();
    control.enabledInput.checked = true;

    const applied = await (service as any).handleApply([control]);

    expect(applied).to.equal(false);
    expect(fetchStub).to.not.have.been.called;
    expect(alertSpy).to.have.been.calledOnceWith(LIVE_MESSAGE);
  });

  it('gives the Not toggle the same answer, and puts it back', async () => {
    refuseInPlace(service, 'applyNot', 'busy');
    const control = newControl();

    await (service as any).handleNotToggle(control);

    expect(control.notButton.classList.contains('bt-is-not')).to.equal(false);
    expect(alertSpy).to.have.been.calledOnceWith(BUSY_MESSAGE);
  });

  // A mod the search requires, as the row shows it: ticked, with its bound.
  const requiredControl = () => {
    const control = {...(service as any).renderControl(true, '80', ''), statId: 'explicit.stat_3299347043'};
    control.enabledInput.checked = true;
    control.wrapper.classList.add('bt-is-enabled');
    control.inSearch = true;

    return control;
  };

  it('leaves a ticked mod exactly as it was when the Not toggle is refused', async () => {
    refuseInPlace(service, 'applyNot', 'live');
    const applyInPlace = sinon.stub(service as any, 'applyInPlace').resolves(true);
    const control = requiredControl();

    await (service as any).handleNotToggle(control);

    expect(control.notButton.classList.contains('bt-is-not')).to.equal(false);
    expect(control.wrapper.classList.contains('bt-is-not')).to.equal(false);
    expect(control.enabledInput.checked).to.equal(true);
    expect(control.wrapper.classList.contains('bt-is-enabled')).to.equal(true);
    expect(control.minInput.value).to.equal('80');
    expect(alertSpy).to.have.been.calledOnceWith(LIVE_MESSAGE);

    // ...so the next Apply of the row keeps the filter the search still requires.
    const other = newControl();
    other.enabledInput.checked = true;
    await (service as any).handleApply([control, other]);

    const [filters, removeIds] = applyInPlace.firstCall.args;
    expect(filters.map((filter: {id: string}) => filter.id)).to.include('explicit.stat_3299347043');
    expect(removeIds).to.deep.equal([]);
  });

  it('keeps what was typed when taking a mod back out of the Not group is refused', async () => {
    refuseInPlace(service, 'applyNot', 'busy');
    const control = {...(service as any).renderControl(true, '', ''), statId: 'explicit.stat_3299347043'};
    (service as any).setNot(control, true); // the search excludes it
    control.minInput.value = '55'; // typed since

    await (service as any).handleNotToggle(control);

    expect(control.notButton.classList.contains('bt-is-not')).to.equal(true);
    expect(control.minInput.value).to.equal('55');
  });

  it('unticks the mod once the search really excludes it', async () => {
    sinon.stub(service as any, 'applyNot').resolves(true);
    const control = requiredControl();

    await (service as any).handleNotToggle(control);

    expect(control.notButton.classList.contains('bt-is-not')).to.equal(true);
    expect(control.enabledInput.checked).to.equal(false);
    expect(control.wrapper.classList.contains('bt-is-enabled')).to.equal(false);
    expect(control.minInput.value).to.equal('');
    expect(control.inSearch).to.equal(false);
  });

  it('keeps the Not toggle\'s own message for a bridge that failed outright', async () => {
    refuseInPlace(service, 'applyNot', null);

    await (service as any).handleNotToggle(newControl());

    expect(alertSpy).to.have.been.calledOnceWith('item-results.apply-stat-filter.not-error');
  });

  it('still falls back when the bridge fails without a reason', async () => {
    refuseInPlace(service, 'applyInPlace', null);
    const fallback = sinon.stub(service as any, 'applyViaNavigation').resolves(true);
    const control = newControl();
    control.enabledInput.checked = true;

    const applied = await (service as any).handleApply([control]);

    expect(applied).to.equal(true);
    expect(fallback).to.have.been.calledOnce;
    expect(alertSpy).to.not.have.been.called;
  });

  it('only removes an unticked mod the search is known to filter on', async () => {
    const applyInPlace = sinon.stub(service as any, 'applyInPlace').resolves(true);
    const ticked = newControl();
    ticked.enabledInput.checked = true;
    const neverTicked = {...newControl(), statId: 'explicit.stat_1'};
    const unticked = {...newControl(), statId: 'explicit.stat_2', inSearch: true}; // pre-ticked, then unticked

    await (service as any).handleApply([ticked, neverTicked, unticked]);

    const [filters, removeIds] = applyInPlace.firstCall.args;
    expect(filters.map((filter: {id: string}) => filter.id)).to.deep.equal(['explicit.stat_1062208444']);
    expect(removeIds).to.deep.equal(['explicit.stat_2']);
    // What Apply left ticked is in the search now; the rest is out of it.
    expect([ticked.inSearch, neverTicked.inSearch, unticked.inSearch]).to.deep.equal([true, false, false]);
  });
});

// pathofexile2.com/trade. The trade API of that host is not the extension's to call (it needs the
// site's own session token), so nothing here may fetch — the fallback opens the address of the new
// search and lets the site load it.
describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter | on the PoE2 website', () => {
  setupTest();

  const SITE = 'https://pathofexile2.com';

  let service: ApplyStatFilter;
  let alertSpy: sinon.SinonSpy;
  let fetchStub: sinon.SinonStub;

  const control = (statId: string, min: string, checked = true) => {
    const rendered = (service as any).renderControl(true, min, '');
    rendered.enabledInput.checked = checked;

    return {statId, ...rendered};
  };
  const currentQuery = async () => decodeQuerySlug(window.location.pathname.split('/').pop() as string) as Promise<any>;

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/apply-stat-filter');
    service.intl = {t: (key: string) => key} as any;
    alertSpy = sinon.spy();
    service.flashMessages = {alert: alertSpy} as any;
    fetchStub = sinon.stub();
    window.fetch = fetchStub;
    window.sessionStorage.removeItem('bt-applied-pending');
    // The in-place path is not there: every Apply below takes the fallback.
    refuseInPlace(service, 'applyInPlace', null);
  });

  afterEach(() => {
    window.sessionStorage.removeItem('bt-applied-pending');
    reset();
  });

  it('falls back by opening the address of the new search — no request', async () => {
    window.location.href = `${SITE}/th/trade/search/poe2/Fate%20of%20the%20Vaal/${DAWNBREAKER_SLUG}`;
    const added = control('explicit.stat_587431675', '12');
    const unticked = {...control('explicit.stat_4253454700', '', false), inSearch: true};

    const applied = await (service as any).handleApply([added, unticked]);

    expect(applied).to.equal(true);
    expect(fetchStub).to.not.have.been.called;
    expect(alertSpy).to.not.have.been.called;
    // Same host, locale, realm and league; only the search changed.
    expect(window.location.origin).to.equal(SITE);
    expect(window.location.pathname).to.match(/^\/th\/trade\/search\/poe2\/Fate%20of%20the%20Vaal\/H4sI[A-Za-z0-9_-]+$/);
    const query = await currentQuery();
    expect(query.name).to.equal('Dawnbreaker');
    expect(query.type).to.equal('Colossal Tower Shield');
    expect(query.status).to.deep.equal({option: 'securable'});
    expect(query.filters.trade_filters.filters.price).to.deep.equal({max: 5});
    expect(query.stats[0].filters).to.deep.equal([
      {id: 'explicit.stat_1062208444', value: {min: 240}},
      {id: 'explicit.stat_587431675', value: {min: 12}},
    ]);
  });

  it('never posts a search or fetches one, whichever way the fallback is entered', async () => {
    window.location.href = `${SITE}/trade/search/poe2/Standard/${DAWNBREAKER_SLUG}`;

    await (service as any).applyViaNavigation([control('explicit.stat_587431675', '12')], []);
    const lookup = await (service as any).fetchQuery('Kzn5MmlT5');

    expect(fetchStub).to.not.have.been.called;
    expect(lookup).to.deep.equal({failure: 'unavailable'});
  });

  it('cancels when the address holds no search it can read', async () => {
    const paths = ['/trade/search/poe2/Standard', '/trade/search/poe2/Standard/Kzn5MmlT5', '/trade/history'];

    for (const path of paths) {
      window.location.href = `${SITE}${path}`;
      alertSpy.resetHistory();

      const applied = await (service as any).handleApply([control('explicit.stat_587431675', '12')]);

      expect(applied, path).to.equal(false);
      expect(alertSpy, path).to.have.been.calledOnce;
      expect(window.location.pathname, path).to.equal(path);
    }
    expect(fetchStub).to.not.have.been.called;
  });

  it('does not end a live search behind the user\'s back', async () => {
    const path = `/trade/search/poe2/Standard/${DAWNBREAKER_SLUG}/live`;
    window.location.href = `${SITE}${path}`;

    const applied = await (service as any).handleApply([control('explicit.stat_587431675', '12')]);

    expect(applied).to.equal(false);
    expect(alertSpy).to.have.been.calledOnceWith(LIVE_MESSAGE);
    expect(window.location.pathname).to.equal(path);
  });

  it('does not reload onto a second search right after the first', async () => {
    window.location.href = `${SITE}/trade/search/poe2/Standard/${DAWNBREAKER_SLUG}`;

    expect(await (service as any).handleApply([control('explicit.stat_587431675', '12')])).to.equal(true);
    const afterFirst = window.location.pathname;
    expect(await (service as any).handleApply([control('explicit.stat_587431675', '15')])).to.equal(false);

    expect(window.location.pathname).to.equal(afterFirst);
    expect(alertSpy).to.have.been.calledOnceWith(BUSY_MESSAGE);
  });

  // A reload makes the site load and run a search of its own. Right after the one the page has
  // just shown, that is as many requests as two Applies in a row.
  it('keeps its distance from a search the site itself has just run', async () => {
    const path = `/trade/search/poe2/Standard/${DAWNBREAKER_SLUG}`;
    window.location.href = `${SITE}${path}`;
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).readStoreQuery = async () => null;
    const resultSet = window.document.createElement('div');
    resultSet.className = 'resultset';
    window.document.body.appendChild(resultSet);
    const clock = sinon.useFakeTimers({now: Date.now(), toFake: ['Date']});
    const apply = () => (service as any).handleApply([control('explicit.stat_587431675', '12')]);

    try {
      await service.prepare(); // the results of the search the page loaded with are showing

      expect(await apply()).to.equal(false);
      expect(alertSpy).to.have.been.calledOnceWith(BUSY_MESSAGE);
      expect(window.location.pathname).to.equal(path);

      // More rows of the same search arrive in the same container: not another search.
      clock.tick(4000);
      (service as any).stateDirty = true;
      await service.prepare();
      clock.tick(1001);

      expect(await apply()).to.equal(true);
      expect(window.location.pathname).to.not.equal(path);
    } finally {
      clock.restore();
      resultSet.remove();
    }
  });

  it('does not count the results of a search on the legacy site', () => {
    window.location.href = `https://www.pathofexile.com/trade2/search/poe2/Standard/${DAWNBREAKER_SLUG}`;
    const resultSet = window.document.createElement('div');
    resultSet.className = 'resultset';
    window.document.body.appendChild(resultSet);

    try {
      expect(service.prepare()).to.equal(undefined); // and stays synchronous there
      expect((service as any).lastSiteSearchAt).to.equal(0);
    } finally {
      resultSet.remove();
    }
  });

  it('switches a ticked filter back on and takes it out of the Not group', async () => {
    const query = {
      status: {option: 'any'},
      stats: [
        {type: 'and', filters: [{id: 'explicit.stat_1', value: {min: 5}, disabled: true}]},
        {type: 'not', filters: [{id: 'explicit.stat_2', value: {}}, {id: 'explicit.stat_3', value: {}}]},
      ],
    };
    window.location.href = `${SITE}/trade/search/poe2/Standard/${(await encodeQuerySlug(query)) as string}`;

    await (service as any).handleApply([control('explicit.stat_1', '7'), control('explicit.stat_2', '')]);

    const next = await currentQuery();
    expect(next.stats[0].filters).to.deep.equal([
      {id: 'explicit.stat_1', value: {min: 7}, disabled: false},
      {id: 'explicit.stat_2', value: {}},
    ]);
    expect(next.stats[1].filters).to.deep.equal([{id: 'explicit.stat_3', value: {}}]);
  });

  it('pre-ticks from the trade app\'s own state, whatever language the form is in', async () => {
    window.location.href = `${SITE}/th/trade/search/poe2/Standard/${DAWNBREAKER_SLUG}`;
    // A translated form: the form reader recognises none of its labels.
    service.searchPanel = {getActiveStatFilters: () => [], getNotStatFilters: () => []} as any;
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).readStoreQuery = async () =>
      (service as any).toApiQuery({
        status: 'any',
        stats: [
          {
            type: 'and',
            filters: [
              {id: 'explicit.stat_587431675', value: {min: 12, max: 30}, disabled: false},
              {id: 'explicit.stat_111', value: {min: 1}, disabled: true}, // switched off in the form
              {id: 'fractured.stat_222', value: {}, disabled: false},
            ],
          },
          {type: 'not', filters: [{id: 'explicit.stat_333', value: {}, disabled: false}]},
          {type: 'count', filters: [{id: 'explicit.stat_444', value: {}, disabled: false}], value: {min: 1}},
          {type: 'and', disabled: true, filters: [{id: 'explicit.stat_555', value: {}, disabled: false}]},
        ],
      });

    await service.prepare();

    expect(service.activeFilters).to.deep.equal({
      'explicit.stat_587431675': {min: 12, max: 30},
      'explicit.stat_222': {}, // a fractured filter stands for the explicit-namespaced control
    });
    expect(Array.from((service as any).notStatIds)).to.deep.equal(['explicit.stat_333']);

    const container = window.document.createElement('div');
    container.innerHTML = `<div class="row">${critMod('+12%')}</div>`;
    window.document.body.prepend(container);
    service.enhance(container.firstElementChild as HTMLElement);

    const wrapper = container.querySelector('.bt-apply-stat-filter') as HTMLElement;
    const inputs = wrapper.querySelectorAll<HTMLInputElement>('input');
    expect(wrapper.classList.contains('bt-is-enabled')).to.equal(true);
    expect(Array.from(inputs).map((input) => input.value)).to.include.members(['12', '30']);
    container.remove();
  });

  it('keeps to the form reader when the bridge has no answer', async () => {
    window.location.href = `${SITE}/trade/search/poe2/Standard/${DAWNBREAKER_SLUG}`;
    service.searchPanel = {
      getActiveStatFilters: () => [{namespace: 'explicit', text: '#% increased Armour (Local)', min: '240', max: ''}],
      getNotStatFilters: () => [],
    } as any;

    await service.prepare(); // no bridge in the test page: the read times out

    expect((service as any).formFilters).to.have.length(1);
    expect(service.activeFilters).to.deep.equal({});
    expect(fetchStub).to.not.have.been.called;
  });
});

// A mod whose value span carries trade2's real stat id in data-field.
const critMod = (value: string) =>
  `<div class="item-mod item-mod--explicit"><span class="lc l">S1 [5—15]</span><span class="s lc" data-field="stat.explicit.stat_587431675">${value} increased Critical Hit Chance</span></div>`;

describe('Unit | Services | ItemResults | Enhancers | ApplyStatFilter', () => {
  setupTest();

  let service: ApplyStatFilter;
  let container: HTMLDivElement;

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/apply-stat-filter');
    container = window.document.createElement('div');
    container.style.display = 'none';
    window.document.body.prepend(container);
  });

  afterEach(() => container.remove());

  it('injects min/max inputs only on mods that carry a stat id, leaving min empty by default', () => {
    service.activeFilters = {};

    container.insertAdjacentHTML(
      'afterbegin',
      [
        '<div class="item-popup__content">',
        critMod('14%'),
        // explicit but no data-field => not a stat-filterable mod => no inputs
        '  <div class="item-mod item-mod--explicit"><span class="s lc">Allocates a Notable Passive</span></div>',
        '</div>',
      ].join('')
    );
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const controls = itemElement.querySelectorAll('.bt-apply-stat-filter');
    expect(controls.length).to.equal(1);
    const min = controls[0].querySelector('input[data-bound="min"]') as HTMLInputElement;
    const max = controls[0].querySelector('input[data-bound="max"]') as HTMLInputElement;
    expect(min.value).to.equal(''); // empty by default — the user opts into a bound
    expect(max.value).to.equal('');
    // opt-in toggle present and off by default (Apply only takes enabled mods)
    const wrapper = controls[0] as HTMLElement;
    const enabled = wrapper.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    expect(enabled).to.be.an('HTMLInputElement');
    expect(enabled.checked).to.equal(false);
    expect(wrapper.classList.contains('bt-is-enabled')).to.equal(false); // dimmed by default

    enabled.checked = true;
    enabled.dispatchEvent(new Event('change'));
    expect(wrapper.classList.contains('bt-is-enabled')).to.equal(true); // active once enabled

    expect(itemElement.querySelectorAll('.bt-apply-stat-filter-button').length).to.equal(1);
  });

  it('injects a top toggle that globally collapses + restores all filter columns', () => {
    service.activeFilters = {};

    container.insertAdjacentHTML('afterbegin', `<div class="item-popup__content">${critMod('14%')}</div>`);
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const toggle = itemElement.querySelector('.bt-filter-toggle') as HTMLButtonElement;
    expect(toggle).to.be.an('HTMLButtonElement');
    expect(document.body.classList.contains('bt-filters-collapsed-all')).to.equal(false);

    toggle.click(); // hide the controls across every result
    expect(document.body.classList.contains('bt-filters-collapsed-all')).to.equal(true);

    toggle.click(); // show them again
    expect(document.body.classList.contains('bt-filters-collapsed-all')).to.equal(false);
  });

  it('marks a controlled mod row with bt-has-stat-filter (taller row so controls do not overlap)', () => {
    service.activeFilters = {};

    container.insertAdjacentHTML('afterbegin', `<div class="item-popup__content">${critMod('14%')}</div>`);
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const mod = itemElement.querySelector('.item-mod--explicit') as HTMLElement;
    expect(mod.classList.contains('bt-has-stat-filter')).to.equal(true);
  });

  it('shows only the enable checkbox (no min/max) for presence mods with no numeric value', () => {
    service.activeFilters = {};

    container.insertAdjacentHTML(
      'afterbegin',
      '<div class="item-popup__content"><div class="item-mod item-mod--explicit"><span class="s lc" data-field="stat.explicit.stat_4000000000">Cannot be Ignited</span></div></div>'
    );
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const wrapper = itemElement.querySelector('.bt-apply-stat-filter') as HTMLElement;
    expect(wrapper).to.be.instanceOf(HTMLElement); // still filterable by presence
    expect(wrapper.querySelectorAll('input[data-bound]').length).to.equal(0); // no min/max
    expect(wrapper.querySelectorAll('.bt-apply-stat-filter-enabled').length).to.equal(1); // checkbox only
  });

  it('treats a fixed-value mod (numeric but no roll range) as presence-only', () => {
    service.activeFilters = {};

    // Has a number ("4") but the left label is "[1]" (no range) → not scalable.
    container.insertAdjacentHTML(
      'afterbegin',
      '<div class="item-popup__content"><div class="item-mod item-mod--explicit"><span class="lc l">[1]</span><span class="s lc" data-field="stat.explicit.stat_4100000000">Create a Fragment of Divinity in your Presence every 4 seconds</span></div></div>'
    );
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const wrapper = itemElement.querySelector('.bt-apply-stat-filter') as HTMLElement;
    expect(wrapper).to.be.instanceOf(HTMLElement);
    expect(wrapper.querySelectorAll('input[data-bound]').length).to.equal(0); // no min/max
    expect(wrapper.querySelectorAll('.bt-apply-stat-filter-enabled').length).to.equal(1);
  });

  it('treats a single-value tiered affix (e.g. +levels, "S3 [3]") as scalable with min/max', () => {
    service.activeFilters = {};

    // "+3 to Level of all Melee Skills" rolls one value per tier, so its label is a
    // single number ("S3 [3]") with no dash — but it is still filterable by min/max.
    container.insertAdjacentHTML(
      'afterbegin',
      '<div class="item-popup__content"><div class="item-mod item-mod--explicit"><span class="lc l">S3 [3]</span><span class="s lc" data-field="stat.explicit.stat_9187492">+3 to Level of all Melee Skills</span></div></div>'
    );
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const wrapper = itemElement.querySelector('.bt-apply-stat-filter') as HTMLElement;
    const min = wrapper.querySelector('input[data-bound="min"]') as HTMLInputElement;
    const max = wrapper.querySelector('input[data-bound="max"]') as HTMLInputElement;
    expect(min).to.be.an('HTMLInputElement'); // min/max present → scalable
    expect(max).to.be.an('HTMLInputElement');
    expect(min.value).to.equal(''); // empty by default (scalable just means it has min/max)
  });

  it('filters fractured / desecrated / crafted mods (permanent item-bound stats)', () => {
    service.activeFilters = {};

    // These render with their own mod classes and `stat.fractured.*` / `stat.desecrated.*`
    // / `stat.crafted.*` ids (all verified filterable on trade2). Each has a dash-range
    // label, so each is scalable (min/max).
    container.insertAdjacentHTML(
      'afterbegin',
      [
        '<div class="item-popup__content">',
        '<div class="item-mod item-mod--fractured"><span class="lc l">P9 [55—64]</span><span class="s lc" data-field="stat.fractured.stat_1050105434">+61 to maximum Mana</span></div>',
        '<div class="item-mod item-mod--desecrated"><span class="lc l">S3 [25—27]</span><span class="s lc" data-field="stat.desecrated.stat_4080418644">+25 to Strength</span></div>',
        '<div class="item-mod item-mod--crafted"><span class="lc l">S0 [10—15]</span><span class="s lc" data-field="stat.crafted.stat_1840985759">14% increased Area of Effect</span></div>',
        '</div>',
      ].join('')
    );
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const controls = itemElement.querySelectorAll('.bt-apply-stat-filter');
    expect(controls.length).to.equal(3); // all three classes are now filterable
    // each got min/max inputs (dash-range labels → scalable)
    expect(itemElement.querySelectorAll('.bt-apply-stat-filter input[data-bound="min"]').length).to.equal(3);
  });

  it('pre-fills from + pre-enables a stat already filtered in the current search (by id)', () => {
    // crit mod's data-field is stat.explicit.stat_587431675. activeFiltersFetched=true
    // mirrors the post-Apply state (filters restored from sessionStorage), where the
    // id-based backfill runs.
    service.activeFilters = {'explicit.stat_587431675': {min: 17, max: 40}};
    (service as any).activeFiltersFetched = true;

    container.insertAdjacentHTML('afterbegin', `<div class="item-popup__content">${critMod('19%')}</div>`);
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const wrapper = itemElement.querySelector('.bt-apply-stat-filter') as HTMLElement;
    const min = wrapper.querySelector('input[data-bound="min"]') as HTMLInputElement;
    const max = wrapper.querySelector('input[data-bound="max"]') as HTMLInputElement;
    const enabled = wrapper.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    // active filter min=17/max=40 back-filled onto the (empty-by-default) inputs
    expect(min.value).to.equal('17');
    expect(max.value).to.equal('40');
    // already filtered → pre-enabled (checked + not dimmed)
    expect(enabled.checked).to.equal(true);
    expect(wrapper.classList.contains('bt-is-enabled')).to.equal(true);
  });

  // The search form's active filter, as buildFormFilters() would produce it.
  const physDamageFormFilter = (namespace: string | null, value: {min?: number; max?: number} = {min: 80}) => ({
    namespace,
    needle: /[+\-]?\d+% increased Physical Damage/i,
    value,
  });

  const physDamageMod = (rolled: string) =>
    `<div class="item-popup__content"><div class="item-mod item-mod--explicit"><span class="lc l">P2 [80—160]</span><span class="s lc" data-field="stat.explicit.stat_1509134228">${rolled} increased Physical Damage</span></div></div>`;

  it('pre-checks + pre-fills a mod the search form already filters on — no Apply or interaction needed', () => {
    // A plain top-bar Search: no fresh Apply (activeFilters empty, not fetched), but
    // the form carries an explicit "#% increased Physical Damage" min 80 filter.
    service.activeFilters = {};
    (service as any).activeFiltersFetched = false;
    (service as any).formFilters = [physDamageFormFilter('explicit', {min: 80})];

    container.insertAdjacentHTML('afterbegin', physDamageMod('164%'));
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const wrapper = itemElement.querySelector('.bt-apply-stat-filter') as HTMLElement;
    const enabled = wrapper.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    const min = wrapper.querySelector('input[data-bound="min"]') as HTMLInputElement;
    expect(enabled.checked).to.equal(true);
    expect(wrapper.classList.contains('bt-is-enabled')).to.equal(true);
    expect(min.value).to.equal('80'); // the search's min is back-filled onto the empty input
  });

  it('pre-checks a mod whose search-form template carries a scope tag like "(Shields)"', () => {
    // The form lists a shield's block chance as "+#% Chance to Block (Shields)"; the item line is
    // just "+24% Chance to Block". Left unticked, Apply would treat the filter as removed and
    // silently drop it from the search.
    service.activeFilters = {};
    (service as any).activeFiltersFetched = false;
    service.searchPanel = {
      getActiveStatFilters: () => [
        {namespace: 'explicit', text: '+#% Chance to Block (Shields)', min: '24', max: ''},
      ],
      getNotStatFilters: () => [],
    } as any;
    (service as any).formFilters = (service as any).buildFormFilters();

    container.insertAdjacentHTML(
      'afterbegin',
      '<div class="item-popup__content"><div class="item-mod item-mod--explicit"><span class="lc l">S1 [20—25]</span><span class="s lc" data-field="stat.explicit.stat_4253454700">+24% Chance to Block</span></div></div>'
    );
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const wrapper = itemElement.querySelector('.bt-apply-stat-filter') as HTMLElement;
    const enabled = wrapper.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    const min = wrapper.querySelector('input[data-bound="min"]') as HTMLInputElement;
    expect(enabled.checked).to.equal(true);
    expect(min.value).to.equal('24');
  });

  it('does NOT pre-check a longer sibling line of a scope-tagged filter', () => {
    // Same "(Shields)" block-chance filter, but the item line is a different stat that merely
    // starts with the same words. Ticking it would make the next Apply add it to the search.
    service.activeFilters = {};
    (service as any).activeFiltersFetched = false;
    service.searchPanel = {
      getActiveStatFilters: () => [
        {namespace: 'explicit', text: '+#% Chance to Block (Shields)', min: '24', max: ''},
      ],
      getNotStatFilters: () => [],
    } as any;
    (service as any).formFilters = (service as any).buildFormFilters();

    container.insertAdjacentHTML(
      'afterbegin',
      '<div class="item-popup__content"><div class="item-mod item-mod--explicit"><span class="lc l">S2 [10—15]</span><span class="s lc" data-field="stat.explicit.stat_561307714">+12% Chance to Block Spell Damage</span></div></div>'
    );
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const enabled = itemElement.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    expect(enabled.checked).to.equal(false);
  });

  it('matches a variant-source mod via the broad explicit form filter (crafted/fractured → explicit)', () => {
    service.activeFilters = {};
    (service as any).activeFiltersFetched = false;
    (service as any).formFilters = [physDamageFormFilter('explicit', {min: 80})];

    // A crafted "increased Physical Damage" mod — its id normalizes to explicit, so the
    // explicit form filter (which is broad on trade2) should still pre-check it.
    container.insertAdjacentHTML(
      'afterbegin',
      '<div class="item-popup__content"><div class="item-mod item-mod--crafted"><span class="lc l">S0 [10—20]</span><span class="s lc" data-field="stat.crafted.stat_1509134228">15% increased Physical Damage</span></div></div>'
    );
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const enabled = itemElement.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    expect(enabled.checked).to.equal(true);
  });

  it('does NOT pre-check when the form filter namespace differs from the mod (pseudo filter vs explicit mod)', () => {
    service.activeFilters = {};
    (service as any).activeFiltersFetched = false;
    (service as any).formFilters = [physDamageFormFilter('pseudo', {min: 80})];

    container.insertAdjacentHTML('afterbegin', physDamageMod('164%'));
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const enabled = itemElement.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    expect(enabled.checked).to.equal(false); // an explicit mod is not the pseudo total
  });

  it('leaves mods the form does not filter on unchecked', () => {
    service.activeFilters = {};
    (service as any).activeFiltersFetched = false;
    (service as any).formFilters = [physDamageFormFilter('explicit', {min: 80})];

    container.insertAdjacentHTML('afterbegin', `<div class="item-popup__content">${critMod('14%')}</div>`);
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const enabled = itemElement.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    expect(enabled.checked).to.equal(false);
  });

  it('steps the value with the custom up/down spinners and clamps at zero', () => {
    service.activeFilters = {};

    container.insertAdjacentHTML('afterbegin', `<div class="item-popup__content">${critMod('1%')}</div>`);
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const field = itemElement.querySelector('.bt-apply-stat-filter-field') as HTMLElement;
    const min = field.querySelector('input[data-bound="min"]') as HTMLInputElement;
    const up = field.querySelector('.bt-apply-stat-filter-spinner-up') as HTMLButtonElement;
    const down = field.querySelector('.bt-apply-stat-filter-spinner-down') as HTMLButtonElement;

    expect(min.value).to.equal(''); // min starts empty — the user opts into a bound
    up.click();
    expect(min.value).to.equal('1'); // empty reads as 0, then +1
    down.click();
    down.click();
    down.click();
    expect(min.value).to.equal('0'); // clamped, never negative
  });

  it('applies on Enter in a min/max box, ticking the mod you typed in first', () => {
    service.activeFilters = {};
    // Keep the trade API out of it: Enter must reach Apply's click path, observed through a stubbed
    // handleApply (the real one posts to the page-bridge / search endpoint).
    let applied = 0;
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).handleApply = async () => {
      applied += 1;
      return false;
    };

    container.insertAdjacentHTML('afterbegin', `<div class="item-popup__content">${critMod('14%')}</div>`);
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const wrapper = itemElement.querySelector('.bt-apply-stat-filter') as HTMLElement;
    const min = wrapper.querySelector('input[data-bound="min"]') as HTMLInputElement;
    const enabled = wrapper.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;
    expect(enabled.checked).to.equal(false);

    // Any other key is left alone.
    min.value = '10';
    min.dispatchEvent(new KeyboardEvent('keydown', {key: 'a'}));
    expect(applied).to.equal(0);
    expect(enabled.checked).to.equal(false);

    // Enter with a typed value: this mod is ticked (wrapper lights up too) and Apply runs.
    min.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
    expect(enabled.checked).to.equal(true);
    expect(wrapper.classList.contains('bt-is-enabled')).to.equal(true);
    expect(applied).to.equal(1);
  });

  it('does not tick an empty box on Enter — it just applies what is already enabled', () => {
    service.activeFilters = {};
    let applied = 0;
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).handleApply = async () => {
      applied += 1;
      return false;
    };

    container.insertAdjacentHTML('afterbegin', `<div class="item-popup__content">${critMod('14%')}</div>`);
    const itemElement = container.querySelector('.item-popup__content') as HTMLElement;

    service.enhance(itemElement);

    const wrapper = itemElement.querySelector('.bt-apply-stat-filter') as HTMLElement;
    const max = wrapper.querySelector('input[data-bound="max"]') as HTMLInputElement;
    const enabled = wrapper.querySelector('.bt-apply-stat-filter-enabled') as HTMLInputElement;

    max.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));

    expect(enabled.checked).to.equal(false); // nothing typed → nothing to opt into
    expect(applied).to.equal(1); // …but Enter still applies (handleApply reports "none enabled")
  });
});
