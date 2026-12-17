import type { Availability } from '../../../domain/availability.js';
import type { ServiceName, ServiceStatus } from '../../../domain/child-service.js';
import type { BoundPorts } from '../../../domain/lifecycle-state.js';

/** What the bridge knows about itself once it is ready. */
export interface ReadyFacts {
  readonly ports: BoundPorts;
  readonly services: Readonly<Record<ServiceName, ServiceStatus>>;
  readonly nativeInput: Availability;
  /** Milliseconds from the start of the bridge until now. */
  readonly tookMs: number;
}

/**
 * Driven port: tells the person at the console that the bridge is ready, and what runs where
 * (docs/usage/operations.md#line-format).
 */
export interface ReadyReport {
  ready(facts: ReadyFacts): void;
}
