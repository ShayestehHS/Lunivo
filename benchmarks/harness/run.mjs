import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runBaseline } from './worker.mjs';

let mode;
try {
  const { values } = parseArgs({ options: {
    suite: { type: 'string' }, mode: { type: 'string' }, out: { type: 'string' },
  } });
  ({ mode } = values);
  if (!values.suite || !['smoke', 'record'].includes(mode) || !values.out) {
    throw new Error('usage: node benchmarks/harness/run.mjs --suite baseline --mode <smoke|record> --out <directory>');
  }
  if (values.suite !== 'baseline') throw new Error(`suite not implemented: ${values.suite}`);
  const result = await runBaseline(mode);
  await mkdir(values.out, { recursive: true });
  const artifact = join(values.out, 'baseline.json');
  await writeFile(artifact, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' });
  console.log(artifact);
} catch (error) {
  console.error(`${mode === 'record' ? 'measurement refused: ' : ''}${error.message}`);
  process.exitCode = 1;
}
