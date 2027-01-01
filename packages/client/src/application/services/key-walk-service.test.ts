import { describe, expect, it } from 'vitest';
import type {
  InputRecording,
  InputRecordOptions,
  PressKeysOptions,
} from '../ports/in/native-input.js';
import {
  BridgeHttpError,
  KeyWalkError,
  SayAtFocusError,
  SpeechTimeoutError,
  TRUNCATED_HINT,
} from '../../domain/errors.js';
import type { FocusedElement } from '../../domain/key-walk.js';
import { spokenIn, type SpeechEntry } from '../../domain/speech-entry.js';
import type { SayPattern } from '../../domain/say-pattern.js';
import type { WalkKeysOptions, WalkToOptions } from '../ports/in/key-walks.js';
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
const walkKeys = (deps: WalkDeps, key: string, options: WalkKeysOptions) =>
  service(deps).walkKeys(key, options, deps);
const walkTo = (deps: WalkDeps, key: string, until: SayPattern, options?: WalkToOptions) =>
  service(deps).walkTo(key, until, options, deps);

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
const said = (...texts: string[]): InputRecording => {
  const entries = texts.map(entry);
  return {
    status: texts.length === 0 ? 'no-speech' : 'silent',
    ...spokenIn(entries),
    truncated: false,
    startSeq: seq,
    window: { title: 'Sign in - Chrome', pid: 7 },
  };
};

type Press = InputRecording | Error;

/** A walk on scripted presses and focus reads; `calls` logs each in order. */
function fake(presses: Press[], focus: (FocusedElement | undefined)[] = []) {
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

describe('walkKeys', () => {
  it('presses the key once per step and returns what each press said', async () => {
    const { deps, calls } = fake(
      [said('Email, edit'), said('Password,', 'edit')],
      [textbox('Email'), undefined],
    );
    const steps = await walkKeys(deps, 'Tab', { max: 2 });
    expect(calls).toEqual(['press Tab', 'focus', 'press Tab', 'focus']);
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({
      text: 'Email, edit',
      truncated: false,
      window: { title: 'Sign in - Chrome', pid: 7 },
      focused: textbox('Email'),
    });
    expect(steps[0]).not.toHaveProperty('status');
    expect(steps[1]!.text).toBe('Password, edit');
    expect(steps[1]!.entries.map((e) => e.text)).toEqual(['Password,', 'edit']);
    expect(steps[1]!.utterances).toEqual(['Password,', 'edit']);
    expect(steps[1]).not.toHaveProperty('focused');
  });

  it('passes every option but max and until on to each press', async () => {
    const { deps, options } = fake([said('a'), said('b')]);
    const signal = new AbortController().signal;
    await walkKeys(deps, 'd', {
      max: 2,
      until: /x/,
      mark: false,
      settle: 300,
      firstWithin: 4000,
      expectedTarget: 'any',
      signal,
    }).catch(() => undefined);
    expect(options).toEqual([
      { mark: false, settle: 300, firstWithin: 4000, expectedTarget: 'any', signal },
      { mark: false, settle: 300, firstWithin: 4000, expectedTarget: 'any', signal },
    ]);
  });

  it('stops at the first step whose text matches until, and includes it', async () => {
    const { deps, calls } = fake([said('Email'), said('Sign', 'in button'), said('Help')]);
    const steps = await walkKeys(deps, 'Tab', { max: 3, until: /Sign in/ });
    expect(steps.map((s) => s.text)).toEqual(['Email', 'Sign in button']);
    expect(calls.filter((c) => c.startsWith('press'))).toHaveLength(2);
  });

  it('returns after one press when until matches it, also on the last allowed press', async () => {
    expect(
      await walkKeys(fake([said('Sign in')]).deps, 'Tab', { max: 1, until: 'Sign' }),
    ).toHaveLength(1);
    expect(
      await walkKeys(fake([said('a'), said('Sign in')]).deps, 'Tab', { max: 2, until: 'Sign' }),
    ).toHaveLength(2);
  });

  it('ends at whole words, case ignored', async () => {
    const { deps } = fake([said('Signing'), said('sign  IN button'), said('Help')]);
    const steps = await walkKeys(deps, 'Tab', { max: 3, until: { words: 'Sign in' } });
    expect(steps.map((s) => s.text)).toEqual(['Signing', 'sign  IN button']);
  });

  it('ends by the rules of say: case and extra whitespace ignored', async () => {
    const { deps } = fake([said('Email'), said('SIGN', ' in  button'), said('Help')]);
    const steps = await walkKeys(deps, 'Tab', { max: 3, until: /sign in/ });
    expect(steps.map((s) => s.text)).toEqual(['Email', 'SIGN  in  button']);
  });

  it('presses at most 20 times with until and no max', async () => {
    const presses = Array.from({ length: 25 }, (_, i) => said(`item ${i + 1}`));
    const { deps, calls } = fake(presses);
    const error = await walkError(walkKeys(deps, 'ArrowDown', { until: 'Sign in' }));
    expect(calls.filter((c) => c.startsWith('press'))).toHaveLength(20);
    expect(error).toMatchObject({ failure: 'end-not-reached', press: 20 });
    expect(error.steps).toHaveLength(20);
    expect(error.message).toMatch(
      /^Walk with ArrowDown did not reach "Sign in" within 20 presses\./,
    );
  });

  it('keeps a max given with until', async () => {
    const { deps, calls } = fake([said('a'), said('b'), said('Sign in')]);
    const error = await walkError(walkKeys(deps, 'Tab', { until: 'Sign in', max: 2 }));
    expect(calls.filter((c) => c.startsWith('press'))).toHaveLength(2);
    expect(error.message).toMatch(/within 2 presses\./);
  });

  it('returns max steps without until', async () => {
    expect(await walkKeys(fake([said('a')]).deps, 'Tab', { max: 1 })).toHaveLength(1);
  });

  it('fails when max presses pass without until', async () => {
    const error = await walkError(
      walkKeys(fake([said('a'), said('b')]).deps, 'Tab', { max: 2, until: 'Sign in' }),
    );
    expect(error.failure).toBe('end-not-reached');
    expect(error.steps.map((s) => s.text)).toEqual(['a', 'b']);
    expect(error.message).toMatch(/^Walk with Tab did not reach "Sign in" within 2 presses\./);
  });

  it('ends at a press that says nothing, with the steps before and the focus after it', async () => {
    const { deps, calls } = fake([said('Email'), said()], [textbox('Email'), textbox('Phone')]);
    const error = await walkError(walkKeys(deps, 'Tab', { max: 5 }));
    expect(calls).toEqual(['press Tab', 'focus', 'press Tab', 'focus']);
    expect(error).toMatchObject({ failure: 'silent', press: 2, focused: textbox('Phone') });
    expect(error.steps.map((s) => s.text)).toEqual(['Email']);
  });

  it('counts a press whose text is empty as silent', async () => {
    const error = await walkError(walkKeys(fake([said('')]).deps, 'Tab', { max: 2 }));
    expect(error.failure).toBe('silent');
    expect(error.entries.map((e) => e.text)).toEqual(['']);
  });

  it('wraps speech that does not pause, with its entries and the steps before', async () => {
    const timeout = new SpeechTimeoutError('Speech did not pause', [entry('Loading')], {
      truncated: true,
      startSeq: 4,
    });
    const { deps, calls } = fake([said('Email'), timeout], [undefined, textbox('Search')]);
    const error = await walkError(walkKeys(deps, 'Tab', { max: 5 }));
    expect(calls).toEqual(['press Tab', 'focus', 'press Tab', 'focus']);
    expect(error).toMatchObject({ failure: 'timeout', press: 2, focused: textbox('Search') });
    expect(error.cause).toBe(timeout);
    expect(error.entries).toBe(timeout.entries);
    expect(error.steps.map((s) => s.text)).toEqual(['Email']);
  });

  it.each<[string, Press[]]>([
    ['silent', [{ ...said(), truncated: true }]],
    ['end-not-reached', [{ ...said('a'), truncated: true }, said('b')]],
    ['timeout', [new SpeechTimeoutError('Speech did not pause', [], { truncated: true })]],
  ])('names missing speech once: %s', async (failure, presses) => {
    const error = await walkError(
      walkKeys(fake(presses).deps, 'Tab', { until: 'Save', max: presses.length }),
    );
    expect(error).toMatchObject({ failure, truncated: true });
    expect(error.reason.split(TRUNCATED_HINT)).toHaveLength(2);
  });

  it('wraps a press that fails otherwise, without reading the focus', async () => {
    const wrongWindow = new BridgeHttpError(409, 'WRONG_WINDOW', 'Another window is in front');
    const { deps, calls } = fake([said('Email'), wrongWindow]);
    const error = await walkError(walkKeys(deps, 'Tab', { max: 5 }));
    expect(calls).toEqual(['press Tab', 'focus', 'press Tab']);
    expect(error).toMatchObject({ failure: 'failed', press: 2 });
    expect(error.cause).toBe(wrongWindow);
    expect(error.reason).toMatch(/: Another window is in front \(HTTP 409, WRONG_WINDOW\)$/);
  });

  it('rejects with the reason of an aborted signal, unwrapped', async () => {
    const controller = new AbortController();
    const reason = new Error('test ended');
    const deps: WalkDeps = {
      recordKeys: () => {
        if (controller.signal.aborted) return Promise.reject(reason);
        controller.abort(reason);
        return Promise.resolve(said('Email'));
      },
      readFocused: () => Promise.resolve(undefined),
    };
    await expect(walkKeys(deps, 'Tab', { max: 3, signal: controller.signal })).rejects.toBe(reason);
  });

  it('checks max and until before any press', async () => {
    for (const options of [{ max: 0 }, { max: 1.5 }, { max: 2, until: '' }]) {
      const { deps, calls } = fake([said('a')]);
      await expect(walkKeys(deps, 'Tab', options)).rejects.toThrow(
        options.max === 2 ? TypeError : RangeError,
      );
      expect(calls).toEqual([]);
    }
  });
});

describe('walkTo', () => {
  it('returns the press that said until, with every press of the walk', async () => {
    const { deps } = fake(
      [said('Email'), said('Sign in button'), said('Help')],
      [textbox('Email'), { role: 'button', name: 'Sign in' }],
    );
    const reached = await walkTo(deps, 'Tab', { words: 'sign in' });
    expect(reached).toMatchObject({
      text: 'Sign in button',
      focused: { role: 'button', name: 'Sign in' },
    });
    expect(reached.steps.map((s) => s.text)).toEqual(['Email', 'Sign in button']);
    expect(reached.steps.at(-1)).toMatchObject({ text: reached.text });
  });

  it('passes its options on, with max', async () => {
    const { deps, options } = fake([said('a'), said('b')]);
    const error = await walkError(walkTo(deps, 'd', 'x', { max: 2, settle: 300 }));
    expect(error).toMatchObject({ failure: 'end-not-reached', press: 2 });
    expect(options).toEqual([{ settle: 300 }, { settle: 300 }]);
  });

  it('fails like walkKeys', async () => {
    const { deps } = fake([said('Email'), said()]);
    const error = await walkError(walkTo(deps, 'Tab', 'Sign in'));
    expect(error).toMatchObject({ failure: 'silent', press: 2 });
    expect(error.message).toMatch(/^Walk with Tab stopped at press 2 of at most 20: /);
  });
});

describe('the walk hooks', () => {
  it('run each press through aroundPress, in order, and give it the press', async () => {
    const { deps, calls } = fake([said('Email'), said('Password')]);
    const around: string[] = [];
    const steps = await service(deps).walkKeys(
      'Tab',
      { max: 2 },
      {
        readFocused: () => deps.readFocused(),
        aroundPress: async (keys, press) => {
          around.push(`before ${keys}`);
          const recording = await press();
          around.push(`after ${recording.text}`);
          return recording;
        },
      },
    );
    expect(around).toEqual(['before Tab', 'after Email', 'before Tab', 'after Password']);
    expect(calls).toEqual(['press Tab', 'focus', 'press Tab', 'focus']);
    expect(steps.map((s) => s.text)).toEqual(['Email', 'Password']);
  });

  it('read no focus without readFocused, and press directly without aroundPress', async () => {
    const { deps, calls } = fake([said('Email')]);
    const [step] = await service(deps).walkKeys('Tab', { max: 1 });
    expect(calls).toEqual(['press Tab']);
    expect(step).not.toHaveProperty('focused');
  });
});

describe('sayAtFocus', () => {
  const setup = (presses: Press[]) => {
    const { calls, deps } = fake(presses);
    const clock = new FakeClock();
    const walks = new KeyWalkService({
      input: { recordKeys: (keys, o = {}) => deps.recordKeys(String(keys), o) },
      clock,
    });
    return { calls, clock, walks };
  };

  it('asks until one answer says every pattern, pausing between asks', async () => {
    const answer = said('Menu', 'button');
    const { calls, clock, walks } = setup([said(), said('Menu item'), answer]);

    await expect(walks.sayAtFocus('Insert+Tab', ['menu', /BUTTON/i])).resolves.toBe(answer);

    expect(calls).toEqual(['press Insert+Tab', 'press Insert+Tab', 'press Insert+Tab']);
    expect(clock.sleeps).toEqual([500, 500]);
  });

  it('asks once and pauses not at all where the first answer says it', async () => {
    const { calls, clock, walks } = setup([said('Save, button')]);

    await walks.sayAtFocus('Insert+Tab', 'save');

    expect(calls).toHaveLength(1);
    expect(clock.sleeps).toEqual([]);
  });

  it('gives up after `tries` asks, listing what each said', async () => {
    const unpaused = new SpeechTimeoutError('Speech did not pause', [entry('still loading')], {
      truncated: false,
      startSeq: 0,
    });
    const { clock, walks } = setup([unpaused, said()]);

    const error = await walks
      .sayAtFocus('Insert+Tab', 'Save', { tries: 2, pause: 100 })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(SayAtFocusError);
    expect((error as SayAtFocusError).message).toBe(
      'The focus did not say "Save" in 2 asks with Insert+Tab.\n' +
        'Said:\n  1 "still loading" (did not pause)\n  2 (no speech)',
    );
    expect((error as SayAtFocusError).cause).toBe(unpaused);
    expect(clock.sleeps).toEqual([100]);
  });

  it('rejects at once with any other failure of a press', async () => {
    const failure = new Error('bridge gone');
    const { calls, walks } = setup([failure]);

    await expect(walks.sayAtFocus('Insert+Tab', 'Save')).rejects.toBe(failure);
    expect(calls).toHaveLength(1);
  });

  it.each([
    [[], {}, TypeError],
    ['', {}, TypeError],
    ['Save', { tries: 0 }, RangeError],
    ['Save', { pause: -1 }, RangeError],
  ])('checks %j with %j before the first press', async (say, options, type) => {
    const { calls, walks } = setup([]);

    await expect(walks.sayAtFocus('Insert+Tab', say, options)).rejects.toThrow(type);
    expect(calls).toEqual([]);
  });
});
