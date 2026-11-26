// Vendor
import Component from '@glimmer/component';
import formatDistance from 'date-fns/formatDistance';
import enUS from 'date-fns/locale/en-US';

// Types
import {TradeLocationHistoryStruct} from 'better-trading/types/trade-location';

// Utilities
import {describeTradeLocation} from 'better-trading/utilities/trade-slug';

interface Args {
  historyEntry: TradeLocationHistoryStruct;
}

export default class EntryLink extends Component<Args> {
  get formattedCreatedAt() {
    // eslint-disable-next-line no-magic-numbers
    return formatDistance(new Date(this.args.historyEntry.createdAt), new Date(), {
      addSuffix: true,
      includeSeconds: true,
      locale: enUS,
    });
  }

  // "search/Legion/q1w2e3r4t5" for a classic id, "search/poe2/Forbidden Rites" when the slug is
  // the rebuilt site's compressed query — 260-odd characters of base64 nobody can read.
  get formattedLocation() {
    return describeTradeLocation(this.args.historyEntry);
  }
}
