// Helper to run the PA#4 checker N times on the same dataset and compare stability, recall, unsure
// rate, and cost for PA4.md. Usage:
//   node --env-file=.env --import tsx scripts/eval-repeat.ts --data leetkob-eval --runs 3
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main as checkerMain } from '../src/checker/cli.ts';

function arg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && process.argv[idx + 1] ? (process.argv[idx + 1] as string) : fallback;
}

const data = arg('--data', 'leetkob-eval');
const runs = Number(arg('--runs', '3'));
const dir = mkdtempSync(join(tmpdir(), 'eval-repeat-'));

interface Summary {
  wrongful: number;
  recall: number;
  unsureRate: number;
  caught: number;
  violationLabels: number;
  unsure: number;
  pairs: number;
}

const verdictMaps: Map<string, string>[] = [];
const summaries: Summary[] = [];
const costs: number[] = [];

for (let i = 1; i <= runs; i++) {
  const pred = join(dir, `pred-${i}.jsonl`);
  const calls = join(dir, `calls-${i}.jsonl`);
  const summaryFile = join(dir, `summary-${i}.json`);
  const code = await checkerMain(['--data', data, '--out', pred, '--calls', calls]);
  if (code !== 0) process.exit(code);

  try {
    execFileSync(
      process.execPath,
      ['leetkob-eval/eval.mjs', '--data', data, '--predictions', pred, '--json', summaryFile],
      {
        stdio: 'inherit',
      },
    );
  } catch {
    // eval.mjs still writes summaryFile on exit 1
  }
  const summary = JSON.parse(readFileSync(summaryFile, 'utf8')) as Summary;
  summaries.push(summary);

  const map = new Map<string, string>();
  for (const line of readFileSync(pred, 'utf8').trim().split('\n')) {
    if (!line) continue;
    const row = JSON.parse(line) as { solution: string; constraint: string; verdict: string };
    map.set(`${row.solution}\u0000${row.constraint}`, row.verdict);
  }
  verdictMaps.push(map);

  let cost = 0;
  for (const line of readFileSync(calls, 'utf8').trim().split('\n')) {
    if (!line) continue;
    cost += Number((JSON.parse(line) as { costUsd?: number }).costUsd ?? 0);
  }
  costs.push(cost);
}

const allKeys = new Set(verdictMaps.flatMap((m) => [...m.keys()]));
let changedPairs = 0;
for (const key of allKeys) {
  const distinct = new Set(verdictMaps.map((m) => m.get(key) ?? 'missing'));
  if (distinct.size > 1) changedPairs++;
}

const recalls = summaries.map((s) => s.recall);
const unsures = summaries.map((s) => s.unsureRate);
process.stdout.write(
  [
    '',
    `Repeated runs (${runs}) on ${data}:`,
    ...summaries.map(
      (s, idx) =>
        `  Run ${idx + 1}: wrongful=${s.wrongful}, recall=${(s.recall * 100).toFixed(1)}% (${s.caught}/${s.violationLabels}), unsure=${(s.unsureRate * 100).toFixed(1)}% (${s.unsure}/${s.pairs}), cost=$${(costs[idx] ?? 0).toFixed(4)}`,
    ),
    `  Pairs changed across runs: ${changedPairs}`,
    `  Recall range: ${(Math.min(...recalls) * 100).toFixed(1)}% – ${(Math.max(...recalls) * 100).toFixed(1)}%`,
    `  Unsure range: ${(Math.min(...unsures) * 100).toFixed(1)}% – ${(Math.max(...unsures) * 100).toFixed(1)}%`,
    '',
  ].join('\n'),
);
