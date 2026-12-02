import { endpoint, fixtureFetch, host } from './fixture.js';
import { job, persist } from './queue.js';

const maxBytes = 1024;
const maxAttempts = 3;
const incarnation = crypto.randomUUID();
let enqueue = Promise.resolve();
let inFlight;

async function drain() {
  const next = await job();
  if (next?.state !== 'pending' || !await chrome.permissions.contains(host)) return;
  if (next.attempts >= maxAttempts) {
    await persist({ ...next, state: 'failed', error: 'Attempt limit' });
    return;
  }
  next.attempts++;
  await persist(next);
  try {
    const response = await fixtureFetch(next.origin, '/asset');
    if (!response.ok || !response.body) throw new Error('Asset unavailable');
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error('Asset exceeds 1024 bytes');
      }
      chunks.push(value);
    }
    // The bytes and completion marker are committed together, under one stable key.
    await persist({ ...next, state: 'complete', asset: new Blob(chunks) });
  } catch (error) {
    await persist({ ...next, state: 'failed', error: error.message });
  }
}

function kick() {
  inFlight ??= drain().catch(console.error).finally(() => { inFlight = undefined; });
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !['save', 'resume'].includes(message.action)) return;
  enqueue = enqueue.then(async () => {
    let current = await job();
    if (!current && message.action === 'save') {
      if (!await chrome.permissions.contains(host)) throw new Error('Provider access required');
      current = { origin: endpoint(message.origin), state: 'pending', attempts: 0 };
      await persist(current);
    }
    respond({ state: current?.state ?? 'No pending save', incarnation });
    if (current?.state === 'pending') kick();
  }).catch(error => respond({ error: error.message }));
  return true;
});
