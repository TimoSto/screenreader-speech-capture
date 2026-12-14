// The skills' one enforced rule: Playwright MCP never types into a field that says it holds a
// password. The skills' frontmatter runs this as a Claude Code PreToolUse hook on `browser_type`
// and `browser_fill_form`, with the hook's input as JSON on stdin. It has no state and needs
// nothing installed; every other rule of the skills is written, not enforced
// (docs/usage/agents.md#safety).
import { realpathSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';

/** Field names that say they hold a password, in the languages the skills meet. */
const PASSWORD =
  /pass\s?word|passwort|kennwort|passwd|\bpwd\b|\bpin\b|mot de passe|contrase[ñn]a|senha|wachtwoord|l[öo]senord|has[łl]o|парол/i;

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
const asRecord = (value) =>
  typeof value === 'object' && value !== null ? /** @type {Record<string, unknown>} */ (value) : {};

/** @param {unknown} value */
const asString = (value) => (typeof value === 'string' ? value : '');

/**
 * The first field of a Playwright MCP typing call that names a password, or `undefined`.
 * @param {unknown} input the hook's input
 */
export function passwordField(input) {
  const fields = asRecord(input);
  if (!/^mcp__.+__browser_(type|fill_form)$/.test(asString(fields.tool_name))) return undefined;
  const toolInput = asRecord(fields.tool_input);
  const named = [
    asString(toolInput.element),
    ...(Array.isArray(toolInput.fields)
      ? toolInput.fields.map((field) => asString(asRecord(field).name))
      : []),
  ];
  return named.find((name) => PASSWORD.test(name));
}

/**
 * The hook's answer: a denial, or `''` to let the call pass.
 * @param {unknown} input
 */
export function answer(input) {
  const field = passwordField(input);
  if (field === undefined) return '';
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason:
        `"${field}" looks like a password field: signing in is the user's job. ` +
        'Ask the user to sign in, then go on.',
    },
  });
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  /** @type {unknown} */
  let input;
  try {
    input = JSON.parse(await text(process.stdin));
  } catch {
    input = undefined;
  }
  const output = answer(input);
  if (output) process.stdout.write(`${output}\n`);
}
