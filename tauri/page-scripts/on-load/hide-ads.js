// Hides promoted posts — same as POST_FILTER_JS in the Electron renderer.js.
//
// Also hides the rows that only say a post is from a protected account.
//
// X changes the DOM constantly, so this doesn't rescan every post on every
// mutation: it only looks at the posts a mutation touched (one added, or
// one whose contents changed, e.g. its "広告" label rendered late), batched
// to at most once per frame.
(() => {
  if (window.__xdeckFilterInstalled) return;
  window.__xdeckFilterInstalled = true;

  const AD_LABELS = new Set(['広告', 'Ad', 'Promoted', 'プロモーション']);
  // Ads with a link card show "Ad from comic.jp" under the media (even in the
  // Japanese UI). The domain may be its own text node, so "Ad from" alone counts too.
  const AD_PREFIX = /^(Ad|Promoted)\s+(from|by)(\s|$)/;
  // Japanese form: "pr-comicfesta.com からの広告" (domain may be a separate node).
  const AD_SUFFIX_JA = /^(\S+\s*)?からの(広告|プロモーション)$/;
  const isAdLabel = (text) =>
    AD_LABELS.has(text) || AD_PREFIX.test(text) || AD_SUFFIX_JA.test(text);

  function isPromoted(article) {
    const tweetText = article.querySelector('[data-testid="tweetText"], [id$="-text"]');
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (tweetText && tweetText.contains(node)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let node;
    while ((node = walker.nextNode())) {
      if (isAdLabel(node.textContent.trim())) return true;
    }
    return false;
  }

  function check(article) {
    if (!article.isConnected) return;
    const cell = article.closest('[data-testid="cellInnerDiv"], li[data-key] > *') || article;
    if (isPromoted(article)) {
      cell.style.display = 'none';
      cell.dataset.xdeckAd = '1';
    } else if (cell.dataset.xdeckAd) {
      // X recycles timeline cells: one we hid may now hold a normal post.
      cell.style.display = '';
      delete cell.dataset.xdeckAd;
    }
  }

  // A post you can't read: on X's rebuilt site a row with just this text and
  // no <article>. (One quoted inside a normal post is part of that post's
  // article and stays.)
  const PROTECTED = /^非公開アカウントによるポストです。?$/;
  function checkRow(row) {
    const content = row.firstElementChild;
    if (!content) return;
    if (!row.querySelector('article') && PROTECTED.test(row.textContent.trim())) {
      content.style.display = 'none';
      content.dataset.xdeckProtected = '1';
    } else if (content.dataset.xdeckProtected) {
      content.style.display = '';
      delete content.dataset.xdeckProtected;
    }
  }

  let pending = new Set();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const articles = pending;
    pending = new Set();
    articles.forEach((el) => (el.tagName === 'ARTICLE' ? check(el) : checkRow(el)));
  };
  const queue = (article) => {
    pending.add(article);
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(flush);
    }
  };

  const POSTS = 'article, li[data-key]';
  const onMutations = (mutations) => {
    for (const m of mutations) {
      // Something changed inside a post (late-rendered label, recycled cell).
      const target = m.target instanceof Element ? m.target : m.target.parentElement;
      const inside = target && target.closest('article');
      if (inside) queue(inside);
      const row = target && target.closest('li[data-key]');
      if (row) queue(row);
      // New posts, or a subtree holding them.
      m.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches(POSTS)) queue(node);
        node.querySelectorAll(POSTS).forEach(queue);
      });
    }
  };

  const start = () => {
    document.querySelectorAll(POSTS).forEach(queue);
    new MutationObserver(onMutations).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
