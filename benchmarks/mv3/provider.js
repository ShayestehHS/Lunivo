import { bookmarkPermission, endpoint, fixtureFetch, host } from './fixture.js';

export function setup({ $, note }) {
  const panel = $('provider');
  if (!panel.hidden) return;
  panel.append($('provider-controls').content.cloneNode(true));
  panel.hidden = false;
  note('provider:opened');
  const shortcuts = $('shortcuts');
  const bundled = shortcuts.firstElementChild;
  let origin;
  let widgetRequested = false;
  let bookmarkEpoch = 0;
  let importEpoch = 0;

  function fallback(state) {
    bookmarkEpoch++;
    shortcuts.replaceChildren(bundled);
    $('bookmark-status').textContent = state;
    note('bookmarks:fallback', { state });
  }

  $('bookmarks').onclick = async () => {
    try {
      const granted = await chrome.permissions.request(bookmarkPermission);
      if (!granted) return fallback('Bookmarks denied');
      const epoch = ++bookmarkEpoch;
      const tree = await chrome.bookmarks.getTree();
      if (epoch !== bookmarkEpoch) return;
      const links = [];
      function visit(nodes) {
        for (const node of nodes) {
          if (node.children) visit(node.children);
          if (!/^https?:\/\//.test(node.url ?? '')) continue;
          const link = document.createElement('a');
          link.href = node.url;
          link.textContent = node.title;
          links.push(link);
        }
      }
      visit(tree);
      shortcuts.replaceChildren(...(links.length ? links : [bundled]));
      $('bookmark-status').textContent = 'Bookmarks granted';
      note('bookmarks:granted', { count: links.length });
    } catch (error) {
      fallback(`Bookmarks unavailable: ${error.message}`);
    }
  };
  chrome.permissions.onRemoved.addListener(({ permissions, origins }) => {
    if (permissions?.includes('bookmarks')) fallback('Bookmarks revoked');
    if (origins?.length) {
      importEpoch++;
      $('save').disabled = true;
      $('provider-status').textContent = 'Provider access revoked';
      note('host:revoked');
    }
  });

  $('import').onclick = () => {
    try {
      const input = JSON.parse($('import-json').value);
      origin = endpoint(input.origin);
      widgetRequested = input.widget === true;
      importEpoch++;
      $('save').disabled = true;
      $('provider-status').textContent = 'Imported; external access inactive';
      note('provider:imported', { widgetRequested });
    } catch (error) {
      $('provider-status').textContent = `Import failed: ${error.message}`;
    }
  };

  async function connect(kind) {
    if (!origin || (kind === 'widget' && !widgetRequested)) {
      $('provider-status').textContent = 'Import fixture settings first';
      return;
    }
    const epoch = importEpoch;
    try {
      const granted = await chrome.permissions.request(host);
      if (epoch !== importEpoch) return;
      if (!granted) {
        $('provider-status').textContent = 'Provider access denied';
        note('host:denied', { kind });
        return;
      }
      const response = await fixtureFetch(origin, kind === 'widget' ? '/widget' : '/catalog');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (epoch !== importEpoch) return;
      $('provider-status').textContent = text;
      if (kind === 'browse') $('save').disabled = false;
      note('provider:connected', { kind });
    } catch (error) {
      if (epoch === importEpoch) $('provider-status').textContent = `Provider unavailable: ${error.message}`;
    }
  }
  $('widget').onclick = () => connect('widget');
  $('browse').onclick = () => connect('browse');
  async function send(command) {
    try {
      const result = await chrome.runtime.sendMessage(command);
      if (result.error) throw new Error(result.error);
      $('save-status').textContent = result.state;
      note('save:ack', { action: command.action, state: result.state, incarnation: result.incarnation });
    } catch (error) {
      $('save-status').textContent = `Save unavailable: ${error.message}`;
    }
  }
  $('save').onclick = () => send({ action: 'save', origin });
  $('resume').onclick = () => send({ action: 'resume' });
}
