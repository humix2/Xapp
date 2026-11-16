// Hides promoted posts — same as POST_FILTER_JS in the Electron renderer.js.
(() => {
  if (window.__xdeckFilterInstalled) return;
  window.__xdeckFilterInstalled = true;

  const AD_LABELS = new Set(['広告', 'Ad', 'Promoted', 'プロモーション']);
  // Ads with a link card show "Ad from comic.jp" under the media (even in the
  // Japanese UI). The domain may be its own text node, so "Ad from" alone counts too.
  const AD_PREFIX = /^(Ad|Promoted)\s+(from|by)(\s|$)/;
  const isAdLabel = (text) => AD_LABELS.has(text) || AD_PREFIX.test(text);

  function isPromoted(article) {
    const tweetText = article.querySelector('[data-testid="tweetText"]');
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

  function sweep() {
    document.querySelectorAll('article').forEach((article) => {
      if (isPromoted(article)) {
        const cell = article.closest('[data-testid="cellInnerDiv"]') || article;
        cell.style.display = 'none';
      }
    });
  }

  const start = () => {
    sweep();
    new MutationObserver(sweep).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
