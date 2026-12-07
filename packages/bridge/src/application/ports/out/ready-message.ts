import type { BoundPorts } from '../in/lifecycle.js';

/**
 * Driven port: the message logged once the bridge is ready, a summary of what runs where
 * (docs/usage/operations.md#line-format).
 */
export type ReadyMessage = (ports: BoundPorts) => string;
