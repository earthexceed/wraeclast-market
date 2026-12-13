// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {default as window} from 'ember-window-mock';
import {beforeEach, afterEach, describe, it} from 'mocha';

// HTML Samples
import HundredChaosElement from 'better-trading/tests/html-samples/item-results/hundred-chaos';
import FlushDivineElement from 'better-trading/tests/html-samples/item-results/flush-divine';
import FractionDivineElement from 'better-trading/tests/html-samples/item-results/fraction-divine';

// Types
import EquivalentPricings from 'better-trading/services/item-results/enhancers/equivalent-pricings';
import ItemResult from 'better-trading/services/item-results/item-element';

describe('Unit | Services | ItemResults | Enhancers | EquivalentPricings', () => {
  setupTest();

  let service: EquivalentPricings;
  let itemElementService: ItemResult;
  let resultsContainer: HTMLDivElement;

  beforeEach(function () {
    service = this.owner.lookup('service:item-results/enhancers/equivalent-pricings');
    itemElementService = this.owner.lookup('service:item-results/item-element');

    service.chaosRatios = {
      'divine-orb': 150,
    };

    resultsContainer = window.document.createElement('div');
    resultsContainer.style.display = 'none';
    window.document.body.prepend(resultsContainer);
  });

  afterEach(() => {
    resultsContainer.remove();
  });

  describe('enhance', () => {
    it('should display the divine equivalence for valuable chaos items', () => {
      resultsContainer.insertAdjacentHTML('afterbegin', HundredChaosElement);
      const itemElement = resultsContainer.querySelector('div') as HTMLDivElement;
      const parsedItem = itemElementService.parseElement(itemElement);
      service.enhance(itemElement, parsedItem);

      const priceElement = resultsContainer.querySelector('.details .price') as HTMLDivElement;
      expect(priceElement.innerText.trim()).to.equal('Exact Price: 100×Chaos Orb=0.7×');
      expect(priceElement.innerHTML.trim()).to.equal(
        '<span data-field="price" class="s sorted sorted-asc"><span class="price-label fixed-price">Exact Price:</span><br> <span>100</span><span>×</span><span class="currency-text currency-image"><img src="https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyRerollRare.png?v=c60aa876dd6bab31174df91b1da1b4f9" alt="chaos" title="chaos"><span>Chaos Orb</span></span></span><span class="bt-equivalent-pricings bt-equivalent-pricings-equivalent"><span><span class="bt-equivalent-pricings-equals">=</span>0.7×<img src="https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyModValues.png" alt="divine"></span></span>'
      );
    });

    it('should display the chaos equivalence for non-chaos items', () => {
      resultsContainer.insertAdjacentHTML('afterbegin', FlushDivineElement);
      const itemElement = resultsContainer.querySelector('div') as HTMLDivElement;
      const parsedItem = itemElementService.parseElement(itemElement);
      service.enhance(itemElement, parsedItem);

      const priceElement = resultsContainer.querySelector('.details .price') as HTMLDivElement;
      expect(priceElement.innerText.trim()).to.equal('Exact Price: 1×Divine Orb=150×');
      expect(priceElement.innerHTML.trim()).to.equal(
        '<span data-field="price" class="s sorted sorted-asc"><span class="price-label buyout-price">Exact Price:</span><br> <span>1</span><span>×</span><span class="currency-text currency-image"><img src="https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyAddModToRare.png?v=1745ebafbd533b6f91bccf588ab5efc5" alt="exa" title="exa"><span>Divine Orb</span></span></span><span class="bt-equivalent-pricings bt-equivalent-pricings-equivalent"><span><span class="bt-equivalent-pricings-equals">=</span>150×<img src="https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyRerollRare.png" alt="chaos"></span></span>'
      );
    });

    it('should display PoE2 equivalents for the other reference currencies', () => {
      service.chaosRatios = null;
      service.poe2Ratios = {
        'exalted-orb': {value: 1, icon: 'https://cdn/exalted.png'},
        'divine-orb': {value: 200, icon: 'https://cdn/divine.png'},
        'chaos-orb': {value: 0.5, icon: 'https://cdn/chaos.png'},
        'orb-of-annulment': {value: 10, icon: 'https://cdn/annul.png'},
      };

      resultsContainer.insertAdjacentHTML('afterbegin', FlushDivineElement);
      const itemElement = resultsContainer.querySelector('div') as HTMLDivElement;
      const parsedItem = itemElementService.parseElement(itemElement);
      service.enhance(itemElement, parsedItem);

      const priceElement = resultsContainer.querySelector('.details .price') as HTMLDivElement;
      // priced at 1 Divine (=200 reference units): show Exalted, Chaos, Annulment, skip Divine
      expect(priceElement.innerText.trim()).to.equal('Exact Price: 1×Divine Orb≈200×=400×=20×');
    });

    describe('a price on a Path of Exile 2 page', () => {
      const RATIOS_WITH_IDS = {
        'exalted-orb': {value: 1, icon: 'https://cdn/exalted.png', id: 'exalted'},
        'divine-orb': {value: 200, icon: 'https://cdn/divine.png', id: 'divine'},
        'chaos-orb': {value: 0.5, icon: 'https://cdn/chaos.png', id: 'chaos'},
        'orb-of-annulment': {value: 10, icon: 'https://cdn/annul.png', id: 'annul'},
      };
      // The sample's price is `<img alt="exa" title="exa"><span>Divine Orb</span>`.
      const priceMarkup = (id: string, name: string) =>
        FlushDivineElement.replace(
          'alt="exa" title="exa"><span>Divine Orb</span>',
          `alt="${id}" title="${id}"><span>${name}</span>`
        );

      const enhanced = (markup: string): string => {
        resultsContainer.insertAdjacentHTML('afterbegin', markup);
        const itemElement = resultsContainer.querySelector('div') as HTMLDivElement;
        service.enhance(itemElement, itemElementService.parseElement(itemElement));

        return (resultsContainer.querySelector('.details .price') as HTMLDivElement).innerText.trim();
      };

      beforeEach(function () {
        const tradeLocation = this.owner.lookup('service:trade-location');
        Object.defineProperty(tradeLocation, 'version', {value: '2', configurable: true});
        service.chaosRatios = null;
        service.poe2Ratios = RATIOS_WITH_IDS;
      });

      it('should read the currency id of the price', () => {
        resultsContainer.insertAdjacentHTML('afterbegin', priceMarkup('divine', 'Divine Orb'));
        const {price} = itemElementService.parseElement(resultsContainer.querySelector('div') as HTMLDivElement);

        expect(price.currencyId).to.equal('divine');
        expect(price.currencySlug).to.equal('divine-orb');
      });

      it('should convert a price whose currency name is not in English, by the currency id', () => {
        // 1 Divine (= 200 reference units): Exalted, Chaos, Annulment — and no Divine pill.
        expect(enhanced(priceMarkup('divine', 'Göttliche Sphäre'))).to.equal(
          'Exact Price: 1×Göttliche Sphäre≈200×=400×=20×'
        );
      });

      it('should trust the id over the name', () => {
        // 1 Exalted: Divine is under 0.1 and gets no pill, Chaos and Annulment do.
        expect(enhanced(priceMarkup('exalted', 'Divine Orb'))).to.equal('Exact Price: 1×Divine Orb≈2×=0.1×');
      });

      it('should fall back to the name when the id is unknown or the ratios carry no ids', () => {
        expect(enhanced(priceMarkup('some-new-id', 'Divine Orb'))).to.equal('Exact Price: 1×Divine Orb≈200×=400×=20×');

        resultsContainer.innerHTML = '';
        service.poe2Ratios = {
          'exalted-orb': {value: 1, icon: 'https://cdn/exalted.png'},
          'divine-orb': {value: 200, icon: 'https://cdn/divine.png'},
        };
        expect(enhanced(priceMarkup('divine', 'Divine Orb'))).to.equal('Exact Price: 1×Divine Orb≈200×');
      });

      it('should show nothing for a currency poe.ninja has no rate for', () => {
        expect(enhanced(priceMarkup('mirror', 'Mirror of Kalandra'))).to.equal('Exact Price: 1×Mirror of Kalandra');
      });
    });

    it('should not use the currency id on a Path of Exile 1 page', function () {
      // Path of Exile 1 ids are not poe.ninja's: there the sample's "exa" must stay unused.
      service.chaosRatios = null;
      service.poe2Ratios = {
        'exalted-orb': {value: 1, icon: 'https://cdn/exalted.png', id: 'exa'},
        'divine-orb': {value: 200, icon: 'https://cdn/divine.png', id: 'divine'},
        'chaos-orb': {value: 0.5, icon: 'https://cdn/chaos.png', id: 'chaos'},
      };
      const tradeLocation = this.owner.lookup('service:trade-location');
      Object.defineProperty(tradeLocation, 'version', {value: '1', configurable: true});

      resultsContainer.insertAdjacentHTML('afterbegin', FlushDivineElement);
      const itemElement = resultsContainer.querySelector('div') as HTMLDivElement;
      service.enhance(itemElement, itemElementService.parseElement(itemElement));

      // Priced by its name, Divine Orb (= 200): Exalted and Chaos pills, not "1 Exalted = …".
      const priceElement = resultsContainer.querySelector('.details .price') as HTMLDivElement;
      expect(priceElement.innerText.trim()).to.equal('Exact Price: 1×Divine Orb≈200×=400×');
    });

    it('should also display the non-chaos fraction if the result is not flush', () => {
      resultsContainer.insertAdjacentHTML('afterbegin', FractionDivineElement);
      const itemElement = resultsContainer.querySelector('div') as HTMLDivElement;
      const parsedItem = itemElementService.parseElement(itemElement);
      service.enhance(itemElement, parsedItem);

      const priceElement = resultsContainer.querySelector('.details .price') as HTMLDivElement;
      expect(priceElement.innerText.trim()).to.equal('Exact Price: 1.1×Divine Orb=165×=1×+15×');
      expect(priceElement.innerHTML.trim()).to.equal(
        '<span data-field="price" class="s sorted sorted-asc"><span class="price-label fixed-price">Exact Price:</span><br> <span>1.1</span><span>×</span><span class="currency-text currency-image"><img src="https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyAddModToRare.png?v=1745ebafbd533b6f91bccf588ab5efc5" alt="exa" title="exa"><span>Divine Orb</span></span></span><span class="bt-equivalent-pricings bt-equivalent-pricings-equivalent"><span><span class="bt-equivalent-pricings-equals">=</span>165×<img src="https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyRerollRare.png" alt="chaos"></span></span><span class="bt-equivalent-pricings bt-equivalent-pricings-chaos-fraction"><span><span class="bt-equivalent-pricings-equals">=</span>1×<img src="https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyAddModToRare.png?v=1745ebafbd533b6f91bccf588ab5efc5" alt="exa">+15×<img src="https://web.poecdn.com/image/Art/2DItems/Currency/CurrencyRerollRare.png" alt="chaos"></span></span>'
      );
    });
  });
});
