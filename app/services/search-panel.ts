// Vendor
import Service from '@ember/service';
import window from 'ember-window-mock';

// Constants
const NULL_RARITY = 'Any';
const NULL_CATEGORY = 'Any';

// Selectors
const SEARCH_INPUT_SELECTOR = '.search-panel .search-bar .search-left input';
const CATEGORY_INPUT_SELECTOR =
  '.search-advanced-items .filter-group:nth-of-type(1) .filter-property:nth-of-type(1) input';
const RARITY_INPUT_SELECTOR =
  '.search-advanced-items .filter-group:nth-of-type(1) .filter-property:nth-of-type(2) input';
const STATS_SELECTOR = '.search-advanced-pane:last-child .filter-group-body .filter:not(.disabled) .filter-title';
// The advanced pane groups each stat filter into a GROUP (And / Not / Count / …). We read filters
// per-group so we can tell required filters (the "And" / "Stat Filters" group) from excluded ones
// (the "Not" group) — lumping every row together made a Not row look like a required filter.
const STAT_GROUP_SELECTOR = '.search-advanced-pane:last-child .filter-group';
// The group's type label ("Stat Filters" = And, "Not", "Count", …) lives in its header title.
const STAT_GROUP_TYPE_SELECTOR = '.filter-group-header .filter-title-clickable';
// The enabled stat-filter rows inside a group's body (the header's own type-label row is in
// `.filter-group-header`, so scoping to `.filter-group-body` excludes it).
const STAT_GROUP_ROW_SELECTOR = '.filter-group-body .filter:not(.disabled)';

export default class SearchPanel extends Service {
  recommendTitle() {
    const name = this.getName();
    if (name) return name;

    const category = this.getCategory();
    const rarity = this.getRarity();

    if (!category) return '';
    if (!rarity) return category;

    return `${category} (${rarity})`;
  }

  getCategory() {
    return this._scrapeInputValue(CATEGORY_INPUT_SELECTOR, NULL_CATEGORY);
  }

  getName() {
    return this._scrapeInputValue(SEARCH_INPUT_SELECTOR);
  }

  getRarity() {
    return this._scrapeInputValue(RARITY_INPUT_SELECTOR, NULL_RARITY);
  }

  getStats() {
    const stats: string[] = [];

    window.document.querySelectorAll(STATS_SELECTOR).forEach((item: HTMLElement) => {
      let stat = item.innerText;
      stat = stat.trim();
      stat = stat.toLowerCase();
      stat = stat.replace(/^pseudo /, '');

      stats.push(stat);
    });

    return stats;
  }

  // The active INCLUDE stat filters (the "Stat Filters" / And group), with the data needed to
  // pre-tick matching result-row mods WITHOUT a trade2 API call: the source namespace (from the
  // `.mutate-type` badge), the stat template text (with `#` placeholders), and any min/max bounds.
  // Read straight from the page's own form, so a plain top-bar Search reflects which mods it filters
  // on even before any Apply. Scoped to the And group so a "Not" (exclude) filter's rows aren't
  // mistaken for required filters and wrongly pre-tick the checkbox.
  getActiveStatFilters(): {namespace: string | null; text: string; min: string; max: string}[] {
    return this.readGroupFilters('and');
  }

  // The EXCLUDED stats (the "Not" group), used to pre-mark the per-mod Not toggles network-free.
  getNotStatFilters(): {namespace: string | null; text: string}[] {
    return this.readGroupFilters('not').map(({namespace, text}) => ({namespace, text}));
  }

  // Read every enabled filter row in the advanced pane's groups of the given type.
  private readGroupFilters(type: 'and' | 'not'): {namespace: string | null; text: string; min: string; max: string}[] {
    const filters: {namespace: string | null; text: string; min: string; max: string}[] = [];

    window.document.querySelectorAll<HTMLElement>(STAT_GROUP_SELECTOR).forEach((group) => {
      if (this.groupType(group) !== type) return;

      group.querySelectorAll<HTMLElement>(STAT_GROUP_ROW_SELECTOR).forEach((row) => {
        const parsed = this.readFilterRow(row);
        if (parsed) filters.push(parsed);
      });
    });

    return filters;
  }

  // The group's kind, from its header type label: "Stat Filters"/"And" → include, "Not" → exclude,
  // anything else (Count / Weighted Sum / If) → other (ignored by the pre-tick/pre-mark reads).
  private groupType(group: HTMLElement): 'and' | 'not' | 'other' {
    const label = (group.querySelector<HTMLElement>(STAT_GROUP_TYPE_SELECTOR)?.textContent || '')
      .trim()
      .toLowerCase();
    if (label === 'not') return 'not';
    if (label === '' || label === 'and' || label === 'stat filters') return 'and';
    return 'other';
  }

  // Parse one enabled filter row into {namespace, text, min, max}, or null for the "+ Add Stat
  // Filter" row (which has no title).
  private readFilterRow(row: HTMLElement): {namespace: string | null; text: string; min: string; max: string} | null {
    const titleEl = row.querySelector<HTMLElement>('.filter-title');
    if (!titleEl) return null;

    // The namespace badge ("explicit"/"pseudo"/…) is a `.mutate-type` element inside the title (an
    // <i> on trade2, a <span> on PoE1, hidden via CSS on trade2). Read its modifier class, then
    // strip the element so only the stat template text ("#% increased Physical Damage") remains.
    const mutate = titleEl.querySelector<HTMLElement>('.mutate-type');
    const namespace = mutate ? mutate.className.match(/mutate-type-(\w+)/)?.[1] ?? null : null;

    const titleClone = titleEl.cloneNode(true) as HTMLElement;
    titleClone.querySelectorAll('.mutate-type').forEach((el) => el.remove());
    const text = (titleClone.textContent || '').trim();
    if (!text) return null;

    return {namespace, text, ...this.readBounds(row)};
  }

  // The min / max bounds typed into a filter row.
  private readBounds(row: HTMLElement): {min: string; max: string} {
    return this.readLabelledBounds(row) || this.readOrderedBounds(row);
  }

  // By their "min" / "max" placeholders — null when the row has neither.
  private readLabelledBounds(row: HTMLElement): {min: string; max: string} | null {
    const inputs = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="number"]'));
    const valueOf = (placeholder: string): string | null => {
      const labelled = inputs.filter((input) => input.placeholder === placeholder);

      return labelled.length ? labelled[labelled.length - 1].value : null;
    };

    const min = valueOf('min');
    const max = valueOf('max');
    if (min === null && max === null) return null;

    return {min: min || '', max: max || ''};
  }

  // By their place. The PoE2 website translates the placeholders (/th/trade shows "ต่ำสุด" /
  // "สูงสุด"); the two bound inputs keep their class and their order — min, then max — in every
  // language.
  private readOrderedBounds(row: HTMLElement): {min: string; max: string} {
    const bounds = row.querySelectorAll<HTMLInputElement>('input.minmax');
    if (bounds.length !== 2) return {min: '', max: ''};

    return {min: bounds[0].value, max: bounds[1].value};
  }

  _scrapeInputValue(selector: string, nullValue?: string): string | null {
    const input: HTMLInputElement | null = window.document.querySelector(selector);
    if (!input) return null;

    const value = this.inputText(input);
    if (!value) return null;
    if (nullValue && nullValue === value) return null;

    return value;
  }

  // What an input of the search form holds: its value, or — for a select box that does not keep
  // its selection there — the label of what is selected.
  private inputText(input: HTMLInputElement): string {
    return input.value || this.selectedLabel(input);
  }

  // The label of what a select box has selected. The PoE2 website's select boxes keep the input
  // for the text being typed (empty while the box is closed) and show the selection in a label of
  // its own. The box is marked `modified` only when something is really selected — so an untouched
  // one reads as nothing, whatever its "Any" option is called in the page's language.
  private selectedLabel(input: HTMLInputElement): string {
    const selectBox = input.closest('.multiselect.modified');
    if (!selectBox) return '';

    return (selectBox.querySelector('.multiselect__single')?.textContent || '').trim();
  }
}

declare module '@ember/service' {
  interface Registry {
    'search-panel': SearchPanel;
  }
}
