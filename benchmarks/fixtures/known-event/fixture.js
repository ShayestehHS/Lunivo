'use strict';
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const paint = async () => { await frame(); await frame(); };
const wallpaper = document.querySelector('#wallpaper');
const input = document.querySelector('#input');
const status = document.querySelector('#status');

input.addEventListener('input', ({ isTrusted }) => {
  if (isTrusted) input.dataset.accepted = 'yes';
});

async function show() {
  await paint();
  await wallpaper.decode();
  wallpaper.classList.add('visible');
  await paint();
  performance.mark('wallpaper-presented');
  await new Promise(resolve => setTimeout(resolve, globalThis.__lunivoFixtureDelayMs ?? 0));
  status.textContent = 'Ready';
  document.body.classList.add('ready');
  input.disabled = false;
  await paint();
  performance.mark('dashboard-usable');
}

async function sampleFrames() {
  const intervals = [];
  let previous = await frame();
  for (let i = 0; i < 9; i++) {
    const now = await frame();
    intervals.push(now - previous);
    previous = now;
  }
  performance.mark('fixture-frame-sample', { detail: intervals });
}

void show();
void sampleFrames();
