/** The speech capture listener (for the TCP capture: the socket the voice connects to). */
export interface ListenerState {
  readonly listening: boolean;
  readonly host: string;
  readonly port: number;
  readonly encoding: string;
}

/** One open connection of a capture source. */
export interface ConnectionInfo {
  readonly id: number;
  readonly voice: string | null;
  readonly connectedAt: Date;
}

/** What `GET /api/v1/status` reports about speech capture (`tcp`). */
export interface ConnectionStatus {
  /** `null` before the listener was started for the first time. */
  readonly listener: ListenerState | null;
  /** Open connections, oldest first. */
  readonly connections: ConnectionInfo[];
}

/**
 * What the capture adapters reported about their listener and connections, for the status. The
 * adapters report through the `TrackConnections` port; nothing reads their internals.
 */
export class ConnectionState {
  readonly #now: () => Date;
  #listener: ListenerState | null = null;
  readonly #connections = new Map<number, ConnectionInfo>();

  /** @param now When a connection opens (the composition root passes the `Clock`). */
  constructor(now: () => Date) {
    this.#now = now;
  }

  connectionStatus(): ConnectionStatus {
    return {
      listener: this.#listener && { ...this.#listener },
      connections: [...this.#connections.values()].map((connection) => ({ ...connection })),
    };
  }

  listening(listener: Omit<ListenerState, 'listening'>): void {
    this.#listener = { ...listener, listening: true };
  }

  /** The listener stopped; it keeps its address for the status. */
  stoppedListening(): void {
    if (this.#listener) this.#listener = { ...this.#listener, listening: false };
  }

  connectionOpened(id: number): void {
    this.#connections.set(id, { id, voice: null, connectedAt: this.#now() });
  }

  voiceIdentified(id: number, voice: string): void {
    const connection = this.#connections.get(id);
    if (connection) this.#connections.set(id, { ...connection, voice });
  }

  connectionClosed(id: number): void {
    this.#connections.delete(id);
  }
}
