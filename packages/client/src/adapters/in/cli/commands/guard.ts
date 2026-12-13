import { resolve } from 'node:path';
import { RUN_MODES, type RunMode } from '../../../../domain/run-guard.js';
import { EXIT, type Command, type HelpLine } from '../command.js';
import { handlePostToolUse, handlePreToolUse } from '../claude-hook/hooks.js';
import { UsageError, expectArgs, type Values } from '../options.js';
import { withSubcommands } from './subcommands.js';

const DECLARE: HelpLine = {
  usage:
    'guard declare <url> --mode <m> [--dossier <dir> --app <a> --environment <e> --workflow <w>]',
  description: [
    "Declare a skill's run, <m>: read-only or test-data; the guard may lower it",
    '(docs/usage/agents.md#run-modes)',
  ],
};
const END: HelpLine = {
  usage: 'guard end [--claude-session <id>]',
  description: [
    "End this session's run. The hook adds --claude-session to declare",
    'and end: never pass it yourself',
  ],
};
const PRE: HelpLine = {
  usage: 'guard pre-tool-use',
  description: ['Claude Code hook: decide on the tool call on stdin'],
};
const POST: HelpLine = {
  usage: 'guard post-tool-use',
  description: ['Claude Code hook: note the page a Playwright MCP response reports'],
};

function mode(raw: string | undefined): RunMode {
  const found = RUN_MODES.find((m) => m === raw);
  if (found === undefined) throw new UsageError(`--mode must be read-only or test-data.`);
  return found;
}

function dossierRef(values: Values) {
  const { dossier, app, environment, workflow } = values;
  if (dossier === undefined) {
    if (app !== undefined || environment !== undefined || workflow !== undefined) {
      throw new UsageError('--app, --environment and --workflow go with --dossier.');
    }
    return undefined;
  }
  if (app === undefined || environment === undefined) {
    throw new UsageError('--dossier needs --app and --environment.');
  }
  return { folder: resolve(dossier), app, environment, workflow };
}

/** The run guard's hooks and the run a skill declares (docs/usage/agents.md#run-modes). */
export const guard = withSubcommands('guard', {
  declare: {
    help: DECLARE,
    options: ['mode', 'dossier', 'app', 'environment', 'workflow', 'claude-session'],
    async run(args, { values, io, out }) {
      const [url] = expectArgs(args, 1, DECLARE.usage);
      const result = await io.guard().declare({
        url,
        mode: mode(values.mode),
        dossier: dossierRef(values),
        claudeSession: values['claude-session'],
      });
      if (!result.guarded) {
        io.stderr('Warning: no hook saw this declaration, so the guard enforces nothing.\n');
      }
      const why = result.reason === null ? '' : ` (${result.reason})`;
      out('guard declare', result, `${result.mode}${why}`);
      return EXIT.ok;
    },
  },
  end: {
    help: END,
    options: ['claude-session'],
    async run(args, { values, io, out }) {
      expectArgs(args, 0, END.usage);
      const result = await io.guard().end(values['claude-session']);
      out('guard end', result, result.ended ? 'Run ended.' : 'No run to end.');
      return EXIT.ok;
    },
  },
  'pre-tool-use': {
    help: PRE,
    async run(args, { io }) {
      expectArgs(args, 0, PRE.usage);
      const answer = await handlePreToolUse(await io.readStdin(), io.guard());
      if (answer !== '') io.stdout(`${answer}\n`);
      return EXIT.ok;
    },
  },
  'post-tool-use': {
    help: POST,
    async run(args, { io }) {
      expectArgs(args, 0, POST.usage);
      const warning = await handlePostToolUse(await io.readStdin(), io.guard());
      if (warning !== undefined) io.stderr(`${warning}\n`);
      return EXIT.ok;
    },
  },
});

const APPROVE: HelpLine = {
  usage: 'approve <url> | approve --revoke <url> | approve --list',
  description: [
    'Allow the test-data mode on the origin of <url> (a person, in a terminal);',
    '--revoke takes it back, --list shows the approved origins',
  ],
};

/** A person's approval of `test-data` for an origin (docs/usage/agents.md#approvals). */
export const approve = {
  options: ['list', 'revoke'] as const,
  help: [APPROVE],
  async run(args: string[], { values, io, out }: Parameters<Command['run']>[1]) {
    if (values.list) {
      expectArgs(args, 0, APPROVE.usage);
      const approvals = await io.guard().approvals();
      out('approve', { approvals }, approvals.length > 0 ? approvals.join('\n') : 'No approvals.');
      return EXIT.ok;
    }
    const [url] = expectArgs(args, 1, APPROVE.usage);
    if (values.revoke) {
      const { origin, revoked } = await io.guard().revoke(url);
      out(
        'approve',
        { origin, revoked },
        revoked ? `Revoked ${origin}.` : `${origin} wasn't approved.`,
      );
      return EXIT.ok;
    }
    const origin = await io.guard().approve(url, { byPerson: io.stdinIsTty });
    out('approve', { origin, mode: 'test-data' }, `Approved test-data on ${origin}.`);
    return EXIT.ok;
  },
} satisfies Command;
