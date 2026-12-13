import type { DeclaredRun } from '../../../domain/run-guard.js';

/** The declared run of each Claude Code session (driven port; docs/usage/agents.md#run-modes). */
export interface RunStore {
  /** `undefined` when the session has no run. Rejects if the file is there but unreadable. */
  load(session: string): Promise<DeclaredRun | undefined>;
  save(session: string, run: DeclaredRun): Promise<void>;
  /** Whether there was a run to remove. */
  remove(session: string): Promise<boolean>;
}
