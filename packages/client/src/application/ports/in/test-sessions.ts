// What a test runner does around each test (docs/usage/client.md#playwright-fixture): its speech
// session and the focus before it. Not part of the library's API: main.ts hands it to the
// Playwright fixture.

/** When the transcript of a test is attached to the runner's report. */
export type AttachMode = 'always' | 'on-failure' | 'off';

export interface TestSessionOptions {
  /** The run label of the sessions. */
  run: string;
  attach: AttachMode;
  /** Whether a failed test leaves an `error` marker in its session. */
  markFailures: boolean;
}

/** A problem with a test's session that its report shows. */
export type SessionNote = 'speech-session-replaced' | 'speech-session-lost';

/** What the runner knows about the test, and where its report takes things. */
export interface TestSessionHooks {
  /** Asked after the test body: whether the test failed. */
  failed(): boolean;
  /** The marker label of a failed test: how it ended and why. */
  failureLabel(): string;
  note(type: SessionNote, description: string): void;
  attach(transcript: string): Promise<void>;
}

export interface TestSessions {
  /**
   * One session per test: starts it, runs `use`, marks a failure in it, ends it and attaches the
   * transcript. The buffer is not cleared.
   *
   * There is one screen reader, so a session that replaced another client's, or that is no longer
   * current at the end, is noted in the test and warned about. Only its own session is ended.
   *
   * Only the start can fail the test. What comes after it reads a diagnostic and cleans up, so a
   * failure there is a warning: it must not fail a test that passed, nor hide why one failed.
   */
  run(
    name: string,
    options: TestSessionOptions,
    hooks: TestSessionHooks,
    use: () => Promise<void>,
  ): Promise<void>;
  /**
   * The focus before a test: waits until the speech `focus` causes pauses and moves the cursor
   * past it, so no wait of the test can match it. The test's transcript still has it. Speech that
   * never pauses is only a warning.
   */
  drainFocus(focus: () => Promise<void>): Promise<void>;
}
