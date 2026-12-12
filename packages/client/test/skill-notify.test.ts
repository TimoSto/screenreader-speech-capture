import { spawnSync } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { commandFor, notificationFor } from '../skills/scripts/notify.mjs';

const root = fileURLToPath(new URL('../skills', import.meta.url));

const stop = (message: string, tasks: unknown[] = []) => ({
  hook_event_name: 'Stop',
  cwd: '/home/me/shop',
  last_assistant_message: message,
  background_tasks: tasks,
});
const bodyOf = (input: unknown) => notificationFor(input, {})?.body;

describe('notificationFor', () => {
  it('names the project folder, also of a Windows path', () => {
    expect(notificationFor(stop('Done.'), {})?.title).toBe('Claude needs you (shop)');
    expect(notificationFor({ ...stop(''), cwd: 'C:\\work\\shop\\' }, {})?.title).toBe(
      'Claude needs you (shop)',
    );
    expect(notificationFor({ hook_event_name: 'Stop' }, {})?.title).toBe('Claude needs you');
  });

  it('shows the last question of a message, as plain text', () => {
    const message =
      'Is this old?\n\nI looked at the **page**.\n\n- What is the `pencil` for?\n  I guess: edit.\n\nTake your time.';
    expect(bodyOf(stop(message))).toBe('What is the pencil for?');
  });

  it('does not take a URL or code for a question', () => {
    const message = 'See https://shop.example/?page=2 for it.\n\n```\nreally?\n```';
    expect(bodyOf(stop(message))).toBe('Claude stopped and waits for you.');
  });

  it('keeps the end of a long question', () => {
    const body = bodyOf(stop(`${'word '.repeat(100)}and may I save?`))!;
    expect([...body]).toHaveLength(200);
    expect(body).toMatch(/^….*and may I save\?$/);
  });

  it('stays quiet while background work will resume Claude, unless it asks', () => {
    const subagent = [{ type: 'subagent', status: 'running' }];
    expect(bodyOf(stop('Waiting for the agent.', subagent))).toBeUndefined();
    expect(bodyOf(stop('May I save?', subagent))).toBe('May I save?');
    expect(bodyOf(stop('Done.', [{ type: 'subagent', status: 'completed' }]))).toBeDefined();
    expect(bodyOf(stop('Sign in, please.', [{ type: 'shell', status: 'running' }]))).toBeDefined();
  });

  it('shows the question of the question dialog', () => {
    const input = {
      hook_event_name: 'PermissionRequest',
      tool_name: 'AskUserQuestion',
      tool_input: { questions: [{ question: 'Test or production?' }, { question: 'Second?' }] },
    };
    expect(bodyOf(input)).toBe('Test or production?');
    expect(bodyOf({ ...input, tool_input: {} })).toBe('Claude has a question.');
  });

  it('names the tool that needs a permission', () => {
    const permission = (tool_name: string, tool_input: unknown) =>
      bodyOf({ hook_event_name: 'PermissionRequest', tool_name, tool_input });
    expect(permission('Bash', { command: 'x', description: 'Read the status' })).toBe(
      'Claude asks for permission to use Bash: Read the status',
    );
    expect(permission('mcp__playwright-vm__browser_type', { text: 'x' })).toBe(
      'Claude asks for permission to use browser_type',
    );
    expect([...permission('Bash', { description: '😀'.repeat(300) })!]).toHaveLength(200);
  });

  it('can be turned off', () => {
    expect(notificationFor(stop('May I?'), { SR_SPEECH_NOTIFY: 'off' })).toBeUndefined();
    expect(notificationFor(stop('May I?'), { SR_SPEECH_NOTIFY: 'OFF' })).toBeUndefined();
    expect(notificationFor(stop('May I?'), { SR_SPEECH_NOTIFY: 'on' })).toBeDefined();
  });

  it('ignores input it does not know, and control characters', () => {
    for (const input of [null, 'x', [], {}, { hook_event_name: 'SessionEnd' }]) {
      expect(notificationFor(input, {})).toBeUndefined();
    }
    expect(bodyOf(stop('May\u0000 I\u001b?'))).toBe('May I ?');
  });
});

describe('commandFor', () => {
  const title = 'Claude needs you';
  const body = `-x "a" 'b' $(id) \`id\` <b>&?`;

  it('escapes markup for notify-send and ends its options', () => {
    expect(commandFor('linux', { title, body })).toEqual({
      command: 'notify-send',
      args: ['-a', 'Claude Code', '--', title, `-x "a" 'b' $(id) \`id\` &lt;b&gt;&amp;?`],
    });
  });

  it('passes the text to osascript as arguments', () => {
    const { command, args } = commandFor('darwin', { title, body });
    expect(command).toBe('osascript');
    expect(args.slice(-2)).toEqual([title, body]);
    expect(args.slice(0, -2).join('\n')).not.toContain('$(id)');
  });

  it('passes the text to PowerShell in the environment', () => {
    const windows = commandFor('win32', { title, body });
    expect(windows.command).toBe('powershell.exe');
    expect(windows.env).toEqual({ SR_SPEECH_NOTIFY_TITLE: title, SR_SPEECH_NOTIFY_BODY: body });
    expect(windows.args).toEqual(commandFor('win32', { title: '', body: '' }).args);
    const script = Buffer.from(windows.args.at(-1)!, 'base64').toString('utf16le');
    for (const name of Object.keys(windows.env!)) expect(script).toContain(`$env:${name})`);
  });
});

describe('the script', () => {
  it.each(['not json', '', '{}', JSON.stringify(stop('May I?'))])(
    'prints nothing and exits 0 for %j',
    (input) => {
      // No PATH: the notification tool is missing, so the test shows none either.
      const run = spawnSync(process.execPath, [join(root, 'scripts/notify.mjs')], {
        input,
        encoding: 'utf8',
        env: { PATH: '' },
      });
      expect(run).toMatchObject({ status: 0, stdout: '', stderr: '' });
    },
  );
});

describe("the skills' hooks", () => {
  it('are the same in every skill and run the script', async () => {
    const plugin = JSON.parse(await readFile(join(root, '.claude-plugin/plugin.json'), 'utf8')) as {
      skills: string[];
    };
    const script = '${CLAUDE_PLUGIN_ROOT}/scripts/notify.mjs';
    const handler = { type: 'command', command: 'node', args: [script], async: true, timeout: 15 };
    for (const skill of plugin.skills) {
      const markdown = await readFile(join(root, skill, 'SKILL.md'), 'utf8');
      const { hooks } = parse(markdown.split(/^---$/m)[1]!) as { hooks: unknown };
      expect(hooks, skill).toEqual({
        Stop: [{ hooks: [handler] }],
        PermissionRequest: [{ hooks: [handler] }],
      });
    }
    await access(join(root, 'scripts/notify.mjs'));
  });
});
