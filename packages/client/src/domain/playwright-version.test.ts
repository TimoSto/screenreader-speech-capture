import { describe, expect, it } from 'vitest';
import { PlaywrightVersionError } from './errors.js';
import { checkPlaywrightVersion } from './playwright-version.js';

describe('checkPlaywrightVersion', () => {
  it.each([
    ['1.65.1', '1.65.1'],
    ['1.65.1', '1.65.0'],
    ['1.62.0', '1.62.3'],
    ['1.66.0', '1.66.0-alpha-2026-11-18'],
    // Not versions to compare: Playwright's server has the last word.
    ['1.65.1', 'next'],
    ['', '1.65.1'],
  ])('accepts a bridge on %s with %s here', (server, local) => {
    expect(() => checkPlaywrightVersion(server, local)).not.toThrow();
  });

  it.each([
    ['1.65.1', '1.64.0'],
    ['1.65.1', '1.66.0'],
    ['1.65.1', '2.65.1'],
    ['1.6.0', '1.65.0'],
  ])('refuses a bridge on %s with %s here', (server, local) => {
    expect(() => checkPlaywrightVersion(server, local)).toThrow(PlaywrightVersionError);
  });

  it('names both versions and both ways to fix it', () => {
    expect(() => checkPlaywrightVersion('1.65.1', '1.62.0')).toThrow(
      "This project runs Playwright 1.62.0, the bridge's Playwright server runs 1.65.1: major " +
        'and minor must match. Install @playwright/test@1.65.1 here, or set the bridge to ' +
        '1.62.0 (--playwright-version or playwright.version) and restart it.',
    );
  });
});
