import { describe, expect, it } from 'vitest';
import { checkPrTitle } from './check.js';
import type { ReleaseConfig } from './config.js';

const config: ReleaseConfig = {
  mainBranch: 'main',
  packages: [
    {
      scope: 'bridge',
      name: '@screenreader-speech-capture/bridge',
      dir: 'packages/bridge',
      extraDirs: ['packages/ui'],
    },
    { scope: 'client', name: '@screenreader-speech-capture/client', dir: 'packages/client' },
  ],
  sharedDirs: ['packages/shared'],
  otherScopes: ['shared', 'fake-speech', 'release', 'deps'],
  unshippedScopes: ['fake-speech', 'release'],
};

const bridgeSrc = 'packages/bridge/src/main.ts';
const clientSrc = 'packages/client/src/main.ts';
const sharedSrc = 'packages/shared/src/index.ts';

describe('checkPrTitle', () => {
  it('accepts a release title and reports its effect', () => {
    expect(checkPrTitle('feat(bridge): markers', [bridgeSrc], config)).toEqual({
      errors: [],
      warnings: [],
      effects: { bridge: 'minor', client: '–' },
    });
  });

  it('counts a change in an extra directory (the UI ships in the bridge) for that package', () => {
    const ui = 'packages/ui/src/routes/+page.svelte';
    expect(checkPrTitle('feat(bridge): live log page', [ui], config).errors).toEqual([]);
    expect(checkPrTitle('feat(client): x', [ui], config).errors).toEqual([
      expect.stringMatching(/Scope `client` is named, but nothing/),
    ]);
  });

  it('reports breaking changes', () => {
    const result = checkPrTitle('fix(bridge,client)!: new DTO', [sharedSrc], config);
    expect(result.errors).toEqual([]);
    expect(result.effects).toEqual({ bridge: 'breaking', client: 'breaking' });
  });

  it('accepts titles that release nothing', () => {
    const result = checkPrTitle('docs: firewall rule', ['docs/usage/vm-setup.md'], config);
    expect(result).toEqual({ errors: [], warnings: [], effects: { bridge: '–', client: '–' } });
  });

  it('rejects a title that is not a Conventional Commit title', () => {
    expect(checkPrTitle('Add markers', [bridgeSrc], config).errors).toEqual([
      expect.stringMatching(/not a Conventional Commit title/),
    ]);
  });

  it('rejects unknown types and scopes', () => {
    expect(checkPrTitle('feature(bridge): x', [bridgeSrc], config).errors).toEqual([
      expect.stringMatching(/Unknown type `feature`/),
    ]);
    expect(checkPrTitle('fix(brigde,bridge): x', [bridgeSrc], config).errors).toEqual([
      expect.stringMatching(/Unknown scope `brigde`/),
    ]);
  });

  it('requires a package scope for releasing types', () => {
    for (const title of ['feat: x', 'fix(shared): x', 'chore(deps)!: x']) {
      expect(checkPrTitle(title, [sharedSrc], config).errors).toEqual([
        expect.stringMatching(/must name at least one of: bridge, client/),
      ]);
    }
  });

  it('rejects a package scope whose package did not change', () => {
    expect(checkPrTitle('fix(bridge,client): x', [bridgeSrc], config).errors).toEqual([
      expect.stringMatching(/Scope `client` is named, but nothing in packages\/client\//),
    ]);
  });

  it('accepts any package scope when shared code changed', () => {
    expect(checkPrTitle('fix(client): x', [sharedSrc], config).errors).toEqual([]);
  });

  it('warns when a released PR changes the source of a package it does not name', () => {
    const result = checkPrTitle('fix(bridge): x', [bridgeSrc, clientSrc], config);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      expect.stringMatching(/packages\/client\/src changed, but the title doesn't name `client`/),
    ]);
  });

  it('does not warn about test files or non-releasing titles', () => {
    const test = 'packages/client/src/main.test.ts';
    expect(checkPrTitle('fix(bridge): x', [bridgeSrc, test], config).warnings).toEqual([]);
    expect(checkPrTitle('refactor: x', [bridgeSrc, clientSrc], config).warnings).toEqual([]);
  });

  it('warns about shared and UI source changes under a title that does not name the package', () => {
    const ui = 'packages/ui/src/routes/+page.svelte';
    const shared = checkPrTitle('fix(client): x', [clientSrc, sharedSrc], config);
    expect(shared.warnings).toEqual([
      expect.stringMatching(/packages\/shared\/src changed, but the title doesn't name `bridge`/),
    ]);
    const both = checkPrTitle('fix(client): x', [clientSrc, ui], config);
    expect(both.warnings).toEqual([
      expect.stringMatching(/packages\/ui\/src changed, but the title doesn't name `bridge`/),
    ]);
    expect(checkPrTitle('fix(bridge,client): x', [sharedSrc, ui], config).warnings).toEqual([]);
    const tests = ['packages/shared/src/a.test.ts', 'packages/ui/src/lib/test/b.ts'];
    expect(checkPrTitle('fix(client): x', [clientSrc, ...tests], config).warnings).toEqual([]);
  });

  it('warns when dependencies change under a title that releases nothing or skips the package', () => {
    const chore = checkPrTitle('chore(deps): bump', ['packages/bridge/package.json'], config, [
      'packages/bridge',
    ]);
    expect(chore.warnings).toEqual([
      expect.stringMatching(/`dependencies` changed in packages\/bridge.*releases nothing/),
    ]);
    const shared = checkPrTitle('fix(client): x', [sharedSrc], config, ['packages/shared']);
    expect(shared.warnings.join()).toMatch(/doesn't name `bridge`/);
    expect(
      checkPrTitle('fix(bridge): x', ['packages/bridge/package.json'], config, ['packages/bridge'])
        .warnings,
    ).toEqual([]);
    expect(checkPrTitle('chore: x', [], config, ['packages/other'])).toMatchObject({
      warnings: [],
    });
  });

  it('lets fix and feat name only tooling scopes, releasing nothing', () => {
    const file = 'tools/release/src/check.ts';
    for (const title of ['fix(release): x', 'feat(release,fake-speech): x', 'fix(release)!: x']) {
      expect(checkPrTitle(title, [file], config)).toEqual({
        errors: [],
        warnings: [],
        effects: { bridge: '–', client: '–' },
      });
    }
    expect(checkPrTitle('fix(shared): x', [sharedSrc], config).errors).toHaveLength(1);
    expect(checkPrTitle('fix(release,shared): x', [sharedSrc], config).errors).toHaveLength(1);
  });
});
