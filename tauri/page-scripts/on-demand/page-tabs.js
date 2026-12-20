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
  const findTabs = () => Array.from(document.querySelectorAll('[role="tab"]')).slice(0, 2);
  let tabs = findTabs();
  for (let w = 0; tabs.length < 2 && w < 3000; w += 100) {
    await sleep(100);
    tabs = findTabs();
  }
  if (tabs.length < 2) return [];
  const click = args && args.click;
  if (Number.isInteger(click) && tabs[click]) tabs[click].click();
  return tabs.map((t) => ({ label: t.textContent.trim(), selected: t.getAttribute('aria-selected') === 'true' }));
}
