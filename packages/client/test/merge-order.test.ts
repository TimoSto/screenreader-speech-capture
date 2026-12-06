import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// A fixture that overrides `page` runs before or after the speech fixture's focusing, depending on
// the order of `mergeTests` (docs/usage/client.md#adding-it-to-an-existing-suite).
const dir = fileURLToPath(new URL('./merge-order/', import.meta.url));
const playwright = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const temp: string[] = [];
afterEach(() => {
  for (const path of temp.splice(0)) rmSync(path, { recursive: true, force: true });
});

function order(title: string): string[] {
  const folder = mkdtempSync(join(tmpdir(), 'merge-order-'));
  temp.push(folder);
  const log = join(folder, 'order.log');
  const run = spawnSync(
    process.execPath,
    [playwright, 'test', '-c', dir, '--grep', title, '--output', join(folder, 'out')],
    { env: { ...process.env, ORDER_LOG: log }, encoding: 'utf8' },
  );
  expect(run.status, run.stdout + run.stderr).toBe(0);
  return readFileSync(log, 'utf8').trim().split('\n');
}

describe('a fixture that overrides page', () => {
  it('signs in before the focusing when the speech fixture is merged last', () => {
    expect(order('speech fixture last')).toEqual(['sign-in', 'focus']);
  });

  it('signs in after the focusing when the speech fixture is merged first', () => {
    expect(order('speech fixture first')).toEqual(['focus', 'sign-in']);
  });
});
