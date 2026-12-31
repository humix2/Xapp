// Keeps the timeline where it was across video fullscreen.
//
// Fullscreen stretches the column's webview over the whole window
// (fullscreen.rs), so X lays the timeline out again at that width, and
// again when the column shrinks back — the virtualized list's measured
// heights change and the posts end up somewhere else.
//
// So the visible posts' positions are noted right before fullscreen starts
// (on every pointerdown/keydown — the click on the fullscreen button comes
// first — and on scroll), and once fullscreen ends, the post with the video
// (or else the first one that was on screen) is pinned back to where it was
// while the layout settles. Any scrolling by the user stops the pinning.
(() => {
  if (window.__xdeckKeepPositionInstalled) return;
  window.__xdeckKeepPositionInstalled = true;

  const scroller = () => document.scrollingElement || document.documentElement;
  const permalinkOf = (article) => {
    const t = article.querySelector('a[href*="/status/"] time');
    const a = t && t.closest('a');
    if (a) return a.getAttribute('href');
    const row = article.closest('li[data-key]'); // rebuilt site
    return row ? row.dataset.key : null;
  };

  // Visible posts: permalink → top (viewport px), plus scrollTop.
  let snapshot = null;
  const takeSnapshot = () => {
    if (document.fullscreenElement) return;
    const tops = new Map();
    let first = null;
    for (const art of document.querySelectorAll('article')) {
      const r = art.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= innerHeight) continue;
      const href = permalinkOf(art);
      if (!href) continue;
      tops.set(href, r.top);
      if (!first) first = href;
    }
    snapshot = { tops, first, scrollTop: scroller().scrollTop };
  };

  let scrollQueued = false;
  addEventListener('scroll', () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => { scrollQueued = false; takeSnapshot(); });
  }, { passive: true });
  addEventListener('pointerdown', takeSnapshot, true);
  addEventListener('keydown', takeSnapshot, true);

  // Set when fullscreen starts: which post to bring back, and where.
  let target = null;
  let pinning = 0;

  const stopPinning = () => { pinning++; };
  const restore = () => {
    if (!target) return;
    const { href, top, scrollTop } = target;
    target = null;
    const run = ++pinning;
    const pin = () => {
      const art = Array.from(document.querySelectorAll('article')).find((a) => permalinkOf(a) === href);
      if (art) {
        const diff = art.getBoundingClientRect().top - top;
        if (Math.abs(diff) > 1) scroller().scrollTop += diff;
      } else {
        // Unmounted by X's virtualization: get near, so it renders again.
        scroller().scrollTop = scrollTop;
      }
    };
    const userScroll = ['wheel', 'touchstart', 'keydown', 'mousedown'];
    userScroll.forEach((e) => addEventListener(e, stopPinning, { capture: true, once: true, passive: true }));
    const started = performance.now();
    const tick = () => {
      if (run !== pinning) return;
      pin();
      if (performance.now() - started < 2000) requestAnimationFrame(tick);
      else userScroll.forEach((e) => removeEventListener(e, stopPinning, { capture: true }));
    };
    tick();
  };

  document.addEventListener('fullscreenchange', () => {
    const el = document.fullscreenElement;
    if (el) {
      const art = el.closest('article');
      const href = art && permalinkOf(art);
      const snap = snapshot;
      if (!snap) return;
      const key = href && snap.tops.has(href) ? href : snap.first;
      target = key ? { href: key, top: snap.tops.get(key), scrollTop: snap.scrollTop } : null;
    } else {
      restore();
    }
  });
})();
