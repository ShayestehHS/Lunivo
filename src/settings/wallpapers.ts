import { importWallpaper } from '../wallpapers/import.js';
import { deleteWallpaper, editAsset, readLibrary, saveLibrarySettings, selectWallpaper, updateCollection } from '../wallpapers/library.js';
import { readFiles, rotate, type Asset, type State } from '../wallpapers/store.js';
import type { Rotation } from '../wallpapers/rotation.js';
import { exportWallpapers, restoreWallpapers } from './wallpaper-backup.js';

const pageSize = 12;
const mib = 1024 * 1024;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}
function action(text: string, run: () => void, disabled = false) {
  const button = el('button', text);
  button.type = 'button';
  button.onclick = run;
  button.disabled = disabled;
  return button;
}
function field<T extends HTMLInputElement | HTMLSelectElement>(label: string, input: T): HTMLLabelElement {
  const wrapper = el('label', label);
  wrapper.append(input);
  return wrapper;
}
function picker<T extends string>(choices: readonly (readonly [T, string])[], selected: T) {
  const select = el('select');
  for (const [value, label] of choices) select.add(new Option(label, value, false, value === selected));
  return select;
}
function number(value: number, min: number, max: number) {
  const input = el('input');
  input.type = 'number'; input.required = true; input.min = String(min); input.max = String(max); input.value = String(value);
  return input;
}
const dimensions = new Intl.NumberFormat(undefined);

export async function openWallpapers(): Promise<void> {
  let { state, assets } = await readLibrary();
  let controller: AbortController | undefined;
  let latestLoad = 0;
  let page = 0;
  const urls = new Set<string>();
  const dialog = el('dialog');
  dialog.className = 'wallpaper-library';
  dialog.setAttribute('aria-labelledby', 'wallpaper-title');
  const title = el('h2', 'Wallpapers'); title.id = 'wallpaper-title';
  const info = el('p'); info.role = 'status';
  const toolbar = el('header');
  toolbar.append(title, action('Close', () => dialog.close()));
  const upload = el('input');
  upload.type = 'file'; upload.multiple = true; upload.accept = 'image/jpeg,image/png,image/webp';
  const folder = upload.cloneNode() as HTMLInputElement;
  folder.webkitdirectory = true;
  const drop = el('div', 'Drop images here or paste an image while the library is open.'); drop.className = 'wallpaper-drop';
  const progress = el('progress'); progress.hidden = true;
  progress.setAttribute('aria-label', 'Import progress');
  const cancel = action('Cancel import', () => controller?.abort(), true);
  const uploadArea = el('section');
  uploadArea.append(el('h3', 'Import'), field('Choose images', upload), field('Choose folder', folder), drop, progress, cancel);
  const search = el('input'); search.type = 'search';
  const sort = picker([['recent', 'Newest first'], ['name', 'Name'], ['size', 'Largest first']], 'recent');
  const filter = el('select');
  const collectionPanel = el('section');
  const settings = el('section');
  const gallery = el('section'); gallery.className = 'wallpaper-grid'; gallery.setAttribute('aria-label', 'Wallpaper images');
  const navigation = el('div'); navigation.className = 'wallpaper-row';
  const previous = action('Previous page', () => { page--; renderGallery(); });
  const next = action('Next page', () => { page++; renderGallery(); });
  const position = el('span'); navigation.append(previous, position, next);
  const controls = el('div'); controls.className = 'wallpaper-row';
  controls.append(field('Search wallpapers', search), field('Filter wallpapers', filter), field('Sort wallpapers', sort));
  dialog.append(toolbar, info, uploadArea, settings, collectionPanel, controls, gallery, navigation);
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    controller?.abort();
    releaseUrls();
    dialog.remove();
  }, { once: true });

  function releaseUrls() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
  }
  async function refresh() {
    const epoch = ++latestLoad;
    const library = await readLibrary();
    if (!dialog.open || epoch !== latestLoad) return;
    ({ state, assets } = library);
    renderControls(); renderGallery();
  }
  async function perform(run: () => Promise<unknown>, message: string) {
    info.textContent = '';
    try { await run(); await refresh(); info.textContent = message; }
    catch (error) { info.textContent = error instanceof Error ? error.message : 'Wallpaper changes could not be saved.'; }
  }
  async function ingest(files: FileList | File[]) {
    if (controller || !files.length) return;
    const current = new AbortController(); controller = current;
    const { signal } = current;
    progress.hidden = false; progress.max = files.length; progress.value = 0;
    cancel.disabled = false; upload.disabled = folder.disabled = true;
    let added = 0, duplicates = 0, invalid = 0, lastError = '';
    try {
      for (const [index, file] of Array.from(files).entries()) {
        if (signal.aborted) break;
        info.textContent = `Processing ${index + 1} of ${files.length}: ${file.name}`;
        try {
          if (await importWallpaper(file, signal)) added++;
          else duplicates++;
        } catch (error) {
          if (signal.aborted) break;
          lastError = error instanceof Error ? error.message : 'Invalid image.';
          if (error instanceof DOMException && error.name === 'QuotaExceededError') break;
          invalid++;
        }
        progress.value = index + 1;
      }
      await refresh();
      info.textContent = `${signal.aborted ? 'Import canceled. ' : ''}${added} added, ${duplicates} duplicates, ${invalid} invalid.${lastError ? ` ${lastError}` : ''}`;
    } catch { info.textContent = 'The wallpaper library could not be refreshed.'; }
    finally {
      controller = undefined;
      cancel.disabled = true; upload.disabled = folder.disabled = false;
      upload.value = folder.value = ''; progress.hidden = true;
    }
  }
  upload.onchange = () => { if (upload.files) void ingest(upload.files); };
  folder.onchange = () => { if (folder.files) void ingest(folder.files); };
  drop.ondragover = event => event.preventDefault();
  drop.ondrop = event => { event.preventDefault(); if (event.dataTransfer?.files.length) void ingest(event.dataTransfer.files); };
  dialog.onpaste = event => { if (!event.clipboardData?.files.length) return; event.preventDefault(); void ingest(event.clipboardData.files); };
  search.oninput = sort.onchange = filter.onchange = () => { page = 0; renderGallery(); };

  function renderControls() {
    const current = filter.value || 'all';
    filter.replaceChildren(new Option('All images', 'all'), new Option('Favorites', 'favorites'), ...state.collections.map(group => new Option(group.name, group.id)));
    filter.value = current;
    if (filter.selectedIndex < 0) filter.value = 'all';
    const limit = number(state.limit / mib, 1, 2000);
    const limitForm = el('form');
    const submitLimit = el('button', 'Save limit');
    const variants = state.bytes - assets.reduce((sum, item) => sum + item.originalBytes, 0);
    limitForm.append(el('p', `${(state.bytes / mib).toFixed(2)} MiB stored (${(variants / mib).toFixed(2)} MiB in display and thumbnail variants)`), field('Library limit (MiB)', limit), submitLimit);
    limitForm.onsubmit = event => { event.preventDefault(); void perform(() => saveLibrarySettings({ limit: limit.valueAsNumber * mib }), 'Library limit saved.'); };
    const advanced = el('details');
    advanced.append(el('summary', 'Rotation and appearance'), rotationForm(), lookForm());
    const backup = el('details');
    const restore = el('input'); restore.type = 'file'; restore.accept = '.lunivo';
    restore.onchange = async () => {
      const archive = restore.files?.[0];
      if (!archive || controller || !confirm('Replace the local wallpaper library with this archive?')) { restore.value = ''; return; }
      const job = new AbortController(); controller = job;
      cancel.disabled = false; upload.disabled = folder.disabled = true;
      progress.hidden = false; progress.removeAttribute('value');
      try {
        info.textContent = 'Checking the wallpaper archive.';
        await restoreWallpapers(archive, job.signal, (done, total) => {
          progress.max = total; progress.value = done;
          info.textContent = `Restoring ${done} of ${total} wallpapers.`;
        });
        await refresh(); info.textContent = 'Wallpaper library restored.';
      } catch (error) {
        info.textContent = job.signal.aborted ? 'Restore canceled.' : error instanceof Error ? error.message : 'Archive could not be restored.';
      } finally {
        controller = undefined; cancel.disabled = true; upload.disabled = folder.disabled = false;
        progress.hidden = true; restore.value = '';
      }
    };
    backup.append(el('summary', 'Wallpaper backup'), action('Download wallpaper archive', async () => {
      try {
        const url = URL.createObjectURL(await exportWallpapers());
        const link = el('a'); link.href = url; link.download = 'lunivo-wallpapers.lunivo'; link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch { info.textContent = 'Wallpaper backup could not be created.'; }
    }), field('Restore wallpaper archive', restore));
    settings.replaceChildren(el('h3', 'Storage'), limitForm, advanced, backup);
    const name = el('input'); name.required = true; name.maxLength = 64;
    const create = el('form'); create.append(field('Collection name', name), el('button', 'Create collection'));
    create.onsubmit = event => {
      event.preventDefault();
      if (name.value.trim()) void perform(() => updateCollection(crypto.randomUUID(), name.value.trim()), 'Collection created.');
    };
    collectionPanel.replaceChildren(el('h3', 'Collections'), create);
    for (const group of state.collections) {
      const row = el('div'); row.className = 'wallpaper-row';
      const rename = el('input'); rename.value = group.name; rename.maxLength = 64;
      row.append(field(`Name for ${group.name}`, rename), action(`Rename ${group.name}`, () => {
        if (rename.value.trim()) void perform(() => updateCollection(group.id, rename.value.trim()), 'Collection renamed.');
      }), action(`Delete collection ${group.name}`, () => {
        if (confirm(`Delete the collection “${group.name}”? Its images will stay in the library.`)) void perform(() => updateCollection(group.id, ''), 'Collection deleted.');
      }));
      collectionPanel.append(row);
    }
  }

  function rotationForm() {
    const rotation = state.rotation;
    const form = el('form');
    const mode = picker<Rotation['mode']>([['manual', 'Manual'], ['new-tab', 'Every new tab'], ['startup', 'Browser startup'], ['minute', 'Every minute'], ['interval', 'Custom interval'], ['daily', 'Daily'], ['weekly', 'Weekly']], rotation.mode);
    const minutes = number(rotation.minutes, 1, 1440);
    const source = picker<Rotation['source']>([['library', 'Library'], ['favorites', 'Favorites'], ['collections', 'Selected collections']], rotation.source);
    const order = picker<Rotation['order']>([['sequential', 'Sequential'], ['random', 'Random'], ['shuffle', 'Shuffle without repeats']], rotation.order);
    const sync = el('input'); sync.type = 'checkbox'; sync.checked = rotation.sync;
    const collections = state.collections.map(group => {
      const input = el('input'); input.type = 'checkbox'; input.value = group.id; input.checked = rotation.collections.includes(group.id);
      return { input, label: field(group.name, input) };
    });
    form.append(field('Rotate', mode), field('Interval (minutes)', minutes), field('Rotation source', source), ...collections.map(group => group.label),
      field('Playback order', order), field('Update already open tabs automatically', sync), el('button', 'Save rotation'),
      action('Next wallpaper', () => void perform(() => rotate('manual'), 'Rotation checked.')), action('Use default wallpaper', () => void perform(() => selectWallpaper(''), 'Default wallpaper selected.')));
    form.onsubmit = event => {
      event.preventDefault();
      const selected = collections.filter(group => group.input.checked).map(group => group.input.value);
      if (source.value === 'collections' && !selected.length) { info.textContent = 'Select at least one collection.'; return; }
      void perform(() => saveLibrarySettings({ rotation: { mode: mode.value as Rotation['mode'], minutes: minutes.valueAsNumber,
        source: source.value as Rotation['source'], collections: selected, order: order.value as Rotation['order'], sync: sync.checked } }), 'Rotation saved.');
    };
    return form;
  }
  function lookForm() {
    const form = el('form');
    const dim = number(state.look.dim, 25, 90);
    const fit = picker<State['look']['fit']>([['cover', 'Fill screen'], ['contain', 'Show entire image']], state.look.fit);
    const position = picker<State['look']['position']>([['center', 'Center'], ['top', 'Top'], ['bottom', 'Bottom']], state.look.position);
    const fade = el('input'); fade.type = 'checkbox'; fade.checked = state.look.fade;
    form.append(field('Dimming (%)', dim), field('Fit', fit), field('Position', position), field('Crossfade', fade), el('button', 'Save appearance'));
    form.onsubmit = event => { event.preventDefault(); void perform(() => saveLibrarySettings({ look: { dim: dim.valueAsNumber, fit: fit.value as State['look']['fit'], position: position.value as State['look']['position'], fade: fade.checked } }), 'Appearance saved.'); };
    return form;
  }

  function card(item: Asset) {
    const card = el('article');
    const image = el('img'); image.alt = ''; image.width = 320; image.height = 180; image.decoding = 'async';
    void readFiles(item.id).then(files => {
      if (!files || !image.isConnected) return;
      const url = URL.createObjectURL(files.thumbnail); urls.add(url); image.src = url;
    }).catch(() => {});
    const details = el('details'); details.append(el('summary', 'Image options'));
    if (state.collections.length) {
      const membership = el('fieldset'); membership.append(el('legend', 'Collection membership'));
      for (const group of state.collections) {
        const check = el('input'); check.type = 'checkbox'; check.checked = item.collections.includes(group.id);
        check.onchange = () => { void perform(() => editAsset(item.id, { collection: group.id, member: check.checked }), 'Collection updated.'); };
        membership.append(field(group.name, check));
      }
      details.append(membership);
    }
    details.append(action('Download original', async () => {
      try {
        const files = await readFiles(item.id);
        if (!files) return;
        const url = URL.createObjectURL(files.original);
        const link = el('a'); link.href = url; link.download = item.name; link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch { info.textContent = 'The original could not be downloaded.'; }
    }), action('Delete image', () => {
      if (confirm(`Delete “${item.name}” from the library and all its collections?`)) void perform(() => deleteWallpaper(item.id), 'Image deleted.');
    }));
    const title = el('h4', item.name);
    const dimensionsText = `${dimensions.format(item.width)} × ${dimensions.format(item.height)} · ${(item.originalBytes / 1024).toFixed(1)} KiB`;
    card.append(image, title, el('p', dimensionsText), action(item.id === state.selected ? 'Current wallpaper' : 'Set wallpaper',
      () => void perform(() => selectWallpaper(item.id), 'Wallpaper set.'), item.id === state.selected), action(item.favorite ? 'Remove favorite' : 'Favorite',
      () => void perform(() => editAsset(item.id, { favorite: !item.favorite }), item.favorite ? 'Favorite removed.' : 'Added to favorites.')), details);
    return card;
  }
  function renderGallery() {
    releaseUrls();
    const text = search.value.trim().toLocaleLowerCase();
    const selected = filter.value;
    const visible = assets.filter(item => (!text || item.name.toLocaleLowerCase().includes(text)) && (selected === 'all' || (selected === 'favorites' ? item.favorite : item.collections.includes(selected))));
    visible.sort(sort.value === 'name' ? (a, b) => a.name.localeCompare(b.name) : sort.value === 'size' ? (a, b) => b.bytes - a.bytes : (a, b) => b.added - a.added);
    const total = Math.max(1, Math.ceil(visible.length / pageSize));
    page = Math.max(0, Math.min(page, total - 1));
    previous.disabled = page === 0; next.disabled = page + 1 >= total;
    position.textContent = `Page ${page + 1} of ${total}`;
    gallery.replaceChildren(...(visible.length ? visible.slice(page * pageSize, (page + 1) * pageSize).map(card) : [el('p', assets.length ? 'No images match.' : 'No wallpapers imported yet.')]));
  }
  dialog.showModal();
  renderControls(); renderGallery();
}
