// ⤒ button.
() => {
  const scroller = document.scrollingElement || document.documentElement;
  // Tells a running diff update not to pull the column back (diff-update.js).
  const input = window.__xdeckUserScroll;
  if (input) { input.moves++; input.delta = -1e9; }
  scroller.scrollTo({ top: 0, behavior: 'smooth' });
  return true;
}
