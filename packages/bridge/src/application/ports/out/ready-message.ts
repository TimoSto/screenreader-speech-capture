import type { BoundPorts } from '../../../domain/lifecycle-state.js';

/**
 * Driven port: the message logged once the bridge is ready, a summary of what runs where
 * (docs/usage/operations.md#line-format).
 */
export type ReadyMessage = (ports: BoundPorts) => string;
