import { insertWallpaper } from './library.js';
import type { Asset, Files } from './store.js';

const maxInput = 32 * 1024 * 1024;
type Processed = Omit<Files, 'original'> & { width: number; height: number };
function processImage(file: File, signal: AbortSignal): Promise<Processed> {
  signal.throwIfAborted();
  if (!file.size || file.size > maxInput) throw Error('Choose an image no larger than 32 MiB.');
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./processor.js', import.meta.url), { type: 'module' });
    const stop = () => { worker.terminate(); signal.removeEventListener('abort', cancel); };
    const cancel = () => { stop(); reject(signal.reason); };
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = (event: MessageEvent<Processed | { error: string }>) => {
      stop();
      if ('error' in event.data) reject(Error(event.data.error));
      else resolve(event.data);
    };
    worker.onerror = () => { stop(); reject(Error('The image processor stopped.')); };
    worker.postMessage(file);
  });
}
export async function prepareWallpaper(file: File, signal: AbortSignal): Promise<{ asset: Asset; files: Files }> {
  const { id, width, height, thumbnail, compact, display } = await processImage(file, signal);
  signal.throwIfAborted();
  const bytes = file.size + thumbnail.size + compact.size + display.size;
  return { asset: { id, name: file.name || 'Clipboard image', width, height, bytes, originalBytes: file.size,
    added: Date.now(), favorite: false, collections: [] }, files: { id, original: file, display, compact, thumbnail } };
}
export async function importWallpaper(file: File, signal: AbortSignal): Promise<boolean> {
  const { asset, files } = await prepareWallpaper(file, signal);
  return insertWallpaper(asset, files, signal);
}
