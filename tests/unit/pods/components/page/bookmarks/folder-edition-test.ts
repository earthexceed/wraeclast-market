// Vendor
import {expect} from 'chai';
import {describe, it} from 'mocha';

// Components
import {iconLabel} from 'better-trading/pods/components/page/bookmarks/folder-edition/component';

// Types
import {
  BookmarksFolderAscendancyPoE2DuelistIcon,
  BookmarksFolderAscendancyPoE2MonkIcon,
  BookmarksFolderAscendancyPoE2ShadowIcon,
  BookmarksFolderAscendancyShadowIcon,
} from 'better-trading/types/bookmarks';

describe('Unit | Components | Page | Bookmarks | FolderEdition', () => {
  describe('iconLabel', () => {
    it('should name the Duelist and Shadow ascendancies of Path of Exile 2 as the game does', () => {
      expect(iconLabel(BookmarksFolderAscendancyPoE2DuelistIcon.MASTER_AT_ARMS)).to.equal('Master at Arms');
      expect(iconLabel(BookmarksFolderAscendancyPoE2DuelistIcon.KNIGHT)).to.equal('Knight');
      expect(iconLabel(BookmarksFolderAscendancyPoE2ShadowIcon.ASSASSIN)).to.equal('Assassin');
      expect(iconLabel(BookmarksFolderAscendancyPoE2ShadowIcon.INFILTRATOR)).to.equal('Infiltrator');
    });

    it('should keep connecting words in lower case', () => {
      expect(iconLabel(BookmarksFolderAscendancyPoE2MonkIcon.ACOLYTE_OF_CHAYULA)).to.equal('Acolyte of Chayula');
    });

    it('should name a Path of Exile 1 ascendancy without a game prefix', () => {
      expect(iconLabel(BookmarksFolderAscendancyShadowIcon.ASSASSIN)).to.equal('Assassin');
    });
  });
});
