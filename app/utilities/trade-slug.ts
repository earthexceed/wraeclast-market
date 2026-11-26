// Types
import {TradeLocationStruct} from 'better-trading/types/trade-location';

// Since GGG rebuilt the trade site (Vue 3, 2026-11) the URL slug is no longer a short search id
// minted by the server when a search runs. It is the whole query — JSON, gzipped, base64url, a
// few hundred characters — and the site rewrites it after every edit of the search form. A gzip
// stream always opens with the same magic bytes, so such a slug always starts with "H4sI".
const COMPRESSED_SLUG_PREFIX = 'H4sI';

export const isCompressedSlug = (slug: string | null | undefined): boolean => {
  return Boolean(slug) && (slug as string).startsWith(COMPRESSED_SLUG_PREFIX);
};

// A league is stored as it appears in the URL ("poe2/Forbidden%20Rites"); only decode it for display.
const readableLeague = (league: string): string => {
  try {
    return decodeURIComponent(league);
  } catch (_error) {
    return league;
  }
};

// The one-line description of a trade location ("search/Legion/q1w2e3r4t5"). A classic id is short
// and tells searches apart, so it stays; a compressed slug is an unreadable blob, so it is left out.
export const describeTradeLocation = ({type, league, slug}: Pick<TradeLocationStruct, 'type' | 'league' | 'slug'>) => {
  const parts = [type, league ? readableLeague(league) : league];
  if (!isCompressedSlug(slug)) parts.push(slug);

  return parts.filter(Boolean).join('/');
};
