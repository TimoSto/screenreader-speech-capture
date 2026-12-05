import { CONFIG_KEYS } from '../../../../domain/client-config.js';
import { EXIT, type HelpLine } from '../command.js';
import { sourceLabel } from '../format.js';
import { expectArgs, type Values } from '../options.js';
import { withSubcommands } from './subcommands.js';

const SET: HelpLine = {
  usage: 'config set <key> <value>',
  description: [
    'Store a setting for this user: url <bridge URL>,',
    'or output json|text (the output without --json)',
  ],
};
const GET: HelpLine = {
  usage: 'config get <key>',
  description: ['Show a setting in use and where it comes from'],
};
const UNSET: HelpLine = {
  usage: 'config unset <key>',
  description: ['Remove a stored setting'],
};
const LIST: HelpLine = {
  usage: 'config list',
  description: ['Show all settings and where they come from'],
};
const PATH: HelpLine = { usage: 'config path', description: ['Show the path of the config file'] };

/** The settings given on the command line, which win over the stored ones. */
const explicit = ({ url, json }: Values) => ({ url, output: json ? 'json' : undefined });

/** The per-user settings; works without a reachable bridge or a valid bridge URL. */
export const config = withSubcommands('config', {
  set: {
    help: SET,
    async run(args, { io, out }) {
      const [key, value] = expectArgs(args, 2, SET.usage);
      const result = await io.config.set(key, value);
      const file = io.config.location;
      out('config set', { ...result, file }, `Saved ${result.key} = ${result.value} to ${file}`);
      if (result.shadowedBy === 'env') {
        const env = CONFIG_KEYS[result.key].env;
        io.stderr(`Note: ${env} is set and takes precedence over the config file.\n`);
      }
      return EXIT.ok;
    },
  },
  get: {
    help: GET,
    async run(args, { values, io, out }) {
      const [key] = expectArgs(args, 1, GET.usage);
      const result = await io.config.get(key, explicit(values));
      out('config get', result, `${result.value} (${sourceLabel(result.key, result.source)})`);
      return EXIT.ok;
    },
  },
  unset: {
    help: UNSET,
    async run(args, { io, out }) {
      const [key] = expectArgs(args, 1, UNSET.usage);
      const result = await io.config.unset(key);
      const file = io.config.location;
      out('config unset', { ...result, file }, `Removed ${result.key} from ${file}`);
      return EXIT.ok;
    },
  },
  list: {
    help: LIST,
    async run(args, { values, io, out }) {
      expectArgs(args, 0, LIST.usage);
      const entries = await io.config.list(explicit(values));
      const file = io.config.location;
      out(
        'config list',
        { file, settings: entries },
        [
          `# ${file}`,
          ...entries.map((e) => `${e.key} = ${e.value} (${sourceLabel(e.key, e.source)})`),
        ].join('\n'),
      );
      return EXIT.ok;
    },
  },
  path: {
    help: PATH,
    run(args, { io, out }) {
      expectArgs(args, 0, PATH.usage);
      const file = io.config.location;
      out('config path', { file }, file);
      return Promise.resolve(EXIT.ok);
    },
  },
});
