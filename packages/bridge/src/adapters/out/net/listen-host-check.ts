import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import net from 'node:net';
import type { HostCheck } from '../../../application/ports/out/host-check.js';
import { listen } from '../../common/net/listen.js';

/** Checks a host by listening on it, on a port the system picks, for a moment. */
export class ListenHostCheck implements HostCheck {
  async cannotListen(host: string): Promise<string | undefined> {
    const server = net.createServer();
    try {
      await listen(server, host, 0);
      return undefined;
    } catch (error) {
      return errorMessage(error);
    } finally {
      if (server.listening) await new Promise((resolve) => server.close(resolve));
    }
  }
}
