import { hostname } from 'node:os';

/** The names this machine is reached by, which the HTTP server accepts in the `Host` header. */
export function machineHostnames(): string[] {
  return [hostname()];
}
