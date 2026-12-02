const defaults = { revision: 0, title: 'Local dashboard', theme: 'light', css: '' };
const dashboard = document.querySelector('main');
const $ = id => document.getElementById(id);
const timeline = [];
const note = (event, detail) => timeline.push({ event, ...detail });
window.t5Timeline = timeline;
const readSnapshot = () => JSON.parse(localStorage.getItem('dashboard')) ?? defaults;

function render(config, path) {
  $('dashboard').textContent = config.title;
  dashboard.dataset.theme = config.theme;
  dashboard.dataset.revision = config.revision;
  note('dashboard:render', { path, revision: config.revision });
}

$('clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const asyncStartup = new URLSearchParams(location.search).get('startup') === 'async';
if (!asyncStartup) {
  render(readSnapshot(), 'snapshot');
  addEventListener('storage', event => {
    if (event.key === 'dashboard') {
      note('snapshot:changed');
      render(readSnapshot(), 'snapshot');
    }
  });
} else {
  const renderAsync = async event => {
    const { config = defaults, metadata = { revision: 0 } } = await chrome.storage.local.get(['config', 'metadata']);
    note(event, { config: config.revision, metadata: metadata.revision });
    render(config, 'async');
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.config) void renderAsync('async:changed');
  });
  void renderAsync('async:read');
}

const fields = ['title', 'theme', 'css'];
const commit = (base, draft) => navigator.locks.request('t5-dashboard', async () => {
  const latest = readSnapshot();
  const dirty = fields.filter(key => draft[key] !== base[key]);
  const conflicts = dirty.filter(key => latest[key] !== base[key] && latest[key] !== draft[key]);
  if (conflicts.length) {
    note('editor:conflict', { fields: conflicts, revision: latest.revision });
    return conflicts;
  }
  const changed = dirty.filter(key => latest[key] !== draft[key]);
  if (!changed.length) return [];
  const next = { ...latest, revision: latest.revision + 1 };
  for (const key of changed) next[key] = draft[key];
  // Only the synchronous snapshot determines whether Apply succeeded.
  localStorage.setItem('dashboard', JSON.stringify(next));
  render(next, 'apply');
  note('editor:committed', { fields: changed, revision: next.revision });
  try {
    await chrome.storage.local.set({ config: next, metadata: { revision: next.revision } });
  } catch (error) {
    note('async:mirror-failed', { revision: next.revision, error: error.message });
  }
  return [];
});

let editor;
$('open-editor').onclick = async () => {
  if ($('open-editor').disabled) return;
  $('open-editor').disabled = true;
  try {
    editor ??= (await import('./editor.js')).setup({ $, readSnapshot, commit, fields, note });
    editor();
  } finally {
    $('open-editor').disabled = false;
  }
};
$('open-provider').onclick = async () => {
  $('open-provider').disabled = true;
  try {
    (await import('./provider.js')).setup({ $, note });
  } finally {
    $('open-provider').disabled = false;
  }
};
