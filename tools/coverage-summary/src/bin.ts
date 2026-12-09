/**
 * Writes the coverage of `pnpm test:coverage` as a table per package: to the job summary in GitHub
 * Actions (`GITHUB_STEP_SUMMARY`), otherwise to stdout.
 *
 *   tsx tools/coverage-summary/src/bin.ts [coverage/coverage-summary.json]
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { coverageTable, type CoverageSummary } from './summary.js';

const file = resolve(process.argv[2] ?? 'coverage/coverage-summary.json');
let summary: CoverageSummary;
try {
  summary = JSON.parse(readFileSync(file, 'utf8')) as CoverageSummary;
} catch (error) {
  console.error(`Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const table = coverageTable(summary, process.cwd());
const target = process.env.GITHUB_STEP_SUMMARY;
if (target === undefined || target === '') console.log(table);
else appendFileSync(target, table);
