const maxPixels = 40_000_000;

function rasterSize(bytes: ArrayBuffer): [number, number] {
  const view = new DataView(bytes);
  const size = bytes.byteLength;
  if (size >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(12) === 0x49484452) {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (size >= 10 && view.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 8 < size && view.getUint8(offset++) === 0xff) {
      while (offset + 8 < size && view.getUint8(offset) === 0xff) offset++;
      const marker = view.getUint8(offset++);
      if (marker === 0xd9 || marker === 0xda) break;
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > size) break;
      if (length >= 7 && marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return [view.getUint16(offset + 5), view.getUint16(offset + 3)];
      }
      offset += length;
    }
  }
  if (size >= 30 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
    const chunk = view.getUint32(12);
    if (chunk === 0x56503858) {
      const u24 = (offset: number) => view.getUint16(offset, true) + (view.getUint8(offset + 2) << 16);
      return [u24(24) + 1, u24(27) + 1];
    }
    if (chunk === 0x5650384c && view.getUint8(20) === 0x2f) {
      const packed = view.getUint32(21, true);
      return [(packed & 0x3fff) + 1, ((packed >> 14) & 0x3fff) + 1];
    }
    if (chunk === 0x56503820 && view.getUint8(23) === 0x9d && view.getUint16(24) === 0x012a) {
      return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
    }
  }
  throw Error('Choose a valid JPEG, PNG or WebP image.');
}
async function variant(bitmap: ImageBitmap, edge: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  const context = canvas.getContext('2d');
  if (!context) throw Error('Image processing is unavailable.');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/webp', quality });
}

self.onmessage = async (event: MessageEvent<File>) => {
  const original = event.data;
  try {
    const bytes = await original.arrayBuffer();
    const [encodedWidth, encodedHeight] = rasterSize(bytes);
    if (!encodedWidth || !encodedHeight || encodedWidth * encodedHeight > maxPixels) throw Error('Image dimensions exceed the limit of 40 megapixels.');
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const id = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
    const bitmap = await createImageBitmap(original);
    try {
      const { width, height } = bitmap;
      if (width * height > maxPixels) throw Error('Image is larger than 40 megapixels.');
      const thumbnail = await variant(bitmap, 320, 0.78);
      const compact = await variant(bitmap, 1440, 0.82);
      const display = Math.max(width, height) > 1440 ? await variant(bitmap, 3840, 0.88) : compact;
      self.postMessage({ id, width, height, thumbnail, compact, display });
    } finally { bitmap.close(); }
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'The image could not be decoded.' });
  }
};
