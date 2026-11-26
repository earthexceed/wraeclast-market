// Vendor
import {inject as service} from '@ember/service';
import Component from '@glimmer/component';
import {tracked} from '@glimmer/tracking';
import {dropTask, restartableTask} from 'ember-concurrency-decorators';
import {action} from '@ember/object';

// Types
import TradeLocation from 'better-trading/services/trade-location';
import {TradeLocationHistoryStruct} from 'better-trading/types/trade-location';
import {Task} from 'better-trading/types/ember-concurrency';
import FlashMessages from 'ember-cli-flash/services/flash-messages';
import IntlService from 'ember-intl/services/intl';

export default class PageHistory extends Component {
  @service('trade-location')
  tradeLocation: TradeLocation;

  @service('flash-messages')
  flashMessages: FlashMessages;

  @service('intl')
  intl: IntlService;

  @tracked
  historyEntries: TradeLocationHistoryStruct[] = [];

  @restartableTask
  *refetchHistoryTask() {
    this.historyEntries = yield this.tradeLocation.fetchHistoryEntries();
  }

  @dropTask
  *initialFetchHistoryTask() {
    yield (this.refetchHistoryTask as Task).perform();
  }

  @dropTask
  *clearHistoryTask() {
    try {
      this.historyEntries = [];
      yield this.tradeLocation.clearHistoryEntries();

      this.flashMessages.success(this.intl.t('page.history.clear-success-flash'));
    } catch (_error) {
      this.flashMessages.alert(this.intl.t('general.generic-alert-flash'));
    }
  }

  // 'history-change', not 'change': on the rebuilt trade site an entry is logged when a search's
  // results render, which is usually a tick where the URL itself did not move.
  @action
  subscribeToHistoryChange() {
    this.tradeLocation.on('history-change', this, this.handleHistoryChange);
  }

  @action
  unsubscribeToHistoryChange() {
    this.tradeLocation.off('history-change', this, this.handleHistoryChange);
  }

  private handleHistoryChange() {
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    (this.refetchHistoryTask as Task).perform();
  }
}
