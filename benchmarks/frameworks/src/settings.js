export function openSettings() {
  if (document.querySelector('dialog')) return;
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `<form method="dialog"><h2>Settings</h2><label for="theme">Theme</label> <select id="theme" name="theme"><option value="light">Light</option><option value="dark">Dark</option></select><div><button value="cancel">Cancel</button> <button value="apply">Apply</button></div></form>`;
  document.body.append(dialog);
  const field = dialog.querySelector('select');
  field.value = localStorage.getItem('theme') || 'light';
  field.addEventListener('change', () => { document.documentElement.dataset.theme = field.value; });
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'apply') {
      localStorage.setItem('theme', field.value);
    }
    document.documentElement.dataset.theme = localStorage.getItem('theme') || 'light';
    dialog.remove();
  }, { once: true });
  dialog.showModal();
}
