// The versions the package, the bridge and CI name must agree: Playwright
// (docs/usage/playwright-server.md#version) and Node.
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAYWRIGHT_VERSION } from '../../bridge/src/adapters/out/playwright/playwright-server.js';
import packageJson from '../package.json' with { type: 'json' };

const ciWorkflow = () =>
  readFile(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8');

const peer = packageJson.peerDependencies['@playwright/test'];
const dev = packageJson.devDependencies['@playwright/test'];

/** The numbers of an exact `major.minor.patch`. */
function parts(version: string): number[] {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`not an exact version: ${version}`);
  return match.slice(1).map(Number);
}

const atLeast = (version: string, floor: string) => {
  const [a, b] = [parts(version), parts(floor)];
  const at = a.findIndex((n, i) => n !== b[i]);
  return at === -1 || a[at]! > b[at]!;
};

describe('@playwright/test versions', () => {
  const floor = /^>=(\d+\.\d+\.\d+) <2$/.exec(peer)?.[1];

  it('accepts a range of 1.x as a peer, from a tested floor', () => {
    expect(floor).toBeDefined();
  });

  it("develops against the bridge's default version, inside the range", () => {
    expect(dev).toBe(DEFAULT_PLAYWRIGHT_VERSION);
    expect(atLeast(dev, floor!)).toBe(true);
    expect(parts(dev)[0]).toBe(1);
  });

  it('checks the floor and the current version in CI', async () => {
    expect(await ciWorkflow()).toContain(`playwright: ['${floor}', '${dev}']`);
  });
});

describe('Node versions', () => {
  it('runs the packed client in CI from the engines floor on', async () => {
    const floor = /^>=(\d+\.\d+\.\d+)$/.exec(packageJson.engines.node)?.[1];
    expect(floor).toBeDefined();
    expect(await ciWorkflow()).toContain(`node: ['${floor}', '24']`);
  });
});
