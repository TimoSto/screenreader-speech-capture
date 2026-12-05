import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseJson, replaceFile } from './config-file.js';

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-config-file-'));
  file = path.join(dir, 'sub', 'c.json');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

describe('parseJson', () => {
  it('accepts a leading byte order mark', () => {
    expect(parseJson('\uFEFF{"a":1}')).toEqual({ a: 1 });
  });
});

describe('replaceFile', () => {
  const read = () => fs.readFile(file, 'utf8');
  const folder = () => fs.readdir(path.dirname(file));

  it('creates the folder and replaces the file', async () => {
    await replaceFile(file, 'one');
    await replaceFile(file, 'two');
    expect(await read()).toBe('two');
    expect(await folder()).toEqual(['c.json']);
  });

  it('runs beforeRename while the file still has its old content', async () => {
    await replaceFile(file, 'one');
    let seen = '';
    await replaceFile(file, 'two', {
      beforeRename: async () => {
        seen = await read();
      },
    });
    expect(seen).toBe('one');
  });

  it('keeps the file and removes the temporary one when a step fails', async () => {
    await replaceFile(file, 'one');
    const beforeRename = () => Promise.reject(new Error('no'));
    await expect(replaceFile(file, 'two', { beforeRename })).rejects.toThrow('no');
    expect(await read()).toBe('one');
    expect(await folder()).toEqual(['c.json']);
  });

  const blocked = (code: string) => Object.assign(new Error(`${code}: rename`), { code });

  it.each(['EPERM', 'EACCES', 'EBUSY'])('tries a rename blocked with %s again', async (code) => {
    const rename = vi.spyOn(fs, 'rename').mockRejectedValueOnce(blocked(code));
    await replaceFile(file, 'one');
    expect(rename).toHaveBeenCalledTimes(2);
    expect(await read()).toBe('one');
    expect(await folder()).toEqual(['c.json']);
  });

  it('gives up on a rename that stays blocked', async () => {
    vi.spyOn(fs, 'rename').mockRejectedValue(blocked('EPERM'));
    await expect(replaceFile(file, 'one')).rejects.toThrow('EPERM');
    expect(await folder()).toEqual([]);
  });

  it('does not try again after another failure', async () => {
    const rename = vi.spyOn(fs, 'rename').mockRejectedValue(blocked('ENOSPC'));
    await expect(replaceFile(file, 'one')).rejects.toThrow('ENOSPC');
    expect(rename).toHaveBeenCalledTimes(1);
  });

  it('lets writes at the same time all succeed', async () => {
    await Promise.all(['a', 'b', 'c'].map((content) => replaceFile(file, content)));
    expect(['a', 'b', 'c']).toContain(await read());
    expect(await folder()).toEqual(['c.json']);
  });
});
