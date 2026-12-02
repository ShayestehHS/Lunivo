import { runBaseline } from './worker.mjs';

const [command, stage, ...extra] = process.argv.slice(2);
const mode = !extra.length && (command === '--preflight' && stage === undefined ? 'preflight'
  : command === 'baseline' && ['smoke', 'record'].includes(stage) ? stage : null);

try {
  if (!mode) throw new Error('usage: node benchmarks/harness/verify.mjs --preflight | baseline smoke | baseline record');
  console.log(JSON.stringify(await runBaseline(mode), null, 2));
} catch (error) {
  console.error(`${mode === 'record' ? 'measurement refused: ' : ''}runner preflight: ${error.message}`);
  process.exitCode = 1;
}
