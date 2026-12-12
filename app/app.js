import Application from '@ember/application';
import Resolver from './resolver';
import loadInitializers from 'ember-load-initializers';
import config from './config/environment';
import {detectTradeSite} from './utilities/trade-site';
import {tradePresence} from './utilities/trade-presence';
import {isContextOrphaned} from './utilities/extension-context';

// When the extension is reloaded or auto-updated while a trade page is still
// open, this page's now-orphaned content script keeps reacting to DOM mutations
// and its background calls (chrome.*) throw "Extension context invalidated" on
// every mutation. The error is benign — the page just needs a refresh to pick up
// the new content script — but it otherwise spams the console/extension errors.
// Suppress only that specific, known-safe error; everything else surfaces normally.
const isExtensionContextInvalidated = (reason) =>
  Boolean(reason) && /Extension context invalidated/i.test(reason.message || String(reason));

// Once the context is gone some orphaned calls fail with a plain TypeError that doesn't mention
// the invalidation — e.g. chrome.storage becomes undefined, so storage reads throw "Cannot read
// properties of undefined (reading 'local')". isContextOrphaned() detects the orphaned state
// directly so those variants are suppressed too; a healthy context always has a runtime id, so
// real errors surface.
const isOrphanError = (reason) => isExtensionContextInvalidated(reason) || isContextOrphaned();

window.addEventListener('unhandledrejection', (event) => {
  if (isOrphanError(event.reason)) event.preventDefault();
});
window.addEventListener('error', (event) => {
  if (isOrphanError(event.error || event.message)) event.preventDefault();
});

// Initialize the extension root container
const extensionContainer = document.createElement('div');
extensionContainer.id = 'better-trading-container';

const tradeSite = detectTradeSite(window.location.hostname);
tradePresence.start(document, tradeSite);

if (tradeSite === 'poe2') {
  // On the PoE2 website the trade app is one route of a single-page app (pathofexile2.com/trade):
  // it mounts some time after this script runs, and the visitor enters and leaves it without a
  // page load. So the side panel follows it — shown, with the page shrunk to make room, only
  // while the trade app is on the page, and put away again on every other page of the site.
  //
  // The stylesheet, too, is injected on every page of that site. `bt-host-poe2` stays on <body>
  // for good and tells its few rules that are not under a `bt-` class of their own (the result
  // rows: styles/mixins/_trade-results.scss) to wait for `bt-body`.
  document.body.classList.add('bt-host-poe2');

  const showPanel = (isShown) => {
    const {classList} = document.body;

    classList.toggle('bt-body', isShown);
    classList.toggle('bt-site-poe2', isShown);
    classList.toggle('bt-is-collapsed', isShown && Boolean(window.localStorage.getItem('bt-side-panel-collapsed')));
    // Set by the results' eye toggle; meaningless (and leftover) once the results are gone.
    if (!isShown) classList.remove('bt-filters-collapsed-all');

    extensionContainer.style.display = isShown ? '' : 'none';
  };

  const followTradeApp = (isPresent) => {
    // This script lives as long as the site's single page does — long enough to outlive the
    // extension (reloaded, updated or disabled while the tab stayed open). It can no longer run
    // the panel then: keep everything put away rather than squeeze the trade page next to an
    // empty column, and stop watching. A reload of the page brings the new script.
    const isOrphaned = isPresent && isContextOrphaned();

    showPanel(isPresent && !isOrphaned);
    if (isOrphaned) tradePresence.stop();
  };

  followTradeApp(tradePresence.isPresent);
  tradePresence.onChange(followTradeApp);
} else if (document.querySelector('#trade')) {
  // Check if the trading app is present (ie. not in maintenance)
  document.body.classList.add('bt-body');

  const isCollapsed = Boolean(window.localStorage.getItem('bt-side-panel-collapsed'));
  if (isCollapsed) document.body.classList.add('bt-is-collapsed');
} else {
  extensionContainer.style.display = 'none';
}

document.body.appendChild(extensionContainer);

const {modulePrefix, podModulePrefix} = config;
const App = Application.extend({
  rootElement: extensionContainer,
  modulePrefix,
  podModulePrefix,
  Resolver,
});

loadInitializers(App, modulePrefix);

export default App;
