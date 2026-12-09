/** One metric of Vitest's `json-summary` reporter (`coverage/coverage-summary.json`). */
export interface Metric {
  total: number;
  covered: number;
}

const METRICS = ['lines', 'branches', 'functions', 'statements'] as const;
type MetricName = (typeof METRICS)[number];

export type FileSummary = Record<MetricName, Metric>;

/** The report: `total`, then one entry per file, keyed by its absolute path. */
export type CoverageSummary = Record<string, FileSummary>;

/** The package or tool a file belongs to (`packages/ui`), or `null` outside of them. */
function groupOf(file: string, root: string): string | null {
  const relative = file.startsWith(root) ? file.slice(root.length).replace(/^[/\\]+/, '') : file;
  const match = /^(packages|tools)[/\\]([^/\\]+)/.exec(relative);
  return match === null ? null : `${match[1]}/${match[2]}`;
}

function emptySummary(): FileSummary {
  return {
    lines: { total: 0, covered: 0 },
    branches: { total: 0, covered: 0 },
    functions: { total: 0, covered: 0 },
    statements: { total: 0, covered: 0 },
  };
}

function percent({ total, covered }: Metric): string {
  return total === 0 ? '–' : `${((100 * covered) / total).toFixed(1)}%`;
}

function row(name: string, summary: FileSummary): string {
  return `| ${name} | ${METRICS.map((metric) => percent(summary[metric])).join(' | ')} |`;
}

/**
 * The coverage as a markdown table for the CI job summary: one row per package and tool (files of
 * `root`, the repository), sorted by name, and the total last.
 */
export function coverageTable(summary: CoverageSummary, root: string): string {
  const groups = new Map<string, FileSummary>();
  for (const [file, metrics] of Object.entries(summary)) {
    if (file === 'total') continue;
    const name = groupOf(file, root);
    if (name === null) continue;
    let group = groups.get(name);
    if (group === undefined) {
      group = emptySummary();
      groups.set(name, group);
    }
    for (const metric of METRICS) {
      group[metric].total += metrics[metric].total;
      group[metric].covered += metrics[metric].covered;
    }
  }
  const total = summary.total ?? emptySummary();
  return [
    '## Coverage',
    '',
    '| | Lines | Branches | Functions | Statements |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...[...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, group]) => row(`\`${name}\``, group)),
    row('**Total**', total),
    '',
  ].join('\n');
}
