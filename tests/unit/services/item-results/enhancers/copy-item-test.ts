// Vendor
import {expect} from 'chai';
import {describe, it, beforeEach, afterEach} from 'mocha';
import {setupTest} from 'ember-mocha';
import {default as window} from 'ember-window-mock';

// Types
import {isPobImportable, findPassiveDescriptions} from 'better-trading/services/item-results/enhancers/copy-item';
import CopyItem from 'better-trading/services/item-results/enhancers/copy-item';

// Builds a realistic PoE2 trade icon URL: the art path is base64-encoded JSON inside
// the URL, exactly as the live trade2 site renders it.
const iconFor = (artPath: string): string => {
  const encoded = btoa(JSON.stringify([1, 1, {f: artPath, w: 1, h: 1, scale: 1, realm: 'poe2'}]));
  return `https://web.poecdn.com/gen/image/${encoded}/abc123/x.png`;
};

describe('Unit | Services | ItemResults | Enhancers | CopyItem', () => {
  describe('isPobImportable', () => {
    it('returns true for PoB-importable categories (decoded from the base64 icon path)', () => {
      const importable = [
        '2DItems/Weapons/OneHandWeapons/OneHandSpears/1HSpear08',
        '2DItems/Weapons/TwoHandWeapons/TwoHandSwords/2HSword01',
        '2DItems/Armours/BodyArmours/Int/BodyInt1',
        '2DItems/Armours/Helmets/Str/HelmetStr1',
        '2DItems/Armours/Shields/Str/ShieldStr1',
        '2DItems/Rings/Ring01',
        '2DItems/Amulets/Amulet1',
        '2DItems/Belts/Basetypes/Belt02',
        '2DItems/Jewels/RubyJewel',
        '2DItems/Flasks/LifeFlask1',
        '2DItems/Charms/Basetypes/TopazCharm',
        '2DItems/Quivers/Quiver1',
      ];

      importable.forEach((path) => expect(isPobImportable(iconFor(path)), path).to.equal(true));
    });

    it('returns false for non-importable categories', () => {
      const notImportable = [
        '2DItems/Currency/CurrencyRerollRare',
        '2DItems/Maps/Map',
        '2DItems/Gems/SkillGem',
        '2DItems/DivinationCards/Card',
      ];

      notImportable.forEach((path) => expect(isPobImportable(iconFor(path)), path).to.equal(false));
    });

    it('returns false for empty or malformed input', () => {
      const bad = [
        '',
        null,
        undefined,
        'https://example.com/not-an-icon.png',
        'https://web.poecdn.com/gen/image/not-valid-base64!!/abc/x.png',
      ];

      bad.forEach((src) => expect(isPobImportable(src as string), String(src)).to.equal(false));
    });
  });

  // The blocks these find are stripped from the Copy-for-PoB paste: they aren't item text, and
  // PoB would import them as extra mods (see findPassiveDescriptions).
  describe('findPassiveDescriptions', () => {
    const popupWith = (contentHtml: string): HTMLElement => {
      const popup = window.document.createElement('div');
      popup.className = 'item-popup';
      popup.innerHTML = `<div class="item-popup__content">${contentHtml}</div>`;
      return popup;
    };

    // As the trade site renders an "Allocates Paragon" amulet: a class-less div holding the
    // notable's name, a blank line and the stats it grants.
    const PASSIVE_BLOCK =
      '<div><span style="color: var(--colour-augmented);">Paragon</span><br><br>+5% to Quality of all Skills<br>+5 to all Attributes</div>';
    // The red corruption line and the seller's price note are class-less too, but single-line.
    const CORRUPTED_LINE = '<div><span class="lc" style="color: var(--colour-unmet);">Corrupted</span></div>';
    const PRICE_NOTE = '<div>~price 650 divine</div>';

    it('finds the "Allocates …" notable stat block', () => {
      const popup = popupWith(PASSIVE_BLOCK);

      const found = findPassiveDescriptions(popup);

      expect(found.length).to.equal(1);
      expect(found[0].textContent).to.contain('+5 to all Attributes');
    });

    it('leaves the corruption line, the price note and the mod rows alone', () => {
      const popup = popupWith(`
        <div class="item-property item-popup__property">Amulet</div>
        <div class="item-mod item-mod--explicit">+84 to maximum Mana</div>
        <div class="item-mod item-mod--pseudo">+84 total maximum Mana</div>
        ${CORRUPTED_LINE}
        ${PRICE_NOTE}
      `);

      expect(findPassiveDescriptions(popup)).to.deep.equal([]);
    });

    it('picks out only the passive block when both it and the corruption line are present', () => {
      const popup = popupWith(`${PASSIVE_BLOCK}${CORRUPTED_LINE}${PRICE_NOTE}`);

      const found = findPassiveDescriptions(popup);

      expect(found.length).to.equal(1);
      expect(found[0].textContent).to.contain('Paragon');
    });

    it('returns nothing when the popup has no content container', () => {
      const popup = window.document.createElement('div');

      expect(findPassiveDescriptions(popup)).to.deep.equal([]);
    });
  });

  describe('enhance', () => {
    setupTest();

    let service: CopyItem;
    let container: HTMLDivElement;

    const buildRow = (artPath: string, {withApply = true} = {}): HTMLDivElement => {
      const row = window.document.createElement('div');
      row.setAttribute('bt-enhanced', '');
      const applyButton = withApply
        ? '<button class="btn btn-default bt-apply-stat-filter-button" style="top:100px;width:120px">Apply</button>'
        : '';
      row.innerHTML = `
        <div class="icon"><img src="${iconFor(artPath)}" /></div>
        <div class="item-popup"><div class="item-popup__content">${applyButton}</div></div>
      `;
      return row;
    };

    beforeEach(function () {
      service = this.owner.lookup('service:item-results/enhancers/copy-item');
      container = window.document.createElement('div');
      container.style.display = 'none';
      window.document.body.prepend(container);
    });

    afterEach(() => container.remove());

    it('injects exactly one Copy button (anchored to the Apply button) on an importable item', () => {
      const row = buildRow('2DItems/Armours/BodyArmours/Int/BodyInt1');
      container.appendChild(row);

      service.enhance(row);
      service.enhance(row); // second pass must not double-inject

      const buttons = container.querySelectorAll('.bt-copy-item-button');
      expect(buttons.length).to.equal(1);
      // It lives in the Apply button's container (placed bottom-left, mirroring Apply).
      expect(buttons[0].closest('.item-popup__content')).to.not.equal(null);
    });

    it('does not inject a button on a non-importable item (currency)', () => {
      const row = buildRow('2DItems/Currency/CurrencyRerollRare');
      container.appendChild(row);

      service.enhance(row);

      expect(container.querySelectorAll('.bt-copy-item-button').length).to.equal(0);
    });

    it('still injects one Copy button, on the bottom-left fallback bar, when there is no Apply button', () => {
      const row = buildRow('2DItems/Armours/BodyArmours/Int/BodyInt1', {withApply: false});
      container.appendChild(row);

      service.enhance(row);

      // Since 2.5.0 getCopyBar falls back to the card's bottom-left instead of anchoring to Apply, so
      // importable items with no filterable stats (e.g. an "Allocates …"-only jewel) still get PoB/CoE.
      expect(container.querySelectorAll('.bt-copy-item-button').length).to.equal(1);
      const bar = container.querySelector('.bt-copy-buttons') as HTMLElement;
      expect(bar.classList.contains('bt-copy-buttons--fallback')).to.equal(true);
      expect(bar.parentElement).to.equal(row.querySelector('.item-popup__content'));
    });
  });
});
