/** The origins a person approved for `test-data` (driven port; docs/usage/agents.md#approvals). */
export interface ApprovalStore {
  /** Sorted. Rejects if the file is there but unreadable. */
  list(): Promise<string[]>;
  add(origin: string): Promise<void>;
  /** Whether it was approved. */
  remove(origin: string): Promise<boolean>;
}
