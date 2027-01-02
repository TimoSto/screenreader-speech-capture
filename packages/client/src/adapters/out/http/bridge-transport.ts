import {
  AnyErrorBodySchema,
  API_PREFIX,
  API_VERSION,
  API_VERSION_HEADER,
  checkDto,
  CLIENT_HEADER,
  type DtoOf,
  type DtoSchema,
} from '@screenreader-speech-capture/shared';
import { checkApiVersion } from '../../../domain/api-version.js';
import {
  type BridgeHttpError,
  BridgeUnreachableError,
  INVALID_RESPONSE,
} from '../../../domain/errors.js';
import { causeText } from './cause-text.js';
import { parseBody } from './check-body.js';
import { httpError } from './http-error.js';
import { FETCH_HEADERS_TIMEOUT_MS, patientFetch } from './patient-fetch.js';

/** A request that gets no answer in this time fails as unreachable (the bridge answers at once). */
export const REQUEST_TIMEOUT_MS = 10_000;

export interface RequestOptions {
  body?: unknown;
  headers?: Record<string, string>;
  /** How long the request may take. Default {@link REQUEST_TIMEOUT_MS}. */
  timeoutMs?: number;
  /** Replaces the timeout. */
  signal?: AbortSignal;
  /** The call's caller gave up: ends the request, which rejects with the reason. */
  cancel?: AbortSignal | undefined;
  /** Sends keys or a click: a failure without an answer may have sent them. */
  input?: boolean;
}

export interface BridgeTransportOptions {
  /** Resolves the bridge URL (no trailing slash). Called once, on the first request. */
  baseUrl: () => Promise<string>;
  /** Sent as `X-SR-Speech-Client` with every request, so the bridge can tell clients apart. */
  clientName?: string | undefined;
  fetch?: typeof fetch;
  /**
   * Sends the requests that may take longer than `fetch` waits. Default: `fetch` above if given,
   * else over `node:http`.
   */
  longFetch?: typeof patientFetch;
}

/**
 * One request to the bridge over `fetch` (`node:http` for a very long one), with what every
 * request needs: the URL, the client's name, a time limit, the check of the API version, and errors
 * as the domain knows them.
 */
export class BridgeTransport {
  #baseUrl: Promise<string> | undefined;

  readonly #options: BridgeTransportOptions;

  constructor(options: BridgeTransportOptions) {
    this.#options = options;
  }

  /**
   * The answer's JSON body, checked against `schema` (`INVALID_RESPONSE` if it isn't JSON or
   * doesn't match). A connection lost while the body arrives is `BridgeUnreachableError`.
   */
  async json<S extends DtoSchema>(
    schema: S,
    method: string,
    path: string,
    options?: RequestOptions,
  ): Promise<DtoOf<S>> {
    const response = await this.request(method, path, options);
    return this.body(schema, response, method, path, options);
  }

  /** The body of `response`, checked as {@link BridgeTransport.json} says. */
  async body<S extends DtoSchema>(
    schema: S,
    response: Response,
    method: string,
    path: string,
    options?: RequestOptions,
  ): Promise<DtoOf<S>> {
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      options?.cancel?.throwIfAborted();
      throw new BridgeUnreachableError(await this.base(), {
        cause: error,
        causeText: causeText(error),
        // The bridge answered, so it got the input.
        inputMayHaveBeenSent: options?.input === true,
      });
    }
    const what = `${method} ${path.split('?')[0]}`;
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw httpError(
        response.status,
        INVALID_RESPONSE,
        `The bridge answered ${what} with a body that is not JSON`,
      );
    }
    return parseBody(schema, body, response.status, what);
  }

  async request(method: string, path: string, options: RequestOptions = {}): Promise<Response> {
    const base = await this.base();
    const { body, cancel } = options;
    // Nothing is sent for a caller that has given up.
    cancel?.throwIfAborted();
    const { clientName } = this.#options;
    const headers = {
      ...options.headers,
      ...(clientName === undefined ? {} : { [CLIENT_HEADER]: clientName }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    };
    // Before the `try`: a body that isn't JSON is the caller's mistake, and nothing is sent.
    const payload = body === undefined ? {} : { body: JSON.stringify(body) };
    const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const timeout = options.signal ?? AbortSignal.timeout(timeoutMs);
    const send =
      timeoutMs > FETCH_HEADERS_TIMEOUT_MS
        ? (this.#options.longFetch ?? this.#options.fetch ?? patientFetch)
        : (this.#options.fetch ?? fetch);
    let response: Response;
    try {
      response = await send(`${base}${API_PREFIX}${path}`, {
        method,
        signal: cancel === undefined ? timeout : AbortSignal.any([timeout, cancel]),
        headers,
        ...payload,
      });
    } catch (error) {
      cancel?.throwIfAborted();
      throw new BridgeUnreachableError(base, {
        cause: error,
        causeText: causeText(error),
        inputMayHaveBeenSent: options.input === true && !neverConnected(error),
      });
    }
    // Every answer carries the bridge's API version: checked before the body, which another major
    // version may shape differently (docs/usage/http-api.md#versioning).
    const version = response.headers.get(API_VERSION_HEADER);
    if (version !== null) {
      try {
        checkApiVersion(version, API_VERSION);
      } catch (error) {
        await discard(response);
        throw error;
      }
    }
    if (!response.ok) {
      const error = await toHttpError(response);
      cancel?.throwIfAborted();
      throw error;
    }
    return response;
  }

  /**
   * A request whose answer has no body the caller needs: the body is cancelled, so the connection
   * goes back to the pool at once instead of when the answer is garbage-collected.
   */
  async send(method: string, path: string, options?: RequestOptions): Promise<void> {
    await discard(await this.request(method, path, options));
  }

  base(): Promise<string> {
    this.#baseUrl ??= this.#options.baseUrl().catch((error: unknown) => {
      this.#baseUrl = undefined;
      throw error;
    });
    return this.#baseUrl;
  }
}

/**
 * Whether `error` (a failed `fetch`) shows that no connection was made, so the bridge can't have
 * got the request. Anything unknown counts as connected.
 */
function neverConnected(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause: unknown = error.cause;
  // One error per address tried, when the host has several.
  const causes: unknown[] = cause instanceof AggregateError ? cause.errors : [cause];
  return causes.length > 0 && causes.every(isConnectFailure);
}

function isConnectFailure(cause: unknown): boolean {
  if (!(cause instanceof Error)) return false;
  const { code, syscall, message } = cause as Error & { code?: string; syscall?: string };
  // By `syscall`: codes like `EHOSTUNREACH` also hit a connection that was already open.
  return (
    syscall === 'connect' ||
    syscall === 'getaddrinfo' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    // `fetch` refuses these before it connects.
    message === 'bad port' ||
    message === 'unknown scheme'
  );
}

/** Frees the connection of an answer whose body nobody reads. */
export async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

async function toHttpError(response: Response): Promise<BridgeHttpError> {
  const body: unknown = await response.json().catch(() => undefined);
  const parsed = checkDto(AnyErrorBodySchema, body);
  if (!parsed.ok) {
    // Not the bridge's error format, for example a proxy in between.
    return httpError(response.status, 'HTTP_ERROR', response.statusText);
  }
  const { error } = parsed.value;
  return httpError(response.status, error.code, error.message, { details: error.details });
}
