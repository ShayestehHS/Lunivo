import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const metrics = [['FCP', 'fcp_ms'], ['Wallpaper', 'wallpaper_ms'], ['Usable', 'usable_ms']];
const percentile = (sorted, p) => sorted[Math.ceil(p * sorted.length) - 1];

export function renderReport(data) {
  if (!Array.isArray(data.trials)) throw new Error('trials must be an array');
  const lines = ['# Benchmark trials', '', 'p99 is descriptive for sparse samples.', '',
    '| Case | Metric | Valid | p50 ms | p95 ms | p99 ms |', '| --- | --- | ---: | ---: | ---: | ---: |'];
  for (const name of [...new Set(data.trials.map(t => t.case))].sort()) {
    const valid = data.trials.filter(t => t.case === name && t.status === 'ok');
    for (const [label, key] of metrics) {
      const values = valid.map(t => t[key]).filter(Number.isFinite).sort((a, b) => a - b);
      const cells = values.length ? [0.5, 0.95, 0.99].map(p => percentile(values, p)) : ['n/a', 'n/a', 'n/a'];
      lines.push(`| ${escapeCell(name)} | ${label} | ${values.length} | ${cells.join(' | ')} |`);
    }
  }
  lines.push('', '## All recorded trials', '', '| Trial | Case | Status | FCP ms | Wallpaper ms | Usable ms | Cause |',
    '| --- | --- | --- | ---: | ---: | ---: | --- |');
  for (const trial of data.trials) {
    const values = metrics.map(([, key]) => Number.isFinite(trial[key]) ? trial[key] : 'n/a');
    lines.push(`| ${escapeCell(trial.id)} | ${escapeCell(trial.case)} | ${escapeCell(trial.status)} | ${values.join(' | ')} | ${escapeCell(trial.cause ?? '')} |`);
  }
  return `${lines.join('\n')}\n`;
}

function escapeCell(value) {
  return String(value ?? '').replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, output] = process.argv;
  if (!input || !output) throw new Error('usage: node report.mjs trials.json report.md');
  await writeFile(output, renderReport(JSON.parse(await readFile(input, 'utf8'))));
}
