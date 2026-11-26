// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {default as window, reset} from 'ember-window-mock';
import {beforeEach, afterEach, describe, it} from 'mocha';

// Types
import CorruptedFilter from 'better-trading/services/item-results/enhancers/corrupted-filter';

// The trade app's query as the page-bridge hands it over, with the Corrupted misc-filter set to
// `option` (parsed from JSON: the site's snake_case keys trip the camelcase lint in a literal).
const queryWithCorrupted = (option: string) =>
  JSON.parse(`{"filters":{"misc_filters":{"filters":{"corrupted":{"option":"${option}"}}}}}`);

describe('Unit | Services | ItemResults | Enhancers | CorruptedFilter', () => {
  setupTest();

  let service: CorruptedFilter;
  let storeQueries: object[];

  const corruptedState = () => (service as any).currentStates.corrupted;

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/corrupted-filter');
    window.location.pathname = '/trade/search/Covens/Kzn5MmlT5';
    // Stand in for the page-bridge: each read of the store hands back the next query.
    storeQueries = [];
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).readQuery = async () => storeQueries.shift();
  });

  afterEach(() => reset());

  it('reads the search state once per slug', async () => {
    storeQueries = [queryWithCorrupted('true'), {}];

    await service.prepare();
    await service.prepare();

    expect(corruptedState()).to.equal('true');
    expect(storeQueries).to.have.length(1); // the second prepare() did not read the store again
  });

  it('re-reads the store after an in-place change even though the slug is the same', async () => {
    // The click sets "No" and the search comes back empty, so prepare() never runs for it; the user
    // then clears the filter in the site's own form, which lands back on the cached slug.
    storeQueries = [queryWithCorrupted('true'), {}];
    await service.prepare();
    // eslint-disable-next-line @typescript-eslint/require-await
    (service as any).applyViaBridge = async () => true;
    const group = window.document.createElement('div');

    await (service as any).handleSelect(group, {filterKey: 'corrupted'}, 'false', () => undefined);
    expect(corruptedState()).to.equal('false'); // optimistic, until the store is read again

    await service.prepare();

    expect(corruptedState()).to.equal('any');
    expect(storeQueries).to.have.length(0);
  });
});
