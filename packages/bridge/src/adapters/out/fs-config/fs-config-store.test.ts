import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FsConfigStore } from './fs-config-store.js';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-config-'));
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('FsConfigStore', () => {
  it('loads nothing when there is no file yet', async () => {
    expect(await new FsConfigStore(path.join(dir, 'config.json')).load()).toBeUndefined();
  });

  it('saves into a new directory and loads it again, leaving no temporary file', async () => {
    const file = path.join(dir, 'nested', 'config.json');
    const store = new FsConfigStore(file);
    await store.save({ tcp: { port: 4450 } });
    expect(await store.load()).toEqual({ tcp: { port: 4450 } });
    expect(await fs.readFile(file, 'utf8')).toBe('{\n  "tcp": {\n    "port": 4450\n  }\n}\n');
    expect(await fs.readdir(path.dirname(file))).toEqual(['config.json']);
  });

  it('names the file when it is not valid JSON', async () => {
    const file = path.join(dir, 'config.json');
    await fs.writeFile(file, '{ "tcp": ');
    await expect(new FsConfigStore(file).load()).rejects.toThrow(
      `The config file ${file} is not valid JSON`,
    );
  });

  it('reads a file with a byte order mark', async () => {
    const file = path.join(dir, 'config.json');
    await fs.writeFile(file, '\uFEFF{"tcp":{"port":4450}}');
    expect(await new FsConfigStore(file).load()).toEqual({ tcp: { port: 4450 } });
  });

  it('keeps the previous file as .bak and falls back on it when the file is empty', async () => {
    const file = path.join(dir, 'config.json');
    const store = new FsConfigStore(file);
    await store.save({ tcp: { port: 4450 } });
    await store.save({ tcp: { port: 4451 } });
    expect(JSON.parse(await fs.readFile(`${file}.bak`, 'utf8'))).toEqual({ tcp: { port: 4450 } });
    await fs.writeFile(file, '');
    expect(await store.load()).toEqual({ tcp: { port: 4450 } });
  });

  /** A store with two saves behind it: port 4451 in the file, 4450 in the `.bak`. */
  async function savedTwice() {
    const file = path.join(dir, 'config.json');
    const store = new FsConfigStore(file);
    await store.save({ tcp: { port: 4450 } });
    await store.save({ tcp: { port: 4451 } });
    const warnings: string[] = [];
    return { file, store, warnings, warn: (message: string) => void warnings.push(message) };
  }

  it.each([
    ['empty', ''],
    ['white space', ' \r\n'],
    ['a byte order mark only', '\uFEFF'],
    ['NUL bytes', '\0\0\0\0'],
  ])('warns when it uses the .bak for a file that is %s', async (_name, content) => {
    const { file, store, warnings, warn } = await savedTwice();
    await fs.writeFile(file, content);
    expect(await store.load(warn)).toEqual({ tcp: { port: 4450 } });
    expect(warnings).toEqual([
      `The config file ${file} is empty: using the previous version, ${file}.bak`,
    ]);
  });

  it.each([
    ['a typo', '{ "tcp": { "port": 4777, } }'],
    ['cut off', '{ "tcp": { "po'],
  ])('rejects a file with %s instead of using the .bak, and names both', async (_name, content) => {
    const { file, store, warnings, warn } = await savedTwice();
    await fs.writeFile(file, content);
    const error = (await store.load(warn).catch((e: unknown) => e)) as Error;
    expect(error.message).toContain(`The config file ${file} is not valid JSON: `);
    expect(error.message).toContain(`copy the previous version, ${file}.bak, over it`);
    expect(warnings).toEqual([]);
  });

  it('treats an empty file without a .bak like a missing one, and warns', async () => {
    const file = path.join(dir, 'config.json');
    await fs.writeFile(file, '');
    const warnings: string[] = [];
    const loaded = await new FsConfigStore(file).load((message) => void warnings.push(message));
    expect(loaded).toBeUndefined();
    expect(warnings).toEqual([
      `The config file ${file} is empty: there is no previous version, so it counts as missing`,
    ]);
  });

  it('keeps a broken file as .broken when saving over it, and warns', async () => {
    const { file, store, warnings, warn } = await savedTwice();
    await fs.writeFile(file, '{ "tcp": { "port": 4777, } }');
    await store.save({ tcp: { port: 4452 } }, warn);
    expect(await fs.readFile(`${file}.broken`, 'utf8')).toBe('{ "tcp": { "port": 4777, } }');
    expect(JSON.parse(await fs.readFile(`${file}.bak`, 'utf8'))).toEqual({ tcp: { port: 4450 } });
    expect(await store.load()).toEqual({ tcp: { port: 4452 } });
    expect(warnings).toEqual([
      `The config file ${file} was not valid JSON: kept as ${file}.broken before saving over it`,
    ]);
  });

  it('does not replace an earlier .broken with a blank file', async () => {
    const { file, store, warnings, warn } = await savedTwice();
    await fs.writeFile(`${file}.broken`, 'earlier');
    await fs.writeFile(file, '');
    await store.save({ tcp: { port: 4452 } }, warn);
    expect(await fs.readFile(`${file}.broken`, 'utf8')).toBe('earlier');
    expect(warnings).toEqual([]);
  });

  it('does not replace a good .bak with a broken file', async () => {
    const file = path.join(dir, 'config.json');
    const store = new FsConfigStore(file);
    await store.save({ tcp: { port: 4450 } });
    await store.save({ tcp: { port: 4451 } });
    await fs.writeFile(file, '');
    await store.save({ tcp: { port: 4452 } });
    expect(JSON.parse(await fs.readFile(`${file}.bak`, 'utf8'))).toEqual({ tcp: { port: 4450 } });
  });
});
