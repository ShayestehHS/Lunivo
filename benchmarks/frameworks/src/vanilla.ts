import { links, settings, start } from './shared.js';
const main = document.querySelector<HTMLElement>('main')!;
const header = document.createElement('header');
const heading = document.createElement('h1');
const button = document.createElement('button');
button.textContent = 'Settings'; button.addEventListener('click', settings);
header.append(heading, button);
const description = document.createElement('p'); description.textContent = 'Your shortcuts';
const nav = document.createElement('nav'); nav.setAttribute('aria-label', 'Starter links');
for (const [label, href] of links) { const a = document.createElement('a'); a.href = href; a.textContent = label; nav.append(a); }
main.append(header, description, nav);
start(({ theme, clock }) => { document.documentElement.dataset.theme = theme; heading.textContent = clock; });
