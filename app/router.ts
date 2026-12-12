import EmberRouter from '@ember/routing/router';
import config from './config/environment';
import {detectTradeSite} from './utilities/trade-site';

// The side panel's own two pages (root / about) normally live in the URL hash. On the PoE2
// website the page address belongs to the site's router, and every history entry there carries
// the search form's state: an entry of ours would have none, and going Back onto it makes the
// trade app load that empty state — wiping the search. So on that site the panel keeps its page
// to itself and never touches the address (see locations/poe2-panel).
const locationType = detectTradeSite(window.location.hostname) === 'poe2' ? 'poe2-panel' : config.locationType;

class Router extends EmberRouter {
  location = locationType;
  rootURL = config.rootURL;
}

Router.map(function () {
  this.route('root', {path: '/'});
  this.route('about');
});

export default Router;
