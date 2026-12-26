import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ReportedStep, ReportedTest } from './fixture-steps/reporter.js';

// The fixture's boxed steps and default timings, in a real Playwright run
// (docs/usage/client.md#steps-in-the-report, docs/usage/client.md#default-timings).
const dir = fileURLToPath(new URL('./fixture-steps/', import.meta.url));
const playwright = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const spec = readFileSync(join(dir, 'steps.spec.ts'), 'utf8').split('\n');

/** `steps.spec.ts:<line>` of the line marked `// step:<name>`. */
function marked(name: string): string {
  const line = spec.findIndex((text) => text.includes(`// step:${name}`));
  if (line < 0) throw new Error(`no line marked step:${name}`);
  return `steps.spec.ts:${line + 1}`;
}

/** The titles of a step tree, children indented. */
function titles(steps: ReportedStep[], indent = ''): string[] {
  return steps.flatMap((step) => [`${indent}${step.title}`, ...titles(step.steps, `${indent}  `)]);
}

let folder: string;
let tests: ReportedTest[];
let output: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'fixture-steps-'));
  const report = join(folder, 'report.json');
  const run = spawnSync(
    process.execPath,
    [playwright, 'test', '-c', dir, '--output', join(folder, 'out')],
    { env: { ...process.env, STEPS_REPORT: report }, encoding: 'utf8' },
  );
  output = run.stdout + run.stderr;
  tests = JSON.parse(readFileSync(report, 'utf8')) as ReportedTest[];
}, 60_000);
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

const test = (title: string): ReportedTest => {
  const found = tests.find((t) => t.title === title);
  if (found === undefined) throw new Error(`no test "${title}" in the run:\n${output}`);
  return found;
};

describe('the fixture in a Playwright run', () => {
  it('shows each call as a step, with what it said inside', () => {
    expect(test('steps').status, output).toBe('passed');
    expect(titles(test('steps').steps)).toEqual([
      'focus the browser window',
      'press h, h',
      '  → "h,h said"',
      'click at 10, 20',
      '  → "Clicked"',
      'walk Tab to words "Save"',
      '  press Tab',
      '    → "Name, edit"',
      '  press Tab',
      '    → "Save, button"',
      'walk Tab, 1 press',
      '  press Tab',
      '    → "Cancel, button"',
      'expect walk Tab, Enter, Tab, 3 stops',
      '  press Tab',
      '    → "Name, edit"',
      '  press Enter',
      '    → "Enter said"',
      '  press Tab',
      '    → "Save, button"',
      'expect walk Tab, 0 stops',
      'ask the focus until "Insert+Tab said"',
      '  press Insert+Tab',
      '    → "Insert+Tab said"',
    ]);
  });

  it("puts a step, and its presses, at the test's line", () => {
    const [, press, , walk] = test('steps').steps;
    expect(press!.at).toBe(marked('press'));
    expect(press!.steps[0]!.at).toBe(marked('press'));
    expect(walk!.at).toBe(marked('walkTo'));
    const inWalk = (steps: ReportedStep[]): (string | undefined)[] =>
      steps.flatMap((step) => [step.at, ...inWalk(step.steps)]);
    expect(new Set(inWalk(walk!.steps))).toEqual(new Set([marked('walkTo')]));
    const asked = test('steps').steps.at(-1)!;
    expect(new Set(inWalk([asked]))).toEqual(new Set([marked('sayAtFocus')]));
  });

  it("points a failure at the test's line, not into the fixture", () => {
    const walk = test('a failed walk');
    expect(walk.status, output).toBe('failed');
    expect(walk.steps[0]).toMatchObject({ title: 'expect walk Tab, 2 stops', error: true });
    expect(walk.errorsAt).toEqual([marked('failedWalk')]);

    const press = test('a press that throws');
    expect(press.steps[0]).toMatchObject({ title: 'press boom', error: true });
    expect(press.errorsAt).toEqual([marked('failedPress')]);
  });

  it('shows a page load as a step, at the line of the test, also when it fails', () => {
    const loads = test('page loads');
    expect(loads.status, output).toBe('passed');
    expect(titles(loads.steps)).toEqual([
      'open /form',
      '  → "Page read"',
      'open the base URL',
      '  → "Page read"',
      `open data:text/html,${'x'.repeat(105)}…`,
      '  → "Page read"',
      'record the navigation',
      '  → "Page read"',
    ]);
    expect(loads.steps[0]!.at).toBe(marked('goto'));
    expect(loads.steps[0]!.steps[0]!.at).toBe(marked('goto'));
    expect(loads.steps[3]!.at).toBe(marked('navigation'));
    expect(test('a page that fails to load').errorsAt).toEqual([marked('failedGoto')]);
    expect(test('a page load without a page').errorsAt).toEqual([marked('noPage')]);
    expect(test('a navigation that throws').errorsAt).toEqual([marked('failedNavigation')]);
  });

  it('records page loads on the current page, with times of their own', () => {
    for (const title of [
      'what a page load returns',
      'a page load that says nothing',
      'without `page` there is nothing to open',
      'a hook without `page`',
      'times of nvda',
      'times of jaws',
    ]) {
      expect(test(title).status, output).toBe('passed');
    }
  });

  it('shows no steps with speechCaptureSteps: false', () => {
    expect(test('no steps').status, output).toBe('passed');
    expect(test('no steps').steps).toEqual([]);
  });

  it('knows which page is the current one', () => {
    for (const title of [
      "walks report the current page's focused element",
      'without `page` there is nothing to focus',
      'a page override that uses screenReader',
    ]) {
      expect(test(title).status, output).toBe('passed');
    }
  });

  it('gives recordKeys, recordClick and the walks the default timings, not speech.record', () => {
    expect(test('defaults').status, output).toBe('passed');
  });
});
