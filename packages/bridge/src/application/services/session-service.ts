import { isOfAnotherClient, sessionLabel, type SessionSummary } from '../../domain/session.js';
import type { SpeechLog } from '../../domain/speech-log.js';
import type {
  EndSessionOptions,
  ManageSessions,
  SessionList,
  StartedSession,
  StartSessionOptions,
} from '../ports/in/manage-sessions.js';
import type { Clock } from '../ports/out/clock.js';
import type { Logger } from '../ports/out/logger.js';

interface SessionServiceDeps {
  log: Pick<
    SpeechLog,
    | 'startSession'
    | 'endSession'
    | 'deleteSession'
    | 'sessions'
    | 'currentSession'
    | 'outsideEntries'
  >;
  clock: Pick<Clock, 'now'>;
  logger: Logger;
}

const describe = (session: { id: number; name: string; client: string | null }) =>
  `session ${session.id} "${session.name}" (client ${session.client ?? 'unknown'})`;

/**
 * Starting, ending and listing sessions (docs/usage/speech-capture.md#sessions). The speech log
 * gives entries their `sessionId` and reports each start and end as a `session` event. One screen
 * reader means one current session: a client that ends or replaces another client's session is not
 * refused, but warned about (docs/implementation/decisions.md#sessions-warn-instead-of-locking).
 */
export class SessionService implements ManageSessions {
  readonly #deps: SessionServiceDeps;

  constructor(deps: SessionServiceDeps) {
    this.#deps = deps;
  }

  start({ name, run, client, replace }: StartSessionOptions): StartedSession {
    // The speech log checks and trims the labels.
    const { ended, started } = this.#deps.log.startSession(
      {
        name,
        run: run ?? null,
        client: client ?? null,
        startedAt: this.#deps.clock.now(),
      },
      { replace },
    );
    const replaced = ended && isOfAnotherClient(ended, started.client) ? ended : null;
    if (replaced) {
      this.#deps.logger.warn(`${describe(started)} replaced ${describe(replaced)}`);
    }
    return { session: started, replaced };
  }

  end({ client, id }: EndSessionOptions = {}): SessionSummary | null {
    const owner = clientLabel(client);
    const ended = this.#deps.log.endSession(this.#deps.clock.now(), id);
    if (!ended) return null;
    if (isOfAnotherClient(ended, owner)) {
      this.#deps.logger.warn(`client ${owner ?? 'unknown'} ended ${describe(ended)}`);
    }
    return ended;
  }

  delete(id: number): void {
    this.#deps.log.deleteSession(id);
    this.#deps.logger.info(`deleted session ${id}`);
  }

  list(): SessionList {
    return {
      sessions: this.#deps.log.sessions(),
      currentId: this.#deps.log.currentSession()?.id ?? null,
      outsideEntries: this.#deps.log.outsideEntries(),
    };
  }
}

function clientLabel(client: string | null | undefined): string | null {
  return client === undefined || client === null ? null : sessionLabel('client', client);
}
