export function edit(widgets) {
  if (widgets.dataset.editing) return;
  widgets.dataset.editing = 'true';
  for (const article of widgets.children) {
    const button = document.createElement('button');
    button.textContent = 'Move right';
    button.addEventListener('click', () => {
      if (article.nextElementSibling) widgets.insertBefore(article.nextElementSibling, article);
      localStorage.setItem('layout-order', JSON.stringify([...widgets.children].map(element => element.firstChild.textContent)));
    });
    article.append(' ', button);
  }
}
