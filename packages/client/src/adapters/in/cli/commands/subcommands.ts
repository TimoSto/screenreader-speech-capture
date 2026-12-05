import type { Command, Context, HelpLine } from '../command.js';
import { UsageError, type Option } from '../options.js';

export interface Subcommand {
  help: HelpLine;
  /** The options only it takes, besides the global ones. */
  options?: readonly Option[];
  run: (args: string[], ctx: Context) => Promise<number>;
}

/** The command `name`, whose first argument picks a sub-command from `table`. */
export function withSubcommands(
  name: string,
  table: Readonly<Record<string, Subcommand>>,
): Command {
  const entries = Object.entries(table);
  const actions = Object.keys(table);
  const choices = `${actions.slice(0, -1).join(', ')} or ${actions.at(-1)}`;
  const options = [...new Set(entries.flatMap(([, sub]) => sub.options ?? []))];
  return {
    options,
    help: entries.map(([, sub]) => sub.help),
    async run([action, ...rest], ctx) {
      const sub = action !== undefined && Object.hasOwn(table, action) ? table[action] : undefined;
      // First refuse options of another sub-command, even if the action is missing or unknown.
      for (const option of options) {
        if (ctx.values[option] === undefined || sub?.options?.includes(option)) continue;
        const owners = entries
          .filter(([, other]) => other.options?.includes(option))
          .map(([owner]) => `"${name} ${owner}"`);
        throw new UsageError(`--${option} only goes with ${owners.join(' or ')}.`);
      }
      if (action === undefined) throw new UsageError(`Missing ${name} action: ${choices}.`);
      if (!sub) throw new UsageError(`Unknown ${name} action "${action}": use ${choices}.`);
      return sub.run(rest, ctx);
    },
  };
}
