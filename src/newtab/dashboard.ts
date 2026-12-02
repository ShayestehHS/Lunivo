import type { Config, Widget } from '../core/config.js';
import { registry, type Update } from '../widgets/registry.js';

export function dashboard(host: HTMLElement) {
  const mounted = new Map<string, { widget: Widget; node: HTMLElement; update?: Update }>();
  let tick: number | undefined;
  function updateTime() {
    window.clearTimeout(tick);
    if (document.hidden) return;
    let hasTime = false;
    for (const { update } of mounted.values()) {
      if (!update) continue;
      update();
      hasTime = true;
    }
    if (hasTime) tick = window.setTimeout(updateTime, 60_000 - (Date.now() % 60_000));
  }
  document.addEventListener('visibilitychange', updateTime);
  window.addEventListener('pageshow', updateTime);
  return (config: Config) => {
    const root = document.documentElement;
    if (config.theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = config.theme;
    root.dataset.accent = config.accent;
    root.dataset.surface = config.surface;
    root.dataset.spacing = config.spacing;
    root.dataset.typeface = config.typeface;
    const keep = new Set<string>();
    let cursor = host.firstElementChild;
    for (const widget of config.widgets) {
      if (widget.hidden) continue;
      keep.add(widget.id);
      let entry = mounted.get(widget.id);
      if (entry && entry.widget !== widget && JSON.stringify(entry.widget) === JSON.stringify(widget)) entry.widget = widget;
      if (!entry || entry.widget !== widget) {
        const node = document.createElement('section');
        node.dataset.widget = widget.kind;
        node.setAttribute('aria-label', widget.title);
        node.dataset.width = widget.width;
        node.dataset.surface = widget.surface;
        if (entry && entry.node === cursor) cursor = entry.node.nextElementSibling;
        entry?.node.remove();
        const update = registry[widget.kind](node, widget) || undefined;
        update?.();
        entry = { widget, node, update };
        mounted.set(widget.id, entry);
      }
      if (entry.node !== cursor) host.insertBefore(entry.node, cursor);
      cursor = entry.node.nextElementSibling;
    }
    for (const [id, entry] of mounted) {
      if (!keep.has(id)) { entry.node.remove(); mounted.delete(id); }
    }
    updateTime();
  };
}
