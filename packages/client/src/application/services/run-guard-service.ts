import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { DossierReadError, GuardError } from '../../domain/errors.js';
import {
  dossierFacts,
  isClaudeSession,
  judge,
  needsRun,
  NO_DOSSIER_FACTS,
  originOf,
  runBaseUrl,
  runMode,
  unknownFacts,
  type DeclaredRun,
  type GuardedAction,
  type RunFacts,
  type Verdict,
} from '../../domain/run-guard.js';
import type { DeclareRun, DeclaredRunResult, GuardRuns } from '../ports/in/guard-runs.js';
import type { ApprovalStore } from '../ports/out/approval-store.js';
import type { DossierStore } from '../ports/out/dossier-store.js';
import type { RunStore } from '../ports/out/run-store.js';

/**
 * The run guard. It reads the dossier and the approvals on every check, so a dossier that gets
 * stricter applies at once, and it fails closed (docs/usage/agents.md#run-modes).
 */
export class RunGuardService implements GuardRuns {
  readonly #runs: RunStore;
  readonly #approvals: ApprovalStore;
  readonly #dossiers: DossierStore;

  constructor(deps: { runs: RunStore; approvals: ApprovalStore; dossiers: DossierStore }) {
    this.#runs = deps.runs;
    this.#approvals = deps.approvals;
    this.#dossiers = deps.dossiers;
  }

  async declare({ claudeSession, url, mode, dossier }: DeclareRun): Promise<DeclaredRunResult> {
    const baseUrl = runBaseUrl(url);
    if (baseUrl === undefined) throw new GuardError(`"${url}" is not an http or https URL.`);
    if (claudeSession !== undefined) checkSession(claudeSession);
    const run: DeclaredRun = { baseUrl, mode, dossier };
    const result = runMode(run, await this.#facts(run));
    if (claudeSession !== undefined) await this.#runs.save(claudeSession, run);
    return { ...result, guarded: claudeSession !== undefined, baseUrl, requested: mode };
  }

  async end(claudeSession: string | undefined): Promise<{ ended: boolean }> {
    if (claudeSession === undefined) return { ended: false };
    checkSession(claudeSession);
    return { ended: await this.#runs.remove(claudeSession) };
  }

  async check(claudeSession: string, action: GuardedAction): Promise<Verdict> {
    if (!needsRun(action) || !isClaudeSession(claudeSession)) {
      return judge(action, undefined, undefined);
    }
    try {
      const run = await this.#runs.load(claudeSession);
      return judge(action, run, run && (await this.#facts(run)));
    } catch (error) {
      return { allow: false, reason: `the call can't be checked: ${errorMessage(error)}` };
    }
  }

  async observePage(claudeSession: string, url: string): Promise<void> {
    if (!isClaudeSession(claudeSession) || runBaseUrl(url) === undefined) return;
    const run = await this.#runs.load(claudeSession);
    if (run === undefined || run.pageUrl === url) return;
    await this.#runs.save(claudeSession, { ...run, pageUrl: url });
  }

  async approve(url: string, { byPerson }: { byPerson: boolean }): Promise<string> {
    if (!byPerson) {
      throw new GuardError(
        'approve only runs in a terminal, typed by a person: an agent may not approve its own run.',
      );
    }
    const origin = checkedOrigin(url);
    await this.#approvals.add(origin);
    return origin;
  }

  async revoke(url: string): Promise<{ origin: string; revoked: boolean }> {
    const origin = checkedOrigin(url);
    return { origin, revoked: await this.#approvals.remove(origin) };
  }

  approvals(): Promise<string[]> {
    return this.#approvals.list();
  }

  async #facts(run: DeclaredRun): Promise<RunFacts> {
    const approved = (await this.#approvals.list()).includes(new URL(run.baseUrl).origin);
    if (run.dossier === undefined) return { ...NO_DOSSIER_FACTS, approved };
    try {
      const folder = await this.#dossiers.load(run.dossier.folder);
      return { ...dossierFacts(folder, run.dossier), approved };
    } catch (error) {
      if (!(error instanceof DossierReadError)) throw error;
      return { ...unknownFacts(error.message), approved };
    }
  }
}

function checkSession(id: string): void {
  if (!isClaudeSession(id)) throw new GuardError(`"${id}" is not a Claude Code session id.`);
}

function checkedOrigin(url: string): string {
  const origin = originOf(url);
  if (origin === undefined) throw new GuardError(`"${url}" is not an http or https URL.`);
  return origin;
}
