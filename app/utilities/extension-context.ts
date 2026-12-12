// The extension API of the browser, as far as this needs it. Declared here rather than typed in
// full: the only question asked is whether it is still there.
declare const chrome: {runtime?: {id?: string}} | undefined;
declare const browser: {runtime?: {id?: string}} | undefined;

const extensionGlobal = () => {
  if (typeof chrome !== 'undefined') return chrome;
  if (typeof browser !== 'undefined') return browser;

  return null;
};

// Whether this content script has outlived its extension.
//
// Reloading, updating or disabling the extension leaves the scripts it had already injected
// running in the tabs that stay open, cut off from every extension API: `runtime.id` is then
// undefined (or throws on access), `chrome.storage` is gone. A healthy content script always has
// a runtime id. Such a script can still see the page — and must not go on changing it.
export const isContextOrphaned = (): boolean => {
  try {
    const api = extensionGlobal();

    return !(api && api.runtime && api.runtime.id);
  } catch (_error) {
    return true;
  }
};
