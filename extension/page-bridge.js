// Runs in the PAGE's main world (manifest content_scripts world: "MAIN") so it can reach the
// trade app's Vuex store, which the extension's isolated content script cannot see. It answers
// these messages from the content script via window.postMessage:
//   - 'get-query'     : hand back the current search query (read-only).
//   - 'apply-stats'   : merge stat filters into the live search and click the trade site's own
//                       Search button — an in-place search (one request, no full-page reload).
//   - 'set-corrupted' : set a corruption misc-filter (key = "corrupted" / "twice_corrupted"; Yes/No,
//                       or remove for Any) and click Search — same in-place mechanism as apply-stats.
//   - 'toggle-not'    : add/remove a stat in the search's `not` group (exclude a mod), removing it
//                       from the `and` group when adding, and click Search — same in-place mechanism.
// Driving the native search this way avoids POSTing our own search AND navigating to it, which
// made the trade site re-run the search on load = two search requests per Apply (the extra one
// could be rate-limited, blanking the results). If anything is missing it reports failure so the
// content script falls back to the API path. A failure carries a `reason` when the trade app is
// fine but cannot search right now ('busy': a search is running or the Search button is cooling
// down; 'live': a live search is on) — the content script then says so instead of falling back.
//
// The trade app has two homes, and this script runs on both:
//   - legacy (pathofexile.com/trade, /trade2): a standalone Vue app mounted on #trade, whose root
//     component IS the trade app's root.
//   - PoE2 website (pathofexile2.com/trade, since 2026-12): one route of the website's own Vue
//     app, mounted on #app. There is no #trade; the trade root sits several components down,
//     exists only while the trade route is on screen, and is rebuilt on every return to it.
(function () {
  // What the trade app can't do right now, as told to the content script.
  var REASON_BUSY = 'busy';
  var REASON_LIVE = 'live';

  // An error the content script should hear the reason of.
  function refusal(reason) {
    var error = new Error(reason);
    error.btReason = reason;
    return error;
  }

  // The legacy trade app's root element — only when a Vue app is really mounted on it (Vue 2 hung
  // the root instance on the element as `__vue__`, Vue 3 the app as `__vue_app__`). An element
  // that merely has the id is not it, and must not keep us from looking for the new site's app.
  function legacyRoot() {
    var element = document.querySelector('#trade');
    return element && (element.__vue__ || element.__vue_app__) ? element : null;
  }

  // The PoE2 website's Vue app. Always by its mount point: the site mounts other, unrelated Vue
  // apps on the page too (its toasts), so "any element with a Vue app" would not do.
  function siteApp() {
    var host = document.querySelector('#app');
    return (host && host.__vue_app__) || null;
  }

  // The trade root component — the one the search form itself calls into. Recognised by what it
  // can do rather than by where it sits.
  function isTradeRoot(proxy) {
    return !!proxy && typeof proxy.save === 'function' && typeof proxy.stateUrl === 'function';
  }

  // PoE2 website, the short way: vue-router keeps the mounted instance of every routed component
  // on its matched route record. The trade route's wrapper holds the trade root in a template
  // ref, and every tab rendered inside the trade root is handed it as `root`.
  function tradeRootFromRouter(app) {
    var router = app.config.globalProperties.$router;
    var route = router && router.currentRoute && router.currentRoute.value;
    var matched = (route && route.matched) || [];

    for (var i = matched.length - 1; i >= 0; i--) {
      var instances = matched[i].instances || {};
      for (var name in instances) {
        var instance = instances[name];
        if (!instance) continue;
        if (isTradeRoot(instance.root)) return instance.root;

        var refs = instance.$refs || {};
        for (var key in refs) {
          if (isTradeRoot(refs[key])) return refs[key];
        }
      }
    }
    return null;
  }

  // PoE2 website, the long way: walk the rendered tree down from the app's mount point (`_vnode`
  // — with `__vue_app__`, the only handles a production build of Vue 3 leaves on the DOM). A
  // component continues into what it rendered (`subTree`); elements, fragments and teleports
  // carry their children as an array. Depth-first in document order, so the trade root is found
  // before its own, large, results. Bounded, in case the tree is not what we think it is.
  function tradeRootFromTree(rootVNode) {
    var stack = [rootVNode];
    var budget = 20000;

    while (stack.length && budget-- > 0) {
      var vnode = stack.pop();
      if (!vnode || typeof vnode !== 'object') continue;

      if (Array.isArray(vnode)) {
        for (var a = vnode.length - 1; a >= 0; a--) stack.push(vnode[a]);
        continue;
      }

      var instance = vnode.component;
      if (instance) {
        if (isTradeRoot(instance.proxy)) return instance.proxy;
        if (instance.subTree) stack.push(instance.subTree);
        continue;
      }

      if (vnode.suspense) {
        if (vnode.suspense.activeBranch) stack.push(vnode.suspense.activeBranch);
        continue;
      }

      var children = vnode.children;
      if (Array.isArray(children)) {
        for (var c = children.length - 1; c >= 0; c--) stack.push(children[c]);
      }
    }
    return null;
  }

  // The trade app's root component, or null when the trade app isn't on the page.
  //
  // Looked up anew on every call, never kept: on the PoE2 website the root is unmounted when the
  // visitor leaves the trade route (and a new one is mounted on return), and a root we held on to
  // would keep the whole trade page it rendered — every result row — alive on the rest of the
  // site. The lookup is a handful of property reads; it runs once per message.
  function findTradeRoot() {
    var legacy = legacyRoot();
    if (legacy) {
      // Vue 3: the root component is the mounted root vnode's (`_vnode`, set by Vue's render).
      // Vue 2 had no such step to take (see syncUrl), so there is nothing to return for it.
      var legacyVNode = legacy._vnode;
      var legacyProxy = legacyVNode && legacyVNode.component && legacyVNode.component.proxy;
      return legacyProxy && typeof legacyProxy.save === 'function' ? legacyProxy : null;
    }

    var app = siteApp();
    // The trade route's wrapper installs the store on the site's app the first time it renders:
    // no store, no trade app yet. And off the trade route there is nothing to look for (and no
    // reason to walk a whole page of the site to find that out).
    if (!app || !app.config.globalProperties.$store) return null;
    if (!document.querySelector('#app main.trade__main')) return null;

    var found = null;
    try {
      found = tradeRootFromRouter(app);
    } catch (error) {
      found = null;
    }
    if (!found) {
      try {
        found = tradeRootFromTree(document.querySelector('#app')._vnode);
      } catch (error) {
        found = null;
      }
    }

    return found;
  }

  // The trade app's Vuex store. Its shape (`state.persistent`) is the same everywhere; only the
  // way in differs. Throws when the trade app isn't there — callers report failure so the content
  // script can fall back.
  function getStore() {
    var legacy = legacyRoot();
    if (legacy) {
      if (legacy.__vue__) return legacy.__vue__.$store; // Vue 2 (before 2026-11)
      return legacy.__vue_app__.config.globalProperties.$store;
    }

    // PoE2 website: the store is installed on the site's app when the trade route first renders,
    // and never removed — on any other page of the site it is still there, holding the last
    // search. So it only counts while the trade root is mounted and done loading (until then it
    // holds defaults).
    var root = findTradeRoot();
    if (!root) throw new Error('trade app not mounted');
    if (root.loaded && root.loaded.settled === false) throw new Error('trade app still loading');

    var store = siteApp().config.globalProperties.$store;
    if (!store || !store.state || !store.state.persistent) throw new Error('trade store not found');
    return store;
  }

  // The trade form's own Search button. The form has one at its foot, and another at its head
  // when the "controls on top and bottom" setting is on; either runs the same search.
  function findSearchButton() {
    return document.querySelector('#trade .search-btn') || document.querySelector('#app main.trade__main .search-btn');
  }

  // Make sure a search can be started, BEFORE anything is written to the store. The Search button
  // is disabled while a search is in flight, for a moment after each one, and for as long as a
  // live search runs — and clicking a disabled button does nothing. Writing first would leave the
  // form (and the address) showing filters the results on screen were never searched with; under a
  // live search it would also mark that search as edited, which hides the button that stops it.
  function assertSearchable(store) {
    var searchButton = findSearchButton();
    if (!searchButton) throw new Error('search button not found');
    if (!searchButton.disabled) return;

    var transient = store.state.transient;
    var active = transient && transient.search && transient.search.active;
    throw refusal(active && active.live ? REASON_LIVE : REASON_BUSY);
  }

  // The address bar is a pure function of the store — the query itself, gzipped and base64url'd
  // into the URL — and running a search never touches it. The site's own form keeps it current by
  // calling the trade root's save() after every edit, which marks the search dirty, persists the
  // state and pushes the new URL (history.pushState on the legacy site, the site's router on the
  // PoE2 website). Writing to the store directly skips that, leaving the URL (so a reload, a
  // bookmark, a shared link) on the previous search — so call it here too. Best-effort: the
  // search runs correctly without it, and Vue 2 had no such step (its URL came from the search
  // response's id).
  function syncUrl() {
    try {
      var root = findTradeRoot();
      if (!root) return;
      var saved = root.save(true);
      if (saved && typeof saved.catch === 'function') saved.catch(function () {});
    } catch (error) {
      // URL sync is secondary to running the search — never let it block one.
    }
  }

  // Re-run the search in place with the store as it now stands: the trade site's own Search
  // button (one request, no reload), with the URL brought in line first — in that order: save()
  // after the click would flag the search that just started as edited.
  function runSearch() {
    var searchButton = findSearchButton();
    if (!searchButton) throw new Error('search button not found');
    syncUrl();
    searchButton.click();
  }

  function readQuery() {
    try {
      return JSON.parse(JSON.stringify(getStore().state.persistent));
    } catch (error) {
      return null;
    }
  }

  function applyStats(filters, removeIds) {
    var store = getStore();
    assertSearchable(store);
    var persistent = store.state.persistent;

    // Merge into a clone of the existing stats (keeping the user's own filters, plus type /
    // term / name / other filters untouched), then assign the array back — replacing it is what
    // the Vue store reliably reacts to.
    var stats = JSON.parse(JSON.stringify(persistent.stats || []));
    var andGroup = null;
    for (var i = 0; i < stats.length; i++) {
      if (stats[i].type === 'and') {
        andGroup = stats[i];
        break;
      }
    }
    if (!andGroup) {
      andGroup = {type: 'and', filters: []};
      stats.unshift(andGroup);
    }

    // Drop the stats whose control was unticked, so unchecking a mod removes its filter.
    var remove = removeIds || [];
    if (remove.length) {
      andGroup.filters = andGroup.filters.filter(function (f) {
        return remove.indexOf(f.id) === -1;
      });
    }

    (filters || []).forEach(function (filter) {
      var existing = null;
      for (var j = 0; j < andGroup.filters.length; j++) {
        if (andGroup.filters[j].id === filter.id) {
          existing = andGroup.filters[j];
          break;
        }
      }
      if (existing) {
        existing.value = filter.value;
        existing.disabled = false;
      } else {
        andGroup.filters.push({id: filter.id, value: filter.value, disabled: false});
      }
    });

    // A stat can't be both required (and) and excluded (not). If Apply enables a stat that a Not
    // button had excluded, drop it from every `not` group so the search isn't self-contradictory.
    var enabledIds = (filters || []).map(function (filter) {
      return filter.id;
    });
    if (enabledIds.length) {
      stats.forEach(function (group) {
        if (group.type === 'not') {
          group.filters = group.filters.filter(function (f) {
            return enabledIds.indexOf(f.id) === -1;
          });
        }
      });
    }

    persistent.stats = stats;

    runSearch();
  }

  // Add (active) or remove (!active) a stat in the search's `not` group — the trade-site mechanic
  // for "exclude items that have this mod". Same store-clone-reassign-and-click-Search trick as
  // applyStats. When adding, the stat is also dropped from the `and` group (a stat can't be both
  // required and excluded); an emptied `not` group is removed so the query stays tidy.
  function toggleNot(statId, active) {
    var store = getStore();
    assertSearchable(store);
    var persistent = store.state.persistent;
    var stats = JSON.parse(JSON.stringify(persistent.stats || []));

    var notGroup = null;
    var andGroup = null;
    for (var i = 0; i < stats.length; i++) {
      if (stats[i].type === 'not' && !notGroup) notGroup = stats[i];
      if (stats[i].type === 'and' && !andGroup) andGroup = stats[i];
    }

    if (active) {
      if (!notGroup) {
        notGroup = {type: 'not', filters: []};
        stats.push(notGroup);
      }
      var present = notGroup.filters.some(function (f) {
        return f.id === statId;
      });
      if (!present) notGroup.filters.push({id: statId, value: {}, disabled: false});
      // Can't require AND exclude the same stat — drop it from the and group when excluding.
      if (andGroup) {
        andGroup.filters = andGroup.filters.filter(function (f) {
          return f.id !== statId;
        });
      }
    } else if (notGroup) {
      notGroup.filters = notGroup.filters.filter(function (f) {
        return f.id !== statId;
      });
      if (notGroup.filters.length === 0) {
        stats = stats.filter(function (group) {
          return group !== notGroup;
        });
      }
    }

    persistent.stats = stats;

    runSearch();
  }

  // Set a corruption misc-filter and re-run the search in place. `key` is the misc_filters id
  // ("corrupted" or "twice_corrupted"); `option` is "true" / "false", or null for "Any" (remove
  // the filter entirely). We clone filters, mutate, then reassign the whole object back — what the
  // Vue store reliably reacts to (same trick as applyStats' stats) — and click the native Search.
  function setCorrupted(key, option) {
    var store = getStore();
    assertSearchable(store);
    var persistent = store.state.persistent;

    var filters = JSON.parse(JSON.stringify(persistent.filters || {}));
    if (!filters.misc_filters) filters.misc_filters = {filters: {}};
    if (!filters.misc_filters.filters) filters.misc_filters.filters = {};

    if (option === null || option === undefined) {
      delete filters.misc_filters.filters[key];
    } else {
      filters.misc_filters.disabled = false; // a disabled group is excluded from the search
      filters.misc_filters.filters[key] = {option: option};
    }

    persistent.filters = filters;

    runSearch();
  }

  // Run one of the in-place actions and tell the content script how it went.
  function perform(action, replyType, requestId) {
    var reply = {__btBridge: replyType, requestId: requestId, ok: false};
    try {
      action();
      reply.ok = true;
    } catch (error) {
      if (error && error.btReason) reply.reason = error.btReason;
    }
    window.postMessage(reply, '*');
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    var data = event.data;
    if (!data) return;

    if (data.__btBridge === 'get-query') {
      window.postMessage({__btBridge: 'query', requestId: data.requestId, query: readQuery()}, '*');
    } else if (data.__btBridge === 'apply-stats') {
      perform(
        function () {
          applyStats(data.filters, data.removeIds);
        },
        'apply-done',
        data.requestId
      );
    } else if (data.__btBridge === 'set-corrupted') {
      perform(
        function () {
          setCorrupted(data.key || 'corrupted', data.option);
        },
        'corrupted-done',
        data.requestId
      );
    } else if (data.__btBridge === 'toggle-not') {
      perform(
        function () {
          toggleNot(data.statId, data.active);
        },
        'not-done',
        data.requestId
      );
    }
  });
})();
