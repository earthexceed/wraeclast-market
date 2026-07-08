import window from 'ember-window-mock';

// Both copy enhancers (Copy-for-PoB, Copy-for-CoE) drop their button into one absolutely-
// positioned flex bar, so the buttons sit side by side (compact) and can be repositioned as a
// single unit. Created by whichever enhancer runs first; the other reuses it.
//
// The bar lives at the card's bottom-left (left:6px from the stylesheet), just below the item's
// last line — the same spot every result uses. Normally it anchors to the Apply button
// (apply-stat-filter runs earlier and appends it to `.item-popup__content`), taking its `top`. But
// some PoB-importable items carry NO filterable stat mods — a unique jewel whose only lines are
// "Allocates …" enchant mods (Megalomaniac, Grand Spectrum, Delirium jewels), or an implicit-only
// item — so no Apply button renders. Those items are still worth copying, so we fall back to
// placing the bar at the SAME bottom-left spot ourselves, positioned just below the card's last
// content line, so the copy buttons stay where users expect them.
export const getCopyBar = (itemElement: HTMLElement): HTMLElement => {
  const applyButton = itemElement.querySelector<HTMLElement>('.bt-apply-stat-filter-button');
  // The Apply button is appended into `.item-popup__content`, so that's the shared container for
  // both cases; fall back to it directly (or the item) when there's no Apply button.
  const content = itemElement.querySelector<HTMLElement>('.item-popup__content');
  const anchor = applyButton && applyButton.parentElement ? applyButton : null;
  const container: HTMLElement = (anchor && (anchor.parentElement as HTMLElement)) || content || itemElement;

  const existing = container.querySelector<HTMLElement>('.bt-copy-buttons');
  if (existing) return existing;

  const bar = window.document.createElement('div');
  bar.className = 'bt-copy-buttons';

  if (anchor) {
    // Anchor to the Apply button: same vertical height (its bottom-left twin).
    bar.style.top = `${parseFloat(anchor.style.top) || anchor.offsetTop}px`;
  } else {
    // No Apply button: position the bar ourselves at the card's bottom-left, just below the last
    // content line — mirroring where the Apply-anchored bar lands so copy buttons stay consistent.
    bar.classList.add('bt-copy-buttons--fallback');
    if (window.getComputedStyle(container).position === 'static') container.style.position = 'relative';
    const lastLine = Array.from(container.children)
      .reverse()
      .find((child) => (child.textContent || '').trim().length > 0);
    const containerTop = container.getBoundingClientRect().top;
    const belowTop = lastLine ? lastLine.getBoundingClientRect().bottom : container.getBoundingClientRect().bottom;
    bar.style.top = `${belowTop - containerTop + 4}px`;
  }

  container.appendChild(bar);
  return bar;
};
