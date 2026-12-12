// Vendor
import Application from '@ember/application';

// Utilities
import {detectTradeSite} from 'better-trading/utilities/trade-site';
import {tradePresence} from 'better-trading/utilities/trade-presence';
import {isContextOrphaned} from 'better-trading/utilities/extension-context';

// On the PoE2 website the content script is injected on every page of the site, because the
// trade app there is one route of a single-page app (see scripts/scaffold-extension.js). The
// extension has no business running on the shop, the news or the login page — so hold the app's
// boot until the trade app is on the page for the first time. A visitor who never opens the trade
// route never boots it.
//
// The legacy site is left exactly as it was: its content script only loads on trade pages, and
// the app boots straight away.
export const initialize = (application: Application): void => {
  if (detectTradeSite(window.location.hostname) !== 'poe2') return;
  if (tradePresence.isPresent) return;

  application.deferReadiness();

  // eslint-disable-next-line @typescript-eslint/no-floating-promises
  tradePresence.whenPresent().then(() => {
    if (application.isDestroying || application.isDestroyed) return;
    // The wait can be long (a tab parked on another page of the site), long enough for the
    // extension to be reloaded or updated under it. What is left of this script then must not
    // boot: nothing it needs from the extension answers any more (see app.js).
    if (isContextOrphaned()) return;

    application.advanceReadiness();
  });
};

export default {
  name: 'await-trade-app',
  initialize,
};
