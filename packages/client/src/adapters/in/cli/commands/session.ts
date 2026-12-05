import { EXIT, type HelpLine } from '../command.js';
import { formatSession } from '../format.js';
import { NAME, UsageError, expectArgs, intArg, pinnedSession } from '../options.js';
import { withSubcommands } from './subcommands.js';

const START: HelpLine = {
  usage: 'session start <name> [--run <label>]',
  description: ['Start a session (the previous one ends) and print its id'],
};
const END: HelpLine = {
  usage: 'session end [<id>]',
  description: ['End the current session; <id>: only if current'],
};
const DELETE: HelpLine = {
  usage: 'session delete <id>',
  description: ['Delete an ended session and its speech'],
};
const LIST: HelpLine = {
  usage: 'session list',
  description: ['The sessions in the buffer, newest first'],
};

const sessionId = (raw: string) =>
  intArg(raw, 1, `The session id must be an integer >= 1, got "${raw}".`);

export const session = withSubcommands('session', {
  start: {
    help: START,
    options: ['run'],
    async run(args, { values, speech, out, io }) {
      const [name] = expectArgs(args, 1, START.usage);
      if (name.trim() === '') throw new UsageError('The session name must not be empty.');
      if (values.run?.trim() === '') throw new UsageError('--run must not be empty.');
      const started = await speech().startSession(name, { run: values.run });
      const { replaced } = started;
      if (replaced) {
        io.stderr(
          `Warning: this ended session ${replaced.id} "${replaced.name}" of another client ` +
            `(${replaced.client ?? 'unknown'}).\n`,
        );
      }
      out('session start', started, String(started.id));
      return EXIT.ok;
    },
  },
  end: {
    help: END,
    async run(args, { speech, out, io, json }) {
      const [raw, ...extra] = args;
      if (extra.length > 0) throw new UsageError(`Usage: ${NAME} ${END.usage}`);
      const id = raw === undefined ? pinnedSession(io.pinnedSession) : sessionId(raw);
      if (id === undefined) {
        await speech().endSession();
        out('session end', { ended: true }, 'Session ended.');
      } else if (await speech().endSession({ session: id })) {
        out('session end', { ended: true }, `Session ${id} ended.`);
      } else {
        // Exit code 0 although nothing was ended, so cleaning up twice doesn't fail.
        io.stderr(`Warning: session ${id} is not current: nothing ended.\n`);
        if (json) out('session end', { ended: false }, '');
      }
      return EXIT.ok;
    },
  },
  delete: {
    help: DELETE,
    async run(args, { speech, out }) {
      const [raw] = expectArgs(args, 1, DELETE.usage);
      const id = sessionId(raw);
      await speech().deleteSession(id);
      out('session delete', { deleted: true }, `Session ${id} deleted.`);
      return EXIT.ok;
    },
  },
  list: {
    help: LIST,
    async run(args, { speech, out }) {
      expectArgs(args, 0, LIST.usage);
      const list = await speech().sessions();
      out(
        'session list',
        list,
        list.sessions.length === 0
          ? 'No sessions.'
          : list.sessions.map((s) => formatSession(s, s.id === list.currentId)).join('\n'),
      );
      return EXIT.ok;
    },
  },
});
