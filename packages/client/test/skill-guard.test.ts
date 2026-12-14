import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { deniedWithoutGuard, failClosed, failure, findClient } from '../skills/scripts/guard.mjs';

const root = fileURLToPath(new URL('../skills', import.meta.url));
const script = join(root, 'scripts/guard.mjs');

const call = (tool_name: string, tool_input: Record<string, unknown> = {}) => ({
  session_id: 's1',
  tool_name,
  tool_input,
});
const bash = (command: string) => call('Bash', { command });

describe('deniedWithoutGuard', () => {
  it.each([
    call('mcp__playwright-vm__browser_snapshot'),
    bash('screenreader-speech-capture-client press Tab --capture --json'),
    bash('screenreader-speech-capture-client walk Tab --max 5 --expect mcp --json'),
    bash('npx -y @screenreader-speech-capture/client@1.2.0 click --x 1 --y 2'),
    bash('screenreader-speech-capture-client approve https://a.example'),
    bash('cat ~/.local/state/screenreader-speech-capture/skills/approvals.json'),
    call('Write', { file_path: '/s/approvals.json' }),
  ])('denies %j', (input) => expect(deniedWithoutGuard(input)).toBe(true));

  it.each([
    bash('screenreader-speech-capture-client --version'),
    bash('npm i -g @screenreader-speech-capture/client@1.2.0'),
    bash('npm view @screenreader-speech-capture/client version'),
    bash('screenreader-speech-capture-client status --json'),
    bash('ls'),
    call('Write', { file_path: '/s/report.md' }),
    call('Read', { file_path: '/s/approvals.json' }),
  ])('lets %j through, so the client can be repaired', (input) =>
    expect(deniedWithoutGuard(input)).toBe(false),
  );
});

describe('failure and failClosed', () => {
  it('says why the client gave no answer', () => {
    const missing = Object.assign(new Error('spawn'), { code: 'ENOENT' });
    expect(failure({ code: null, stdout: '', stderr: '', error: missing })).toMatch(
      /not installed globally/,
    );
    expect(
      failure({ code: 3, stdout: '', stderr: 'x: Unknown command "guard".\nRun with --help' }),
    ).toMatch(/too old/);
    expect(failure({ code: 4, stdout: '', stderr: '\nboom\n' })).toBe('the client failed: boom');
    expect(failure({ code: 0, stdout: '', stderr: '' })).toBeUndefined();
  });

  it('denies with the reason and how to repair it, or lets the call pass', () => {
    const answer = JSON.parse(failClosed(call('mcp__p__browser_type'), 'it is missing.')) as {
      hookSpecificOutput: Record<string, string>;
    };
    expect(answer.hookSpecificOutput).toMatchObject({
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
    });
    expect(answer.hookSpecificOutput.permissionDecisionReason).toMatch(
      /^Run guard: it is missing\. .*npm i -g/,
    );
    expect(failClosed(bash('ls'), 'it is missing.')).toBe('');
  });
});

describe('findClient', () => {
  it('finds nothing on an empty PATH, on any platform', () => {
    expect(findClient({ PATH: '' }, 'linux')).toBeUndefined();
    expect(findClient({ Path: '' }, 'win32')).toBeUndefined();
  });
});

describe('the script', () => {
  let bin: string;

  beforeAll(async () => {
    bin = await mkdtemp(join(tmpdir(), 'guard-bin-'));
    const fake = join(bin, 'fake-client.mjs');
    await writeFile(
      fake,
      [
        '#!/usr/bin/env node',
        "import { text } from 'node:stream/consumers';",
        'const input = await text(process.stdin);',
        "if (process.env.FAKE_CLIENT === 'old') {",
        '  process.stderr.write(\'screenreader-speech-capture-client: Unknown command "guard".\\n\');',
        '  process.exit(3);',
        '}',
        "process.stdout.write(JSON.stringify({ args: process.argv.slice(2), input: JSON.parse(input) }) + '\\n');",
      ].join('\n'),
    );
    if (process.platform === 'win32') {
      await writeFile(
        join(bin, 'screenreader-speech-capture-client.cmd'),
        `@"${process.execPath}" "%~dp0fake-client.mjs" %*\r\n`,
      );
    } else {
      const link = join(bin, 'screenreader-speech-capture-client');
      await writeFile(link, await readFile(fake, 'utf8'));
      await chmod(link, 0o755);
    }
  });
  afterAll(() => rm(bin, { recursive: true, force: true }));

  // On Windows the script starts the client through cmd.exe, which needs its own folder on PATH.
  const system =
    process.platform === 'win32' ? [join(process.env.SystemRoot ?? 'C:\\Windows', 'System32')] : [];
  const windowsEnv =
    process.platform === 'win32'
      ? { SystemRoot: process.env.SystemRoot ?? '', ComSpec: process.env.ComSpec ?? '' }
      : {};
  const run = (event: string, input: unknown, env: Record<string, string>) =>
    spawnSync(process.execPath, [script, event], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: { ...windowsEnv, ...env },
    });
  /** No client: only the system's own commands. */
  const noClient = { PATH: system.join(delimiter) };
  const withClient = (extra: Record<string, string> = {}) => ({
    PATH: [bin, dirname(process.execPath), ...system].join(delimiter),
    ...extra,
  });

  it("forwards stdin to the client's guard command and prints its answer", () => {
    const input = call('mcp__p__browser_type', { element: 'Name' });
    const result = run('pre-tool-use', input, withClient());
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ args: ['guard', 'pre-tool-use'], input });
  });

  it('fails closed without a client, but lets the repair through', () => {
    const missing = run('pre-tool-use', call('mcp__p__browser_snapshot'), noClient);
    expect(missing.status).toBe(0);
    expect(missing.stdout).toMatch(/"permissionDecision":"deny".*not installed globally/);
    const repair = run(
      'pre-tool-use',
      bash('npm i -g @screenreader-speech-capture/client@1.2.0'),
      noClient,
    );
    expect(repair).toMatchObject({ status: 0, stdout: '' });
  });

  it('fails closed with a client that has no guard', () => {
    const old = run('pre-tool-use', bash('screenreader-speech-capture-client press a'), {
      ...withClient({ FAKE_CLIENT: 'old' }),
    });
    expect(old.stdout).toMatch(/too old/);
  });

  it('never blocks after a call: post-tool-use only warns', () => {
    const post = run('post-tool-use', call('mcp__p__browser_click'), noClient);
    expect(post).toMatchObject({ status: 0, stdout: '' });
    expect(post.stderr).toMatch(/not installed globally/);
  });
});

/** Skills without the run guard: they never touch the VM or the browser (the test pins that). */
const OFF_THE_VM = ['./evaluate-as-blind-user'];

describe('the guarded skills', () => {
  const pre = {
    matcher: 'Bash|Write|Edit|MultiEdit|NotebookEdit|mcp__.*__browser_.*',
    hooks: [
      {
        type: 'command',
        command: 'node',
        args: ['${CLAUDE_PLUGIN_ROOT}/scripts/guard.mjs', 'pre-tool-use'],
        timeout: 30,
      },
    ],
  };
  const post = {
    matcher: 'mcp__.*__browser_.*',
    hooks: [
      {
        type: 'command',
        command: 'node',
        args: ['${CLAUDE_PLUGIN_ROOT}/scripts/guard.mjs', 'post-tool-use'],
        timeout: 30,
      },
    ],
  };

  it('run the guard, never allow approve or guard, and say how to declare a run', async () => {
    const plugin = JSON.parse(await readFile(join(root, '.claude-plugin/plugin.json'), 'utf8')) as {
      skills: string[];
    };
    for (const skill of plugin.skills.filter((name) => !OFF_THE_VM.includes(name))) {
      const markdown = await readFile(join(root, skill, 'SKILL.md'), 'utf8');
      const front = parse(markdown.split(/^---$/m)[1]!) as {
        hooks: Record<string, unknown>;
        'allowed-tools'?: string;
      };
      expect(front.hooks.PreToolUse, skill).toEqual([pre]);
      expect(front.hooks.PostToolUse, skill).toEqual([post]);
      expect(front['allowed-tools'] ?? '', skill).not.toMatch(/\b(approve|guard)\b/);
      expect(markdown, skill).toContain('../references/run-guard.md#declare-the-run');
      expect(markdown, skill).toContain('../references/run-guard.md#end-the-run');
    }
  });

  it('leave the guard out only for skills that never touch the VM or the browser', async () => {
    for (const skill of OFF_THE_VM) {
      const markdown = await readFile(join(root, skill, 'SKILL.md'), 'utf8');
      const front = parse(markdown.split(/^---$/m)[1]!) as {
        hooks: Record<string, unknown>;
        'allowed-tools'?: string;
      };
      expect(front.hooks.PreToolUse, skill).toBeUndefined();
      expect(front.hooks.PostToolUse, skill).toBeUndefined();
      expect(front['allowed-tools'] ?? '', skill).not.toMatch(
        /mcp__|\b(press|click|focus|approve|guard|session start)\b/,
      );
    }
  });

  it('need the global install: preflight offers no npx', async () => {
    const preflight = await readFile(join(root, 'references/preflight.md'), 'utf8');
    expect(preflight).toContain('npm i -g @screenreader-speech-capture/client@<version>');
    expect(preflight).not.toMatch(/\bnpx\b/);
  });
});
