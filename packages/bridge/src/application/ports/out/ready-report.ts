import type { Availability } from '../../../domain/availability.js';
import type { ServiceName, ServiceStatus } from '../../../domain/child-service.js';
import type { WebUiState } from '../../../domain/lifecycle-state.js';

/** What the bridge knows about itself once it is ready. */
export interface ReadyFacts {
  /** Where speech capture listens (the bound port) and how it decodes. */
  readonly tcp: { readonly host: string; readonly port: number; readonly encoding: string };
  /** Where the HTTP server listens (the bound port). */
  readonly http: { readonly host: string; readonly port: number };
  readonly webUi: WebUiState;
  readonly services: Readonly<Record<ServiceName, ServiceStatus & { readonly enabled: boolean }>>;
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
