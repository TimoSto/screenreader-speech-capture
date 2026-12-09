import { describe, expect, it } from 'vitest';
import { coverageTable, type FileSummary } from './summary.js';

const ROOT = '/repo';

function file(lines: [number, number], branches: [number, number] = [0, 0]): FileSummary {
  const metric = ([covered, total]: [number, number]) => ({ covered, total });
  return {
    lines: metric(lines),
    branches: metric(branches),
    functions: metric(lines),
    statements: metric(lines),
  };
}

describe('coverageTable', () => {
  it('sums the files of each package and tool, sorted by name, with the total last', () => {
    const table = coverageTable(
      {
        total: file([7, 10], [1, 2]),
        '/repo/tools/release/src/plan.ts': file([1, 2]),
        '/repo/packages/ui/src/a.ts': file([3, 4], [1, 2]),
        '/repo/packages/ui/src/lib/b.ts': file([3, 4]),
      },
      ROOT,
    );
    expect(table.split('\n')).toEqual([
      '## Coverage',
      '',
      '| | Lines | Branches | Functions | Statements |',
      '| --- | ---: | ---: | ---: | ---: |',
      '| `packages/ui` | 75.0% | 50.0% | 75.0% | 75.0% |',
      '| `tools/release` | 50.0% | – | 50.0% | 50.0% |',
      '| **Total** | 70.0% | 50.0% | 70.0% | 70.0% |',
      '',
    ]);
  });

  it('reads Windows paths and skips files outside packages and tools', () => {
    const table = coverageTable(
      {
        total: file([1, 1]),
        'C:\\repo\\packages\\bridge\\src\\main.ts': file([1, 1]),
        '/elsewhere/x.ts': file([0, 5]),
      },
      'C:\\repo',
    );
    expect(table).toContain('| `packages/bridge` | 100.0% |');
    expect(table).not.toContain('elsewhere');
  });
});
