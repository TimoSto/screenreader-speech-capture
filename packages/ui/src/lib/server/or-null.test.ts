import { error } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { orNull } from './or-null.js';

describe('orNull', () => {
  it('passes the answer on', async () => {
    await expect(orNull(Promise.resolve(3))).resolves.toBe(3);
  });

  it("answers null for the bridge's failure, and rejects with a bug", async () => {
    const refused = new Promise<never>(() => error(502, 'The bridge is not reachable'));
    await expect(orNull(refused)).resolves.toBeNull();
    await expect(orNull(Promise.reject(new TypeError('boom')))).rejects.toThrow('boom');
  });
});
