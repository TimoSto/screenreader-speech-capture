import type { Reachability, ServiceName } from '../../../domain/child-service.js';

/** Where the child services are reached: what the HTTP proxy asks for its targets. */
export interface ServiceReachability {
  /** Where a request to the service goes: its port while it runs, otherwise why not. */
  reachability(name: ServiceName): Reachability;
}
