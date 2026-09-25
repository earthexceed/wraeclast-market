// Vendor
import Service from '@ember/service';

// Types
import {ItemResultsEnhancerService} from 'better-trading/types/item-results';

// How many charm slots a belt has is its headline stat, but the trade card prints it as just
// another implicit line, so a page of belts all look alike while scrolling. This colours that one
// line by the count: 1 red, 2 orange, 3 green.
//
// Nothing is injected — it only adds a class to the existing mod row — so the layout, the
// Copy-for-PoB text and the CoE export are untouched, and the render path is network-free.
//
// The line is the belt implicit "Has # Charm Slot" (trade2 stat 1416292992, which also exists as an
// explicit), rendered "Has 1 Charm Slot" / "Has 3 Charm Slots". A rune's separate "# Charm Slot
// (Global)" line is NOT this stat and is deliberately left alone: it adds slots rather than
// stating the belt's own count.
const CHARM_SLOTS_PATTERN = /^Has (\d+) Charm Slots?\b/i;

const ROW_CLASS = 'bt-cs';
// Colours are defined for 1—3. More than 3 isn't reachable today (Mageblood's implicit caps at 3);
// should GGG ever raise it, the extra slots share the top colour instead of losing it entirely.
const MAX_TIER = 3;

// Exported for tests: the slot count of a mod line, or null when the line isn't the charm implicit.
export const parseCharmSlots = (text: string): number | null => {
  const match = text.replace(/\s+/g, ' ').trim().match(CHARM_SLOTS_PATTERN);
  if (!match) return null;

  const slots = parseInt(match[1], 10);
  return Number.isNaN(slots) || slots < 1 ? null : slots;
};

export default class CharmSlots extends Service implements ItemResultsEnhancerService {
  slug = 'charm-slots';

  enhance(itemElement: HTMLElement): void {
    if (itemElement.querySelector(`.${ROW_CLASS}`)) return; // guard against double-enhance

    itemElement.querySelectorAll<HTMLElement>('.item-mod [data-field^="stat."]').forEach((valueSpan) => {
      const slots = parseCharmSlots(valueSpan.textContent || '');
      if (slots === null) return;

      const mod = valueSpan.closest<HTMLElement>('.item-mod');
      if (!mod) return;

      mod.classList.add(ROW_CLASS, `${ROW_CLASS}-${Math.min(slots, MAX_TIER)}`);
    });
  }
}

declare module '@ember/service' {
  interface Registry {
    'item-results/enhancers/charm-slots': CharmSlots;
  }
}
