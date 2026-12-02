import './style.css';

const savedLinks = localStorage.getItem('links');
export const links = savedLinks ? JSON.parse(savedLinks) : [['MDN', 'https://developer.mozilla.org/'], ['Wikipedia', 'https://www.wikipedia.org/'], ['Internet Archive', 'https://archive.org/']];
const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
export const time = () => clockFormat.format(new Date());
export function start(update) {
  const refresh = () => update({ theme: localStorage.getItem('theme') || 'light', clock: time() });
  refresh();
  const tick = setInterval(refresh, 60000);
  addEventListener('storage', refresh);
  return () => { clearInterval(tick); removeEventListener('storage', refresh); };
}
export async function settings() {
  const { openSettings } = await import('./settings.js');
  openSettings();
}
