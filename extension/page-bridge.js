// Runs in the PAGE's main world (manifest content_scripts world: "MAIN") so it can reach the
// trade app's Vue store, which the extension's isolated content script cannot see. It answers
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
// content script falls back to the API path.
(function () {
  function getStore() {
    return document.querySelector('#trade').__vue__.$store;
  }

  function readQuery() {
    try {
      return JSON.parse(JSON.stringify(getStore().state.persistent));
    } catch (error) {
      return null;
    }
  }

  function applyStats(filters, removeIds) {
    var persistent = getStore().state.persistent;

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

    var searchButton = document.querySelector('#trade .search-btn');
    if (!searchButton) throw new Error('search button not found');
    searchButton.click();
  }

  // Add (active) or remove (!active) a stat in the search's `not` group — the trade-site mechanic
  // for "exclude items that have this mod". Same store-clone-reassign-and-click-Search trick as
  // applyStats. When adding, the stat is also dropped from the `and` group (a stat can't be both
  // required and excluded); an emptied `not` group is removed so the query stays tidy.
  function toggleNot(statId, active) {
    var persistent = getStore().state.persistent;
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

    var searchButton = document.querySelector('#trade .search-btn');
    if (!searchButton) throw new Error('search button not found');
    searchButton.click();
  }

  // Set a corruption misc-filter and re-run the search in place. `key` is the misc_filters id
  // ("corrupted" or "twice_corrupted"); `option` is "true" / "false", or null for "Any" (remove
  // the filter entirely). We clone filters, mutate, then reassign the whole object back — what the
  // Vue store reliably reacts to (same trick as applyStats' stats) — and click the native Search.
  function setCorrupted(key, option) {
    var persistent = getStore().state.persistent;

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

    var searchButton = document.querySelector('#trade .search-btn');
    if (!searchButton) throw new Error('search button not found');
    searchButton.click();
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    var data = event.data;
    if (!data) return;

    if (data.__btBridge === 'get-query') {
      window.postMessage({__btBridge: 'query', requestId: data.requestId, query: readQuery()}, '*');
    } else if (data.__btBridge === 'apply-stats') {
      var ok = false;
      try {
        applyStats(data.filters, data.removeIds);
        ok = true;
      } catch (error) {
        ok = false;
      }
      window.postMessage({__btBridge: 'apply-done', requestId: data.requestId, ok: ok}, '*');
    } else if (data.__btBridge === 'set-corrupted') {
      var corruptedOk = false;
      try {
        setCorrupted(data.key || 'corrupted', data.option);
        corruptedOk = true;
      } catch (error) {
        corruptedOk = false;
      }
      window.postMessage({__btBridge: 'corrupted-done', requestId: data.requestId, ok: corruptedOk}, '*');
    } else if (data.__btBridge === 'toggle-not') {
      var notOk = false;
      try {
        toggleNot(data.statId, data.active);
        notOk = true;
      } catch (error) {
        notOk = false;
      }
      window.postMessage({__btBridge: 'not-done', requestId: data.requestId, ok: notOk}, '*');
    }
  });
})();
