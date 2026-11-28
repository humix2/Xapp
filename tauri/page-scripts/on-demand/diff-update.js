// Diff update page script — a straight port of diffUpdateJS() in the
// Electron renderer.js (see the long comment there for how X behaves).
// args.phase: 'detect' | 'insert'.
async (args) => {
  const PHASE = args && args.phase;
  const WORDED_RE = /新しい.{0,4}ポスト|new posts?/i;
  const COUNT_RE = /^\d[\d,]*\s*(件の)?\s*(新しい)?\s*(ポスト|post)/i;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const labelOf = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim();
  const findRow = () => Array.from(document.querySelectorAll('[data-testid="cellInnerDiv"] [role="button"], [data-testid="cellInnerDiv"] button'))
    .find((el) => {
      if (el.closest('article')) return false;
      const label = labelOf(el);
      return label.length <= 40 && (COUNT_RE.test(label) || WORDED_RE.test(label));
    });
  const pendingSignal = () => Array.from(document.querySelectorAll('button[aria-label], [role="button"][aria-label]'))
    .some((el) => !el.closest('article') && WORDED_RE.test(el.getAttribute('aria-label')) && el.getAttribute('aria-hidden') !== 'true');

  const scroller = document.scrollingElement || document.documentElement;
  const beforeTop = scroller.scrollTop;
  const beforeHeight = scroller.scrollHeight;
  const permalinkOf = (article) => {
    const t = article.querySelector('a[href*="/status/"] time');
    const a = t && t.closest('a');
    return a ? a.getAttribute('href') : null;
  };
  const anchor = (() => {
    for (const art of document.querySelectorAll('article')) {
      const r = art.getBoundingClientRect();
      if (r.bottom <= 0) continue;
      const href = permalinkOf(art);
      if (href) return { href, top: r.top };
    }
    return null;
  })();
  const pin = () => {
    const art = anchor && Array.from(document.querySelectorAll('article')).find((a) => permalinkOf(a) === anchor.href);
    if (art) {
      const diff = art.getBoundingClientRect().top - anchor.top;
      if (Math.abs(diff) > 1) scroller.scrollTop += diff;
    } else {
      scroller.scrollTop = beforeTop + Math.max(0, scroller.scrollHeight - beforeHeight);
    }
  };
  const origScrollTo = window.scrollTo;
  const origScroll = window.scroll;
  const muteScroll = () => { window.scrollTo = () => {}; window.scroll = () => {}; };
  const unmuteScroll = () => { window.scrollTo = origScrollTo; window.scroll = origScroll; };

  const clickAndPin = async (row) => {
    const label = labelOf(row);
    muteScroll();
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
  };

  if (PHASE === 'insert') {
    muteScroll();
    let row = null;
    try {
      for (let w = 0; !row && w < 3000; w += 100) { await sleep(100); row = findRow(); }
    } finally {
      unmuteScroll();
    }
    if (row) return clickAndPin(row);
    pin();
    return { result: 'pending' };
  }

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
  scroller.scrollTop = beforeTop;
  pin();
  const pending = countable ? fetchInfo === 'fetched' && newCount > 0 : pendingSignal();
  return { result: pending ? 'pending' : 'none', fetchInfo, newCount, newIds };
}
