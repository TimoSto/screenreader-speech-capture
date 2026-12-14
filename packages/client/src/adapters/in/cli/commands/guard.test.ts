import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expectCliOutput } from '../../../../../test/cli-output.js';
import { createDossierValidator, createRunGuard, createKeyWalks } from '../../../../main.js';
import { EXIT, runCli } from '../run.js';

const CLIENT = 'screenreader-speech-capture-client';
const TEST = 'https://test.shop.example';

let state: string;
let dossier: string;

beforeEach(async () => {
  state = await mkdtemp(join(tmpdir(), 'guard-state-'));
  dossier = await mkdtemp(join(tmpdir(), 'guard-dossier-'));
  await files({
    'apps/shop/app.md':
      '---\ndossier: 1\nenvironments:\n  test: test\n  live: production\nuses: [company-login]\n' +
      'loginPaths: [/login]\n---\n',
    'apps/shop/pages/cart.md': '# Cart',
    'apps/shop/workflows/order.md': '---\npage: cart\n---\n## Steps\n1. Press Tab.',
    'apps/shop/workflows/browse.md':
      '---\npage: cart\nread-only: true\n---\n## Steps\n1. Press Tab.',
    'shared/company-login.md':
      '---\ndossier: 1\nloginHosts:\n  sso.example: company sign-in\n---\n',
  });
});
afterEach(async () => {
  await rm(state, { recursive: true, force: true });
  await rm(dossier, { recursive: true, force: true });
});

async function files(content: Record<string, string>) {
  for (const [path, text] of Object.entries(content)) {
    await mkdir(dirname(join(dossier, path)), { recursive: true });
    await writeFile(join(dossier, path), text);
  }
}

async function cli(args: string[], { stdin = '', tty = false } = {}) {
  let stdout = '';
  let stderr = '';
  const code = await runCli(args, {
    config: {
      location: '/cfg/client.json',
      get: () => Promise.resolve({ key: 'output', value: 'text', source: 'default' }),
      list: () => Promise.resolve([]),
      set: () => Promise.reject(new Error('unused')),
      unset: () => Promise.reject(new Error('unused')),
    },
    speech: () => {
      throw new Error('unused');
    },
    input: () => {
      throw new Error('unused');
    },
    walks: createKeyWalks,
    dossiers: createDossierValidator,
    guard: () => createRunGuard({}, state),
    readStdin: () => Promise.resolve(stdin),
    stdinIsTty: tty,
    stdout: (t) => (stdout += t),
    stderr: (t) => (stderr += t),
    version: '1.2.3',
    interrupt: () => new AbortController().signal,
  });
  expectCliOutput(args, stdout);
  return { code, stdout, stderr };
}

/** The hook's answer to one tool call in session `s1`. */
async function pre(toolName: string, toolInput: Record<string, unknown>, session = 's1') {
  const stdin = JSON.stringify({
    session_id: session,
    hook_event_name: 'PreToolUse',
    tool_name: toolName,
    tool_input: toolInput,
  });
  const { code, stdout } = await cli(['guard', 'pre-tool-use'], { stdin });
  expect(code).toBe(EXIT.ok);
  if (stdout === '') return 'pass';
  const output = (JSON.parse(stdout) as { hookSpecificOutput: Record<string, unknown> })
    .hookSpecificOutput;
  return output.permissionDecision === 'deny'
    ? `deny: ${String(output.permissionDecisionReason)}`
    : output;
}

async function post(url: string, session = 's1') {
  const stdin = JSON.stringify({
    session_id: session,
    tool_name: 'mcp__playwright__browser_navigate',
    tool_input: { url },
    tool_response: [{ type: 'text', text: `### Page state\n- Page URL: ${url}\n` }],
  });
  expect((await cli(['guard', 'post-tool-use'], { stdin })).code).toBe(EXIT.ok);
}

/** Declares a run the way the hook makes the agent's command run. */
async function declare(args: string[], session = 's1') {
  return cli(['guard', 'declare', ...args, '--claude-session', session, '--json']);
}

const type = (element = 'Name') => pre('mcp__playwright__browser_type', { element, text: 'x' });

describe('guard declare and the hook', () => {
  it('adds the session to guard declare through updatedInput', async () => {
    const command = `${CLIENT} guard declare ${TEST} --mode test-data`;
    expect(await pre('Bash', { command, description: 'd' })).toEqual({
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
      updatedInput: { command: `${command} --claude-session s1`, description: 'd' },
    });
  });

  it('reports a declaration no hook saw as unguarded, and writes no run', async () => {
    const { stdout, stderr } = await cli([
      'guard',
      'declare',
      TEST,
      '--mode',
      'test-data',
      '--json',
    ]);
    expect(JSON.parse(stdout)).toMatchObject({ guarded: false });
    expect(stderr).toMatch(/enforces nothing/);
    await post(`${TEST}/cart`);
    expect(await type()).toMatch(/no run is declared/);
  });

  it('allows input on an approved test environment, on the run page only', async () => {
    await cli(['approve', TEST], { tty: true });
    const { stdout } = await declare([
      `${TEST}/`,
      '--mode',
      'test-data',
      '--dossier',
      dossier,
      '--app',
      'shop',
      '--environment',
      'test',
      '--workflow',
      'order',
    ]);
    expect(JSON.parse(stdout)).toEqual({
      guarded: true,
      baseUrl: `${TEST}/`,
      requested: 'test-data',
      mode: 'test-data',
      reason: null,
    });
    expect(await type()).toMatch(/snapshot first/);
    await post(`${TEST}/cart`);
    expect(await type()).toBe('pass');
    expect(await type('Passwort')).toMatch(/password field/);
    await post(`${TEST}/login`);
    expect(await type()).toMatch(/sign-in page/);
    await post('https://sso.example/auth');
    expect(await type()).toMatch(/sign-in host/);
    await post(`${TEST}/cart`);
    expect(await pre('Bash', { command: 'npx playwright test' })).toBe('pass');
    // Another session has no run.
    expect(await pre('mcp__playwright__browser_type', { element: 'Name' }, 's2')).toMatch(
      /no run is declared/,
    );
  });

  it('keeps a read-only workflow, production and an unapproved origin read-only', async () => {
    const dossierArgs = ['--dossier', dossier, '--app', 'shop'];
    const mode = async (args: string[]) =>
      JSON.parse(
        (await declare([TEST, '--mode', 'test-data', ...dossierArgs, ...args])).stdout,
      ) as {
        mode: string;
        reason: string;
      };
    const unapproved = await mode(['--environment', 'test']);
    expect(unapproved.mode).toBe('read-only');
    expect(unapproved.reason).toMatch(/no approval/);
    await cli(['approve', TEST], { tty: true });
    expect(await mode(['--environment', 'test', '--workflow', 'browse'])).toMatchObject({
      reason: 'the workflow is marked read-only',
    });
    expect(await mode(['--environment', 'live'])).toMatchObject({
      reason: 'the environment is production',
    });
    await post(`${TEST}/cart`);
    expect(await type()).toMatch(/production/);
    expect(await pre('Bash', { command: 'npx playwright test' })).toMatch(/production/);
  });

  it('applies a dossier that got stricter at once, and fails closed when it is gone', async () => {
    await cli(['approve', TEST], { tty: true });
    await declare([
      TEST,
      '--mode',
      'test-data',
      '--dossier',
      dossier,
      '--app',
      'shop',
      '--environment',
      'test',
    ]);
    await post(`${TEST}/cart`);
    expect(await type()).toBe('pass');
    await files({
      'apps/shop/app.md': '---\ndossier: 1\nenvironments:\n  test: production\n---\n',
    });
    expect(await type()).toMatch(/production/);
    await rm(dossier, { recursive: true });
    expect(await type()).toMatch(/read-only: Can't read the dossier folder/);
  });

  it('fails closed on a broken run file and on stdin that is no hook call', async () => {
    await mkdir(join(state, 'runs', 'active'), { recursive: true });
    await writeFile(join(state, 'runs', 'active', 's1.json'), '{');
    expect(await type()).toMatch(/can't be checked: The run file .* is invalid/);
    const { stdout } = await cli(['guard', 'pre-tool-use'], { stdin: 'garbage' });
    expect(stdout).toMatch(/"permissionDecision":"deny"/);
  });

  it('ends the run of its session only', async () => {
    await declare([TEST, '--mode', 'read-only']);
    await declare([TEST, '--mode', 'read-only'], 's2');
    const ended = await cli(['guard', 'end', '--claude-session', 's1', '--json']);
    expect(JSON.parse(ended.stdout)).toEqual({ ended: true });
    expect(
      JSON.parse((await cli(['guard', 'end', '--claude-session', 's1', '--json'])).stdout),
    ).toEqual({
      ended: false,
    });
    expect(await readFile(join(state, 'runs', 'active', 's2.json'), 'utf8')).toMatch(/read-only/);
  });

  it('refuses a session id that would leave the folder', async () => {
    const { code, stderr } = await declare([TEST, '--mode', 'read-only'], '../x');
    expect(code).toBe(EXIT.usage);
    expect(stderr).toMatch(/not a Claude Code session id/);
  });
});

describe('approve', () => {
  it('refuses without a terminal', async () => {
    const { code, stderr } = await cli(['approve', TEST, '--json']);
    expect(code).toBe(EXIT.usage);
    expect(stderr).toMatch(/only runs in a terminal/);
  });

  it('approves an origin, lists it and revokes it', async () => {
    expect(
      JSON.parse((await cli(['approve', `${TEST}/a?b`, '--json'], { tty: true })).stdout),
    ).toEqual({
      origin: TEST,
      mode: 'test-data',
    });
    expect(JSON.parse((await cli(['approve', '--list', '--json'])).stdout)).toEqual({
      approvals: [TEST],
    });
    expect(JSON.parse((await cli(['approve', '--revoke', TEST, '--json'])).stdout)).toEqual({
      origin: TEST,
      revoked: true,
    });
    expect(JSON.parse(await readFile(join(state, 'approvals.json'), 'utf8'))).toEqual({
      approvals: [],
    });
  });

  it('is denied to the agent, and so is the approvals file', async () => {
    expect(await pre('Bash', { command: `${CLIENT} approve ${TEST}` })).toMatch(/Only a person/);
    expect(await pre('Write', { file_path: join(state, 'approvals.json') })).toMatch(
      /approvals file/,
    );
  });
});
