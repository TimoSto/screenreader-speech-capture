import { describe, expect, it } from 'vitest';
import type { DossierFolder } from '../../domain/dossier.js';
import { DossierReadError, GuardError } from '../../domain/errors.js';
import type { DeclaredRun, GuardedAction } from '../../domain/run-guard.js';
import type { ApprovalStore } from '../ports/out/approval-store.js';
import type { DossierStore } from '../ports/out/dossier-store.js';
import type { RunStore } from '../ports/out/run-store.js';
import { RunGuardService } from './run-guard-service.js';

class MemoryRuns implements RunStore {
  readonly runs = new Map<string, DeclaredRun>();
  saves = 0;
  failing: Error | undefined;

  load(session: string) {
    return this.failing ? Promise.reject(this.failing) : Promise.resolve(this.runs.get(session));
  }
  save(session: string, run: DeclaredRun) {
    this.saves++;
    this.runs.set(session, run);
    return Promise.resolve();
  }
  remove(session: string) {
    return Promise.resolve(this.runs.delete(session));
  }
}

class MemoryApprovals implements ApprovalStore {
  readonly origins = new Set<string>();
  list() {
    return Promise.resolve([...this.origins].sort());
  }
  add(origin: string) {
    this.origins.add(origin);
    return Promise.resolve();
  }
  remove(origin: string) {
    return Promise.resolve(this.origins.delete(origin));
  }
}

const FOLDER: DossierFolder = {
  root: '/d',
  entries: [],
  problems: [],
  documents: [
    {
      kind: 'app',
      path: 'apps/shop/app.md',
      uses: [],
      environments: { test: 'test' },
      productionHosts: [],
      loginPaths: [],
      uiLanguage: undefined,
      destructive: [],
      body: '',
    },
  ],
};

function setup(load: DossierStore['load'] = () => Promise.resolve(FOLDER)) {
  const runs = new MemoryRuns();
  const approvals = new MemoryApprovals();
  const guard = new RunGuardService({ runs, approvals, dossiers: { load } });
  return { runs, approvals, guard };
}

const TEST = 'https://test.example';
const type: GuardedAction = { kind: 'input', what: 'browser_type', fields: [] };
const dossier = { folder: '/d', app: 'shop', environment: 'test' };

describe('RunGuardService', () => {
  it('allows input in an approved, declared run on its page', async () => {
    const { guard, approvals } = setup();
    approvals.origins.add(TEST);
    await guard.declare({ claudeSession: 's', url: `${TEST}/a`, mode: 'test-data', dossier });
    await guard.observePage('s', `${TEST}/a/b`);
    expect(await guard.check('s', type)).toEqual({ allow: true });
  });

  it('makes a run whose dossier cannot be read read-only', async () => {
    const { guard, approvals } = setup(() => Promise.reject(new DossierReadError('gone')));
    approvals.origins.add(TEST);
    const declared = await guard.declare({
      claudeSession: 's',
      url: TEST,
      mode: 'test-data',
      dossier,
    });
    expect(declared).toMatchObject({ mode: 'read-only', reason: 'gone', guarded: true });
  });

  it('fails closed when a store fails, also on a bug the dossier store throws', async () => {
    const broken = setup(() => Promise.reject(new TypeError('bug')));
    broken.approvals.origins.add(TEST);
    broken.runs.runs.set('s', { baseUrl: `${TEST}/`, mode: 'test-data', dossier });
    expect(await broken.guard.check('s', type)).toEqual({
      allow: false,
      reason: "the call can't be checked: bug",
    });
    const { guard, runs } = setup();
    runs.failing = new GuardError('unreadable run file');
    expect(await guard.check('s', type)).toEqual({
      allow: false,
      reason: "the call can't be checked: unreadable run file",
    });
  });

  it('reads no run for an action that needs none, or for an invalid session', async () => {
    const { guard, runs } = setup();
    runs.failing = new Error('must not be read');
    expect(await guard.check('s', { kind: 'press', keys: ['Tab'] })).toEqual({ allow: true });
    expect((await guard.check('../x', type)).allow).toBe(false);
  });

  it('notes a page only for a run, and only when it changed', async () => {
    const { guard, runs } = setup();
    await guard.observePage('s', `${TEST}/a`);
    expect(runs.saves).toBe(0);
    await guard.declare({ claudeSession: 's', url: TEST, mode: 'read-only' });
    await guard.observePage('s', `${TEST}/a`);
    await guard.observePage('s', `${TEST}/a`);
    await guard.observePage('s', 'javascript:alert(1)');
    expect(runs.saves).toBe(2);
    expect(runs.runs.get('s')?.pageUrl).toBe(`${TEST}/a`);
  });

  it('declares without a session as unguarded and stores nothing', async () => {
    const { guard, runs } = setup();
    expect(await guard.declare({ url: TEST, mode: 'test-data' })).toMatchObject({ guarded: false });
    expect(runs.saves).toBe(0);
    await expect(guard.declare({ url: 'file:///x', mode: 'read-only' })).rejects.toThrow(
      GuardError,
    );
  });

  it('approves only for a person, by origin, and revokes by origin', async () => {
    const { guard } = setup();
    await expect(guard.approve(TEST, { byPerson: false })).rejects.toThrow(/terminal/);
    expect(await guard.approve(`${TEST}/x?y`, { byPerson: true })).toBe(TEST);
    expect(await guard.approvals()).toEqual([TEST]);
    expect(await guard.revoke(`${TEST}/other`)).toEqual({ origin: TEST, revoked: true });
    expect(await guard.revoke(TEST)).toEqual({ origin: TEST, revoked: false });
  });
});
