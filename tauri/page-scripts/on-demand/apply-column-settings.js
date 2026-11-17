// ⚙ home-feed changes → applied and remembered by on-load/column-settings.js.
// args: { homeFeed? } (zoom is set from Rust, column_set_zoom).
(args) => (window.__xdeckApplySettings ? window.__xdeckApplySettings(args) : false)
