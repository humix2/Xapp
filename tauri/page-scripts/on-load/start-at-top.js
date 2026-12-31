// Starts a freshly loaded column at the very top.
//
// X's virtualized list compensates when its rows move: inject.css hides the
// page header, the list ends up higher than X expected, and X scrolls down
// by the header's height (55px on 話題を検索, 72px on 通知) to "keep the
// place". So small scrolls nobody asked for are undone right after loading.
//
// Only for a moment: it stops at the user's first input, or SETTLE_MS after
// the first row shows up. It must be over well before the first automatic
// diff update (1 min at the earliest), which scrolls the page on purpose.
(() => {
  const SETTLE_MS = 3000;
  const GIVE_UP_MS = 45000; // no rows at all, e.g. the login page
  const MAX_SHIFT = 200; // more than a header: a restored position, leave it

  const USER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const listen = { capture: true, passive: true };

  // Scroll events come before the frame is painted, so the shift never shows.
  const onScroll = () => {
    if (scrollY > 0 && scrollY <= MAX_SHIFT) scrollTo(0, 0);
  };
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    removeEventListener('scroll', onScroll, listen);
    USER_INPUT.forEach((e) => removeEventListener(e, stop, listen));
  };

  let timer = setTimeout(stop, GIVE_UP_MS);
  const observer = new MutationObserver(() => {
    if (!document.querySelector('[data-testid="cellInnerDiv"], li[data-key]')) return;
    observer.disconnect();
    clearTimeout(timer);
    timer = setTimeout(stop, SETTLE_MS);
  });
  observer.observe(document, { childList: true, subtree: true });
  addEventListener('scroll', onScroll, listen);
  USER_INPUT.forEach((e) => addEventListener(e, stop, listen));
})();
