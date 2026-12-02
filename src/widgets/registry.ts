import type { Config, Widget, WidgetKind } from '../core/config.js';

export type Update = () => void;
export const registry: Record<WidgetKind, (host: HTMLElement, widget: Widget, config: Config) => Update | void> = {
  clock(host, _, { clockFormat, clockSeconds }) {
    const time = document.createElement('time');
    const format = new Intl.DateTimeFormat(undefined, {
      hour: clockFormat === '24' ? '2-digit' : 'numeric', minute: '2-digit',
      hourCycle: clockFormat === '24' ? 'h23' : clockFormat === '12' ? 'h12' : undefined,
      second: clockSeconds ? '2-digit' : undefined,
    });
    time.className = 'clock';
    host.append(time);
    return () => { const now = new Date(); time.dateTime = now.toISOString(); time.textContent = format.format(now); };
  },
  date(host, _, { dateFormat }) {
    const time = document.createElement('time');
    const format = new Intl.DateTimeFormat(undefined, dateFormat === 'numeric'
      ? { year: '2-digit', month: 'numeric', day: 'numeric' }
      : { weekday: dateFormat, month: dateFormat, day: 'numeric' });
    time.className = 'date';
    host.append(time);
    return () => { const now = new Date(); time.dateTime = now.toISOString(); time.textContent = format.format(now); };
  },
  search(host, widget) {
    const form = document.createElement('form');
    form.role = 'search';
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'search';
    input.required = true;
    input.maxLength = 500;
    const caption = document.createElement('span');
    caption.className = 'visually-hidden';
    caption.textContent = widget.title;
    input.placeholder = widget.title === 'Search' ? 'Search the web' : widget.title;
    label.append(caption, input);
    const button = document.createElement('button');
    button.type = 'submit';
    button.setAttribute('aria-label', 'Search');
    const icon = document.createElement('span');
    icon.className = 'search-icon';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    form.append(label, button);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const query = input.value.trim();
      if (!query) { input.focus(); return; }
      const url = new URL('https://www.google.com/search');
      url.searchParams.set('q', query);
      location.assign(url);
    });
    host.append(form);
  },
  bookmarks(host, widget) {
    const group = document.createElement('details');
    group.open = true;
    const summary = document.createElement('summary');
    summary.textContent = widget.title;
    group.append(summary);
    if (!widget.links.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No bookmarks yet. Add one in Settings.';
      group.append(empty);
    } else {
      const list = document.createElement('ul');
      list.className = `links ${widget.presentation}`;
      for (const bookmark of widget.links) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = bookmark.url;
        link.textContent = bookmark.title;
        if (widget.presentation === 'grid') {
          const mark = document.createElement('span');
          mark.className = 'shortcut-mark';
          mark.setAttribute('aria-hidden', 'true');
          mark.textContent = bookmark.title.match(/^[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? '·';
          link.prepend(mark);
        }
        item.append(link);
        list.append(item);
      }
      group.append(list);
    }
    host.append(group);
  },
};
