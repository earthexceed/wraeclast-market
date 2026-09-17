// Vendor
import Service, {inject as service} from '@ember/service';
import window from 'ember-window-mock';

// Types
import {ItemResultsEnhancerService} from 'better-trading/types/item-results';
import IntlService from 'ember-intl/services/intl';
import FlashMessages from 'ember-cli-flash/services/flash-messages';

// Utilities
import {buildGameIcon} from 'better-trading/utilities/game-icon';
import {getCopyBar} from 'better-trading/utilities/copy-bar';
import {decodeIconCategory} from 'better-trading/utilities/icon-category';

const COPIED_FEEDBACK_MS = 1500;

// The full rendered item (name → bottom). NOTE: `.itemRendered` is only the icon
// box — the item text lives in `.item-popup`.
const ITEM_POPUP_SELECTOR = '.item-popup';
// Controls this extension injects into the item — excluded from the copied text so our UI
// ("Apply"/"Copy"/min-max, the Quality box, the corrupted quick-filter, the Mageblood tooltips +
// summary) never leaks into the PoB paste.
const INJECTED_SELECTOR =
  '.bt-apply-stat-filter, .bt-apply-stat-filter-button, .bt-copy-item-button, .bt-corrupted-filter, .bt-qs, .bt-rq, .bt-mb-tip, .bt-mb-summary';

// Trade-site mod tier labels (the left "[1]" / "P6 [6—13]" annotations). PoB ignores them, and for
// a DUPLICATED mod the label reads "[1] + [1]" whose visible " + " otherwise leaks a stray "+" onto
// the mod name in the paste (e.g. "Legacy of Bismuth+"). Hidden during copy so only the mod text is
// taken — verified network-free that this leaves every real mod value untouched.
const TIER_LABEL_SELECTOR = '.item-mod .lc.l';

// Pseudo mods ("+84 total maximum Mana") are search-only aggregates the trade site prints when the
// query carries a pseudo filter — they restate stats the item's real mods already grant. PoB parses
// them as ordinary mods, so leaving them in doubles the stat on the imported item.
const PSEUDO_MOD_SELECTOR = '.item-mod--pseudo, .pseudoMod';

// The stat block the trade site prints for an "Allocates <Notable>" mod (an amulet anointment, a
// Megalomaniac, …): the notable's name in its own colour, a blank line, then the stats that node
// grants — e.g. "Paragon / +5% to Quality of all Skills / +5 to all Attributes". PoB applies those
// from the "Allocates …" line itself, so copying them double-counts every one of them.
//
// The site gives the block no class, so it's matched by shape instead: a class-less direct child of
// `.item-popup__content` whose lines are `<br>`-separated. The other class-less children — the red
// "Corrupted"/"Twice Corrupted" line and the "~price …" note, both of which belong in the paste —
// are single-line and carry no `<br>`, so they survive. (Same class-less-child scan as
// `utilities/corruption.ts`; a `:has(br)` selector would express it in CSS but needs Chrome 105+.)
export const findPassiveDescriptions = (itemPopup: HTMLElement): HTMLElement[] => {
  const content = itemPopup.querySelector('.item-popup__content');
  if (!content) return [];

  return Array.from(content.children).filter(
    (child) => !child.getAttribute('class') && child.querySelector('br') !== null
  ) as HTMLElement[];
};

// PoB-importable art categories: the path segment right after "2DItems/" in the
// decoded icon path (e.g. "2DItems/Weapons/...", "2DItems/Jewels/..."). Excludes
// Currency / Maps / Gems / DivinationCards etc. NOTE: PoE2 nests off-hand gear
// (Talismans, Foci, Quivers, …) under "2DItems/Offhand/…", so the decoded category
// is "Offhand" — include it so those equippable items get the copy buttons too.
const POB_IMPORTABLE_CATEGORIES = [
  'Weapons',
  'Armours',
  'Rings',
  'Amulets',
  'Belts',
  'Jewels',
  'Flasks',
  'Charms',
  'Quivers',
  'Offhand',
];

// "papers" icon by Lorc — game-icons.net, CC BY 3.0. Foreground path only (the
// original's solid background rect is dropped); rendered with currentColor.
const PAPERS_ICON_PATH =
  'M18.906 18.06v369.23C112.4 252.618 269.43 157.82 430.37 133.76L228.42 18.06H18.906zM325.72 179.327C200.38 223.948 86.405 311.052 18.157 422.568v33.602c113.074-111.488 277-176.38 434.373-175.25L325.72 179.326zm25.56 128.682c-125.218 21.642-246.974 83.6-333.124 174.812v10.297h58.916c113.9-65.58 251.166-95.325 379.492-80.814L351.28 308.008zm-2.253 120.96c-80.122 5.884-160.432 27.957-232.61 64.15h266.42l-33.81-64.15z';

// PoE1/PoE2 trade icon URLs encode the art path as base64 JSON inside the URL (see
// decodeIconCategory); the category is the segment after "2DItems". A plain substring
// check on the URL can't see it, so we decode it.
export const isPobImportable = (iconSrc: string | null | undefined): boolean => {
  const category = decodeIconCategory(iconSrc);
  return category !== null && POB_IMPORTABLE_CATEGORIES.includes(category);
};

export default class CopyItem extends Service implements ItemResultsEnhancerService {
  @service('intl')
  intl: IntlService;

  @service('flash-messages')
  flashMessages: FlashMessages;

  slug = 'copy-item';

  private pendingFeedback: {button: HTMLButtonElement; timeout: ReturnType<typeof setTimeout>} | null = null;

  enhance(itemElement: HTMLElement) {
    const iconElement = itemElement.querySelector<HTMLImageElement>('.icon img');
    if (!isPobImportable(iconElement?.src)) return;

    // getCopyBar anchors to the Apply button (apply-stat-filter runs earlier) when it exists, and
    // otherwise falls back to the left icon gutter — so PoB-importable items with no filterable
    // stats (unique jewels whose only lines are "Allocates …" enchant mods, implicit-only items)
    // still get a Copy-for-PoB button.
    const bar = getCopyBar(itemElement);
    if (bar.querySelector('.bt-copy-item-button')) return; // guard against double-enhance

    bar.appendChild(this.renderCopyButton());
  }

  clear() {
    this.resetPendingFeedback();
  }

  private renderCopyButton(): HTMLButtonElement {
    const button = window.document.createElement('button');
    // standard button styles from pathofexile.com + our override
    button.classList.add('btn', 'btn-default', 'bt-copy-btn', 'bt-copy-item-button');
    button.dataset.tooltip = this.intl.t('item-results.copy-item.tooltip');
    button.appendChild(buildGameIcon(PAPERS_ICON_PATH));

    // The label lives in its own span so feedback can swap the text without
    // wiping the icon.
    const label = window.document.createElement('span');
    label.classList.add('bt-copy-item-label');
    label.textContent = this.intl.t('item-results.copy-item.button');
    button.appendChild(label);

    button.addEventListener('click', this.handleCopyClick);

    return button;
  }

  // Updates only the text label, preserving the icon.
  private setCopyLabel(button: HTMLButtonElement, key: string) {
    const label = button.querySelector('.bt-copy-item-label');
    if (label) label.textContent = this.intl.t(key);
  }

  private handleCopyClick = (event: MouseEvent) => {
    const button = event.currentTarget as HTMLButtonElement;
    const row = button.closest('[bt-enhanced]') as HTMLElement | null;
    const itemPopup = row ? row.querySelector<HTMLElement>(ITEM_POPUP_SELECTOR) : null;

    if (!itemPopup) {
      this.flashMessages.alert(this.intl.t('item-results.copy-item.error'));
      return;
    }

    if (this.copyItemText(itemPopup)) {
      this.showCopiedFeedback(button);
    } else {
      this.flashMessages.alert(this.intl.t('item-results.copy-item.error'));
    }
  };

  // Replicates a manual "select the item from its name to the bottom + copy": selects
  // the rendered item popup and copies the browser's serialization (which PoB parses),
  // then restores the user's previous selection. Network-free. Hidden during the copy: our
  // injected controls, the tier labels, and the two site-rendered blocks that aren't item text
  // (pseudo totals and an "Allocates …" notable's stat block), which PoB would otherwise import
  // as extra mods.
  private copyItemText(itemPopup: HTMLElement): boolean {
    const selection = window.getSelection();
    if (!selection) return false;

    const hidden = [
      ...Array.from(
        itemPopup.querySelectorAll<HTMLElement>(`${INJECTED_SELECTOR}, ${TIER_LABEL_SELECTOR}, ${PSEUDO_MOD_SELECTOR}`)
      ),
      ...findPassiveDescriptions(itemPopup),
    ];
    hidden.forEach((element) => (element.style.display = 'none'));

    const savedRanges: Range[] = [];
    for (let i = 0; i < selection.rangeCount; i++) {
      savedRanges.push(selection.getRangeAt(i).cloneRange());
    }

    let copied = false;
    try {
      const range = window.document.createRange();
      range.selectNodeContents(itemPopup);
      selection.removeAllRanges();
      selection.addRange(range);
      copied = window.document.execCommand('copy');
    } catch (_error) {
      copied = false;
    } finally {
      selection.removeAllRanges();
      savedRanges.forEach((savedRange) => selection.addRange(savedRange));
      hidden.forEach((element) => (element.style.display = ''));
    }

    return copied;
  }

  private showCopiedFeedback(button: HTMLButtonElement) {
    // Revert any button still showing "Copied" so only one shows it at a time and
    // no timer is left dangling.
    this.resetPendingFeedback();

    this.setCopyLabel(button, 'item-results.copy-item.copied');

    const timeout = setTimeout(() => {
      this.setCopyLabel(button, 'item-results.copy-item.button');
      this.pendingFeedback = null;
    }, COPIED_FEEDBACK_MS);

    this.pendingFeedback = {button, timeout};
  }

  private resetPendingFeedback() {
    if (!this.pendingFeedback) return;

    clearTimeout(this.pendingFeedback.timeout);
    this.setCopyLabel(this.pendingFeedback.button, 'item-results.copy-item.button');
    this.pendingFeedback = null;
  }
}

declare module '@ember/service' {
  interface Registry {
    'item-results/enhancers/copy-item': CopyItem;
  }
}
