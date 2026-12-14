// Starts the run guard of the skills: the skills' frontmatter runs it as a Claude Code hook
// (`pre-tool-use` or `post-tool-use`), with the hook's input as JSON on stdin. All rules are in the
// globally installed client (`screenreader-speech-capture-client guard …`); this only starts it and
// forwards its answer. If the client can't run (missing, or too old to know `guard`), a failing
// hook would let every call through, so this denies what the guard exists for: it fails closed,
// but lets the commands through that install or repair the client.
// Usage and limits: docs/usage/agents.md#run-modes
import { spawn } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';

/** The globally installed client (preflight check 1 requires it for guarded runs). */
export const CLIENT = 'screenreader-speech-capture-client';

const TIMEOUT_MS = 20_000;

/** The hook events, the only arguments the client gets from here. */
const EVENTS = ['pre-tool-use', 'post-tool-use'];

/** @typedef {{ code: number | null, stdout: string, stderr: string, error?: Error }} Result */

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
const asRecord = (value) =>
  typeof value === 'object' && value !== null ? /** @type {Record<string, unknown>} */ (value) : {};

/** @param {unknown} value */
const asString = (value) => (typeof value === 'string' ? value : '');

/** Native input, approving and the approvals file: what must not run while the guard can't. */
const GUARDED_COMMAND =
  /(?:screenreader-speech-capture-client|@screenreader-speech-capture\/client(?:@\S+)?)\s+(?:\S+\s+)*?(?:press|walk|click|approve)\b|approvals\.json/;

/**
 * Whether a call must be denied while the client can't decide: Playwright MCP's browser tools,
 * native input and approving through the client, and anything naming the approvals file.
 * Everything else passes, so the agent can still install or update the client.
 * @param {unknown} input the hook's input
 */
export function deniedWithoutGuard(input) {
  const fields = asRecord(input);
  const tool = asString(fields.tool_name);
  const toolInput = asRecord(fields.tool_input);
  if (/^mcp__.+__browser_/.test(tool)) return true;
  if (tool === 'Bash') return GUARDED_COMMAND.test(asString(toolInput.command));
  if (!['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) return false;
  return /approvals\.json$/.test(
    asString(toolInput.file_path) || asString(toolInput.notebook_path),
  );
}

/**
 * The hook's answer when the client couldn't decide, or `''` to let the call pass.
 * @param {unknown} input
 * @param {string} why
 */
export function failClosed(input, why) {
  if (!deniedWithoutGuard(input)) return '';
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason:
        `Run guard: ${why} Install or update the client globally ` +
        `(npm i -g @screenreader-speech-capture/client@<version>, preflight check 1), then try again.`,
    },
  });
}

/**
 * Why the client's result isn't an answer, or `undefined` if it is one.
 * @param {Result} result
 */
export function failure({ code, stderr, error }) {
  if (/** @type {NodeJS.ErrnoException | undefined} */ (error)?.code === 'ENOENT') {
    return `the client (${CLIENT}) is not installed globally.`;
  }
  if (error) return `the client couldn't run: ${error.message}.`;
  if (code === 0) return undefined;
  const first = stderr.split('\n').find((line) => line.trim() !== '') ?? `exit code ${code}`;
  return /Unknown command "guard"/.test(stderr)
    ? 'the installed client is too old: it has no "guard" command.'
    : `the client failed: ${first.trim()}`;
}

/**
 * The client's file on `PATH`, or `undefined`. Looked up here, not left to the shell: cmd.exe
 * answers a missing command in the user's language, with the exit code of any failure.
 * @param {NodeJS.ProcessEnv} env
 * @param {string} platform
 */
export function findClient(env, platform) {
  const windows = platform === 'win32';
  const paths = (env.PATH ?? env.Path ?? '').split(windows ? ';' : ':').filter(Boolean);
  const extensions = windows ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  for (const folder of paths) {
    for (const extension of extensions) {
      const file = (windows ? path.win32 : path.posix).join(folder, `${CLIENT}${extension}`);
      try {
        if (statSync(file).isFile()) return file;
      } catch {
        // Not in this folder.
      }
    }
  }
  return undefined;
}

/**
 * Runs `guard <event>` of the client with `stdin`.
 * @param {string} event
 * @param {string} stdin
 * @returns {Promise<Result>}
 */
function runClient(event, stdin) {
  const missing = Object.assign(new Error(`${CLIENT} not found`), { code: 'ENOENT' });
  const file = findClient(process.env, process.platform);
  if (file === undefined || !EVENTS.includes(event)) {
    return Promise.resolve({ code: null, stdout: '', stderr: '', error: missing });
  }
  const windows = process.platform === 'win32';
  return new Promise((resolve) => {
    // On Windows the global command is a .cmd file, which only runs in a shell: one fixed string.
    const child = spawn(
      windows ? `"${file}" guard ${event}` : file,
      windows ? [] : ['guard', event],
      {
        shell: windows,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        timeout: TIMEOUT_MS,
      },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', (error) => resolve({ code: null, stdout, stderr, error }));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.on('error', () => {});
    child.stdin.end(stdin);
  });
}

/**
 * The hook: prints the answer for Claude Code and always exits 0.
 * @param {string} event `pre-tool-use` or `post-tool-use`
 */
async function main(event) {
  const stdin = await text(process.stdin);
  const result = await runClient(event, stdin);
  const why = failure(result);
  if (event !== 'pre-tool-use') {
    // A PostToolUse hook can't undo the call: say what went wrong and go on.
    if (why) process.stderr.write(`Run guard: ${why}\n`);
    return;
  }
  if (why === undefined) {
    process.stdout.write(result.stdout);
    return;
  }
  /** @type {unknown} */
  let input;
  try {
    input = JSON.parse(stdin);
  } catch {
    input = { tool_name: 'mcp__unknown__browser_unknown' };
  }
  const answer = failClosed(input, why);
  if (answer) process.stdout.write(`${answer}\n`);
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  await main(process.argv[2] ?? 'pre-tool-use');
}
