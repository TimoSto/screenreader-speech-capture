import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageDirsOf, readNotice, readViteLicenses, renderNotices } from './notices.js';

const tempDir = () => mkdtempSync(join(tmpdir(), 'notices-'));

function fakePackage(files: Record<string, string>): string {
  const dir = tempDir();
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
}

describe('packageDirsOf', () => {
  it('finds the package folder of each module under node_modules, once', () => {
    const store = '/repo/node_modules/.pnpm';
    expect(
      packageDirsOf([
        `${store}/valibot@1.5.0/node_modules/valibot/dist/index.js`,
        `${store}/valibot@1.5.0/node_modules/valibot/dist/other.js`,
        `${store}/@valibot+to-json-schema@1.8.0/node_modules/@valibot/to-json-schema/dist/index.js`,
      ]),
    ).toEqual([
      `${store}/@valibot+to-json-schema@1.8.0/node_modules/@valibot/to-json-schema`,
      `${store}/valibot@1.5.0/node_modules/valibot`,
    ]);
  });

  it('skips workspace sources and virtual modules, and reads Windows paths', () => {
    expect(
      packageDirsOf([
        '/repo/packages/shared/src/index.ts',
        '\0rolldown/runtime.js',
        'C:\\repo\\node_modules\\lit\\index.js?commonjs-entry',
      ]),
    ).toEqual(['C:/repo/node_modules/lit']);
  });
});

describe('readNotice', () => {
  it('reads the SPDX expression and the licence file', () => {
    const dir = fakePackage({
      'package.json': JSON.stringify({ name: 'a', version: '1.0.0', license: 'MIT' }),
      'LICENSE.md': 'MIT text',
    });
    expect(readNotice(dir)).toEqual({
      name: 'a',
      version: '1.0.0',
      license: 'MIT',
      text: 'MIT text',
    });
  });

  it('fails without a licence file or SPDX expression', () => {
    const noFile = fakePackage({
      'package.json': JSON.stringify({ name: 'a', version: '1.0.0', license: 'MIT' }),
    });
    expect(() => readNotice(noFile)).toThrow('a@1.0.0');
    const noSpdx = fakePackage({
      'package.json': JSON.stringify({ name: 'b', version: '1.0.0' }),
      LICENSE: 'text',
    });
    expect(() => readNotice(noSpdx)).toThrow('b@1.0.0');
  });
});

describe('readViteLicenses', () => {
  it('maps the report and fails on an entry without a text', () => {
    const dir = tempDir();
    mkdirSync(join(dir, '.vite'));
    const file = join(dir, '.vite', 'license.json');
    writeFileSync(
      file,
      JSON.stringify([{ name: 'a', version: '1', identifier: 'MIT', text: 't' }]),
    );
    expect(readViteLicenses(file)).toEqual([
      { name: 'a', version: '1', license: 'MIT', text: 't' },
    ]);
    writeFileSync(file, JSON.stringify([{ name: 'b', version: '2', identifier: 'MIT' }]));
    expect(() => readViteLicenses(file)).toThrow('b@2');
  });

  it("takes a named package's text for an entry without one", () => {
    const dir = tempDir();
    const file = join(dir, 'license.json');
    writeFileSync(
      file,
      JSON.stringify([
        { name: 'lit', version: '3', identifier: 'BSD-3-Clause', text: 'lit text' },
        { name: 'shim', version: '1', identifier: 'BSD-3-Clause' },
      ]),
    );
    expect(readViteLicenses(file, { shim: 'lit' })[1]).toEqual({
      name: 'shim',
      version: '1',
      license: 'BSD-3-Clause',
      text: 'lit text',
    });
    expect(() => readViteLicenses(file, { shim: 'other' })).toThrow('shim@1');
  });
});

describe('renderNotices', () => {
  it('lists each package once, sorted, with a fence longer than any backtick run', () => {
    const text = renderNotices('The bridge', [
      { name: 'z', version: '1', license: 'MIT', text: 'zz\n' },
      { name: 'a', version: '2', license: 'Apache-2.0', text: 'has ```code```' },
      { name: 'z', version: '1', license: 'MIT', text: 'zz\n' },
    ]);
    expect(text).toBe(
      [
        '# Third-party notices\n',
        'The bridge contains code or fonts of the following packages. Each is listed with its licence.\n',
        '## a 2 (Apache-2.0)\n\n````text\nhas ```code```\n````\n',
        '## z 1 (MIT)\n\n```text\nzz\n```\n',
      ].join('\n'),
    );
  });
});
