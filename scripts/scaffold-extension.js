/* eslint-env node */

const fs = require('fs');
const path = require('path');
const [target] = process.argv.slice(2);

const outputDir = {
  dev: './dist/dev',
  production: './dist/staged',
}[target];

const packageJson = JSON.parse(fs.readFileSync('./package.json'));

const assetsPathFor = (assetsRelativePath) => {
  const path = `assets/${assetsRelativePath}`;

  if (target === 'production') return path;
  return `ember-build/${path}`;
};

// Where the trade app lives.
//  - pathofexile.com/trade (PoE1) and /trade2 (PoE2): a standalone page, so a path match is enough.
//  - pathofexile2.com/trade (PoE2, since the 2026-12 full release): one route of the PoE2 website's
//    single-page app. A visitor can land on any page of that site (or on /th/trade, /de/trade, …)
//    and reach the trade route without a page load, and Chrome only injects content scripts when a
//    document loads — so the whole host is matched and the scripts stay idle until the trade route
//    is on screen (app/utilities/trade-presence.ts, app/initializers/await-trade-app.ts).
const TRADE_PAGE_MATCHES = [
  '*://www.pathofexile.com/trade*',
  '*://pathofexile.com/trade*',
  '*://pathofexile2.com/*',
  '*://www.pathofexile2.com/*',
];

const TRADE_HOST_MATCHES = [
  '*://www.pathofexile.com/*',
  '*://pathofexile.com/*',
  '*://pathofexile2.com/*',
  '*://www.pathofexile2.com/*',
];

const manifest = Object.assign(
  {
    version: packageJson.version,
    manifest_version: 3,
    content_scripts: [
      {
        matches: TRADE_PAGE_MATCHES,
        js: [assetsPathFor('vendor.js'), assetsPathFor('better-trading.js')],
        css: [assetsPathFor('vendor.css'), assetsPathFor('better-trading.css')],
      },
      {
        // Main-world bridge: reads the trade app's Vue store and relays the current search
        // query to the isolated content script (which can't access page JS). See page-bridge.js.
        matches: TRADE_PAGE_MATCHES,
        js: ['page-bridge.js'],
        world: 'MAIN',
      },
    ],
    background: {
      service_worker: 'background.js',
    },
    permissions: ['storage'],
    host_permissions: ['*://poe.ninja/*'],
    web_accessible_resources: [
      {
        resources: [assetsPathFor('images/*')],
        matches: TRADE_HOST_MATCHES,
      },
    ],
    icons: {
      16: 'icon16.png',
      48: 'icon48.png',
      64: 'icon64.png',
      128: 'icon128.png',
    },
  },
  packageJson.manifest
);

fs.mkdirSync(outputDir, {recursive: true});
for (const file of fs.readdirSync('./extension')) {
  fs.copyFileSync(path.join('./extension', file), path.join(outputDir, file));
}
fs.writeFileSync(path.join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
