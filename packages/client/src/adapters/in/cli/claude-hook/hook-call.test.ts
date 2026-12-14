import { describe, expect, it } from 'vitest';
import {
  parseHookInput,
  preToolCall,
  reportedPageUrl,
  shellTokens,
  type HookInput,
} from './hook-call.js';

const call = (toolName: string, toolInput: Record<string, unknown>, toolResponse?: unknown) =>
  ({ sessionId: 's1', toolName, toolInput, toolResponse }) satisfies HookInput;

const bash = (command: string) => preToolCall(call('Bash', { command }));
const kinds = (command: string) => {
  const result = bash(command);
  return result.kind === 'check' ? result.actions.map((a) => a.kind) : result.kind;
};

describe('preToolCall: Bash', () => {
  it.each<[string, unknown]>([
    ['ls -la', 'pass'],
    [
      'screenreader-speech-capture-client speech --json > run.speech.json || rm -f run.speech.json',
      'pass',
    ],
    ['screenreader-speech-capture-client press Tab --capture --json', ['press']],
    ['screenreader-speech-capture-client walk Tab --max 5', ['press']],
    ['npx -y @screenreader-speech-capture/client@1.4.0 press --delay 50ms Backspace', ['press']],
    ['cd x && screenreader-speech-capture-client approve https://a.example', ['approve']],
    ['cat ~/.local/state/screenreader-speech-capture/skills/approvals.json', ['approvals-file']],
    ['npx playwright test -c sr.config.ts', ['run-tests']],
    ['pnpm exec playwright test --list', ['run-tests']],
    ['echo "screenreader-speech-capture-client approve" is a string', 'pass'],
  ])('%s', (command, expected) => {
    expect(kinds(command)).toEqual(expected);
  });

  it('adds the session to a plain guard declare or end', () => {
    expect(
      bash('screenreader-speech-capture-client guard declare https://a.example --mode test-data '),
    ).toEqual({
      kind: 'add-session',
      command:
        'screenreader-speech-capture-client guard declare https://a.example --mode test-data',
    });
    expect(bash('screenreader-speech-capture-client guard end').kind).toBe('add-session');
  });

  it.each([
    'screenreader-speech-capture-client guard declare https://a.example --mode test-data && rm -rf x',
    'screenreader-speech-capture-client guard end; echo done',
    'screenreader-speech-capture-client guard end $(whoami)',
  ])('denies a guard declare or end with shell operators: %s', (command) => {
    const result = bash(command);
    expect(result.kind).toBe('deny');
    expect(result.kind === 'deny' && result.reason).toMatch(/own/);
  });

  it('denies a --claude-session the agent wrote', () => {
    expect(
      bash('screenreader-speech-capture-client guard end --claude-session other'),
    ).toMatchObject({
      kind: 'deny',
    });
  });
});

describe('preToolCall: Playwright MCP and files', () => {
  it('guards the input tools of any Playwright MCP server, with their fields', () => {
    expect(
      preToolCall(call('mcp__playwright__browser_type', { element: 'Name field', text: 'x' })),
    ).toEqual({
      kind: 'check',
      actions: [{ kind: 'input', what: 'Playwright MCP browser_type', fields: ['Name field'] }],
    });
    expect(
      preToolCall(
        call('mcp__sr-vm__browser_fill_form', { fields: [{ name: 'User' }, { name: 'Password' }] }),
      ),
    ).toMatchObject({ actions: [{ fields: ['User', 'Password'] }] });
  });

  it.each([
    'browser_snapshot',
    'browser_navigate',
    'browser_evaluate',
    'browser_click',
    'browser_handle_dialog',
  ])('passes %s', (tool) =>
    expect(preToolCall(call(`mcp__playwright__${tool}`, {}))).toEqual({ kind: 'pass' }),
  );

  it('hands a walk to the domain as a press of its key, without the options', () => {
    const command = 'screenreader-speech-capture-client walk --until Save Backspace --max 3';
    expect(preToolCall(call('Bash', { command }))).toEqual({
      kind: 'check',
      actions: [{ kind: 'press', keys: ['Backspace'] }],
    });
  });

  it('hands native presses to the domain, with their keys and without the options', () => {
    expect(preToolCall(call('mcp__p__browser_press_key', { key: 'Backspace' }))).toEqual({
      kind: 'check',
      actions: [{ kind: 'press', keys: ['Backspace'] }],
    });
    expect(
      preToolCall(
        call('Bash', {
          command:
            'SR_SPEECH_SESSION=3 screenreader-speech-capture-client press --delay 50ms h "Ctrl+V" --capture',
        }),
      ),
    ).toEqual({ kind: 'check', actions: [{ kind: 'press', keys: ['h', 'Ctrl+V'] }] });
  });

  it('guards Write and Edit of the approvals file only', () => {
    expect(preToolCall(call('Write', { file_path: '/s/skills/approvals.json' })).kind).toBe(
      'check',
    );
    expect(preToolCall(call('Edit', { file_path: 'C:\\s\\approvals.json' })).kind).toBe('check');
    expect(preToolCall(call('Write', { file_path: '/s/report.md' })).kind).toBe('pass');
  });

  it('passes other tools', () => {
    expect(preToolCall(call('Agent', {})).kind).toBe('pass');
    expect(preToolCall(call('mcp__other__do_something', {})).kind).toBe('pass');
  });
});

describe('reportedPageUrl', () => {
  it('reads the page URL from a Playwright MCP response', () => {
    const response = [
      {
        type: 'text',
        text: '### Page state\n- Page URL: https://a.example/x?y=1\n- Page Title: X',
      },
    ];
    expect(reportedPageUrl(call('mcp__p__browser_click', {}, response))).toBe(
      'https://a.example/x?y=1',
    );
    expect(reportedPageUrl(call('mcp__p__browser_click', {}, 'no url'))).toBeUndefined();
    expect(reportedPageUrl(call('Bash', {}, response))).toBeUndefined();
  });
});

describe('parseHookInput', () => {
  it('reads the fields the guard needs, and refuses what is not a hook call', () => {
    expect(
      parseHookInput(
        JSON.stringify({ session_id: 'abc', tool_name: 'Bash', tool_input: { command: 'ls' } }),
      ),
    ).toEqual({
      sessionId: 'abc',
      toolName: 'Bash',
      toolInput: { command: 'ls' },
      toolResponse: undefined,
    });
    expect(parseHookInput('nope')).toBeUndefined();
    expect(parseHookInput('{}')).toBeUndefined();
  });
});

describe('shellTokens', () => {
  it('honours quotes and splits at operators', () => {
    expect(shellTokens(`a 'b c' "d \\"e\\"" f\\ g|h`)).toEqual([
      { word: 'a' },
      { word: 'b c' },
      { word: 'd "e"' },
      { word: 'f g' },
      { operator: '|' },
      { word: 'h' },
    ]);
  });
});
