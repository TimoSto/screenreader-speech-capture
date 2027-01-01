import { describe, expect, it } from 'vitest';
import type {
  InputRecording,
  InputRecordOptions,
  PressKeysOptions,
} from '../ports/in/native-input.js';
import { KeyWalkError, SpeechTimeoutError, TRUNCATED_HINT } from '../../domain/errors.js';
import type { FocusedElement, WalkStep } from '../../domain/key-walk.js';
import { spokenIn, type SpeechEntry } from '../../domain/speech-entry.js';
import type { ExpectWalkOptions, WalkStop } from '../ports/in/key-walks.js';
import { KeyWalkService } from './key-walk-service.js';
import { FakeClock } from '../../../test/fakes.js';

/** The presses the service makes and the focus reads its hooks give, scripted together. */
interface WalkDeps {
  recordKeys(key: string, options: PressKeysOptions & InputRecordOptions): Promise<InputRecording>;
  readFocused(): Promise<FocusedElement | undefined>;
}

const service = (deps: WalkDeps) =>
  new KeyWalkService({
    input: { recordKeys: (keys, o = {}) => deps.recordKeys(String(keys), o) },
    clock: new FakeClock(),
  });
const expectWalk = (
  deps: WalkDeps,
  key: string,
  stops: readonly WalkStop[],
  options?: ExpectWalkOptions,
) => service(deps).expectWalk(key, stops, options, deps);

let seq = 0;
const entry = (text: string): SpeechEntry => ({
  seq: ++seq,
  kind: 'speech',
  text,
  receivedAt: '2026-01-01T00:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: 1,
  sessionId: null,
  level: 'info',
});

/** A press that said `texts`; none: it said nothing. */
const said = (...texts: string[]): InputRecording => ({
  status: texts.length === 0 ? 'no-speech' : 'silent',
  ...spokenIn(texts.map(entry)),
  truncated: false,
  startSeq: seq,
});

/** A walk on scripted presses and focus reads; `calls` logs each in order. */
function fake(presses: (InputRecording | Error)[], focus: (FocusedElement | undefined)[] = []) {
  const calls: string[] = [];
  const options: (PressKeysOptions & InputRecordOptions)[] = [];
  const deps: WalkDeps = {
    recordKeys: (key, o) => {
      calls.push(`press ${key}`);
      options.push(o);
      const next = presses.shift();
      if (next === undefined) throw new Error('no press scripted');
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
    readFocused: () => {
      calls.push('focus');
      return Promise.resolve(focus.shift());
    },
  };
  return { deps, calls, options };
}

const textbox = (name: string): FocusedElement => ({ role: 'textbox', name });

async function walkError(promise: Promise<unknown>): Promise<KeyWalkError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(KeyWalkError);
  return error as KeyWalkError;
}

describe('expectWalk', () => {
  it('presses once per stop, runs each check after its press and returns the steps', async () => {
    const { deps, calls } = fake(
      [said('Email, edit'), said('Password,', 'edit')],
      [textbox('Email'), textbox('Password')],
    );
    const checked: WalkStep[] = [];
    const steps = await expectWalk(deps, 'Tab', [
      { say: /Email/, check: (step) => void checked.push(step) },
      {
        say: 'password',
        check: (step) => {
          calls.push('check');
          checked.push(step);
        },
      },
    ]);
    expect(calls).toEqual(['press Tab', 'focus', 'press Tab', 'focus', 'check']);
    expect(steps.map((s) => [s.text, s.focused?.name])).toEqual([
      ['Email, edit', 'Email'],
      ['Password, edit', 'Password'],
    ]);
    expect(checked).toEqual(steps);
  });

  it('matches every pattern of say in any order, ignoring case and extra whitespace', async () => {
    const { deps } = fake([said('Tasks  list,', '1 of 3')]);
    await expect(
      expectWalk(deps, 'Tab', [{ say: [/1 of \d+/, 'TASKS LIST', /tasks/] }]),
    ).resolves.toHaveLength(1);
  });

  it('matches whole words', async () => {
    const { deps } = fake([said('Listen, button'), said('Listening')]);
    const error = await walkError(
      expectWalk(deps, 'Tab', [{ say: { words: 'Listen' } }, { say: [{ words: 'Listen' }] }]),
    );
    expect(error).toMatchObject({ press: 2, missing: [{ words: 'Listen' }] });
    expect(error.message).toContain('the speech did not match words "Listen"');
  });

  it('does not assert the speech of a stop whose say is null or missing', async () => {
    const { deps } = fake([said('button'), said('link')]);
    await expect(expectWalk(deps, 'Tab', [{ say: null }, {}])).resolves.toHaveLength(2);
  });

  it('resolves to no steps without pressing when there are no stops', async () => {
    const { deps, calls } = fake([]);
    await expect(expectWalk(deps, 'Tab', [])).resolves.toEqual([]);
    expect(calls).toEqual([]);
  });

  it('presses the key of each stop, the walk key where it names none', async () => {
    const { deps, calls } = fake([said('Name'), said('Save'), said('Saved'), said('Save')]);
    await expectWalk(deps, 'Tab', [
      { say: 'Name' },
      { say: 'Save' },
      { key: 'Enter', say: 'Saved' },
      { key: 'Shift+Tab', say: 'Save' },
    ]);
    expect(calls.filter((call) => call.startsWith('press'))).toEqual([
      'press Tab',
      'press Tab',
      'press Enter',
      'press Shift+Tab',
    ]);
  });

  it('names the keys in the error of a walk of several keys', async () => {
    const { deps } = fake([said('Name'), said('Save'), said('Error')]);
    const error = await walkError(
      expectWalk(deps, 'Tab', [
        { say: 'Name' },
        { say: 'Save' },
        { key: 'Enter', say: 'Saved', label: 'submit' },
        { key: 'Shift+Tab' },
      ]),
    );
    expect(error).toMatchObject({ key: 'Tab', press: 3, missing: ['Saved'] });
    expect(error.message).toBe(
      [
        'Walk with Tab stopped at press 3 of at most 4 (Enter, "submit"): the speech did not match "Saved".',
        'Steps (2):',
        '  1 Tab "Name"',
        '  2 Tab "Save"',
        '  3 Enter "Error"',
      ].join('\n'),
    );
  });

  it('ends at a stop whose speech says a pattern of sayNot, naming the ones it said', async () => {
    const { deps } = fake([said('Main, landmark'), said('Footer, content info')]);
    const error = await walkError(
      expectWalk(deps, 'd', [
        { say: 'Main', sayNot: 'Footer' },
        { sayNot: [/main/, { words: 'Footer' }, 'nav'], label: 'after the last landmark' },
      ]),
    );
    expect(error).toMatchObject({
      failure: 'mismatch',
      press: 2,
      missing: [],
      unwanted: [{ words: 'Footer' }],
    });
    expect(error.reason).toBe(
      'Walk with d stopped at press 2 of at most 2 ("after the last landmark"): the speech said words "Footer", which it must not',
    );
  });

  it('ends at a truncated step whose sayNot the missing speech may have said', async () => {
    const gap = { ...said('Main, landmark'), truncated: true };
    const error = await walkError(
      expectWalk(fake([gap]).deps, 'd', [{ say: 'Main', sayNot: ['Error', 'Footer'] }]),
    );
    expect(error).toMatchObject({
      failure: 'mismatch',
      missing: [],
      unwanted: [],
      truncated: true,
    });
    expect(error.reason).toBe(
      `Walk with d stopped at press 1 of at most 1: can't tell whether the speech said "Error", "Footer", which it must not; ${TRUNCATED_HINT}`,
    );
  });

  it('passes a truncated step whose say matched, and names the gap when it did not', async () => {
    const gap = () => ({ ...said('Main, landmark'), truncated: true });
    await expect(expectWalk(fake([gap()]).deps, 'd', [{ say: 'Main' }])).resolves.toHaveLength(1);
    const error = await walkError(expectWalk(fake([gap()]).deps, 'd', [{ say: 'Nav' }]));
    expect(error.reason).toContain(`the speech did not match "Nav"; ${TRUNCATED_HINT}`);
  });

  it('leaves the gap out of the reason where it changes nothing', async () => {
    const gap = { ...said('Error'), truncated: true };
    const heard = await walkError(expectWalk(fake([gap]).deps, 'd', [{ sayNot: 'Error' }]));
    expect(heard).toMatchObject({ unwanted: ['Error'], truncated: true });
    expect(heard.reason).not.toContain(TRUNCATED_HINT);
    const check = () => {
      throw new Error(`can't tell; ${TRUNCATED_HINT}`);
    };
    const checked = await walkError(expectWalk(fake([gap]).deps, 'd', [{ check }]));
    expect(checked.reason.split(TRUNCATED_HINT)).toHaveLength(2);
  });

  it('reports a missing pattern, an unwanted one and a failed check together', async () => {
    const { deps } = fake([said('Expanded menu')]);
    const error = await walkError(
      expectWalk(deps, 'Tab', [
        {
          say: 'collapsed',
          sayNot: 'expanded',
          check: () => {
            throw new Error('not focused');
          },
        },
      ]),
    );
    expect(error.reason).toBe(
      'Walk with Tab stopped at press 1 of at most 1: the speech did not match "collapsed"; the speech said "expanded", which it must not; the check failed: not focused',
    );
  });

  it('passes the options on to each press', async () => {
    const { deps, options } = fake([said('a'), said('b')]);
    await expectWalk(deps, 'd', [{ say: 'a' }, { say: 'b' }], { quietFor: 800, mark: false });
    expect(options).toEqual([
      { quietFor: 800, mark: false },
      { quietFor: 800, mark: false },
    ]);
  });

  it('ends at the first stop whose speech misses a pattern, naming the patterns', async () => {
    const { deps, calls } = fake(
      [said('Email, edit'), said('Help, link'), said('Sign in')],
      [textbox('Email'), { role: 'link', name: 'Help' }],
    );
    const error = await walkError(
      expectWalk(deps, 'Tab', [
        { say: /Email/ },
        { say: [/Password/, 'link', 'edit'], label: 'Password field' },
        { say: /Sign in/ },
      ]),
    );
    expect(calls).toEqual(['press Tab', 'focus', 'press Tab', 'focus']);
    expect(error).toMatchObject({
      failure: 'mismatch',
      press: 2,
      label: 'Password field',
      missing: [/Password/, 'edit'],
      focused: { role: 'link', name: 'Help' },
    });
    expect(error.steps.map((s) => s.text)).toEqual(['Email, edit']);
    expect(error.entries.map((e) => e.text)).toEqual(['Help, link']);
    expect(error.checkError).toBeUndefined();
    expect(error.message).toBe(
      [
        'Walk with Tab stopped at press 2 of at most 3 ("Password field"): the speech did not match /Password/, "edit".',
        'Steps (1):',
        '  1 "Email, edit" (focus: textbox "Email")',
        '  2 "Help, link" (focus: link "Help")',
      ].join('\n'),
    );
  });

  it('ends at a failed check, with its error as cause and in the message', async () => {
    const focusError = new Error('expect(locator).toBeFocused() failed\n\nExpected: focused');
    const { deps } = fake([said('Email'), said('Help')]);
    const error = await walkError(
      expectWalk(deps, 'Tab', [
        {
          say: /Email/,
          check: () => Promise.reject(focusError),
          note: 'The field is focused on load.',
        },
        { say: /Help/ },
      ]),
    );
    expect(error).toMatchObject({ failure: 'mismatch', press: 1, missing: [] });
    expect(error.checkError).toBe(focusError);
    expect(error.cause).toBe(focusError);
    expect(error.message).toBe(
      [
        'Walk with Tab stopped at press 1 of at most 2: the check failed: expect(locator).toBeFocused() failed.',
        'Note: The field is focused on load.',
        'Steps (0):',
        '  1 "Email"',
        'Check:',
        '  expect(locator).toBeFocused() failed',
        '',
        '  Expected: focused',
      ].join('\n'),
    );
  });

  it('runs the check after a speech mismatch too and reports both', async () => {
    let checked = false;
    const { deps } = fake([said('Help')]);
    const error = await walkError(
      expectWalk(deps, 'Tab', [
        {
          say: /Email/,
          check: () => {
            checked = true;
            throw new Error('not focused');
          },
        },
      ]),
    );
    expect(checked).toBe(true);
    expect(error.reason).toBe(
      'Walk with Tab stopped at press 1 of at most 1: the speech did not match /Email/; the check failed: not focused',
    );
  });

  it('wraps a check that throws undefined', async () => {
    const { deps } = fake([said('Email')]);
    const error = await walkError(
      expectWalk(deps, 'Tab', [
        {
          say: null,
          check: () => {
            // eslint-disable-next-line @typescript-eslint/only-throw-error -- the case under test
            throw undefined;
          },
        },
      ]),
    );
    expect(error.reason).toMatch(/the check failed: check threw undefined$/);
  });

  it('ends at a press that says nothing, naming its stop, even when say is null', async () => {
    const { deps } = fake([said()], [textbox('Phone')]);
    const error = await walkError(
      expectWalk(deps, 'Tab', [{ say: null, label: 'Icon button', note: 'Has no name.' }]),
    );
    expect(error).toMatchObject({ failure: 'silent', press: 1, label: 'Icon button' });
    expect(error.message).toBe(
      [
        'Walk with Tab stopped at press 1 of at most 1 ("Icon button"): it said nothing.',
        'Note: Has no name.',
        'Steps (0):',
        '  1 (no speech) (focus: textbox "Phone")',
      ].join('\n'),
    );
  });

  it('wraps speech that does not pause like walkKeys', async () => {
    const timeout = new SpeechTimeoutError('Speech did not pause', [entry('Loading')]);
    const { deps } = fake([said('Email'), timeout]);
    const error = await walkError(expectWalk(deps, 'Tab', [{ say: 'Email' }, { say: 'Search' }]));
    expect(error).toMatchObject({ failure: 'timeout', press: 2 });
    expect(error.cause).toBe(timeout);
  });

  it('rejects with the reason of an aborted signal, unwrapped', async () => {
    const controller = new AbortController();
    const reason = new Error('test ended');
    controller.abort(reason);
    const { deps } = fake([reason]);
    await expect(
      expectWalk(deps, 'Tab', [{ say: 'a' }], { signal: controller.signal }),
    ).rejects.toBe(reason);
  });

  it('checks the stops before any press', async () => {
    for (const [stops, message] of [
      [[{ say: 'a' }, { say: ['b', ''] }], 'say must not hold an empty string or no words'],
      [[{ say: 'a' }, { sayNot: { words: ' ' } }], 'sayNot must not hold an empty string'],
      [[{ say: [/a/i, 'b'], sayNot: ['c', /a/i] }], 'say and sayNot of a stop both hold /a/i'],
    ] as const) {
      const { deps, calls } = fake([said('a')]);
      await expect(expectWalk(deps, 'Tab', stops)).rejects.toThrow(new RegExp(`^${message}`));
      expect(calls).toEqual([]);
    }
  });
});
