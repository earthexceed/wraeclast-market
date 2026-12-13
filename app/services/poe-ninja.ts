// Vendor
import Service, {inject as service} from '@ember/service';

// Utilities
import {slugify} from 'better-trading/utilities/slugify';
import {dateDelta} from 'better-trading/utilities/date-delta';

// Types
import ExtensionBackground from 'better-trading/services/extension-background';
import Storage from 'better-trading/services/storage';

export interface PoeNinjaCurrenciesPayloadLine {
  currencyTypeName: string;
  chaosEquivalent: number;
}

export interface PoeNinjaCurrenciesPayload {
  lines: PoeNinjaCurrenciesPayloadLine[];
}

export interface PoeNinjaCurrenciesRatios {
  [key: string]: number;
}

// PoE2 currency-exchange overview payload
// (https://poe.ninja/poe2/api/economy/exchange/current/overview?type=Currency&league=<name>)
export interface PoeNinjaPoe2CurrencyLine {
  id: string;
  // Value of this currency expressed in the payload's `primary` currency. It is
  // a "worth" measure (higher = more valuable), so the enhancer's ratio of two
  // primaryValues converts correctly without inversion.
  primaryValue: number;
  volumePrimaryValue?: number;
  maxVolumeCurrency?: string;
  maxVolumeRate?: number;
}

export interface PoeNinjaPoe2CurrencyItem {
  id: string;
  name: string;
  // Either an absolute URL (PoE2: "https://assets.poe.ninja/poe2/items/….webp") or a path on the
  // poecdn host (PoE1: "/gen/image/…/Foo.png").
  image: string;
  category?: string;
  detailsId?: string;
}

export interface PoeNinjaPoe2Payload {
  lines: PoeNinjaPoe2CurrencyLine[];
  items: PoeNinjaPoe2CurrencyItem[];
}

export interface Poe2CurrencyDatum {
  value: number;
  icon: string;
  // The currency's id ("chaos", "exalted", …). On PoE2 it is the id the trade site itself uses
  // for the currency, which lets a price be matched without its English name. Absent from ratios
  // cached by a version that did not keep it.
  id?: string;
}

export interface Poe2CurrencyData {
  [slug: string]: Poe2CurrencyDatum;
}

// Join the PoE2 `lines` (values) and `items` (metadata) arrays by `id`,
// keyed by the slugified item name so it matches how `item-element` derives an
// item's price `currencySlug`; each entry also keeps the currency's `id`. Isolated +
// exported so it can be unit-tested and adjusted if poe.ninja's value semantics need tweaking.
export const parsePoe2Ratios = (payload: PoeNinjaPoe2Payload): Poe2CurrencyData => {
  const itemsById = new Map(payload.items.map((item) => [item.id, item]));

  return payload.lines.reduce((acc: Poe2CurrencyData, line: PoeNinjaPoe2CurrencyLine) => {
    const item = itemsById.get(line.id);
    if (!item || !line.primaryValue) return acc;

    acc[slugify(item.name)] = {value: line.primaryValue, icon: poe2ImageUrl(item.image), id: line.id};

    return acc;
  }, {});
};

// A currency image that poe.ninja gives as a path belongs to the poecdn host; make it
// absolute so it renders inside the trade page. An absolute URL is kept as it is.
const poe2ImageUrl = (image: string): string => {
  return image.startsWith('http') ? image : `https://web.poecdn.com${image}`;
};

// Strip the realm prefix the trade-location service prepends for PoE2 leagues
// (e.g. "poe2/Runes of Aldur" -> "Runes of Aldur") and decode it. The league is
// read from location.pathname, so it arrives already percent-encoded
// ("Runes%20of%20Aldur"); decoding here lets the caller encodeURIComponent it
// exactly once instead of double-encoding (which yields an empty poe.ninja payload).
// poe.ninja's `league` query parameter expects the decoded display name.
export const poe2LeagueName = (league: string): string => {
  const withoutRealm = league.replace(/^poe2\//, '');

  try {
    return decodeURIComponent(withoutRealm);
  } catch (_error) {
    return withoutRealm;
  }
};

// Constants
const CURRENCIES_RESOURCE_URI = '/data/currencyoverview?type=Currency';
// poe.ninja unified PoE1 + PoE2 onto the same "currency exchange" overview endpoint, served
// per game under /poe1/api/economy and /poe2/api/economy (same `{lines, items}` payload shape).
const EXCHANGE_OVERVIEW_RESOURCE_URI = '/exchange/current/overview?type=Currency';
const POE2_CURRENCIES_RESOURCE_URI = EXCHANGE_OVERVIEW_RESOURCE_URI;
const RATIOS_CACHE_DURATION = 3600000; // 1 hour
// How long a league is left alone after poe.ninja had no prices for it. Ratios are asked for
// before every batch of results, and an empty answer is never stored (see below), so without this
// pause a league poe.ninja does not cover — a fresh Standard, a private league — would cost one
// request per search and per "load more", for nothing.
const NO_RATIOS_RETRY_DELAY = 300000; // 5 minutes
// The same pause after a request that failed. Shorter: a failure is more likely to be over soon.
const FAILED_REQUEST_RETRY_DELAY = 60000; // 1 minute
const RATIOS_CACHE_KEY = 'poe-ninja-chaos-ratios-cache';
const POE1_RATIOS_CACHE_KEY = 'poe-ninja-poe1-ratios-cache';
const POE2_RATIOS_CACHE_KEY = 'poe-ninja-poe2-ratios-cache';

export default class PoeNinja extends Service {
  @service('extension-background')
  extensionBackground: ExtensionBackground;

  @service('storage')
  storage: Storage;

  // "<game>:<league>" → the time before which poe.ninja is not asked again (see the two retry
  // delays above). In memory only: a reload of the page asks again.
  private noRatiosUntil = new Map<string, number>();

  async fetchChaosRatiosFor(league: string): Promise<PoeNinjaCurrenciesRatios> {
    const cachedRatios = await this.lookupCachedChaosRatiosFor(league);
    if (cachedRatios) return cachedRatios;

    const uri = `${CURRENCIES_RESOURCE_URI}&league=${league}`;
    let payload: PoeNinjaCurrenciesPayload;
    try {
      payload = (await this.extensionBackground.fetchPoeNinjaResource(uri)) as PoeNinjaCurrenciesPayload;
    } catch (_error) {
      // poe.ninja unavailable: degrade gracefully (no equivalence shown) instead
      // of letting the rejection crash the enhance pass.
      return {};
    }

    const ratios = this.parseChaosRatios(payload);
    await this.cacheChaosRatiosFor(league, ratios);

    return ratios;
  }

  async fetchExaltedRatiosFor(league: string): Promise<Poe2CurrencyData> {
    // Treat an empty cached object as a miss: poe.ninja returns an empty payload
    // for an unknown league, and caching that (1h TTL) would otherwise suppress
    // the feature for an hour even after the real cause is fixed.
    const cachedRatios = await this.lookupCachedExaltedRatiosFor(league);
    if (cachedRatios && Object.keys(cachedRatios).length > 0) return cachedRatios;

    const uri = `${POE2_CURRENCIES_RESOURCE_URI}&league=${encodeURIComponent(poe2LeagueName(league))}`;
    const ratios = await this.fetchRatiosUnlessPaused(`poe2:${league}`, async () =>
      this.extensionBackground.fetchPoeNinjaPoe2Resource(uri)
    );
    if (Object.keys(ratios).length > 0) {
      await this.cacheExaltedRatiosFor(league, ratios);
    }

    return ratios;
  }

  // PoE1 currency-exchange ratios. Same payload shape + parser as PoE2 (poe.ninja unified the
  // two), just fetched from the /poe1/api/economy host (the legacy /api/data/currencyoverview
  // endpoint this fork used was retired). Returns {slug: {value, icon}} keyed like the PoE2 data.
  async fetchPoe1RatiosFor(league: string): Promise<Poe2CurrencyData> {
    // Treat an empty cached object as a miss (poe.ninja returns an empty payload for an unknown
    // league; caching that for an hour would suppress the feature even after the cause is fixed).
    const cachedRatios = await this.storage.getValue<Poe2CurrencyData>(POE1_RATIOS_CACHE_KEY, league);
    if (cachedRatios && Object.keys(cachedRatios).length > 0) return cachedRatios;

    const uri = `${EXCHANGE_OVERVIEW_RESOURCE_URI}&league=${encodeURIComponent(poe2LeagueName(league))}`;
    const ratios = await this.fetchRatiosUnlessPaused(`poe1:${league}`, async () =>
      this.extensionBackground.fetchPoeNinjaPoe1Resource(uri)
    );
    if (Object.keys(ratios).length > 0) {
      await this.storage.setEphemeralValue(POE1_RATIOS_CACHE_KEY, ratios, dateDelta(RATIOS_CACHE_DURATION), league);
    }

    return ratios;
  }

  // Asks poe.ninja through `fetchPayload` and parses the answer — unless this league was lately
  // found without prices, or the request for it lately failed: then nothing is sent until the
  // retry delay has passed. Never throws: "no prices" is an empty object.
  private async fetchRatiosUnlessPaused(
    pauseKey: string,
    fetchPayload: () => Promise<object>
  ): Promise<Poe2CurrencyData> {
    if (Date.now() < (this.noRatiosUntil.get(pauseKey) || 0)) return {};

    let ratios: Poe2CurrencyData = {};
    let retryDelay = NO_RATIOS_RETRY_DELAY;
    try {
      ratios = parsePoe2Ratios((await fetchPayload()) as PoeNinjaPoe2Payload);
    } catch (_error) {
      // poe.ninja unavailable, or an answer that is not a price list: degrade gracefully (no
      // equivalence shown).
      retryDelay = FAILED_REQUEST_RETRY_DELAY;
    }

    if (Object.keys(ratios).length === 0) this.noRatiosUntil.set(pauseKey, Date.now() + retryDelay);

    return ratios;
  }

  private async lookupCachedExaltedRatiosFor(league: string): Promise<Poe2CurrencyData | null> {
    return this.storage.getValue(POE2_RATIOS_CACHE_KEY, league);
  }

  private async cacheExaltedRatiosFor(league: string, ratios: Poe2CurrencyData): Promise<void> {
    return this.storage.setEphemeralValue(POE2_RATIOS_CACHE_KEY, ratios, dateDelta(RATIOS_CACHE_DURATION), league);
  }

  private async lookupCachedChaosRatiosFor(league: string): Promise<PoeNinjaCurrenciesRatios | null> {
    return this.storage.getValue(RATIOS_CACHE_KEY, league);
  }

  private async cacheChaosRatiosFor(league: string, ratios: PoeNinjaCurrenciesRatios): Promise<void> {
    return this.storage.setEphemeralValue(RATIOS_CACHE_KEY, ratios, dateDelta(RATIOS_CACHE_DURATION), league);
  }

  private parseChaosRatios(payload: PoeNinjaCurrenciesPayload): PoeNinjaCurrenciesRatios {
    return payload.lines.reduce(
      (acc: PoeNinjaCurrenciesRatios, {currencyTypeName, chaosEquivalent}: PoeNinjaCurrenciesPayloadLine) => {
        acc[slugify(currencyTypeName)] = chaosEquivalent;

        return acc;
      },
      {}
    );
  }
}

declare module '@ember/service' {
  interface Registry {
    'poe-ninja': PoeNinja;
  }
}
