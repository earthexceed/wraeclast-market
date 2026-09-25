// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {default as window} from 'ember-window-mock';
import {beforeEach, afterEach, describe, it} from 'mocha';

// Types
import CharmSlots, {parseCharmSlots} from 'better-trading/services/item-results/enhancers/charm-slots';

describe('Unit | Services | ItemResults | Enhancers | CharmSlots | parseCharmSlots', () => {
  it('reads the count off the belt implicit, singular and plural', () => {
    expect(parseCharmSlots('Has 1 Charm Slot')).to.equal(1);
    expect(parseCharmSlots('Has 2 Charm Slots')).to.equal(2);
    expect(parseCharmSlots('Has 3 Charm Slots')).to.equal(3);
  });

  it('leaves every other mod line alone', () => {
    expect(parseCharmSlots('20% of Flask Recovery applied Instantly')).to.equal(null);
    expect(parseCharmSlots('Legacy of Topaz')).to.equal(null);
    // A rune's "# Charm Slot (Global)" adds slots — it isn't the belt's own count, so it stays plain.
    expect(parseCharmSlots('1 Charm Slot (Global)')).to.equal(null);
  });
});

// A belt implicit as the trade site renders it: the tier label sits outside the value span.
const charmMod = (text: string) =>
  `<div class="item-mod item-mod--implicit"><span class="lc l">[1]</span><span class="s lc" data-field="stat.implicit.stat_1416292992"><span>${text}</span></span></div>`;

describe('Unit | Services | ItemResults | Enhancers | CharmSlots', () => {
  setupTest();

  let service: CharmSlots;
  let container: HTMLDivElement;

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/charm-slots');
    container = window.document.createElement('div');
    container.style.display = 'none';
    window.document.body.prepend(container);
  });

  afterEach(() => container.remove());

  const build = (...mods: string[]): HTMLElement => {
    container.insertAdjacentHTML('afterbegin', `<div class="item-popup__content">${mods.join('')}</div>`);
    return container.querySelector('.item-popup__content') as HTMLElement;
  };

  it('tags the charm-slot row with its count, so the stylesheet can colour it', () => {
    ([1, 2, 3] as const).forEach((slots) => {
      const itemElement = build(charmMod(`Has ${slots} Charm Slot${slots > 1 ? 's' : ''}`));

      service.enhance(itemElement);

      const row = itemElement.querySelector('.item-mod') as HTMLElement;
      expect(row.classList.contains('bt-cs')).to.equal(true);
      expect(row.classList.contains(`bt-cs-${slots}`)).to.equal(true);
      container.innerHTML = '';
    });
  });

  it('leaves the other mods on the belt untouched', () => {
    const itemElement = build(
      charmMod('Has 3 Charm Slots'),
      '<div class="item-mod item-mod--implicit"><span class="s lc" data-field="stat.implicit.stat_368816482">20% of Flask Recovery applied Instantly</span></div>',
      '<div class="item-mod item-mod--explicit"><span class="s lc" data-field="stat.explicit.stat_264262054"><span>Legacy of Topaz</span></span></div>'
    );

    service.enhance(itemElement);

    const tagged = itemElement.querySelectorAll('.bt-cs');
    expect(tagged.length).to.equal(1);
    expect((tagged[0] as HTMLElement).textContent).to.contain('Charm Slot');
  });

  it('does nothing on an item with no charm-slot line', () => {
    const itemElement = build(
      '<div class="item-mod item-mod--explicit"><span class="s lc" data-field="stat.explicit.stat_587431675">14% increased Critical Hit Chance</span></div>'
    );

    service.enhance(itemElement);

    expect(itemElement.querySelectorAll('[class*="bt-cs"]').length).to.equal(0);
  });

  it('does not stack classes when the same row is enhanced twice', () => {
    const itemElement = build(charmMod('Has 2 Charm Slots'));

    service.enhance(itemElement);
    service.enhance(itemElement);

    const row = itemElement.querySelector('.item-mod') as HTMLElement;
    expect(Array.from(row.classList).filter((name) => name.startsWith('bt-cs')).length).to.equal(2); // bt-cs + bt-cs-2
  });
});
