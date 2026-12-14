// What a Claude Code hook call is to the run guard (docs/usage/agents.md#run-modes): the tool
// calls it decides on, the `guard declare` / `guard end` it adds the session to, and the page URL
// of a Playwright MCP response. Everything else passes untouched.
import { parseArgs } from 'node:util';
import type { GuardedAction } from '../../../../domain/run-guard.js';
import { APPROVALS_FILE } from '../../../common/guard-files.js';
import { NAME, OPTIONS, SESSION_OPTION } from '../options.js';

/** The fields of the hook's stdin JSON the guard reads. */
export interface HookInput {
  sessionId: string;
  toolName: string;
  toolInput: Record<string, unknown>;
  toolResponse: unknown;
}

export type PreToolCall =
  | { kind: 'pass' }
  | { kind: 'check'; actions: readonly GuardedAction[] }
  /** `guard declare` / `guard end`: run with the session added. */
  | { kind: 'add-session'; command: string }
  | { kind: 'deny'; reason: string };

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The hook's stdin, or `undefined` if it isn't a hook call's JSON. */
export function parseHookInput(raw: string): HookInput | undefined {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const input = record(data);
  const toolName = text(input.tool_name);
  if (toolName === '') return undefined;
  return {
    sessionId: text(input.session_id),
    toolName,
    toolInput: record(input.tool_input),
    toolResponse: input.tool_response,
  };
}

/** Playwright MCP's tools that type, pick, upload, drag or run code: `test-data` only. */
const MCP_INPUT = new Set([
  'browser_type',
  'browser_fill_form',
  'browser_select_option',
  'browser_file_upload',
  'browser_drag',
  'browser_drop',
  'browser_run_code',
  'browser_run_code_unsafe',
]);

const MCP_TOOL = /^mcp__.+__(browser_\w+)$/;

export function preToolCall({ toolName, toolInput }: HookInput): PreToolCall {
  const mcp = MCP_TOOL.exec(toolName)?.[1];
  if (mcp !== undefined) return mcpCall(mcp, toolInput);
  if (toolName === 'Bash') return bashCall(text(toolInput.command));
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(toolName)) {
    const file = text(toolInput.file_path) || text(toolInput.notebook_path);
    return file.split(/[\\/]/).pop() === APPROVALS_FILE
      ? { kind: 'check', actions: [{ kind: 'approvals-file' }] }
      : { kind: 'pass' };
  }
  return { kind: 'pass' };
}

function mcpCall(tool: string, input: Record<string, unknown>): PreToolCall {
  if (tool === 'browser_press_key') {
    return { kind: 'check', actions: [{ kind: 'press', keys: [text(input.key)] }] };
  }
  if (!MCP_INPUT.has(tool)) return { kind: 'pass' };
  const fields = [
    text(input.element),
    ...(Array.isArray(input.fields) ? input.fields.map((f) => text(record(f).name)) : []),
  ].filter((field) => field !== '');
  return { kind: 'check', actions: [{ kind: 'input', what: `Playwright MCP ${tool}`, fields }] };
}

/** A shell word or operator. */
type Token = { word: string } | { operator: string };

/**
 * Splits a shell command into words and operators. Enough for the guard, which looks for the
 * client and Playwright, not for a full shell: quotes and backslashes are honoured, expansions
 * are kept as text.
 */
export function shellTokens(command: string): Token[] {
  const tokens: Token[] = [];
  let word = '';
  let inWord = false;
  const end = () => {
    if (inWord) tokens.push({ word });
    word = '';
    inWord = false;
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (c === "'") {
      const close = command.indexOf("'", i + 1);
      const stop = close === -1 ? command.length : close;
      word += command.slice(i + 1, stop);
      inWord = true;
      i = stop;
    } else if (c === '"') {
      inWord = true;
      for (i++; i < command.length && command[i] !== '"'; i++) {
        if (command[i] === '\\' && i + 1 < command.length) i++;
        word += command[i];
      }
    } else if (c === '\\' && i + 1 < command.length) {
      word += command[++i];
      inWord = true;
    } else if (/\s/.test(c) && c !== '\n') {
      end();
    } else if (';&|<>\n()`'.includes(c)) {
      end();
      tokens.push({ operator: c });
    } else {
      word += c;
      inWord = true;
    }
  }
  end();
  return tokens;
}

/** The words of each simple command. */
function commands(tokens: readonly Token[]): string[][] {
  const result: string[][] = [[]];
  for (const token of tokens) {
    if ('operator' in token) result.push([]);
    else result.at(-1)!.push(token.word);
  }
  return result.filter((words) => words.length > 0);
}

const CLIENT_PACKAGE = /^@screenreader-speech-capture\/client(@[^\s/]+)?$/;

/** The arguments after the client in `words`, or `undefined` if it doesn't run the client. */
function clientArgs(words: readonly string[]): string[] | undefined {
  const at = words.findIndex((word) => {
    const base = word
      .split(/[\\/]/)
      .pop()!
      .replace(/\.(cmd|exe|ps1)$/i, '');
    return base === NAME || CLIENT_PACKAGE.test(word);
  });
  return at === -1 ? undefined : words.slice(at + 1);
}

function positionals(args: readonly string[]): string[] {
  try {
    return parseArgs({ args: [...args], options: OPTIONS, allowPositionals: true, strict: false })
      .positionals;
  } catch {
    return [...args].filter((arg) => !arg.startsWith('-'));
  }
}

function bashCall(command: string): PreToolCall {
  const tokens = shellTokens(command);
  const actions: GuardedAction[] = [];
  if (command.includes(APPROVALS_FILE)) actions.push({ kind: 'approvals-file' });
  const all = commands(tokens);
  for (const words of all) {
    const playwright = words.findIndex((w) => w.split(/[\\/]/).pop() === 'playwright');
    if (playwright !== -1 && words[playwright + 1] === 'test') actions.push({ kind: 'run-tests' });
    const args = clientArgs(words);
    if (args === undefined) continue;
    if (args.some((arg) => arg === SESSION_OPTION || arg.startsWith(`${SESSION_OPTION}=`))) {
      return deny(`${SESSION_OPTION} is added by the guard's hook: leave it out.`);
    }
    const [name, sub, ...rest] = positionals(args);
    if (name === 'approve') actions.push({ kind: 'approve' });
    if (name === 'press') {
      actions.push({ kind: 'press', keys: [sub ?? '', ...rest].filter((key) => key !== '') });
    }
    // A walk presses its one key again and again; to the guard it is that press.
    if (name === 'walk') actions.push({ kind: 'press', keys: sub === undefined ? [] : [sub] });
    if (name === 'guard' && (sub === 'declare' || sub === 'end')) {
      const plain = all.length === 1 && tokens.every((t) => 'word' in t) && !command.includes('$(');
      if (!plain)
        return deny(`Run "guard ${sub}" as a command of its own, without shell operators.`);
      return { kind: 'add-session', command: command.trimEnd() };
    }
  }
  return actions.length > 0 ? { kind: 'check', actions } : { kind: 'pass' };
}

const deny = (reason: string): PreToolCall => ({ kind: 'deny', reason });

/** The page URL a Playwright MCP response reports (`- Page URL: …`), if any. */
export function reportedPageUrl({ toolName, toolResponse }: HookInput): string | undefined {
  if (!MCP_TOOL.test(toolName)) return undefined;
  const found = /Page URL:\s*(https?:\/\/[^\s"'\\]+)/.exec(JSON.stringify(toolResponse ?? ''));
  return found?.[1];
}
