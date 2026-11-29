import type { HttpServer } from '../adapters/in/http/http-server.js';
import type { TcpListener } from '../adapters/in/tcp/tcp-listener.js';
import type { Config } from '../domain/config/index.js';

/** The ports the listeners are bound to. */
export interface Ports {
  readonly tcp: number;
  readonly http: number;
}

/**
 * Startup order (docs/usage/operations.md#startup): the TCP listener first, so no speech is lost
 * while the rest starts, then HTTP. The TCP listener stops if HTTP fails.
 */
export async function startListeners(
  tcp: TcpListener,
  http: HttpServer,
  config: Config,
): Promise<Ports> {
  const tcpPort = await tcp.start(config.tcp);
  try {
    return { tcp: tcpPort, http: await http.start(config.http) };
  } catch (error) {
    await tcp.stop();
    throw error;
  }
}
