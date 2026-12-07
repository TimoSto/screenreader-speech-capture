import type { ServiceName } from '../../../domain/child-service.js';

/** The processes of the supervised child services, for finding the windows of their browsers. */
export interface ServiceProcesses {
  /**
   * The process id of the service while it is `running` (the root of its process tree, for
   * example to find the windows of the browsers it started), otherwise `null`.
   */
  pid(name: ServiceName): number | null;
}
