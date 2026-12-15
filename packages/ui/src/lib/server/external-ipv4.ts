import { networkInterfaces } from 'node:os';

/** The machine's external IPv4 addresses: the UI is served from the bridge's own process. */
export function externalIPv4(interfaces = networkInterfaces()): string[] {
  return Object.values(interfaces)
    .flatMap((infos) => infos ?? [])
    .filter((info) => info.family === 'IPv4' && !info.internal)
    .map((info) => info.address);
}
