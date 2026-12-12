// Vendor
import {expect} from 'chai';
import {setupTest} from 'ember-mocha';
import {describe, it} from 'mocha';

describe('Unit | Locations | Poe2Panel', () => {
  setupTest();

  it('should be there for the router to look up by name', function () {
    expect(this.owner.lookup('location:poe2-panel')).to.be.an('object');
  });

  it('should keep the panel\'s page to itself, away from the address', function () {
    const location = this.owner.lookup('location:poe2-panel');
    const addressBefore = window.location.href;
    const entriesBefore = window.history.length;

    location.setURL('/about');

    expect(location.getURL()).to.equal('/about');
    expect(window.location.href).to.equal(addressBefore);
    expect(window.history.length).to.equal(entriesBefore);
  });

  it('should point the panel\'s links at the page the visitor is on, never at a page of the website', function () {
    const location = this.owner.lookup('location:poe2-panel');

    expect(location.formatURL('/')).to.equal('#');
    expect(location.formatURL('/about')).to.equal('#');
  });
});
