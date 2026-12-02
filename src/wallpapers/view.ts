import { intervalOf } from './rotation.js';
import { readFiles, readState, rotate, signal, type State } from './store.js';

export function mountWallpaper(layer: HTMLElement, newTab: boolean): void {
  let tick = 0;
  let renderEpoch = 0;
  let eventEpoch = 0;
  let current = '';
  let initialized = false;
  let url = '';

  function clear() {
    layer.replaceChildren();
    if (url) URL.revokeObjectURL(url);
    url = '';
    current = '';
    delete document.body.dataset.wallpaper;
  }

  async function paint(id: string, look: State['look']) {
    const epoch = ++renderEpoch;
    layer.style.setProperty('--wallpaper-dim', String(look.dim / 100));
    layer.style.setProperty('--wallpaper-fit', look.fit);
    layer.style.setProperty('--wallpaper-position', look.position);
    layer.dataset.fade = String(look.fade);
    const variant = Math.max(innerWidth, innerHeight) * devicePixelRatio <= 1440 ? 'compact' : 'display';
    const key = `${id}/${variant}`;
    if (!id) { clear(); return; }
    if (key === current) return;
    const file = (await readFiles(id))?.[variant];
    if (epoch !== renderEpoch) return;
    if (!file) { clear(); return; }
    const blob = URL.createObjectURL(file);
    const image = new Image();
    image.alt = '';
    image.src = blob;
    try { await image.decode(); } catch { URL.revokeObjectURL(blob); if (epoch === renderEpoch) clear(); return; }
    if (epoch !== renderEpoch) { URL.revokeObjectURL(blob); return; }
    const previous = layer.firstElementChild;
    const previousUrl = url;
    url = blob;
    current = key;
    if (previous && look.fade && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Remove only the previous layer owned by this transition.
      layer.prepend(image);
      void previous.animate([{ opacity: 1 }, { opacity: 0 }], 240).finished.catch(() => {}).then(() => {
        previous.remove();
        URL.revokeObjectURL(previousUrl);
      });
    } else {
      layer.replaceChildren(image);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
    }
    document.body.dataset.wallpaper = id;
  }

  function schedule(state: State) {
    clearTimeout(tick);
    const gap = intervalOf(state.rotation);
    if (!gap || !state.bytes || document.hidden) return;
    const delay = state.last > Date.now() ? gap : Math.max(50, state.last + gap - Date.now());
    tick = window.setTimeout(async () => {
      try { await rotate('timer'); } catch { return; }
      await refresh('respect-sync');
    }, delay);
  }

  async function refresh(mode: 'latest' | 'preserve' | 'respect-sync') {
    const event = ++eventEpoch;
    try {
      const state = await readState();
      if (event !== eventEpoch) return;
      schedule(state);
      const preserve = mode === 'preserve' || (mode === 'respect-sync' && !state.rotation.sync);
      await paint(preserve && initialized ? document.body.dataset.wallpaper ?? '' : state.selected, state.look);
      initialized = true;
    } catch { /* The built-in theme remains usable if wallpaper storage is unavailable. */ }
  }

  const changed = (token: string | null) => {
    if (!token) return;
    clearTimeout(tick);
    void refresh(token.startsWith('manual:') ? 'latest' : 'respect-sync');
  };
  window.addEventListener(signal, event => { changed((event as CustomEvent<string>).detail); });
  window.addEventListener('storage', event => { if (event.key === signal) changed(event.newValue); });
  window.addEventListener('resize', () => { if (initialized) void refresh('preserve'); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(tick);
    else if (initialized) void refresh('respect-sync');
  });

  if (newTab) {
    void (async () => {
      try {
        const state = await readState();
        if (state.rotation.mode === 'startup') {
          await navigator.locks.request('lunivo:wallpaper-startup', async () => {
            if ((await chrome.storage.session.get('wallpaperStartup')).wallpaperStartup) return;
            await rotate('startup');
            await chrome.storage.session.set({ wallpaperStartup: true });
          });
        } else if (state.rotation.mode !== 'manual') await rotate('new-tab');
      } finally { await refresh('latest'); }
    })().catch(() => {});
  } else void refresh('latest');
}
