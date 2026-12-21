import type { Reachability } from '../../../domain/child-service.js';

/** Where the child service is reached: what the HTTP proxy asks for its target. */
export interface ServiceReachability {
  /** Where a request to the service goes: its port while it runs, otherwise why not. */
  reachability(): Reachability;
}
