import type { WebUiState } from '../../../domain/lifecycle-state.js';

/** How the HTTP server started. */
export interface HttpStarted {
  /** The bound port. */
  readonly port: number;
  /** Whether the web UI it hosts loaded. Final: the start waits for it. */
  readonly webUi: WebUiState;
}

/**
 * Driven port: the HTTP server, which the application starts at startup and stops at shutdown
 * (docs/usage/operations.md#startup, docs/usage/operations.md#shutdown). The application drives
 * its lifecycle, so it is an out-port even when the adapter behind it is a driving one that calls
 * in-ports for what it receives
 * (docs/implementation/decisions.md#a-server-the-application-starts-is-an-out-port).
 */
export interface HttpListener {
  /** Starts listening on the configured address. */
  start(): Promise<HttpStarted>;
  stop(): Promise<void>;
}

/**
 * Driven port: a server whose port is given at start. The TCP listener, whose port startup may
 * replace (docs/implementation/tcp-capture.md#listening-and-connections).
 */
export interface PortListener {
  /**
   * Starts listening on `port`. Resolves with the bound port. Rejects with a
   * `PortUnavailableError` if the port is in use or not allowed.
   */
  start(port: number): Promise<number>;
  stop(): Promise<void>;
}

/**
 * A start failure whose message already says what to do (a busy port, an address this machine
 * doesn't have): it is logged without a stack.
 */
export class StartupError extends Error {
  override readonly name: string = 'StartupError';
}

export type PortUnavailableReason = 'in-use' | 'denied';

/**
 * A listener can't use its port: something else listens on it (`EADDRINUSE`), or the system
 * doesn't allow it (`EACCES`, for example a port in a Windows excluded port range). Startup may
 * ask for another TCP port then (docs/implementation/tcp-capture.md#listening-and-connections).
 */
export class PortUnavailableError extends StartupError {
  override readonly name = 'PortUnavailableError';

  constructor(
    message: string,
    readonly port: number,
    readonly reason: PortUnavailableReason,
  ) {
    super(message);
  }
}
