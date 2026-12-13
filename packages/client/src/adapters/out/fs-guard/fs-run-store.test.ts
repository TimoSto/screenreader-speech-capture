import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GuardError } from '../../../domain/errors.js';
import { FsRunStore } from './fs-run-store.js';

let skills: string;
beforeEach(async () => {
  skills = await mkdtemp(join(tmpdir(), 'runs-'));
});
afterEach(() => rm(skills, { recursive: true, force: true }));

const run = { baseUrl: 'https://a.example/', mode: 'read-only' as const };

describe('FsRunStore', () => {
  it('saves, loads and removes a run per session', async () => {
    const store = new FsRunStore(skills);
    expect(await store.load('s')).toBeUndefined();
    await store.save('s', run);
    expect(await store.load('s')).toEqual(run);
    expect(await store.remove('s')).toBe(true);
    expect(await store.remove('s')).toBe(false);
  });

  it('refuses a run file whose URLs are not http(s)', async () => {
    await mkdir(join(skills, 'runs', 'active'), { recursive: true });
    const file = join(skills, 'runs', 'active', 's.json');
    await writeFile(file, JSON.stringify({ ...run, pageUrl: 'javascript:x' }));
    await expect(new FsRunStore(skills).load('s')).rejects.toThrow(/invalid.*http\(s\) URL/);
    await writeFile(file, JSON.stringify({ ...run, baseUrl: 'https://a.example/?q' }));
    await expect(new FsRunStore(skills).load('s')).rejects.toThrow(GuardError);
  });

  it('never names a file outside its folder', async () => {
    await expect(new FsRunStore(skills).save('../x', run)).rejects.toThrow(/can't name a run file/);
  });
});
