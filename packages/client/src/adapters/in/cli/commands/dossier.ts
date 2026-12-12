import { EXIT, type HelpLine } from '../command.js';
import { expectArgs } from '../options.js';
import { withSubcommands } from './subcommands.js';

const VALIDATE: HelpLine = {
  usage: 'dossier validate <path>',
  description: ['Check a dossier repo (no bridge needed); exit 1 if it is invalid'],
};

/** The company dossier repo (docs/usage/dossiers.md). */
export const dossier = withSubcommands('dossier', {
  validate: {
    help: VALIDATE,
    async run(args, { io, out }) {
      const [path] = expectArgs(args, 1, VALIDATE.usage);
      const report = await io.dossiers().validate(path);
      const { root, apps, notes, problems } = report;
      const status = problems.length === 0 ? 'valid' : 'invalid';
      out(
        'dossier validate',
        { status, ...report },
        status === 'valid'
          ? `${root} is valid: ${apps} app(s), ${notes} shared note(s)`
          : [
              ...problems.map((p) => `${p.file}: ${p.message}`),
              `${problems.length} problem(s) in ${root}`,
            ].join('\n'),
      );
      return status === 'valid' ? EXIT.ok : EXIT.timeout;
    },
  },
});
