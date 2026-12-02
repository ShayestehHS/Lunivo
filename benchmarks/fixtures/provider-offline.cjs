// LUNIVO_CHROME=/path/to/chrome node provider-offline.cjs JPEG_PATH
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

async function replay(bytes, fixture, dimensions) {
  assert(process.env.LUNIVO_CHROME, 'LUNIVO_CHROME must name the browser');
  const profile = await mkdtemp(join(tmpdir(), 'lunivo-provider-'));
  const ext = join(__dirname, 'known-event');
  const launch = () => chromium.launchPersistentContext(profile, {
    executablePath: process.env.LUNIVO_CHROME, headless: true, chromiumSandbox: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  const open = async context => {
    const page = await context.newPage();
    await page.goto('chrome://newtab/');
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    assert.match(page.url(), /^chrome-extension:/);
    return page;
  };
  let context;
  try {
    context = await launch();
    let page = await open(context);
    await page.evaluate(async ({ base64, credit }) => {
      const request = indexedDB.open('provider-test', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('library');
      const db = await new Promise((ok, fail) => { request.onsuccess = () => ok(request.result); request.onerror = () => fail(request.error); });
      const tx = db.transaction('library', 'readwrite');
      tx.objectStore('library').put({ credit, blob: new Blob([Uint8Array.fromBase64(base64)], { type: 'image/jpeg' }) }, 'wallpaper');
      await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onabort = () => fail(tx.error); });
      db.close();
    }, { base64: bytes.toString('base64'), credit: fixture });
    await context.close();
    context = await launch();
    page = await open(context);
    const result = await page.evaluate(async () => {
      const request = indexedDB.open('provider-test', 1);
      const db = await new Promise((ok, fail) => { request.onsuccess = () => ok(request.result); request.onerror = () => fail(request.error); });
      const get = db.transaction('library').objectStore('library').get('wallpaper');
      const { blob, credit } = await new Promise((ok, fail) => { get.onsuccess = () => ok(get.result); get.onerror = () => fail(get.error); });
      const image = new Image();
      const url = URL.createObjectURL(blob);
      try {
        image.src = url;
        await image.decode();
        document.body.append(image);
        const caption = document.createElement('p');
        caption.textContent = `${credit.author}. ${credit.title}. `;
        const source = document.createElement('a');
        source.href = credit.descriptionPageUrl ?? credit.source;
        source.textContent = 'Source';
        caption.append(source, ' ');
        const license = document.createElement('a');
        license.href = credit.license.url ?? credit.license.licenseUrl;
        license.textContent = credit.license.name;
        caption.append(license);
        document.body.append(caption);
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())).toHex();
        return { offline: !navigator.onLine, hash, width: image.naturalWidth, height: image.naturalHeight, credit,
          caption:caption.textContent, sourceLink:source.href, licenseLink:license.href };
      } finally { URL.revokeObjectURL(url); db.close(); }
    });
    assert.equal(result.offline, true);
    assert.equal(result.hash, fixture.testedVariantSha256);
    assert.deepEqual([result.width, result.height], dimensions);
    assert.deepEqual(result.credit, fixture);
    assert(result.caption.includes(fixture.author));
    assert.equal(result.sourceLink, fixture.descriptionPageUrl ?? fixture.source);
    assert.equal(result.licenseLink, fixture.license.url ?? fixture.license.licenseUrl);
    return { kind: 'isolated provider fixture, not product backup', ...result };
  } finally {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
}
module.exports = replay;
if (require.main === module) {
  const fixture = require('./licenses.json').assets.find(asset => asset.provider === 'Cleveland Museum of Art');
  (async () => {
    const bytes = await readFile(process.argv[2]);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), fixture.testedVariantSha256);
    console.log(JSON.stringify(await replay(bytes, fixture, [1536, 1931]), null, 2));
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
