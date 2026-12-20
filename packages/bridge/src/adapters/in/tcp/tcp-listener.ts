import net from 'node:net';
import type { RecordSpeech } from '../../../application/ports/in/record-speech.js';
import type { TrackConnections } from '../../../application/ports/in/track-connections.js';
import type { PortListener } from '../../../application/ports/out/listener.js';
import type { Clock } from '../../../application/ports/out/clock.js';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { Config } from '../../../domain/config/index.js';
import { listen } from '../../common/net/listen.js';
import { describeAddress } from '../../common/net/reachable-urls.js';
import { TextToSocketParser } from './text-to-socket-parser.js';

const REJECTION_LOG_INTERVAL_MS = 60_000;

export type TcpSettings = Config['tcp'];

/**
 * Driving adapter for the socket voice: a TCP server that accepts any number of connections
 * and feeds each one through its own parser into `RecordSpeech`
 * (docs/implementation/tcp-capture.md#listening-and-connections). Reports its listener and
 * connections to `TrackConnections`, for the status.
 */
export class TcpListener implements PortListener {
  #server: net.Server | null = null;
  readonly #sockets = new Set<net.Socket>();
  #nextConnectionId = 1;
  /** Only the first connection is news; a voice that reconnects per phrase would flood the log. */
  #announced = false;

  readonly #settings: TcpSettings;
  readonly #recordSpeech: RecordSpeech;
  readonly #track: TrackConnections;
  readonly #logger: Logger;
  readonly #clock: Clock;
  /** When a rejected connection from an address was last logged. */
  readonly #rejectionLogged = new Map<string, number>();

  /** The port in `settings` is replaced by the one `start` is given. */
  constructor(
    settings: TcpSettings,
    recordSpeech: RecordSpeech,
    track: TrackConnections,
    logger: Logger,
    clock: Clock,
  ) {
    this.#settings = settings;
    this.#recordSpeech = recordSpeech;
    this.#track = track;
    this.#logger = logger;
    this.#clock = clock;
  }

  /** Starts listening. Resolves with the bound port (useful with port 0). */
  async start(requested: number): Promise<number> {
    if (this.#server) throw new Error('TCP listener is already running');
    const settings = { ...this.#settings, port: requested };
    const server = net.createServer((socket) => this.#accept(socket, settings));
    const port = await listen(server, settings.host, settings.port);
    server.on('error', (error) => this.#logger.error(`TCP listener error: ${error.message}`));
    this.#server = server;
    this.#track.listening({ host: settings.host, port, encoding: settings.encoding });
    // `debug`: the summary logged when the bridge is ready has the address
    // (adapters/out/log/ready-summary.ts).
    this.#logger.debug(
      `listening on ${describeAddress(settings.host, port)}, encoding ${settings.encoding}`,
    );
    return port;
  }

  /** Stops listening and closes all open connections. */
  async stop(): Promise<void> {
    const server = this.#server;
    if (!server) return;
    this.#server = null;
    this.#rejectionLogged.clear();
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    for (const socket of this.#sockets) socket.destroy();
    await closed;
    this.#track.stoppedListening();
    this.#logger.info('stopped listening');
  }

  /** One warning per address and minute, so a page can't flood the log. */
  #warnRejected(id: number, address: string, reason: 'http' | 'tls'): void {
    const now = this.#clock.now().getTime();
    // Entries past the interval say nothing any more: dropping them keeps the map to the
    // addresses of the last minute in a bridge that runs for weeks.
    for (const [seen, at] of this.#rejectionLogged) {
      if (now - at >= REJECTION_LOG_INTERVAL_MS) this.#rejectionLogged.delete(seen);
    }
    const last = this.#rejectionLogged.get(address);
    if (last !== undefined && now - last < REJECTION_LOG_INTERVAL_MS) return;
    this.#rejectionLogged.set(address, now);
    const what = reason === 'http' ? 'an HTTP request' : 'a TLS handshake';
    this.#logger.warn(
      `connection ${id}: ${what} from ${address}, not speech; closed it and recorded nothing`,
    );
  }

  #accept(socket: net.Socket, settings: TcpSettings): void {
    this.#sockets.add(socket);
    const id = this.#nextConnectionId++;
    let voice: string | null = null;
    this.#track.connectionOpened(id);
    const log = this.#announced ? 'debug' : 'info';
    this.#announced = true;
    this.#logger[log](`connection ${id} opened`);

    const parser = new TextToSocketParser(settings.encoding, settings.maxLineBytes, {
      header: (header) => {
        voice = header;
        this.#track.voiceIdentified(id, header);
        this.#logger[log](`connection ${id}: voice=${header}`);
      },
      line: (text) => this.#recordSpeech.record({ text, voice, connectionId: id, source: 'tcp' }),
      lineCut: (max) =>
        this.#logger.warn(`connection ${id}: line longer than ${max} bytes, cut it`),
      rejected: (reason) => {
        socket.destroy();
        this.#warnRejected(id, socket.remoteAddress ?? 'unknown', reason);
      },
    });

    socket.on('data', (chunk: Buffer) => parser.push(chunk));
    socket.on('error', (error) => this.#logger.debug(`connection ${id}: ${error.message}`));
    socket.on('close', () => {
      parser.end();
      this.#sockets.delete(socket);
      this.#track.connectionClosed(id);
      this.#logger[log](`connection ${id} closed`);
    });
  }
}
