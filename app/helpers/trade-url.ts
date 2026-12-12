// Vendor
import Helper from '@ember/component/helper';
import {inject as service} from '@ember/service';

// Services
import TradeLocation from 'better-trading/services/trade-location';

// Types
import type {TradeSiteVersion} from 'better-trading/types/trade-location';

type PositionalParams = [{version: TradeSiteVersion; slug: string; type: string}];
interface NamedParams {
  suffix?: string;
  league: string; // in non-PC-poe1 realms, should be of form "realm/LeagueName", eg "xbox/Legion" or "poe2/Standard"
}

export default class TradeUrl extends Helper {
  @service('trade-location')
  tradeLocation: TradeLocation;

  // The address depends on more than the arguments: on the PoE2 website it starts with the
  // language the visitor browses in, which they can switch without a page load.
  init() {
    super.init();
    this.tradeLocation.on('locale-change', this, this.recompute);
  }

  willDestroy() {
    this.tradeLocation.off('locale-change', this, this.recompute);
    super.willDestroy();
  }

  compute([{version, type, slug}]: PositionalParams, {suffix, league}: NamedParams) {
    const tradeUrl = this.tradeLocation.getTradeUrl(version, type, slug, league);

    // No address to give (see buildTradeUrl): the link is rendered without one.
    if (!tradeUrl) return null;
    if (!suffix) return tradeUrl;

    return tradeUrl + suffix;
  }
}
