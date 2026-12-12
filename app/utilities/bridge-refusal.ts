// Why the page-bridge (extension/page-bridge.js) turned down an in-place search although the trade
// app itself is there and readable: its Search button cannot be pressed right now. Nothing was
// written to the search, so the right answer is to tell the user — not to take a fallback that
// would search behind the trade app's back.
//   - 'busy': a search is still running, or the button is in its short cooldown after one.
//   - 'live': a live search is on (the site locks the form for as long as it runs).
export type BridgeRefusal = 'busy' | 'live';

export const BRIDGE_REFUSAL_MESSAGES: Record<BridgeRefusal, string> = {
  busy: 'item-results.in-place-search.busy',
  live: 'item-results.in-place-search.live',
};

// The `reason` field of a bridge reply, when it is one we know.
export const toBridgeRefusal = (reason: unknown): BridgeRefusal | null => {
  return reason === 'busy' || reason === 'live' ? reason : null;
};
