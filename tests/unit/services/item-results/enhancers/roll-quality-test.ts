// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {default as window} from 'ember-window-mock';
import {afterEach, beforeEach, describe, it} from 'mocha';

// Types
import RollQuality from 'better-trading/services/item-results/enhancers/roll-quality';

describe('Unit | Services | ItemResults | Enhancers | RollQuality', () => {
  setupTest();

  let service: RollQuality;
  let container: HTMLDivElement;
  let pinVersion: (version: '1' | '2') => void;

  // A mod row: the tier label with its range on the left, the rolled value in the stat span.
  const mod = (label: string, text: string) =>
    `<div class="item-mod item-mod--explicit">` +
    `<span class="lc l"><span class="d">${label}</span></span>` +
    `<span class="s lc" data-field="stat.explicit.stat_1">${text}</span>` +
    `</div>`;

  const qualityLine = (category: string, percent: number) =>
    `<div class="item-property"><span data-field="quality" class="s lc">` +
    `<span>Quality</span>: <span>(${category} Modifiers): +${percent}%</span></span></div>`;

  // The badge of the only mod of an item, after the enhancer ran.
  const badgeOf = (itemHtml: string): HTMLElement | null => {
    container.innerHTML = `<div class="item-popup__content">${itemHtml}</div>`;
    const itemElement = container.firstElementChild as HTMLDivElement;
    service.enhance(itemElement);

    return itemElement.querySelector<HTMLElement>('.bt-rq');
  };
  const rollOf = (itemHtml: string): string | null => badgeOf(itemHtml)?.textContent || null;

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/roll-quality');
    const tradeLocation = this.owner.lookup('service:trade-location');
    pinVersion = (version) => Object.defineProperty(tradeLocation, 'version', {value: version, configurable: true});
    pinVersion('2');

    container = window.document.createElement('div');
    container.style.display = 'none';
    window.document.body.prepend(container);
  });

  afterEach(() => container.remove());

  it('places a roll within the range of its tier', () => {
    expect(rollOf(mod('P3 [100—120]', '+110 to maximum Energy Shield'))).to.equal('50%');
    expect(rollOf(mod('P3 [100—120]', '+120 to maximum Energy Shield'))).to.equal('100%');
  });

  it('marks a roll above its range', () => {
    const badge = badgeOf(mod('P3 [100—120]', '+132 to maximum Energy Shield')) as HTMLElement;

    expect(badge.textContent).to.equal('160%');
    expect(badge.querySelector('.bt-rq-over')).to.not.equal(null);
  });

  describe('on an item with catalyst quality', () => {
    it('measures a mod that names the category from its value before quality', () => {
      // 6% is 5% with 20% quality: the middle of [4—6].
      expect(rollOf(qualityLine('Physical', 20) + mod('S2 [4—6]', 'Leech 6% of Physical Attack Damage as Life'))).to.equal(
        '50%'
      );
    });

    it('does the same for a Defence mod, which never says "Defence"', () => {
      // 132 is 110 with 20% quality: the middle of [100—120], not a roll above the range.
      const badge = badgeOf(qualityLine('Defence', 20) + mod('P3 [100—120]', '+132 to maximum Energy Shield')) as HTMLElement;

      expect(badge.textContent).to.equal('50%');
      expect(badge.querySelector('.bt-rq-over')).to.equal(null);
    });

    it('does the same for the other categories that mods do not name', () => {
      expect(rollOf(qualityLine('Attribute', 20) + mod('S3 [8—12]', '+12 to Strength'))).to.equal('50%');
      expect(rollOf(qualityLine('Caster', 20) + mod('P4 [25—35]', '36% increased Spell Damage'))).to.equal('50%');
      expect(rollOf(qualityLine('Minion', 20) + mod('P4 [25—35]', 'Minions deal 36% increased Damage'))).to.equal('50%');
      expect(rollOf(qualityLine('Fire', 20) + mod('S3 [8—12]', '+12% to all Elemental Resistances'))).to.equal('50%');
      expect(
        rollOf(qualityLine('Attack', 20) + mod('P3 [4—6 to 8—12]', 'Adds 6 to 12 Physical Damage to Attacks'))
      ).to.equal('50%');
    });

    it('leaves a mod of another category as it is shown', () => {
      expect(rollOf(qualityLine('Defence', 20) + mod('P3 [20—40]', '+30 to maximum Life'))).to.equal('50%');
      expect(rollOf(qualityLine('Attribute', 20) + mod('P3 [100—120]', '+110 to maximum Energy Shield'))).to.equal('50%');
    });

    it('does not guess for a quality label it does not know', () => {
      expect(rollOf(qualityLine('Mystery', 20) + mod('P3 [100—120]', '+110 to maximum Energy Shield'))).to.equal('50%');
    });

    it('uses the Path of Exile 1 catalyst groups on a Path of Exile 1 page', () => {
      pinVersion('1');

      expect(rollOf(qualityLine('Attribute', 20) + mod('S3 [25—35]', '+36 to Strength'))).to.equal('50%');
      expect(rollOf(qualityLine('Life and Mana', 20) + mod('P3 [60—80]', '+84 to maximum Life'))).to.equal('50%');
      // "Elemental" is a group of this game only, and it is elemental damage: a resistance keeps
      // its shown value.
      expect(rollOf(qualityLine('Elemental', 20) + mod('P3 [25—35]', '36% increased Fire Damage'))).to.equal('50%');
      expect(rollOf(qualityLine('Elemental', 20) + mod('S3 [30—40]', '+35% to Fire Resistance'))).to.equal('50%');
      // Damage "to Spells" is a Caster mod in this game's groups only.
      expect(
        rollOf(qualityLine('Caster', 20) + mod('P3 [4—6 to 8—12]', 'Adds 6 to 12 Fire Damage to Spells'))
      ).to.equal('50%');
    });
  });
});
