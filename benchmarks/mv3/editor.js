export function setup({ $, readSnapshot, commit, fields, note }) {
  const panel = $('editor');
  panel.append($('editor-controls').content.cloneNode(true));
  const frame = panel.querySelector('iframe');
  let base;
  let sheet;

  function preview() {
    sheet?.replaceSync($('css').value);
  }
  frame.addEventListener('load', () => {
    sheet = new frame.contentWindow.CSSStyleSheet();
    frame.contentDocument.adoptedStyleSheets = [sheet];
    preview();
  });
  $('css').oninput = preview;

  function open() {
    if (!panel.hidden && base) return;
    base = readSnapshot();
    for (const key of fields) $(key).value = base[key];
    $('edit-status').textContent = '';
    panel.hidden = false;
    preview();
    note('editor:opened', { revision: base.revision });
  }

  $('cancel').onclick = () => {
    const latest = readSnapshot();
    for (const key of fields) $(key).value = latest[key];
    preview();
    panel.hidden = true;
    note('editor:cancelled', { revision: latest.revision });
  };
  $('apply').onclick = async () => {
    $('apply').disabled = $('cancel').disabled = true;
    const draft = Object.fromEntries(fields.map(key => [key, $(key).value]));
    try {
      const conflicts = await commit(base, draft);
      if (conflicts.length) $('edit-status').textContent = `Conflict: ${conflicts.join(', ')}`;
      else panel.hidden = true;
    } catch (error) {
      $('edit-status').textContent = `Apply failed: ${error.message}`;
    } finally {
      $('apply').disabled = $('cancel').disabled = false;
    }
  };
  panel.hidden = true;
  return open;
}
