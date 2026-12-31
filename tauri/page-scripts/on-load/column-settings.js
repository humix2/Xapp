// Per-column page settings: for home columns, which feed tab is selected
// (フォロー中 / おすすめ).
//
// Zoom (文字サイズ) is not done here: it is the webview's own zoom, set from
// Rust (columns.rs apply_zoom). CSS zoom on <html> broke X's virtualized
// timeline (blank gap at the top when scrolled far down).
//
// Rust fills in __COLUMN_ID__ and __SETTINGS_JSON__ (the column's settings
// when the webview was created). Changes made later from ⚙ are saved in
// localStorage under the column's id (on-demand/apply-column-settings.js),
// so they also survive X reloading the page.
(() => {
  const KEY = 'xdeck-column-' + __COLUMN_ID__;
  const initial = __SETTINGS_JSON__ || {};
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* ignore */ }
  let settings = { ...initial, ...(saved || {}) };

  const TABS = { following: /フォロー中|Following/, forYou: /おすすめ|For you/ };

  let tabTimer = null;
  const selectHomeTab = () => {
    if (!settings.homeFeed) return;
    const re = TABS[settings.homeFeed] || TABS.following;
    clearInterval(tabTimer);
    let tries = 0;
    const attempt = () => {
      const tabs = document.querySelectorAll('div[role="tablist"][data-testid="ScrollSnap-List"] [role="tab"], main header [role="tablist"] [role="tab"]');
      const selected = Array.from(tabs).find((t) => t.getAttribute('aria-selected') === 'true');
      if (selected && re.test(selected.textContent)) return true;
      const target = Array.from(tabs).find((t) => re.test(t.textContent));
      if (target) target.click();
      return false;
    };
    // X renders the tabs a while after load.
    if (attempt()) return;
    tabTimer = setInterval(() => {
      if (attempt() || ++tries > 30) clearInterval(tabTimer);
    }, 500);
  };

  window.__xdeckApplySettings = (next) => {
    settings = { ...settings, ...(next || {}) };
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
    selectHomeTab();
    return true;
  };

  selectHomeTab();
})();
