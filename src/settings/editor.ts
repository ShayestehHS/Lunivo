import { decodeConfig, labels, newWidget, PreferenceError, safeLink, widgetKinds, type Bookmark, type Config, type Widget, type WidgetKind } from '../core/config.js';

export type Editor = { close(): void };
type Actions = { preview(config: Config): void; apply(base: Config, draft: Config): Promise<void>; close(): void };

export async function loadEditorStyles() {
  const href = new URL('./editor.css', import.meta.url).href;
  if (document.querySelector(`link[href="${href}"]`)) return;
  const sheet = element('link');
  sheet.rel = 'stylesheet';
  sheet.href = href;
  await new Promise<void>((resolve, reject) => {
    sheet.onload = () => resolve();
    sheet.onerror = () => { sheet.remove(); reject(new Error('Settings stylesheet could not be loaded.')); };
    document.head.append(sheet);
  });
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text: string, action: () => void, disabled = false) {
  const node = element('button', text);
  node.type = 'button';
  node.disabled = disabled;
  node.onclick = action;
  return node;
}

function choice<T extends string>(label: string, value: T, options: readonly (readonly [T, string])[], change: (value: T) => void) {
  const select = element('select');
  for (const [key, name] of options) select.add(new Option(name, key, key === value, key === value));
  select.onchange = () => change(select.value as T);
  const wrapper = element('label', label);
  wrapper.append(select);
  return wrapper;
}

function field(label: string, value: string, maxLength: number, change: (value: string) => boolean, type = 'text') {
  const wrapper = element('label', label);
  const input = element('input');
  input.type = type;
  input.required = true;
  input.maxLength = maxLength;
  input.value = value;
  input.oninput = () => {
    const valid = change(input.value.trim());
    input.setCustomValidity(valid ? '' : type === 'url' ? 'Enter an HTTP or HTTPS URL.' : 'Enter a value.');
  };
  wrapper.append(input);
  return wrapper;
}

function accentChoices(value: Config['accent'], change: (value: Config['accent']) => void) {
  const group = element('fieldset');
  group.className = 'editor-accents';
  const legend = element('legend', 'Accent');
  const choices = element('div');
  for (const [key, name] of [['sage', 'Sage'], ['sky', 'Sky'], ['amber', 'Amber']] as const) {
    const label = element('label');
    const radio = element('input');
    radio.type = 'radio';
    radio.name = 'accent';
    radio.value = key;
    radio.checked = key === value;
    radio.onchange = () => change(key);
    label.dataset.accent = key;
    label.append(radio, element('span', name));
    choices.append(label);
  }
  group.append(legend, choices);
  return group;
}

function move<T>(items: readonly T[], from: number, to: number) {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

function drag(row: HTMLElement, scope: string, index: number, reorder: (from: number, to: number) => void) {
  const handle = element('span', '⠿');
  handle.className = 'handle';
  handle.title = 'Drag to reorder';
  handle.setAttribute('aria-hidden', 'true');
  handle.draggable = true;
  handle.ondragstart = event => {
    event.dataTransfer?.setData(`application/x-lunivo-${scope}`, String(index));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  };
  row.prepend(handle);
  const type = `application/x-lunivo-${scope}`;
  row.ondragover = event => {
    if (event.dataTransfer?.types.includes(type)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }
  };
  row.ondrop = event => {
    const raw = event.dataTransfer?.getData(type);
    if (!raw || !/^\d+$/.test(raw)) return;
    event.preventDefault();
    reorder(Number(raw), index);
  };
}

async function chromeShortcuts(existing: readonly Bookmark[], starter: readonly Bookmark[]): Promise<readonly Bookmark[] | undefined> {
  if (!await chrome.permissions.request({ permissions: ['bookmarks'] })) return;
  const found: Bookmark[] = [];
  const untouched = JSON.stringify(existing) === JSON.stringify(starter);
  const seen = new Set(untouched ? [] : existing.map(link => link.url));
  const limit = Math.min(untouched ? starter.length : 20, 1000 - existing.length);
  const visit = (nodes: chrome.bookmarks.BookmarkTreeNode[]) => {
    for (const node of nodes) {
      if (found.length === limit) return;
      if (node.children) visit(node.children);
      if (!node.url) continue;
      const url = safeLink(node.url);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      found.push({ id: crypto.randomUUID(), title: (node.title.trim() || new URL(url).hostname).slice(0, 160), url });
    }
  };
  visit(await chrome.bookmarks.getTree());
  return untouched ? [...found, ...starter.filter(link => !seen.has(link.url))].slice(0, starter.length) : [...existing, ...found];
}

export function openEditor(base: Config, actions: Actions): Editor {
  let draft = base;
  let busy = false;
  let activeWidget: string | undefined;
  const widgetPanels = new Set<string>();
  const wide = matchMedia('(min-width: 62rem)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const categories = ['Appearance', 'Widgets', 'Backup'];
  let selected = 0;
  let entrance: Animation | undefined;
  const scroll = [0, 0, 0];
  const panel = element('aside');
  panel.className = 'editor';
  panel.setAttribute('aria-labelledby', 'editor-title');
  const title = element('h2', 'Dashboard settings');
  title.id = 'editor-title';
  const dismiss = button('×', close);
  dismiss.className = 'editor-close';
  dismiss.setAttribute('aria-label', 'Close settings');
  const header = element('header');
  const heading = element('div');
  heading.append(title, element('p', 'Preview here. Apply to all tabs.'));
  header.append(heading, dismiss);
  const form = element('form');
  const layout = element('div');
  layout.className = 'editor-layout';
  const rail = element('div');
  rail.className = 'editor-tabs';
  rail.setAttribute('role', 'tablist');
  rail.setAttribute('aria-label', 'Settings categories');
  const tabs = categories.map((name, index) => {
    const tab = button(name, () => select(index));
    tab.id = `editor-tab-${index}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `editor-section-${index}`);
    return tab;
  });
  rail.append(...tabs);
  const sections = categories.map((_, index) => {
    const section = element('section');
    section.id = `editor-section-${index}`;
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', tabs[index]!.id);
    return section;
  });
  const body = element('fieldset');
  body.className = 'editor-body';
  body.append(...sections);
  layout.append(rail, body);
  const status = element('p');
  status.setAttribute('role', 'status');
  const bar = element('div');
  bar.className = 'editor-actions';
  const cancel = button('Cancel', close);
  const apply = element('button', 'Apply');
  apply.type = 'submit';
  const buttons = element('div');
  buttons.append(cancel, apply);
  bar.append(status, buttons);
  form.append(layout, bar);
  panel.append(header, form);
  document.querySelector('.editor[inert]')?.remove();
  document.body.append(panel);
  document.body.classList.add('editing');
  const initial = decodeConfig(undefined);
  const starter = initial.widgets.find(widget => widget.kind === 'bookmarks')!.links;

  function close() {
    if (busy || panel.inert) return;
    document.removeEventListener('keydown', onKey);
    wide.removeEventListener('change', orient);
    const openingStyle = entrance?.playState === 'running' ? getComputedStyle(panel) : undefined;
    const from = { transform: openingStyle?.transform ?? 'none', opacity: openingStyle?.opacity ?? '1' };
    entrance?.cancel();
    panel.inert = true;
    if (reducedMotion.matches) panel.remove();
    else {
      const exit = panel.animate([from, { transform: offset(), opacity: 0 }], {
        duration: 150, easing: 'ease-in', fill: 'forwards',
      });
      exit.onfinish = () => panel.remove();
    }
    document.body.classList.remove('editing');
    actions.close();
    panel.setAttribute('aria-hidden', 'true');
  }
  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.defaultPrevented && !busy) { event.preventDefault(); close(); }
  }
  document.addEventListener('keydown', onKey);

  function offset() { return wide.matches ? 'translateX(1.25rem)' : 'translateY(1.25rem)'; }
  function orient() { rail.setAttribute('aria-orientation', wide.matches ? 'vertical' : 'horizontal'); }
  wide.addEventListener('change', orient);
  orient();

  function showCategory() {
    tabs.forEach((tab, index) => {
      const active = selected === index;
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute('aria-selected', String(active));
      sections[index]!.hidden = !active;
    });
  }
  function select(index: number) {
    if (selected === index) return;
    scroll[selected] = body.scrollTop;
    selected = index;
    showCategory();
    body.scrollTop = scroll[index]!;
  }
  rail.onkeydown = event => {
    const previous = wide.matches ? 'ArrowUp' : 'ArrowLeft';
    const next = wide.matches ? 'ArrowDown' : 'ArrowRight';
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : event.key === previous ? (selected + tabs.length - 1) % tabs.length
      : event.key === next ? (selected + 1) % tabs.length : -1;
    if (index < 0) return;
    event.preventDefault();
    select(index);
    tabs[index]!.focus();
  };
  let revealingInvalid = false;
  form.addEventListener('invalid', event => {
    const target = event.target;
    if (revealingInvalid || !(target instanceof HTMLElement)) return;
    const index = sections.findIndex(section => section.contains(target));
    if (index < 0) return;
    revealingInvalid = true;
    queueMicrotask(() => { revealingInvalid = false; });
    select(index);
    const details = target.closest('details');
    if (details) details.open = true;
  }, true);

  function update(patch: Partial<Config>, rebuild = false) {
    if (panel.inert) return;
    // Keep an invalid field from being discarded by unrelated structural controls.
    if (rebuild && !form.reportValidity()) return;
    draft = { ...draft, ...patch };
    status.textContent = '';
    actions.preview(draft);
    if (rebuild) render();
  }
  function patchWidget(id: string, patch: Partial<Widget>, rebuild = false) {
    update({ widgets: draft.widgets.map(widget => widget.id === id ? { ...widget, ...patch } : widget) }, rebuild);
  }
  function reorderWidgets(from: number, to: number) {
    if (!draft.locked && from !== to && from < draft.widgets.length) {
      activeWidget = draft.widgets[from]?.id;
      update({ widgets: move(draft.widgets, from, to) }, true);
    }
  }

  function render() {
    const appearance = sections[0]!;
    const widgets = sections[1]!;
    const backup = sections[2]!;
    const hadContentFocus = body.contains(document.activeElement);
    const scrollTop = body.scrollTop;
    const appearanceRows = element('div');
    appearanceRows.className = 'editor-appearance';
    appearance.replaceChildren(element('h3', 'Appearance'), element('p', 'Adjust the colors and spacing of your new tab.'), appearanceRows);
    appearanceRows.append(
      choice('Theme', draft.theme, [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], theme => update({ theme })),
      accentChoices(draft.accent, accent => update({ accent })),
      choice('Widget surfaces', draft.surface, [['plain', 'Plain'], ['glass', 'Glass']], surface => update({ surface })),
      choice('Clock typeface', draft.typeface, [['serif', 'Serif'], ['system', 'System']], typeface => update({ typeface })),
      choice('Spacing', draft.spacing, [['compact', 'Compact'], ['relaxed', 'Relaxed']], spacing => update({ spacing })));
    widgets.replaceChildren(element('h3', 'Widgets'), element('p', 'Choose what you see and in what order.'),
      choice('Layout', draft.locked ? 'locked' : 'unlocked', [['unlocked', 'Unlocked'], ['locked', 'Locked']], value => update({ locked: value === 'locked' }, true)));
    const addRow = element('div');
    addRow.className = 'editor-row';
    let kind: WidgetKind = 'clock';
    addRow.append(choice('Widget type', kind as WidgetKind, widgetKinds.map(key => [key, labels[key]]), value => { kind = value; }), button('Add widget', () => {
      activeWidget = crypto.randomUUID();
      widgetPanels.add(activeWidget);
      update({ widgets: [...draft.widgets, newWidget(kind, activeWidget)] }, true);
    }, draft.widgets.length >= 32 || draft.locked));
    const list = element('ol');
    list.className = 'editor-list';
    let focus: HTMLElement | undefined;
    for (const [index, widget] of draft.widgets.entries()) {
      const { id } = widget;
      const row = element('li');
      const settings = element('details');
      const summary = element('summary', widget.title);
      if (id === activeWidget) focus = summary;
      settings.open = widgetPanels.has(id);
      settings.addEventListener('toggle', () => { if (settings.open) widgetPanels.add(id); else widgetPanels.delete(id); });
      settings.append(summary, field('Widget title', widget.title, 80, value => {
        if (!value) return false;
        patchWidget(id, { title: value });
        summary.textContent = value;
        return true;
      }), choice('Visibility', widget.hidden ? 'hidden' : 'visible', [['visible', 'Visible'], ['hidden', 'Hidden']], value => patchWidget(id, { hidden: value === 'hidden' })),
      choice('Width', widget.width, [['normal', 'Normal'], ['wide', 'Wide']], width => patchWidget(id, { width })),
      choice('Surface', widget.surface, [['inherit', 'Use dashboard setting'], ['plain', 'Plain'], ['glass', 'Glass']], surface => patchWidget(id, { surface })));
      const width = settings.querySelectorAll('select')[1];
      if (width) width.disabled = draft.locked;
      const moves = element('div');
      moves.className = 'editor-row';
      const up = button('Move up', () => reorderWidgets(index, index - 1), index === 0 || draft.locked);
      const down = button('Move down', () => reorderWidgets(index, index + 1), index === draft.widgets.length - 1 || draft.locked);
      up.setAttribute('aria-label', `Move ${widget.title} up`);
      down.setAttribute('aria-label', `Move ${widget.title} down`);
      moves.append(up, down, button('Remove widget', () => update({ widgets: draft.widgets.filter(item => item.id !== id) }, true), draft.locked));
      settings.append(moves);
      if (widget.kind === 'bookmarks') settings.append(bookmarkControls(widget));
      row.append(settings);
      if (!draft.locked) drag(row, 'widgets', index, reorderWidgets);
      list.append(row);
    }
    widgets.append(addRow, list);
    if (!draft.widgets.length) widgets.append(element('p', 'No widgets. Add one to show it on your new tab.'));
    backup.className = 'editor-backup';
    backup.replaceChildren(element('h3', 'Backup'), element('p', 'Save a copy of your dashboard or preview an imported copy.'), button('Export dashboard', () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }));
      const link = element('a');
      link.href = url;
      link.download = 'lunivo-dashboard.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }));
    const backupLabel = element('label', 'Import dashboard');
    const input = element('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setBusy(true);
      try {
        if (file.size > 10 * 1024 * 1024) throw new Error('File is too large');
        const imported = decodeConfig(JSON.parse(await file.text()));
        setBusy(false);
        update({ ...imported, revision: base.revision }, true);
      } catch { status.textContent = 'This file is not a supported Lunivo dashboard.'; }
      finally { setBusy(false); input.value = ''; }
    };
    backupLabel.append(input);
    backup.append(backupLabel, button('Reset draft to defaults', () => update({ ...initial, revision: base.revision }, true)));
    body.scrollTop = scrollTop;
    activeWidget = undefined;
    if (selected === 1 && focus) focus.focus();
    else if (hadContentFocus) tabs[selected]!.focus({ preventScroll: true });
  }

  function bookmarkControls(widget: Widget) {
    const { id } = widget;
    const group = element('div');
    const linkList = element('ol');
    linkList.className = 'editor-list bookmark-editor';
    const edit = (index: number, patch: Partial<Bookmark>) => {
      const current = draft.widgets.find(item => item.id === id)!;
      patchWidget(id, { links: current.links.map((link, i) => i === index ? { ...link, ...patch } : link) });
    };
    const reorder = (from: number, to: number) => {
      const current = draft.widgets.find(item => item.id === id)!;
      if (from !== to && from < current.links.length) patchWidget(id, { links: move(current.links, from, to) }, true);
    };
    for (const [index, link] of widget.links.entries()) {
      const row = element('li');
      row.append(field('Bookmark title', link.title, 160, value => {
        if (!value) return false;
        edit(index, { title: value }); return true;
      }), field('Bookmark URL', link.url, 4096, value => {
        const url = safeLink(value);
        if (!url) return false;
        edit(index, { url }); return true;
      }, 'url'));
      const actions = element('div');
      actions.className = 'editor-row';
      actions.append(button('Earlier', () => reorder(index, index - 1), index === 0), button('Later', () => reorder(index, index + 1), index === widget.links.length - 1),
        button('Remove bookmark', () => {
          const current = draft.widgets.find(item => item.id === id)!;
          patchWidget(id, { links: current.links.filter(item => item.id !== link.id) }, true);
        }));
      row.append(actions);
      drag(row, `links-${id.toLowerCase()}`, index, reorder);
      linkList.append(row);
    }
    const addTitle = element('input');
    addTitle.maxLength = 160;
    const titleLabel = element('label', 'New bookmark title');
    titleLabel.append(addTitle);
    const addUrl = element('input');
    addUrl.type = 'text';
    addUrl.inputMode = 'url';
    addUrl.maxLength = 4096;
    const urlLabel = element('label', 'New bookmark URL');
    urlLabel.append(addUrl);
    group.append(choice('Bookmarks layout', widget.presentation, [['grid', 'Grid'], ['list', 'List']], presentation => patchWidget(id, { presentation })), linkList,
      titleLabel, urlLabel, button('Add bookmark', () => {
        const title = addTitle.value.trim();
        const url = safeLink(addUrl.value.trim());
        if (!title || !url) { status.textContent = 'Enter a title and an HTTP or HTTPS URL.'; (title ? addUrl : addTitle).focus(); return; }
        const current = draft.widgets.find(item => item.id === id)!;
        patchWidget(id, { links: [...current.links, { id: crypto.randomUUID(), title, url }] }, true);
      }, widget.links.length >= 1000), button('Import from Chrome', async () => {
        if (busy || !form.reportValidity()) return;
        const current = draft.widgets.find(item => item.id === id)!;
        setBusy(true);
        try {
          const links = await chromeShortcuts(current.links, starter);
          setBusy(false);
          if (links) patchWidget(id, { links }, true);
          else status.textContent = 'Chrome bookmark access was not granted.';
        } catch { status.textContent = 'Chrome bookmarks could not be read.'; }
        finally { setBusy(false); }
      }, widget.links.length >= 1000), button('Revoke Chrome access', async () => {
        try {
          const removed = await chrome.permissions.remove({ permissions: ['bookmarks'] });
          status.textContent = removed ? 'Chrome bookmark access removed. Local shortcuts were kept.' : 'Lunivo did not have Chrome bookmark access.';
        } catch { status.textContent = 'Chrome bookmark access could not be removed.'; }
      }));
    return group;
  }

  function setBusy(value: boolean) {
    busy = body.disabled = apply.disabled = cancel.disabled = dismiss.disabled = value;
    for (const tab of tabs) tab.disabled = value;
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await actions.apply(base, draft);
      setBusy(false);
      close();
    } catch (error) {
      status.textContent = error instanceof PreferenceError && error.code === 'conflict'
        ? `Changed in another tab: ${error.field}. Your draft was kept. Cancel and reopen to edit the saved dashboard.`
        : 'Dashboard settings could not be saved.';
    } finally { setBusy(false); }
  };
  render();
  showCategory();
  if (!reducedMotion.matches) {
    entrance = panel.animate([{ transform: offset(), opacity: 0 }, { transform: 'none', opacity: 1 }], {
      duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)',
    });
  }
  tabs[selected]!.focus({ preventScroll: true });
  return { close };
}
