import { EXIT, type HelpLine } from '../command.js';
import { expectArgs } from '../options.js';
import { withSubcommands } from './subcommands.js';

const VALIDATE: HelpLine = {
  usage: 'dossier validate <path>',
  description: ['Check a dossier folder (no bridge needed); exit 1 if it is invalid'],
};

/** The dossier folder (docs/usage/dossiers.md). */
export const dossier = withSubcommands('dossier', {
  validate: {
    help: VALIDATE,
    async run(args, { io, out }) {
      const [path] = expectArgs(args, 1, VALIDATE.usage);
      const report = await io.dossiers().validate(path);
      const { root, apps, notes, problems, warnings } = report;
      const status = problems.length === 0 ? 'valid' : 'invalid';
      const lines = (list: typeof problems, prefix: string) =>
        list.map((p) => `${prefix}${p.file}: ${p.message}`);
      const warned = warnings.length > 0 ? `, ${warnings.length} warning(s)` : '';
      out(
        'dossier validate',
        { status, ...report },
        [
          ...lines(problems, ''),
          ...lines(warnings, 'warning: '),
          status === 'valid'
            ? `${root} is valid: ${apps} app(s), ${notes} shared note(s)${warned}`
            : `${problems.length} problem(s)${warned} in ${root}`,
        ].join('\n'),
      );
      return status === 'valid' ? EXIT.ok : EXIT.timeout;
    },
  },
});
