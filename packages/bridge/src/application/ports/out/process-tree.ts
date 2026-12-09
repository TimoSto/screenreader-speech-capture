/**
 * The machine's process tree, for telling whose a window is (docs/implementation/decisions.md,
 * "Keys can require a browser, not a window"). Only facts: which window counts is the
 * application's. Where it can't be read (not Windows, `koffi` not loaded), `treeOf` rejects with an
 * `input-disabled` `AppError`.
 */
export interface ProcessTree {
  /** `rootPid` and every process below it. */
  treeOf(rootPid: number): Promise<Set<number>>;
}
