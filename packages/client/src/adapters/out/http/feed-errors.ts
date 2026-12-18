import {
  BridgeHttpError,
  BridgeUnreachableError,
  ClientConfigError,
  IncompatibleBridgeError,
  type BridgeErrorKind,
} from '../../../domain/errors.js';

/** Kinds of a bridge's answer that the next connection would get again. */
const FINAL: ReadonlySet<BridgeErrorKind> = new Set([
  'rejected',
  'not-found',
  'input-disabled',
  'invalid-response',
]);

/** Errors of the live feed that a reconnect can't fix. */
export function isFatal(error: unknown): boolean {
  return (
    error instanceof IncompatibleBridgeError ||
    error instanceof ClientConfigError ||
    (error instanceof BridgeHttpError && FINAL.has(error.kind))
  );
}

/**
 * Errors that already say what happened, which a connection hands on as they are. Anything else
 * means the connection was lost. Every fatal error is one: wrapped as unreachable, it would be
 * retried for ever.
 */
export function isClassified(error: unknown): boolean {
  return (
    error instanceof BridgeUnreachableError || error instanceof BridgeHttpError || isFatal(error)
  );
}
