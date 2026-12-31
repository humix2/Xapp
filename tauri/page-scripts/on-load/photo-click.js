// Photo click → XDeck's image viewer window, instead of X's lightbox (which
// would be squeezed into the column's width). Same as the photo-click part
// of webview-preload.js in the Electron version.
//
// In a post mixing photos and videos, X wraps the video in a
// [data-testid="tweetPhoto"] too, and clicking it opens X's media viewer
// (/video/1) — squeezed into the column, with no fullscreen button. So a
// click on such a video makes the video itself fullscreen instead (which
// fullscreen.rs stretches over the window), with the browser's controls.
//
// The only Rust command x.com is allowed to call is open_image_viewer
// (capabilities/x-pages.json).
(() => {
  const fullSizeUrl = (src) => {
    try {
      const u = new URL(src);
      if (u.hostname === 'pbs.twimg.com') u.searchParams.set('name', 'orig');
      return u.toString();
    } catch {
      return src;
    }
  };
  // Old site: data-testid. Rebuilt site: the photo's own /photo/N link.
  const TILE = '[data-testid="tweetPhoto"], a[href*="/photo/"]';
  const videoOf = (tile) => tile.querySelector('video');

  // (X crops the tile with object-fit: cover; inject.css has the
  // video:fullscreen rule that shows the whole frame.)
  const playFullscreen = (video) => {
    const hadControls = video.controls;
    const restore = () => {
      video.controls = hadControls;
      video.__xdeckUserPlay = false;
    };
    video.controls = true;
    // Tells block-autoplay.js this playback is the user's.
    video.__xdeckUserPlay = true;
    const done = () => {
      if (document.fullscreenElement) return;
      document.removeEventListener('fullscreenchange', done);
      restore();
    };
    // play() first: requestFullscreen() uses up the click's user activation,
    // and block-autoplay.js lets play() through only while it's there.
    video.play().catch(() => {});
    video.requestFullscreen()
      .then(() => document.addEventListener('fullscreenchange', done))
      .catch(restore);
  };

  // On window: X's rebuilt site listens on document itself, where stopping
  // the event would come too late.
  window.addEventListener('click', (event) => {
    const tile = event.target.closest && event.target.closest(TILE);
    if (!tile) return;
    const article = tile.closest('article');
    const tiles = article ? Array.from(article.querySelectorAll(TILE)) : [tile];

    const video = videoOf(tile);
    if (video) {
      // A lone video plays in place and has its own fullscreen button.
      if (tiles.length < 2 || document.fullscreenElement) return;
      event.preventDefault();
      event.stopPropagation();
      playFullscreen(video);
      return;
    }

    const img = event.target.closest('img') || (tile.matches('a') && tile.querySelector('img'));
    if (!img) return;
    const ipc = window.__TAURI_INTERNALS__;
    if (!ipc) return; // no IPC here: let X open its own lightbox

    // Every photo of the same post, in order, for prev/next in the viewer
    // (videos' thumbnails left out).
    const imgs = tiles.filter((t) => !videoOf(t)).map((t) => t.querySelector('img')).filter(Boolean);
    if (!imgs.includes(img)) imgs.splice(0, imgs.length, img);
    const urls = imgs.map((i) => fullSizeUrl(i.src));
    const startIndex = Math.max(0, imgs.indexOf(img));

    // Capture phase: stops X's own handler (lightbox + /photo/1 navigation).
    event.preventDefault();
    event.stopPropagation();
    ipc.invoke('open_image_viewer', { urls, startIndex }).catch(() => {});
  }, true);
})();
