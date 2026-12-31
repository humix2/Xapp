// X's own top-of-page tabs (話題のポスト / 最新 on a search, トップ / 最新 on
// a news story), which inject.css hides. The shell's search-sort bar
// (ui/js/app.js) reads them and clicks them on the user's behalf — the
// story page's tab URLs carry an opaque ?timeline= id, so clicking the
// real tab is the only reliable way to switch.
//
// args: { click?: number }  — index of the tab to click.
// Returns [{ label, selected }] for the first two tabs (top, latest), or
// [] if the page has none after waiting a few seconds for X to render them.
async (args) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // On X's rebuilt site the previous page's tabs are still there right after
  // an in-page navigation, so on a search only links to this very
  // search count. A story page's tabs are plain buttons below the summary
  // (home's are too, but in the page header).
  const rebuilt = document.documentElement.hasAttribute('data-app-env');
  const isOfThisPage = (tab) => {
    if (!rebuilt) return true;
    if (location.pathname.startsWith('/i/trending/')) return !tab.hasAttribute('href') && !tab.closest('header');
    if (!tab.hasAttribute('href')) return false;
    const url = new URL(tab.getAttribute('href'), location.href);
    return url.pathname === location.pathname
      && url.searchParams.get('q') === new URLSearchParams(location.search).get('q');
  };
  const findTabs = () => Array.from(document.querySelectorAll('[role="tab"]')).filter(isOfThisPage).slice(0, 2);
  let tabs = findTabs();
  for (let w = 0; tabs.length < 2 && w < 3000; w += 100) {
    await sleep(100);
    tabs = findTabs();
  }
  if (tabs.length < 2) return [];
  if (rebuilt && !tabs[0].hasAttribute('href')) {
    // The bar replaces the story page's own tabs: hide their whole row
    // (inject.css), i.e. the outermost element holding nothing else.
    let row = tabs[0].closest('[role="tablist"]');
    while (row && row.parentElement && row.parentElement.textContent === row.textContent) row = row.parentElement;
    if (row) row.dataset.xdeckTabs = '';
  }
  const click = args && args.click;
  if (Number.isInteger(click) && tabs[click]) {
    window.__xdeckTabClick = { index: click, at: performance.now() };
    tabs[click].click();
  }
  // A story page's URL changes before its tabs do: wait for the one just
  // clicked to become the selected one.
  const last = window.__xdeckTabClick;
  if (rebuilt && !tabs[0].hasAttribute('href') && last && performance.now() - last.at < 5000) {
    for (let w = 0; w < 3000 && !(tabs[last.index] && tabs[last.index].getAttribute('aria-selected') === 'true'); w += 100) {
      await sleep(100);
      const now = findTabs();
      if (now.length === 2) tabs = now;
    }
  }
  // The rebuilt site has each label twice (one invisible, to reserve width).
  const labelOf = (t) => {
    const text = t.textContent.trim();
    const half = text.slice(0, text.length / 2);
    return half && half + half === text ? half : text;
  };
  // aria-selected lags behind the URL on the rebuilt site; f=live is 最新.
  const filterOf = (href) => new URL(href, location.href).searchParams.get('f');
  const isSelected = (t) => (rebuilt && t.hasAttribute('href')
    ? filterOf(t.getAttribute('href')) === filterOf(location.href)
    : t.getAttribute('aria-selected') === 'true');
  return tabs.map((t) => ({ label: labelOf(t), selected: isSelected(t) }));
}
