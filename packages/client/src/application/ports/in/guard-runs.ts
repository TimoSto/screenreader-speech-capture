import type {
  Ceiling,
  DossierRef,
  GuardedAction,
  RunMode,
  Verdict,
} from '../../../domain/run-guard.js';

export interface DeclareRun {
  /** The Claude Code session the hook added; without one nothing enforces the run. */
  claudeSession?: string | undefined;
  url: string;
  mode: RunMode;
  dossier?: DossierRef | undefined;
}

export interface DeclaredRunResult extends Ceiling {
  /** Whether a hook saw the declaration, so the guard enforces the run. */
  guarded: boolean;
  baseUrl: string;
  requested: RunMode;
}

/** The run guard: run modes, approvals and the hook's checks (docs/usage/agents.md#run-modes). */
export interface GuardRuns {
  /** Rejects with `GuardError` for a URL that isn't http(s) or an invalid session id. */
  declare(request: DeclareRun): Promise<DeclaredRunResult>;
  end(claudeSession: string | undefined): Promise<{ ended: boolean }>;
  /**
   * Whether `action` may run in `claudeSession`'s run. Never rejects: a call it can't check is
   * denied (it fails closed).
   */
  check(claudeSession: string, action: GuardedAction): Promise<Verdict>;
  /** The page a Playwright MCP response reported. */
  observePage(claudeSession: string, url: string): Promise<void>;
  /**
   * Approves `test-data` for the origin of `url`, and returns that origin. Only a person approves:
   * rejects with `GuardError` unless `byPerson` (the caller knows, for example from a terminal).
   */
  approve(url: string, options: { byPerson: boolean }): Promise<string>;
  /** Takes the approval of the origin of `url` back; `revoked`: whether it was approved. */
  revoke(url: string): Promise<{ origin: string; revoked: boolean }>;
  approvals(): Promise<string[]>;
}
