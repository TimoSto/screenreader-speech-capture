import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  BridgeNotReadyError,
  SpeechTimeoutError,
  SpeechTruncatedError,
} from '../../../../domain/errors.js';
import { CAPTURE_DEFAULTS } from '../../../../domain/capture-defaults.js';
import { MATCH_TIMEOUT_MS, READY_TIMEOUT_MS } from '../../../../domain/wait-defaults.js';
import type { SpeechEntry } from '../../../../domain/speech-entry.js';
import { toMatcher, type SpeechMatch } from '../../../../domain/text-match.js';
import type { SessionRef } from '../../../../domain/session.js';
import type { SpeechCapture } from '../../../../application/ports/in/speech-capture.js';
import { EXIT, type CliIo, type Command, type Context, type HelpLine } from '../command.js';
import { optionalDuration } from '../duration-arg.js';
import { reportError } from '../errors.js';
import {
  formatEntry,
  formatSessionEvent,
  formatStatus,
  seenText,
  TRUNCATED_WARNING,
} from '../format.js';
import {
  NAME,
  UsageError,
  expectArgs,
  optionalInt,
  pinnedSession,
  resolveSince,
  scope,
  sessionOption,
  sinceOption,
  type Values,
} from '../options.js';

// The commands that talk to the bridge. Each one's `help` is also its usage error.

const STATUS: HelpLine = {
  usage: 'status [--wait-ready] [--timeout <time>]',
  description: [
    'Bridge health and versions; --wait-ready waits until it is ready',
    `(startup finished, a service may have failed; default timeout ${READY_TIMEOUT_MS})`,
  ],
};

export const status: Command = {
  options: ['wait-ready', 'timeout'],
  help: [STATUS],
  async run(args, { values, speech, out, io, json }) {
    expectArgs(args, 0, STATUS.usage);
    const timeout = optionalDuration(values, 'timeout', 0);
    if (!values['wait-ready'] && timeout !== undefined) {
      throw new UsageError('--timeout needs --wait-ready.');
    }
    if (!values['wait-ready']) {
      const result = await speech().status();
      out('status', result, formatStatus(result));
      return EXIT.ok;
    }
    try {
      const result = await speech().waitForReady({ timeout });
      out('status', { status: 'ready', ...result }, formatStatus(result));
      return EXIT.ok;
    } catch (error) {
      // Not ready in time is a result (exit 1), not an error object.
      if (!(error instanceof BridgeNotReadyError)) throw error;
      if (json) out('status', { status: 'not-ready', reason: error.message }, '');
      io.stderr(`${NAME}: ${error.message}\n`);
      return EXIT.timeout;
    }
  },
};

const CLEAR: HelpLine = {
  usage: 'clear (--all | --session <id> | --outside)',
  description: [
    'Delete recorded speech: --all the whole buffer, all sessions (for manual',
    "use); --session one session's speech (it keeps running); --outside the",
    'speech outside sessions',
  ],
};

export const clear: Command = {
  options: ['all', 'session', 'outside'],
  help: [CLEAR],
  async run(args, { values, speech, out }) {
    expectArgs(args, 0, CLEAR.usage);
    // No default scope: wiping every session of every client must be asked for (--all).
    const session = sessionOption(values);
    const scopes = [values.all, session !== undefined, values.outside].filter(Boolean);
    if (scopes.length === 0) {
      throw new UsageError(
        'clear needs a scope: --all (the whole buffer, all sessions), --session <id|current> ' +
          'or --outside. To start fresh, prefer "session start".',
      );
    }
    if (scopes.length > 1) throw new UsageError('Use only one of --all, --session or --outside.');
    if (values.outside) {
      await speech().clear({ session: 'none' });
      out('clear', { cleared: true }, 'Speech outside sessions cleared.');
    } else if (session !== undefined) {
      await speech().clear({ session });
      const which = session === 'current' ? 'the current session' : `session ${session}`;
      out('clear', { cleared: true }, `Speech of ${which} cleared.`);
    } else {
      await speech().clear();
      out('clear', { cleared: true }, 'Speech buffer cleared.');
    }
    return EXIT.ok;
  },
};

const SPEECH: HelpLine = {
  usage: 'speech [--since <seq>] [--limit <n>] [--include-markers] [--session <id> | --all]',
  description: ['Recorded speech entries, oldest first'],
};

export const speech: Command = {
  options: ['since', 'limit', 'include-markers', 'session', 'all'],
  help: [SPEECH],
  async run(args, { values, json, speech, out, io }) {
    expectArgs(args, 0, SPEECH.usage);
    const client = speech();
    const limit = optionalInt(values, 'limit', 1);
    const options = {
      ...(await readScope(values, io, client)),
      limit,
      includeMarkers: values['include-markers'] ?? false,
    };
    const read = await readAll(io, () => client.getSpeech(options));
    if (json || read.entries.length > 0) {
      out('speech', read, read.entries.map(formatEntry).join('\n'));
    }
    if (read.entries.length === 0) io.stderr(`${NAME}: no speech.\n`);
    return EXIT.ok;
  },
};

const TEXT: HelpLine = {
  usage: 'text [--since <seq>] [--separator <s>] [--session <id> | --all]',
  description: ['All speech joined into one text (one line per entry)'],
};

export const text: Command = {
  options: ['since', 'separator', 'session', 'all'],
  help: [TEXT],
  async run(args, { values, json, speech, out, io }) {
    expectArgs(args, 0, TEXT.usage);
    const client = speech();
    const options = await readScope(values, io, client);
    // `getText` is `getSpeech` joined; reading the entries keeps what is left on truncation.
    const { entries, truncated } = await readAll(io, () => client.getSpeech(options));
    const joined = entries.map((e) => e.text).join(values.separator ?? '\n');
    // Text mode prints nothing for no speech, rather than an empty line.
    if (json || entries.length > 0) out('text', { text: joined, truncated }, joined);
    if (entries.length === 0) io.stderr(`${NAME}: no speech.\n`);
    return EXIT.ok;
  },
};

const WAIT: HelpLine = {
  usage: 'wait <text> [--regex | --words] [--normalize] [--since <seq>] [--timeout <time>]',
  description: [
    'Wait until speech contains <text> (or matches the regex, or has it as whole',
    '--words, case and extra spaces ignored);',
    `also finds speech that arrived before the call (default timeout ${MATCH_TIMEOUT_MS}).`,
    'It searches the whole session: pass --since <seq> or --since mark:<label>',
    '(from mark) to see only newer speech, or use press --capture',
  ],
};

const WAIT_SCOPE: HelpLine = {
  usage: 'wait … [--session <id> | --all]',
  description: ['Search one session, or the whole buffer'],
};

export const wait: Command = {
  options: ['regex', 'words', 'normalize', 'since', 'timeout', 'session', 'all'],
  help: [WAIT, WAIT_SCOPE],
  async run(args, ctx) {
    const { values, speech, out, io } = ctx;
    const [needle] = expectArgs(args, 1, WAIT.usage);
    if (needle.trim() === '') throw new UsageError('The text to wait for must not be empty.');
    if (values.regex && values.words) throw new UsageError('Use either --regex or --words.');
    let match: SpeechMatch = values.words ? { words: needle } : needle;
    if (values.regex) {
      try {
        match = new RegExp(needle, 'u');
      } catch (error) {
        throw new UsageError(`Invalid --regex: ${errorMessage(error)}`);
      }
    }
    const client = speech();
    const timeout = optionalDuration(values, 'timeout', 0);
    const options = {
      ...(await readScope(values, io, client)),
      timeout,
      normalize: values.normalize ?? false,
    };
    return withTimeoutResult(
      ctx,
      'wait',
      async () => {
        const entry = await client.waitForOutput(match, options);
        out('wait', { status: 'matched', entry }, formatEntry(entry));
      },
      (error) => {
        // The wording depends on the screen reader and its verbosity: point at --normalize when
        // it is what made the difference.
        const near = values.normalize
          ? undefined
          : error.entries.find(toMatcher(match, { normalize: true }));
        if (near) io.stderr(`Hint: with --normalize it matches ${formatEntry(near)}.\n`);
      },
    );
  },
};

const WAIT_SILENCE: HelpLine = {
  usage:
    'wait-silence [--since <seq>] [--first-within <time>] [--quiet-for <time>] [--timeout <time>]',
  description: [
    `Wait until nothing was spoken for --quiet-for (default ${CAPTURE_DEFAULTS.quietFor}, ${CAPTURE_DEFAULTS.timeout} ms).`,
    'With --since <seq|mark:label> or --first-within, first wait up to',
    `--first-within (default ${CAPTURE_DEFAULTS.firstWithin} ms) from now for speech (after --since,`,
    'else after the call); none is "no-speech". The default timeout covers both',
  ],
};

export const waitSilence: Command = {
  options: ['since', 'first-within', 'quiet-for', 'timeout'],
  help: [WAIT_SILENCE],
  async run(args, ctx) {
    const { values, speech, out, io } = ctx;
    expectArgs(args, 0, WAIT_SILENCE.usage);
    const since = sinceOption(values);
    const firstWithin = optionalDuration(values, 'first-within', 0);
    const quietFor = optionalDuration(values, 'quiet-for', 1);
    const timeout = optionalDuration(values, 'timeout', 0);
    // SR_SPEECH_SESSION is only parsed (and can be rejected) when a marker has to be found.
    const markerScope =
      typeof since === 'object' ? (pinnedSession(io.pinnedSession) ?? 'active') : 'active';
    const client = speech();
    return withTimeoutResult(ctx, 'wait-silence', async () => {
      const { status } = await client.waitForSilence({
        // A marker is looked up where `speech` would read; the silence itself covers all speech.
        since: await resolveSince(since, client, markerScope),
        firstWithin,
        quietFor,
        timeout,
      });
      out('wait-silence', { status }, status === 'silent' ? 'Silent.' : 'No speech.');
    });
  },
};

const MARK: HelpLine = {
  usage: 'mark <label> [--error]',
  description: [
    'Insert a marker and print it (#<seq> [marker] <label>);',
    '--since mark:<label> reads from the newest marker with that label.',
    '--error marks a failure: an error marker (API 1.37)',
  ],
};

export const mark: Command = {
  options: ['error'],
  help: [MARK],
  async run(args, { speech, out, values }) {
    const [label] = expectArgs(args, 1, MARK.usage);
    const entry = await speech().mark(label, values.error ? { level: 'error' } : {});
    out('mark', entry, formatEntry(entry));
    return EXIT.ok;
  },
};

const TAIL: HelpLine = {
  usage: 'tail [--since <seq>]',
  description: [
    'Print speech live as it arrives, until Ctrl+C (one JSON event per',
    'line with --json); --since first prints the buffered entries after <seq>.',
    'For people watching; agents use wait, wait-silence or --capture',
  ],
};

export const tail: Command = {
  options: ['since'],
  help: [TAIL],
  async run(args, { values, speech, out, io, json }) {
    expectArgs(args, 0, TAIL.usage);
    const client = speech();
    // Unreachable or incompatible: exit 2 at once, like every other command. Later connection
    // problems are retried. `tail` follows every session, so a marker is looked for everywhere.
    const since = await resolveSince(sinceOption(values), client, undefined);
    await client.status();
    const signal = io.interrupt();
    return new Promise<number>((resolve) => {
      const finish = (code: number) => {
        signal.removeEventListener('abort', interrupted);
        stop();
        resolve(code);
      };
      const interrupted = () => finish(EXIT.ok);
      const stop = client.onSpeech(
        (entry) => out('tail', { type: 'entry', entry }, formatEntry(entry)),
        {
          since,
          includeMarkers: true,
          onSession: (s) => out('tail', { type: 'session', session: s }, formatSessionEvent(s)),
          onClear: () => out('tail', { type: 'clear' }, '--- buffer cleared ---'),
          onTruncated: () => {
            if (json) out('tail', { type: 'truncated' }, '');
            io.stderr(
              `${NAME}: some entries are missing: the bridge restarted, or dropped them from its full buffer.\n`,
            );
          },
          onError: (error, { retrying }) => {
            // The feed stopped for good: the error ends the output, as for any other command.
            if (retrying) io.stderr(`${NAME}: ${error.message}, reconnecting\n`);
            else finish(reportError(error, io, json));
          },
        },
      );
      if (signal.aborted) finish(EXIT.ok);
      else signal.addEventListener('abort', interrupted, { once: true });
    });
  },
};

/**
 * The `since` (from `--since`, default: the start) and the session that `speech`, `text` and `wait`
 * read. Call it after the command's other options, so all are checked before the bridge is asked.
 */
async function readScope(
  values: Values,
  io: CliIo,
  client: SpeechCapture,
): Promise<{ since: number; session: SessionRef | undefined }> {
  const since = sinceOption(values);
  const session = scope(values, io.pinnedSession);
  return { since: (await resolveSince(since, client, session)) ?? 0, session };
}

/**
 * A read that shows what is left when some of the speech was dropped from the bridge's full
 * buffer, with a warning on stderr: a person or agent reading the CLI wants the rest, and
 * `truncated` in the --json output says it is incomplete.
 */
async function readAll(
  io: CliIo,
  read: () => Promise<SpeechEntry[]>,
): Promise<{ entries: SpeechEntry[]; truncated: boolean }> {
  try {
    return { entries: await read(), truncated: false };
  } catch (error) {
    if (!(error instanceof SpeechTruncatedError)) throw error;
    io.stderr(`${NAME}: ${TRUNCATED_WARNING}\n`);
    return { entries: error.entries, truncated: true };
  }
}

/**
 * Runs a wait, which prints its own success. A timeout is a result too: `status: 'timeout'` and
 * the speech seen (exit 1), only with --json; the message and that speech always go to stderr.
 */
async function withTimeoutResult(
  { io, json, out }: Context,
  command: 'wait' | 'wait-silence',
  wait: () => Promise<void>,
  onTimeout?: (error: SpeechTimeoutError) => void,
): Promise<number> {
  try {
    await wait();
    return EXIT.ok;
  } catch (error) {
    if (!(error instanceof SpeechTimeoutError)) throw error;
    const { entries, truncated, reason } = error;
    if (json) out(command, { status: 'timeout', entries, truncated }, '');
    io.stderr(`${NAME}: ${reason}.${seenText(entries)}\n`);
    onTimeout?.(error);
    return EXIT.timeout;
  }
}
