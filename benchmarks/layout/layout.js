const widgets = document.querySelector('#widgets');
const mode = document.querySelector('#mode');
mode.value = localStorage.getItem('layout-mode') || 'grid';
const order = JSON.parse(localStorage.getItem('layout-order') || '[]');
for (const name of order) {
  const article = [...widgets.children].find(element => element.textContent.trim() === name);
  if (article) widgets.append(article);
}
const geometry = JSON.parse(localStorage.getItem('layout-geometry') || '{}');
for (const article of widgets.children) {
  const saved = geometry[article.textContent.trim()];
  if (saved) { article.style.width = saved.width; article.style.height = saved.height; }
}
const observer = new ResizeObserver(entries => {
  if (mode.value !== 'resizable') return;
  for (const { target } of entries) {
    if (target.style.width || target.style.height) {
      geometry[target.firstChild.textContent.trim()] = { width: target.style.width, height: target.style.height };
    }
  }
  localStorage.setItem('layout-geometry', JSON.stringify(geometry));
});
for (const article of widgets.children) observer.observe(article);
function update() { widgets.className = mode.value; localStorage.setItem('layout-mode', mode.value); }
mode.addEventListener('change', update);
update();
document.querySelector('#edit').addEventListener('click', async () => {
  const { edit } = await import('./edit.js');
  edit(widgets);
});
