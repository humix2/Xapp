// Diff update page script — a straight port of diffUpdateJS() in the
// Electron renderer.js (see the long comment there for how X behaves).
// args.phase: 'detect' | 'insert'.
//
// X's rebuilt site (2026-12-31, posts are li[data-key]) works differently:
// scrolling to the top no longer asks for new posts, only the "." key does.
// X then shows its "N 件のポストを表示" row at the top. So there 'detect' only
// notes the position and answers 'pending', which makes the shell press ".",
// and 'insert' waits for the row (or for new rows put in directly).
async (args) => {
  const PHASE = args && args.phase;
  const WORDED_RE = /新しい.{0,4}ポスト|new posts?/i;
  const COUNT_RE = /^\d[\d,]*\s*(件の)?\s*(新しい)?\s*(ポスト|post)/i;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const labelOf = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim();
  const REBUILT = !!document.querySelector('html[data-app-env] li[data-key]');
  const findRow = () => document.querySelector('li[data-key="leading-row"] button') || Array.from(document.querySelectorAll('[data-testid="cellInnerDiv"] [role="button"], [data-testid="cellInnerDiv"] button'))
    .find((el) => {
      if (el.closest('article')) return false;
      const label = labelOf(el);
      return label.length <= 40 && (COUNT_RE.test(label) || WORDED_RE.test(label));
    });
  const pendingSignal = () => Array.from(document.querySelectorAll('button[aria-label], [role="button"][aria-label]'))
    .some((el) => !el.closest('article') && WORDED_RE.test(el.getAttribute('aria-label')) && el.getAttribute('aria-hidden') !== 'true');

  const scroller = document.scrollingElement || document.documentElement;
  let beforeTop = scroller.scrollTop;
  let beforeHeight = scroller.scrollHeight;
  const permalinkOf = (article) => {
    const t = article.querySelector('a[href*="/status/"] time');
    const a = t && t.closest('a');
    if (a) return a.getAttribute('href');
    const cell = article.closest('li[data-key]'); // rebuilt site
    return cell ? cell.dataset.key : null;
  };
  let anchor = (() => {
    for (const art of document.querySelectorAll('article')) {
      const r = art.getBoundingClientRect();
      if (r.bottom <= 0 || !r.height) continue;
      const href = permalinkOf(art);
      if (href) return { href, top: r.top };
    }
    return null;
  })();
  // The user's own scrolling (kept across the two phases). `moves` counts
  // it; `delta` adds up how far it was meant to go since the update began.
  const input = window.__xdeckUserScroll || (window.__xdeckUserScroll = (() => {
    const seen = { moves: 0, delta: 0 };
    const add = (delta) => { seen.moves++; seen.delta += delta; };
    const on = (type, fn) => window.addEventListener(type, fn, { capture: true, passive: true });
    on('wheel', (e) => {
      if (e.ctrlKey || e.shiftKey || !e.deltaY) return;
      add(e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1));
    });
    on('touchmove', () => add(0));
    // The scrollbar, or the middle button's autoscroll.
    on('pointerdown', (e) => { if (e.button === 1 || e.clientX >= document.documentElement.clientWidth) add(0); });
    on('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input, textarea, [contenteditable="true"]')) return;
      const page = innerHeight * 0.9;
      const step = {
        ArrowUp: -40, ArrowDown: 40, PageUp: -page, PageDown: page, Home: -1e9, End: 0, ' ': e.shiftKey ? -page : page,
      }[e.key];
      if (step !== undefined) add(step);
    });
    return seen;
  })());
  if (PHASE === 'detect') input.delta = 0;
  // Called once the update is through and the position is about to be put
  // back. What was scrolled meanwhile (X had the column at the top) is added
  // to where it was; from here on, any scrolling ends the pinning — it would
  // otherwise pull the column back from under the user.
  let movesAtPin = null;
  const startPinning = () => {
    beforeTop += input.delta;
    if (anchor) anchor = { ...anchor, top: anchor.top - input.delta };
    input.delta = 0;
    movesAtPin = input.moves;
  };
  const pin = () => {
    if (input.moves !== movesAtPin) return;
    const art = anchor && Array.from(document.querySelectorAll('article')).find((a) => permalinkOf(a) === anchor.href);
    if (art) {
      const diff = art.getBoundingClientRect().top - anchor.top;
      if (Math.abs(diff) > 1) scroller.scrollTop += diff;
    } else if (anchor || beforeTop >= 5) {
      scroller.scrollTop = beforeTop + Math.max(0, scroller.scrollHeight - beforeHeight);
    }
  };
  const origScrollTo = window.scrollTo;
  const origScroll = window.scroll;
  const muteScroll = () => { window.scrollTo = () => {}; window.scroll = () => {}; };
  const unmuteScroll = () => { window.scrollTo = origScrollTo; window.scroll = origScroll; };

  // Taking in new posts (the "." key above all) makes X focus the top post,
  // and as that counts as keyboard use, it gets a selection-like frame. Drop
  // that focus before it's painted; a post focused before the update keeps it.
  const focusedBefore = document.activeElement;
  const dropPostFocus = () => queueMicrotask(() => {
    const el = document.activeElement;
    if (el && el !== focusedBefore && el.matches('article, [data-navigation-stop]')) el.blur();
  });
  const withoutPostFocus = async (work) => {
    document.addEventListener('focusin', dropPostFocus);
    try {
      return await work();
    } finally {
      document.removeEventListener('focusin', dropPostFocus);
    }
  };

  const clickAndPin = (row) => withoutPostFocus(async () => {
    const label = labelOf(row);
    muteScroll();
    startPinning();
    try {
      row.click();
      pin();
      const timer = setInterval(pin, 50);
      await sleep(1500);
      clearInterval(timer);
    } finally {
      unmuteScroll();
    }
    pin();
    return { result: 'clicked', label };
  });

  if (REBUILT && PHASE === 'detect') {
    window.__xdeckBeforeUpdate = { beforeTop, beforeHeight, anchor };
    if (beforeTop > 0) {
      // The row is only rendered at the top.
      scroller.scrollTop = 0;
      await sleep(150);
    }
    const waiting = findRow();
    if (waiting) return { ...(await clickAndPin(waiting)), newCount: parseInt(labelOf(waiting), 10) || 0 };
    return { result: 'pending' };
  }

  if (REBUILT && PHASE === 'insert') return withoutPostFocus(async () => {
    ({ beforeTop, beforeHeight, anchor } = window.__xdeckBeforeUpdate || { beforeTop, beforeHeight, anchor });
    const start = performance.now();
    const keys = () => Array.from(document.querySelectorAll('li[data-key]'))
      .map((li) => li.dataset.key).filter((k) => /^(tweet|notification|home-conversation)-/.test(k));
    const known = new Set(keys());
    const answeredAt = () => {
      const e = performance.getEntriesByType('resource')
        .find((r) => r.startTime >= start && /\/graphql\/[^/]+\/\w*(Timeline|Notifications|Search|Explore)/i.test(r.name));
      return e ? e.responseEnd : 0;
    };
    let result = null;
    for (;;) {
      await sleep(50);
      const row = findRow();
      if (row) {
        const newCount = parseInt(labelOf(row), 10) || 0;
        return { ...(await clickAndPin(row)), fetchInfo: 'fetched', newCount };
      }
      const now = keys();
      const added = now.findIndex((k) => known.has(k));
      if (added > 0) { result = { result: 'clicked', fetchInfo: 'fetched', newCount: added }; break; }
      // Searches get their whole list replaced; on a fast one nothing of
      // what was at the top is left (how many are new is then unknown,
      // and there may be no post to pin: stay at the same offset).
      if (added < 0 && known.size && now.length) { beforeHeight = Infinity; result = { result: 'clicked', fetchInfo: 'fetched' }; break; }
      const answered = answeredAt();
      const waited = performance.now() - start;
      if (answered && performance.now() - answered > 1000) { result = { result: 'none', fetchInfo: 'fetched' }; break; }
      if (!answered && waited > 6000) { result = { result: 'none', fetchInfo: 'no-fetch' }; break; }
    }
    // Back to where the column was ("." goes to the top).
    startPinning();
    if (result.result === 'none') {
      scroller.scrollTop = beforeTop;
      // Nothing went in above, so if the anchor is gone (話題を検索 swaps its
      // contents) pin() shouldn't add the change in height either.
      beforeHeight = Infinity;
    }
    for (let i = 0; i < 10; i++) { pin(); await sleep(50); }
    return result;
  });

  if (PHASE === 'insert') return withoutPostFocus(async () => {
    muteScroll();
    let row = null;
    try {
      for (let w = 0; !row && w < 3000; w += 100) { await sleep(100); row = findRow(); }
    } finally {
      unmuteScroll();
    }
    if (row) return clickAndPin(row);
    startPinning();
    pin();
    return { result: 'pending' };
  });

  // PHASE === 'detect'
  const shownIds = new Set();
  const collectShown = () => {
    for (const a of document.querySelectorAll('article a[href*="/status/"]')) {
      const m = a.getAttribute('href').match(/\/status\/(\d+)/);
      if (m) shownIds.add(m[1]);
    }
  };
  collectShown();
  let newCount = 0;
  const newIds = [];
  // Only posts above everything already shown are new. Search (and other)
  // timelines answer with TimelineClearCache + the whole timeline, whose
  // lower part is older posts that X's virtualized list simply hasn't
  // rendered — those aren't in the DOM but aren't new either. So walk the
  // entries top-down and stop at the first one that's on screen.
  // A repost's entryId is the repost's own id, while the DOM links to the
  // original, so the original's id is matched too (and reported instead).
  const TWEET_ENTRY = /(?:^|-)tweet-(\d+)$/;
  const tweetsOf = (data) => {
    const entries = [];
    const findEntries = (o) => {
      if (!o || typeof o !== 'object') return;
      if (o.type === 'TimelineAddEntries' && Array.isArray(o.entries)) { entries.push(...o.entries); return; }
      for (const k in o) findEntries(o[k]);
    };
    findEntries(data);
    const tweets = [];
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      const m = typeof o.entryId === 'string' && !o.entryId.includes('promoted') && o.entryId.match(TWEET_ENTRY);
      if (m) {
        let original = null;
        const findOriginal = (x) => {
          if (original || !x || typeof x !== 'object') return;
          const r = x.retweeted_status_result && x.retweeted_status_result.result;
          if (r) { original = r.rest_id || (r.tweet && r.tweet.rest_id) || null; return; }
          for (const k in x) findOriginal(x[k]);
        };
        findOriginal(o);
        tweets.push({ id: m[1], original });
        return;
      }
      for (const k in o) walk(o[k]);
    };
    walk(entries);
    return entries.length ? tweets : null;
  };
  const countNew = (text) => {
    let tweets = null;
    try { tweets = tweetsOf(JSON.parse(text)); } catch { /* not JSON: fall back to the raw text */ }
    if (!tweets) {
      tweets = Array.from(text.matchAll(/"entryId":"([^"]+)"/g))
        .filter((m) => !m[1].includes('promoted'))
        .map((m) => m[1].match(TWEET_ENTRY)).filter(Boolean)
        .map((m) => ({ id: m[1], original: null }));
    }
    const seen = new Set();
    for (const { id, original } of tweets) {
      if (shownIds.has(id) || (original && shownIds.has(original))) break;
      const shownAs = original || id;
      if (seen.has(shownAs)) continue;
      seen.add(shownAs);
      newCount++;
      newIds.push(shownAs);
    }
  };
  const countable = !location.pathname.startsWith('/notifications');
  let row = findRow();
  let fetchInfo = 'already-shown';
  if (!row) {
    let started = 0;
    let finished = 0;
    const OX = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u, ...rest) {
      if (/graphql\/[^/]+\/\w*(Timeline|Notifications|Search)/i.test(String(u))) {
        started++;
        this.addEventListener('loadend', () => {
          finished++;
          try {
            const text = typeof this.response === 'string' ? this.response
              : this.responseType === '' || this.responseType === 'text' ? this.responseText
              : JSON.stringify(this.response);
            countNew(text || '');
          } catch { /* unreadable response: leave the count as is */ }
        }, { once: true });
      }
      return OX.call(this, m, u, ...rest);
    };
    try {
      scroller.scrollTop = beforeTop + 300;
      window.dispatchEvent(new Event('scroll'));
      for (let w = 0; !started && w < 1500; w += 100) await sleep(100);
      scroller.scrollTop = 0;
      window.dispatchEvent(new Event('scroll'));
      for (let w = 0; !started && w < 2500; w += 100) await sleep(100);
      // Now at the top (and X's answer not in yet): the posts up here count
      // as shown too, in case the column had been scrolled far down.
      collectShown();
      if (started) {
        for (let w = 0; finished < started && w < 5000; w += 100) await sleep(100);
        if (newCount || !countable) for (let w = 0; !(row = findRow()) && w < 1000; w += 100) await sleep(100);
      }
    } finally {
      XMLHttpRequest.prototype.open = OX;
    }
    fetchInfo = started ? (finished >= started ? 'fetched' : 'fetch-pending') : 'no-fetch';
    row = row || findRow();
  }
  if (row) return { ...(await clickAndPin(row)), fetchInfo, newCount };
  startPinning();
  scroller.scrollTop = beforeTop;
  pin();
  const pending = countable ? fetchInfo === 'fetched' && newCount > 0 : pendingSignal();
  return { result: pending ? 'pending' : 'none', fetchInfo, newCount, newIds };
}
