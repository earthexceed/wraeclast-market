// Vendor
import NoneLocation from '@ember/routing/none-location';

// Where the side panel keeps its own page (root / about) on the PoE2 website: to itself.
//
// On the legacy site that page lives in the URL hash. On pathofexile2.com the address belongs to
// the site's router, and every history entry there carries the search form's state: an entry of
// ours would have none, and going Back onto it makes the trade app load that empty state — wiping
// the search. So, like Ember's "none" location, this one never reads or writes the address.
//
// What it adds is the address the panel's own links show. "none" would give them their route's
// path — "/" and "/about", which on that site are the home page and whatever /about is — and a
// link opened in a new tab (middle click, Ctrl/Cmd click) would land there. "#" is the page the
// visitor is on, which is what the legacy site's "#/about" amounts to as well. A plain click never
// follows it: the panel handles those itself.
export default class Poe2PanelLocation extends NoneLocation {
  formatURL(): string {
    return '#';
  }
}
