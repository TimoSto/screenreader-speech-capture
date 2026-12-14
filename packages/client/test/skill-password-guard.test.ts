import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { answer, passwordField } from '../skills/scripts/password-guard.mjs';

const root = fileURLToPath(new URL('../skills', import.meta.url));
const script = join(root, 'scripts/password-guard.mjs');

const call = (tool_name: string, tool_input: Record<string, unknown> = {}) => ({
  session_id: 's1',
  tool_name,
  tool_input,
});

describe('passwordField', () => {
  it.each([
    [
      call('mcp__playwright-vm__browser_type', { element: 'Password textbox', text: 'x' }),
      'Password textbox',
    ],
    [call('mcp__p__browser_type', { element: 'Kennwort', text: 'x' }), 'Kennwort'],
    [
      call('mcp__p__browser_fill_form', {
        fields: [{ name: 'E-Mail' }, { name: 'Passwort' }],
      }),
      'Passwort',
    ],
  ])('finds the password field in %j', (input, field) => expect(passwordField(input)).toBe(field));

  it.each([
    call('mcp__p__browser_type', { element: 'Search', text: 'pass' }),
    call('mcp__p__browser_fill_form', { fields: [{ name: 'Passenger' }, { name: 'Pinboard' }] }),
    call('mcp__p__browser_click', { element: 'Password' }),
    call('Bash', { command: 'echo password' }),
    undefined,
  ])('lets %j through', (input) => expect(passwordField(input)).toBeUndefined());
});

describe('the script', () => {
  const run = (stdin: string) =>
    spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8' });

  it('denies typing into a password field, with the reason', () => {
    const result = run(JSON.stringify(call('mcp__p__browser_type', { element: 'Password' })));
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(
      JSON.parse(answer(call('mcp__p__browser_type', { element: 'Password' }))),
    );
    expect(result.stdout).toMatch(/"permissionDecision":"deny".*signing in is the user's job/);
  });

  it('prints nothing for any other call, or for input that is not JSON', () => {
    expect(run(JSON.stringify(call('mcp__p__browser_type', { element: 'Name' })))).toMatchObject({
      status: 0,
      stdout: '',
    });
    expect(run('not json')).toMatchObject({ status: 0, stdout: '' });
  });
});

describe("the skills' password hook", () => {
  const OFF_THE_VM = ['./evaluate-as-blind-user'];
  const pre = {
    matcher: 'mcp__.*__browser_(type|fill_form)',
    hooks: [
      {
        type: 'command',
        command: 'node',
        args: ['${CLAUDE_PLUGIN_ROOT}/scripts/password-guard.mjs'],
        timeout: 10,
      },
    ],
  };

  it('runs in every skill that touches the browser, and no other hook guards tool calls', async () => {
    const plugin = JSON.parse(await readFile(join(root, '.claude-plugin/plugin.json'), 'utf8')) as {
      skills: string[];
    };
    for (const skill of plugin.skills) {
      const markdown = await readFile(join(root, skill, 'SKILL.md'), 'utf8');
      const { hooks } = parse(markdown.split(/^---$/m)[1]!) as { hooks: Record<string, unknown> };
      expect(hooks.PreToolUse, skill).toEqual(OFF_THE_VM.includes(skill) ? undefined : [pre]);
      expect(hooks.PostToolUse, skill).toBeUndefined();
    }
  });
});
