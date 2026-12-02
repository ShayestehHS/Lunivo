// Usage: LUNIVO_CHROME=/path/to/chrome node smoke.cjs OUTPUT_DIR [NAME=UNPACKED_DIR ...]
const {chromium} = require('playwright-core');
const {mkdtemp, mkdir, readFile, rm, writeFile} = require('node:fs/promises');
const {join, resolve} = require('node:path');
const {tmpdir} = require('node:os');

async function main() {
  const [out, ...entries] = process.argv.slice(2);
  if (!out || !process.env.LUNIVO_CHROME) throw new Error('Specify OUTPUT_DIR and LUNIVO_CHROME');
  await mkdir(out, {recursive:true});
  const rows = [];
  for (const entry of ['stock', ...entries]) {
    const [name, dir] = entry.split('=');
    if (!/^[\w-]+$/.test(name) || (entry !== 'stock' && !dir)) throw new Error('Expected NAME=UNPACKED_DIR');
    const ext = dir && resolve(dir);
    const manifest = ext && JSON.parse(await readFile(join(ext,'manifest.json')));
    const profile = await mkdtemp(join(tmpdir(),'lunivo-competitor-'));
    let context;
    try {
      context = await chromium.launchPersistentContext(profile, {
        executablePath:process.env.LUNIVO_CHROME, chromiumSandbox:true, headless:true,
        ignoreDefaultArgs:['--disable-extensions'],
        args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND',
          ...(ext ? [`--disable-extensions-except=${ext}`,`--load-extension=${ext}`] : [])],
      });
      await context.setOffline(true);
      const page = await context.newPage();
      await page.goto('chrome://newtab/');
      const actual = await page.evaluate(() => location.href);
      if (ext && (!actual.startsWith('chrome-extension://') || new URL(actual).pathname !== '/'+manifest.chrome_url_overrides.newtab)) throw new Error(`Override not active: ${actual}`);
      await page.screenshot({path:join(out,`${name}-smoke.png`)});
      rows.push({name,version:manifest?.version ?? null,url:actual,title:await page.title(),text:(await page.locator('body').innerText()).slice(0,200),status:'opened'});
    } catch (error) {
      rows.push({name,version:manifest?.version ?? null,status:'failed',reason:error.message});
    } finally {
      await context?.close();
      await rm(profile,{recursive:true,force:true});
    }
  }
  await writeFile(join(out,'competitor-smoke.json'),JSON.stringify(rows,null,2)+'\n');
  if (rows.some(row => row.status === 'failed')) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode=1; });
