/* eslint-env node */

// Logic test for extension/page-bridge.js, run with `node scripts/test-page-bridge.js` (or
// `npm run test:bridge`).
//
// The bridge runs in the trade page's main world and reaches into the trade app through Vue's
// internals, which the Ember test suite (an isolated test page) cannot stage. So this loads the
// real file into a sandbox with a hand-built `window` / `document` and drives it the way the
// content script does — through window messages — against mocks shaped like the structures the
// production builds expose: `#trade.__vue__` (Vue 2), `#trade.__vue_app__` + `_vnode` (Vue 3,
// legacy site), and `#app.__vue_app__` + `$router.currentRoute.value.matched[].instances` /
// `#app._vnode` (PoE2 website).
//
// It checks the bridge's own logic. It is NOT a test against the live site: whether those shapes
// match the running page is exactly what a live check has to confirm.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const BRIDGE_SOURCE = fs.readFileSync(path.join(__dirname, '..', 'extension', 'page-bridge.js'), 'utf8');

let uid = 0;

// What the bridge writes is built inside the sandbox, so its objects and arrays belong to another
// realm than this file's — equal in content, never in prototype. Compare contents.
const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

// ---------------------------------------------------------------- vnode / component mocks

const el = (tag, children) => ({type: tag, component: null, suspense: null, children: children || null});
const fragment = (children) => ({type: Symbol.for('v-fgt'), component: null, suspense: null, children});
const text = (value) => ({type: Symbol.for('v-txt'), component: null, suspense: null, children: value});

// A stateful component vnode. `proxyProps` are what its public instance proxy answers with; `$` is
// the internal instance and `$refs` its template refs, as on Vue 3's public instance proxy.
const comp = (name, subTree, proxyProps, {functional = false} = {}) => {
  const instance = {uid: uid++, type: {__name: name}, subTree, isMounted: true, isUnmounted: false, refs: {}, proxy: null};
  const target = Object.assign({}, proxyProps || {});

  if (!functional) {
    instance.proxy = new Proxy(target, {
      get(proxyTarget, key) {
        if (key === '$') return instance;
        if (key === '$refs') return instance.refs;
        return proxyTarget[key];
      },
    });
  }

  // A component vnode carries slots (an object) as children, never an array.
  return {type: {__name: name}, component: instance, suspense: null, children: {default: () => []}};
};

// `log`, when given, is the same log the trade root's save() writes to — so the order of the two
// can be told.
const makeButton = (log) => ({
  disabled: false,
  clicks: 0,
  click() {
    if (this.disabled) return;

    this.clicks++;
    if (log) log.push(['click']);
  },
});

const makeStore = () => ({
  state: {
    persistent: {tab: 'search', status: 'any', stats: [{type: 'and', filters: []}], filters: {}},
    transient: {search: {active: {id: 'abc', live: false}}},
  },
});

const makeTradeRoot = (store, log, {settled = true} = {}) =>
  comp('TradeRoot', fragment([el('div', [text('top')])]), {
    loaded: {settled},
    $store: store,
    save(dirty) {
      // Records what the address would be built from: the store as it is when save() is called.
      log.push(['save', dirty, JSON.stringify(store.state.persistent.stats)]);
      return Promise.resolve();
    },
    stateUrl() {
      return Promise.resolve('H4sI');
    },
  });

// ---------------------------------------------------------------- page mocks

const makeDocument = (elements) => ({
  querySelector(selector) {
    return Object.prototype.hasOwnProperty.call(elements, selector) ? elements[selector] : null;
  },
});

// Loads the real bridge into a sandbox and returns a function that sends it one message and
// hands back its reply.
const loadBridge = (pageDocument) => {
  const listeners = [];
  const replies = [];
  const pageWindow = {
    addEventListener(type, listener) {
      if (type === 'message') listeners.push(listener);
    },
    postMessage(data) {
      replies.push(data);
    },
  };

  vm.runInNewContext(BRIDGE_SOURCE, {window: pageWindow, document: pageDocument, JSON, Error, Array, Promise});
  assert.strictEqual(listeners.length, 1, 'the bridge registers one message listener');

  return (message) => {
    replies.length = 0;
    listeners[0]({source: pageWindow, data: Object.assign({requestId: 'r1'}, message)});
    assert.strictEqual(replies.length, 1, `one reply to ${message.__btBridge}`);
    assert.strictEqual(replies[0].requestId, 'r1');

    return replies[0];
  };
};

const LEGACY_BUTTON = '#trade .search-btn';
const POE2_BUTTON = '#app main.trade__main .search-btn';
const POE2_TRADE_ROUTE = '#app main.trade__main';

// The legacy trade page: a Vue 3 app on #trade whose root component is the trade root. (Such a
// page has an unrelated #app wrapper too.)
const buildLegacySite = () => {
  const log = [];
  const store = makeStore();
  const tradeRoot = makeTradeRoot(store, log);
  const button = makeButton(log);
  const trade = {_vnode: tradeRoot, __vue_app__: {config: {globalProperties: {$store: store}}}};

  return {store, log, button, document: makeDocument({'#trade': trade, '#app': {}, [LEGACY_BUTTON]: button})};
};

// The PoE2 website: App > main > ErrorBoundary > RouterView > content route > RouterView >
// AppWrapper > trade root, as read from its production bundles.
//   onTradeRoute — the trade route is the current one
//   loaded       — the trade data has loaded, so the trade root exists (else: the loader)
//   routerPath   — how vue-router leads to the trade root: 'ref' (the wrapper's template ref),
//                  'child' (a tab component's injected `root`), or null (no router: tree walk only)
//   visitedTrade — the trade route rendered at least once, so the store is installed
const buildPoe2Site = ({onTradeRoute = true, loaded = true, routerPath = 'ref', visitedTrade = true, settled = true} = {}) => {
  const log = [];
  const store = makeStore();
  const tradeRoot = makeTradeRoot(store, log, {settled});
  const teleport = {type: {__isTeleport: true}, component: null, suspense: null, children: [comp('Toaster', el('div', []))]};
  // The wrapper also carries things that sit where the trade root is looked for and are not it:
  // a `root` of its own and another template ref.
  const appWrapper = comp('AppWrapper', fragment([loaded ? tradeRoot : el('div', [el('div'), el('div')]), teleport]), {root: {}});
  appWrapper.component.refs.toaster = {};
  appWrapper.component.refs.app = loaded && routerPath === 'ref' ? tradeRoot.component.proxy : null;

  const searchView = comp('SearchView', el('div', []), {root: loaded ? tradeRoot.component.proxy : undefined});
  const contentRoute = comp('ContentRoute', comp('RouterView', appWrapper, {}), {});
  const page = onTradeRoute ? contentRoute : comp('HomePage', el('div', [text('home')]), {});
  const notice = comp('Transition', {type: Symbol.for('v-cmt'), children: ''}, null, {functional: true});
  const errorBoundary = comp('ErrorBoundary', fragment([comp('RouterView', page, {}), comp('SupportWarning', notice, {})]), {});
  const accountBar = comp('AccountBar', el('div', [el('a', [text('login')]), null, undefined]), {});
  const navBar = comp('NavBar', el('nav', [el('div', [text('nav')]), [el('span'), el('span')]]), {});
  const footer = comp('Footer', el('footer', 'static text'), {});
  const app = comp('App', fragment([accountBar, navBar, el('main', [errorBoundary]), footer]), {});

  const globalProperties = {};
  if (visitedTrade) globalProperties.$store = store;
  if (routerPath) {
    const tradeRecords = [
      {name: undefined, instances: {}}, // the /:lang? parent has no component
      {name: undefined, instances: {default: contentRoute.component.proxy}},
      {name: 'trade', instances: {default: appWrapper.component.proxy}},
      {name: 'trade.search', instances: {default: routerPath === 'child' ? searchView.component.proxy : null}},
    ];
    const homeRecords = [{name: undefined, instances: {}}, {name: 'home', instances: {default: null}}];

    globalProperties.$router = {
      currentRoute: {value: {name: onTradeRoute ? 'trade.search' : 'home', matched: onTradeRoute ? tradeRecords : homeRecords}},
    };
  }

  const host = {_vnode: app, __vue_app__: {config: {globalProperties}}};
  const button = makeButton(log);
  const elements = {'#app': host};
  if (onTradeRoute) elements[POE2_TRADE_ROUTE] = {};
  if (onTradeRoute && loaded) elements[POE2_BUTTON] = button;

  return {store, log, button, host, tradeRoot, elements, document: makeDocument(elements)};
};

// Takes the trade root out of the rendered tree, leaving the router as the only way to it — so
// that a test of the router path cannot pass by way of the tree walk.
const withoutTree = (site) => {
  site.host._vnode = comp('App', el('div', []), {});

  return site;
};

const FILTER = {id: 'explicit.stat_1', value: {min: 10}};
const APPLY = {__btBridge: 'apply-stats', filters: [FILTER], removeIds: []};
const EXPECTED_STATS = [{type: 'and', filters: [{id: 'explicit.stat_1', value: {min: 10}, disabled: false}]}];

// One full Apply on a site whose trade app is up: the store is written, the address is brought in
// line (save) with the NEW stats and before the click, and the site's own Search runs once.
const assertApplies = (site, label) => {
  const send = loadBridge(site.document);

  assert.deepStrictEqual(plain(send({__btBridge: 'get-query'}).query), plain(site.store.state.persistent), `${label}: reads the query`);

  const reply = send(APPLY);
  assert.strictEqual(reply.ok, true, `${label}: apply succeeds`);
  assert.strictEqual(reply.reason, undefined);
  assert.deepStrictEqual(plain(site.store.state.persistent.stats), EXPECTED_STATS, `${label}: store written`);
  assert.deepStrictEqual(
    site.log,
    [['save', true, JSON.stringify(EXPECTED_STATS)], ['click']],
    `${label}: one save(true), after the write and before the click`
  );
  assert.strictEqual(site.button.clicks, 1, `${label}: Search clicked once`);
};

// Nothing may be touched when the trade app is not usable.
const assertRefuses = (site, label, expectedReason) => {
  const send = loadBridge(site.document);
  const before = JSON.stringify(site.store.state);

  ['apply-stats', 'toggle-not', 'set-corrupted'].forEach((type) => {
    const message = {__btBridge: type, filters: [FILTER], removeIds: [], statId: FILTER.id, active: true, key: 'corrupted', option: 'true'};
    const reply = send(message);

    assert.strictEqual(reply.ok, false, `${label}: ${type} is refused`);
    assert.strictEqual(reply.reason, expectedReason, `${label}: ${type} reason`);
  });

  assert.strictEqual(JSON.stringify(site.store.state), before, `${label}: store untouched`);
  assert.deepStrictEqual(site.log, [], `${label}: address untouched`);
  assert.strictEqual(site.button.clicks, 0, `${label}: nothing clicked`);

  return send;
};

const tests = {
  'legacy site, Vue 3: applies in place'() {
    assertApplies(buildLegacySite(), 'legacy');
  },

  'legacy site, Vue 2: store through __vue__, no address step'() {
    const store = makeStore();
    const button = makeButton();
    const send = loadBridge(makeDocument({'#trade': {__vue__: {$store: store}}, [LEGACY_BUTTON]: button}));

    assert.deepStrictEqual(plain(send({__btBridge: 'get-query'}).query), plain(store.state.persistent));
    assert.strictEqual(send(APPLY).ok, true);
    assert.deepStrictEqual(plain(store.state.persistent.stats), EXPECTED_STATS);
    assert.strictEqual(button.clicks, 1);
  },

  'PoE2 website: trade root through the route wrapper ref'() {
    assertApplies(withoutTree(buildPoe2Site({routerPath: 'ref'})), 'router ref');
  },

  'PoE2 website: trade root through a tab component'() {
    assertApplies(withoutTree(buildPoe2Site({routerPath: 'child'})), 'router child');
  },

  'PoE2 website: trade root through the rendered tree when the router does not lead to it'() {
    assertApplies(buildPoe2Site({routerPath: null}), 'tree walk');
  },

  'PoE2 website: the corruption filter and the Not group are written in place'() {
    const site = buildPoe2Site();
    const send = loadBridge(site.document);

    assert.strictEqual(send({__btBridge: 'set-corrupted', key: 'twice_corrupted', option: 'true'}).ok, true);
    assert.deepStrictEqual(plain(site.store.state.persistent.filters), {
      misc_filters: {filters: {twice_corrupted: {option: 'true'}}, disabled: false},
    });

    // Excluding a stat the search requires takes it out of the required ones.
    site.store.state.persistent.stats = [
      {
        type: 'and',
        filters: [
          {id: 'explicit.stat_9', value: {min: 1}, disabled: false},
          {id: 'explicit.stat_2', value: {}, disabled: false},
        ],
      },
    ];
    assert.strictEqual(send({__btBridge: 'toggle-not', statId: 'explicit.stat_9', active: true}).ok, true);
    assert.deepStrictEqual(plain(site.store.state.persistent.stats), [
      {type: 'and', filters: [{id: 'explicit.stat_2', value: {}, disabled: false}]},
      {type: 'not', filters: [{id: 'explicit.stat_9', value: {}, disabled: false}]},
    ]);
    assert.strictEqual(site.button.clicks, 2);

    // Apply: an unticked stat is dropped, and a ticked one leaves the Not group.
    const apply = {__btBridge: 'apply-stats', filters: [{id: 'explicit.stat_9', value: {min: 5}}], removeIds: ['explicit.stat_2']};
    assert.strictEqual(send(apply).ok, true);
    assert.deepStrictEqual(plain(site.store.state.persistent.stats), [
      {type: 'and', filters: [{id: 'explicit.stat_9', value: {min: 5}, disabled: false}]},
      {type: 'not', filters: []},
    ]);
  },

  'PoE2 website: an element that merely has the id "trade" is not the legacy app'() {
    const site = buildPoe2Site();
    site.elements['#trade'] = {};
    assertApplies(site, 'stray #trade');
  },

  'PoE2 website: refuses while the trade data is still loading'() {
    const send = assertRefuses(buildPoe2Site({loaded: false}), 'loader', undefined);
    assert.strictEqual(send({__btBridge: 'get-query'}).query, null);
  },

  'PoE2 website: refuses until the trade root has finished loading its state'() {
    const send = assertRefuses(buildPoe2Site({settled: false}), 'unsettled', undefined);
    assert.strictEqual(send({__btBridge: 'get-query'}).query, null);
  },

  'PoE2 website: the store left behind on another page of the site does not count'() {
    const send = assertRefuses(buildPoe2Site({onTradeRoute: false}), 'off route', undefined);
    assert.strictEqual(send({__btBridge: 'get-query'}).query, null);
  },

  'PoE2 website: nothing to reach before the trade route was ever opened, or before the app mounts'() {
    const neverVisited = loadBridge(buildPoe2Site({onTradeRoute: false, loaded: false, visitedTrade: false}).document);
    assert.strictEqual(neverVisited({__btBridge: 'get-query'}).query, null);
    assert.strictEqual(neverVisited(APPLY).ok, false);

    const notMounted = loadBridge(makeDocument({'#app': {}}));
    assert.strictEqual(notMounted({__btBridge: 'get-query'}).query, null);
    assert.strictEqual(notMounted(APPLY).ok, false);

    const noApp = loadBridge(makeDocument({}));
    assert.strictEqual(noApp({__btBridge: 'get-query'}).query, null);
    assert.strictEqual(noApp(APPLY).ok, false);
  },

  'refuses with "busy" while the Search button is disabled, on both sites, before any write'() {
    [buildLegacySite(), buildPoe2Site()].forEach((site, index) => {
      site.button.disabled = true;
      const send = assertRefuses(site, `busy ${index}`, 'busy');

      site.button.disabled = false;
      assert.strictEqual(send(APPLY).ok, true, 'works again once the button is back');
    });
  },

  'refuses before any write when the trade app is up but its Search button is not there'() {
    const site = buildPoe2Site();
    delete site.elements[POE2_BUTTON];

    assertRefuses(site, 'no button', undefined);
  },

  'refuses with "live" while a live search runs'() {
    const site = buildPoe2Site();
    site.button.disabled = true;
    site.store.state.transient.search.active.live = true;

    assertRefuses(site, 'live', 'live');
  },

  'PoE2 website: a trade root that was unmounted is not used again'() {
    const site = buildPoe2Site({routerPath: null});
    const send = loadBridge(site.document);
    assert.strictEqual(send(APPLY).ok, true);

    // The visitor leaves the trade route: the old root is unmounted and gone from the tree.
    site.tradeRoot.component.isUnmounted = true;
    site.host._vnode = comp('App', fragment([el('main', [comp('HomePage', el('div'), {})])]), {});
    delete site.elements[POE2_TRADE_ROUTE];
    delete site.elements[POE2_BUTTON];

    assert.strictEqual(send({__btBridge: 'get-query'}).query, null, 'the unmounted root is not reused');
    assert.strictEqual(send(APPLY).ok, false);
  },

  'PoE2 website: the tree walk stops at its budget'() {
    // No router on this app: only the tree walk can find the trade root, which sits after
    // `fillers` sibling elements in document order.
    const siteWithRootBehind = (fillers) => {
      const store = makeStore();
      const tradeRoot = makeTradeRoot(store, []);
      const crowd = [];
      for (let index = 0; index < fillers; index++) crowd.push(el('div'));
      const host = {
        _vnode: comp('App', fragment(crowd.concat([tradeRoot])), {}),
        __vue_app__: {config: {globalProperties: {$store: store}}},
      };
      const button = makeButton();

      return {store, button, document: makeDocument({'#app': host, [POE2_TRADE_ROUTE]: {}, [POE2_BUTTON]: button})};
    };

    const near = siteWithRootBehind(1000);
    const sendNear = loadBridge(near.document);
    assert.deepStrictEqual(
      plain(sendNear({__btBridge: 'get-query'}).query),
      plain(near.store.state.persistent),
      'within the budget: found'
    );

    const far = siteWithRootBehind(60000);
    const sendFar = loadBridge(far.document);
    assert.strictEqual(sendFar({__btBridge: 'get-query'}).query, null, 'beyond the budget: not reached');
    assert.strictEqual(sendFar(APPLY).ok, false);
    assert.strictEqual(far.button.clicks, 0);
  },

  'ignores messages that are not its own'() {
    const site = buildPoe2Site();
    const listeners = [];
    const replies = [];
    const pageWindow = {
      addEventListener: (_type, listener) => listeners.push(listener),
      postMessage: (data) => replies.push(data),
    };
    vm.runInNewContext(BRIDGE_SOURCE, {window: pageWindow, document: site.document, JSON, Error, Array, Promise});

    listeners[0]({source: {}, data: APPLY}); // another window
    listeners[0]({source: pageWindow, data: null});
    listeners[0]({source: pageWindow, data: {__btBridge: 'apply-done', ok: true}}); // a reply, not a request

    assert.deepStrictEqual(replies, []);
    assert.strictEqual(site.button.clicks, 0);
  },
};

let failures = 0;
Object.keys(tests).forEach((name) => {
  try {
    tests[name]();
    console.log(`ok - ${name}`);
  } catch (error) {
    failures++;
    console.log(`not ok - ${name}`);
    console.log(`  ${String(error && error.stack ? error.stack : error).split('\n').join('\n  ')}`);
  }
});

console.log(`\n${Object.keys(tests).length - failures}/${Object.keys(tests).length} passed`);
process.exit(failures ? 1 : 0);
