// Vendor
import {expect} from 'chai';
import {default as window} from 'ember-window-mock';
import {describe, it} from 'mocha';

// Subject
import {buildCraftOfExileText} from 'better-trading/services/item-results/enhancers/copy-craft-of-exile';

describe('Unit | Services | ItemResults | Enhancers | CopyCraftOfExile | buildCraftOfExileText', () => {
  // A mod row as the trade sites render it: the tier label on the left, the value span with the
  // stat id. `classes` are the row's modifier classes (a mod's own kind, see the enhancer).
  const mod = (classes: string[], label: string, text: string) =>
    `<div class="item-mod ${classes.map((name) => `item-mod--${name}`).join(' ')}">` +
    `<span class="lc l">${label}</span>` +
    `<span class="s lc" data-field="stat.${classes[0]}.stat_1">${text}</span>` +
    `</div>`;

  const ITEM_LEVEL = '<div class="item-property"><span class="s lc" data-field="ilvl">Item Level: 81</span></div>';
  const CORRUPTED_LINE = '<div><span class="lc">Corrupted</span></div>';
  const TWICE_CORRUPTED_LINE = '<div><span class="lc">Twice Corrupted</span></div>';

  const popup = (content: string, headerLines = ['Doom Loop', 'Sapphire Ring']): HTMLElement => {
    const element = window.document.createElement('div');
    element.className = 'item-popup';
    const header = headerLines.map((line) => `<div class="item-popup__header-line">${line}</div>`).join('');
    element.innerHTML = `<div class="item-popup__header">${header}</div><div class="item-popup__content">${content}</div>`;

    return element;
  };

  it('writes the implicit and the plain affixes of a rare item', () => {
    const text = buildCraftOfExileText(
      popup(
        ITEM_LEVEL +
          mod(['implicit'], '[20—30]', '+25% to Cold Resistance') +
          mod(['explicit'], 'P6 [65—84]', '+70 to maximum Life') +
          mod(['explicit'], 'S4 [21—25]', '+23% to Fire Resistance')
      )
    );

    expect(text).to.equal(
      [
        'Rarity: Rare',
        'Doom Loop',
        'Sapphire Ring',
        '--------',
        'Item Level: 81',
        '--------',
        '{ Implicit Modifier }',
        '+25% to Cold Resistance',
        '--------',
        '{ Prefix Modifier }',
        '+70 to maximum Life',
        '{ Suffix Modifier }',
        '+23% to Fire Resistance',
      ].join('\n')
    );
  });

  it('keeps fractured, crafted and desecrated affixes, in the order of the card', () => {
    const text = buildCraftOfExileText(
      popup(
        mod(['fractured'], 'P9 [55—64]', '+61 to maximum Mana') +
          mod(['explicit'], 'P6 [65—84]', '+70 to maximum Life') +
          mod(['desecrated'], 'S3 [25—27]', '+25 to Strength') +
          mod(['crafted'], 'S0 [10—15]', '14% increased Area of Effect')
      )
    );

    expect(text).to.equal(
      [
        'Rarity: Rare',
        'Doom Loop',
        'Sapphire Ring',
        '--------',
        '{ Prefix Modifier }',
        '+61 to maximum Mana',
        '{ Prefix Modifier }',
        '+70 to maximum Life',
        '{ Suffix Modifier }',
        '+25 to Strength',
        '{ Suffix Modifier }',
        '14% increased Area of Effect',
      ].join('\n')
    );
  });

  it('writes an affix once when its row carries two kinds', () => {
    const text = buildCraftOfExileText(popup(mod(['fractured', 'crafted'], 'P2 [20]', '+20% to Maximum Quality'))) || '';

    expect(text.split('+20% to Maximum Quality').length - 1).to.equal(1);
  });

  it('leaves out rows that hold no affix slot', () => {
    const text = buildCraftOfExileText(
      popup(
        mod(['rune'], '', '+12% to Fire Resistance') +
          mod(['enchant'], '', 'Allocates Blood Rush') +
          mod(['explicit'], 'P6 [65—84]', '+70 to maximum Life')
      )
    );

    expect(text).to.equal(
      ['Rarity: Rare', 'Doom Loop', 'Sapphire Ring', '--------', '{ Prefix Modifier }', '+70 to maximum Life'].join('\n')
    );
  });

  it('counts a locked affix when telling a magic item from a bare base', () => {
    const magic = buildCraftOfExileText(popup(mod(['fractured'], 'P9 [55—64]', '+61 to maximum Mana'), ['Sapphire Ring'])) || '';
    const normal = buildCraftOfExileText(popup('', ['Sapphire Ring'])) || '';

    expect(magic.split('\n')[0]).to.equal('Rarity: Magic');
    expect(normal.split('\n')[0]).to.equal('Rarity: Normal');
  });

  // Corruption is told from the item's own line, never from the card's text. Both markups are
  // tried because that text reads differently in each: the live page has no whitespace between
  // its elements ("…maximum LifeCorrupted"), pretty-printed markup has ("…Life\nCorrupted"), so a
  // search for the word misses a real corruption in the first and finds a false one in the second.
  [
    {markup: 'tight', arrange: (html: string) => html},
    {markup: 'spaced', arrange: (html: string) => html.replace(/></g, '>\n<')},
  ].forEach(({markup, arrange}) => {
    it(`does not call an item corrupted because one of its mods says the word (${markup} markup)`, () => {
      const text = buildCraftOfExileText(
        popup(
          arrange(
            mod(['explicit'], 'S2', 'Corrupted Blood cannot be inflicted on you') +
              mod(['explicit'], 'P6 [65—84]', '+70 to maximum Life')
          )
        )
      );

      expect(text).to.equal(
        [
          'Rarity: Rare',
          'Doom Loop',
          'Sapphire Ring',
          '--------',
          '{ Suffix Modifier }',
          'Corrupted Blood cannot be inflicted on you',
          '{ Prefix Modifier }',
          '+70 to maximum Life',
        ].join('\n')
      );
    });

    it(`ends with a Corrupted section when the item carries the corruption line (${markup} markup)`, () => {
      const life = mod(['explicit'], 'P6 [65—84]', '+70 to maximum Life');
      const corrupted = buildCraftOfExileText(popup(arrange(life + CORRUPTED_LINE))) || '';
      const twiceCorrupted = buildCraftOfExileText(popup(arrange(life + TWICE_CORRUPTED_LINE))) || '';

      expect(corrupted.endsWith('\n--------\nCorrupted')).to.be.true;
      expect(twiceCorrupted.endsWith('\n--------\nCorrupted')).to.be.true;
    });
  });

  it('returns nothing for a card without a header', () => {
    expect(buildCraftOfExileText(popup('', []))).to.equal(null);
  });
});
