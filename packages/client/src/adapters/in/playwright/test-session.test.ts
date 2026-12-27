import { httpError } from '../../out/http/http-error.js';
import { describe, expect, it, vi } from 'vitest';
import { FakeBridgeApi, FakeClock, ManualClock } from '../../../../test/fakes.js';
import { SpeechCaptureService } from '../../../application/services/speech-capture-service.js';
import {
  TEARDOWN_BUDGET_MS,
  TestSessionService,
} from '../../../application/services/test-session-service.js';
import type { CallOptions } from '../../../domain/call-options.js';
import {
  BridgeUnreachableError,
  TRUNCATED_HINT,
  SpeechTimeoutError,
  KeyWalkError,
} from '../../../domain/errors.js';
import { SpeechCursor } from '../../../domain/speech-cursor.js';
import { failureLabel, sessionName, withTestSession, type TestInfoLike } from './test-session.js';

function setup(status = 'passed', markFailures = true) {
  const api = new FakeBridgeApi();
  const speech = new SpeechCaptureService({
    api,
    clock: new FakeClock(),
    cursor: new SpeechCursor(),
    warn: () => undefined,
  });
  const attachments: string[] = [];
  const testInfo: TestInfoLike = {
    titlePath: ['a.spec.ts', 'works'],
    status,
    expectedStatus: 'passed',
    annotations: [],
    errors: status === 'passed' ? [] : [{ message: 'Error: the assertion' }],
    attach: (_name, { body }) => {
      attachments.push(body);
      return Promise.resolve();
    },
  };
  const messages: string[] = [];
  const warn = (message: string) => void messages.push(message);
  const warnings = () => messages;
  const clock = new ManualClock();
  const sessions = new TestSessionService({ speech, clock, warn });
  /** Runs one test through the fixture's session handling. */
  const run = (use: () => void | Promise<void> = () => api.speak('Submit, button')) =>
    withTestSession(sessions, testInfo, { run: 'r', attach: 'always', markFailures }, async () => {
      await use();
    });
  const current = async () => (await api.listSessions()).currentId;
  return { api, clock, testInfo, attachments, warnings, run, current };
}

describe('sessionName', () => {
  it('joins the title path and cuts it to the limit of a session name', () => {
    expect(sessionName(['', 'a.spec.ts', 'works'])).toBe('a.spec.ts › works');
    const long = sessionName(['a.spec.ts', 'x'.repeat(2000)]);
    expect(long).toHaveLength(1000);
    expect(long.endsWith('x…')).toBe(true);
    expect(sessionName([`${'x'.repeat(998)}😀${'x'.repeat(10)}`])).toBe(`${'x'.repeat(998)}…`);
  });
});

describe('failureLabel', () => {
  const label = (status: string, ...messages: (string | undefined)[]) =>
    failureLabel({ status, errors: messages.map((message) => ({ message })) });

  it('names the outcome and gives the first error, without colours and blank lines', () => {
    expect(
      label('failed', '\u001b[2mexpect(\u001b[22mlocator\n\n  Expected: x\r\n', 'second error'),
    ).toBe('Test failed: expect(locator\n  Expected: x');
    expect(label('timedOut', '\n  Test timeout of 30000ms exceeded.')).toBe(
      'Test timed out: Test timeout of 30000ms exceeded.',
    );
    expect(label('interrupted', undefined, 'Error: stopped')).toBe(
      'Test interrupted: Error: stopped',
    );
    expect(label('passed')).toBe('Test passed, but was expected to fail');
    expect(label('failed', '   ')).toBe('Test failed');
  });

  it('leaves out the lists of steps and of what was said', () => {
    expect(label('failed', 'Error: not focused\nExpected: focused\n\nCall log:\n  - waiting')).toBe(
      'Test failed: Error: not focused\nExpected: focused',
    );
    expect(
      label('failed', 'SpeechTimeoutError: no match. Speech seen (2):\n  #1 one\n  #2 two'),
    ).toBe('Test failed: SpeechTimeoutError: no match.');
    expect(
      label('failed', 'Error: toSay: missing\nExpected: /x/\nSaid after pressed Tab:\n  #1 one'),
    ).toBe('Test failed: Error: toSay: missing\nExpected: /x/');
    expect(label('failed', 'Error: toSay: missing\nSaid in 2 steps:\n  1 press Tab')).toBe(
      'Test failed: Error: toSay: missing',
    );
  });

  it("leaves out the speech a real SpeechTimeoutError's message lists", () => {
    const seen = new SpeechTimeoutError('no match', [
      {
        seq: 1,
        kind: 'speech',
        text: 'one',
        receivedAt: '2026-11-12T09:00:00.000Z',
        source: 'tcp',
        voice: null,
        connectionId: 1,
        sessionId: null,
        level: 'info',
      },
    ]);
    expect(seen.message).toContain('one');
    expect(label('failed', `SpeechTimeoutError: ${seen.message}`)).toBe(
      'Test failed: SpeechTimeoutError: no match.',
    );
  });

  it('leaves out the steps a real KeyWalkError lists', () => {
    const walk = new KeyWalkError({
      failure: 'failed',
      key: 'Tab',
      max: 3,
      steps: [{ text: 'Name, edit', entries: [], utterances: [], truncated: false, startSeq: 0 }],
      cause: new Error('gone'),
    });
    expect(walk.message).toContain('Name, edit');
    expect(label('failed', `KeyWalkError: ${walk.message}`)).toBe(
      `Test failed: KeyWalkError: ${walk.reason}.`,
    );
  });

  it('adds the second error to a test timeout that says nothing else', () => {
    const timeout = 'Test timeout of 30000ms exceeded.';
    expect(label('timedOut', timeout, 'Error: click\nCall log:\n  - waiting')).toBe(
      `Test timed out: ${timeout}\nError: click`,
    );
    expect(label('failed', 'Error: one', 'Error: two')).toBe('Test failed: Error: one');
  });

  it('fits the marker limit', () => {
    const text = label('failed', 'x'.repeat(2000));
    expect(text).toHaveLength(1000);
    expect(text.endsWith('x…')).toBe(true);
  });
});

describe('withTestSession and failures', () => {
  const fail = () => {
    throw new Error('the assertion');
  };

  it('marks a failed test in its session before it reads the transcript and ends it', async () => {
    const { api, attachments, run } = setup('failed');
    await expect(run(fail)).rejects.toThrow('the assertion');
    expect(attachments).toEqual(['[error marker] Test failed: Error: the assertion\n(no speech)']);
    expect(api.calls).toContain('mark Test failed: Error: the assertion level=error');
    const calls = api.calls.filter((call) => /^(mark|end|list)/.test(call));
    expect(calls.findIndex((call) => call.startsWith('mark'))).toBeLessThan(
      calls.findIndex((call) => call.startsWith('end')),
    );
  });

  it('warns when the bridge refuses the error marker', async () => {
    const { api, warnings, run } = setup('failed');
    const mark = vi
      .spyOn(api, 'mark')
      .mockRejectedValue(
        httpError(400, 'INVALID_REQUEST', 'Unknown field', { details: { field: 'level' } }),
      );
    await expect(run(fail)).rejects.toThrow('the assertion');
    // Once, with the level: no second, plain marker.
    expect(mark).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'error', expect.anything());
    expect(warnings()).toEqual([expect.stringContaining('could not mark the failure')]);
  });

  it('marks nothing for a passed test, or when turned off', async () => {
    for (const [status, markFailures] of [
      ['passed', true],
      ['failed', false],
    ] as const) {
      const { api, run } = setup(status, markFailures);
      await run().catch(() => {});
      expect(api.calls.filter((call) => call.startsWith('mark'))).toEqual([]);
    }
  });

  it("does not mark another client's session", async () => {
    const { api, run, current } = setup('failed');
    api.clientName = 'worker';
    await run(async () => {
      api.clientName = 'agent';
      await api.startSession({ name: 'audit' });
    });
    expect(await current()).toBe(2);
    expect(api.calls.filter((call) => call.startsWith('mark'))).toEqual([]);
  });

  it('only warns when the marker cannot be added', async () => {
    const { api, attachments, warnings, run, current } = setup('failed');
    api.mark = () => Promise.reject(new BridgeUnreachableError('http://vm:5151'));
    await expect(run(fail)).rejects.toThrow('the assertion');
    expect(warnings()).toEqual([expect.stringContaining('could not mark the failure')]);
    expect(attachments).toEqual(['(no speech)']);
    expect(await current()).toBeNull();
  });
});

describe('withTestSession teardown', () => {
  it('attaches what is left of a transcript the buffer cut off, and ends the session', async () => {
    const { api, attachments, run, current } = setup();
    await run(() => {
      api.speak('one', 'two', 'three');
      api.dropOldest(1);
    });
    expect(attachments).toEqual([`[incomplete: ${TRUNCATED_HINT}]\ntwo\nthree`]);
    expect(await current()).toBeNull();
  });

  it('shows markers in the transcript, such as those of native input', async () => {
    const { api, attachments, run } = setup();
    await run(async () => {
      await api.pressKeys({ keys: 'Tab' });
      api.speak('Submit, button');
    });
    expect(attachments).toEqual(['[marker] keys: Tab\nSubmit, button']);
  });

  it('still says that nothing was spoken when there are only markers', async () => {
    const { api, attachments, run } = setup();
    await run(async () => {
      await api.pressKeys({ keys: 'Tab' });
    });
    expect(attachments).toEqual(['[marker] keys: Tab\n(no speech)']);
  });

  it.each([
    ['the bridge fails', httpError(500, 'INTERNAL', 'boom')],
    ['the bridge is unreachable', new BridgeUnreachableError('http://vm:5151')],
  ])('passes the test and ends the session when %s for the read', async (_name, error) => {
    const { api, attachments, warnings, run, current } = setup();
    await run(() => {
      api.listPage = () => Promise.reject(error);
    });
    expect(attachments).toEqual([`(speech transcript not available: ${error.message})`]);
    expect(warnings()).toEqual([expect.stringContaining('could not read the speech transcript')]);
    expect(await current()).toBeNull();
  });

  it('passes the test and attaches the transcript when the session cannot be ended', async () => {
    const { api, attachments, warnings, run } = setup();
    api.endSession = () => Promise.reject(new BridgeUnreachableError('http://vm:5151'));
    await run();
    expect(attachments).toEqual(['Submit, button']);
    expect(warnings()).toEqual([expect.stringContaining('could not end the speech session')]);
  });

  it('passes the test when the report refuses the attachment', async () => {
    const { testInfo, warnings, run, current } = setup();
    testInfo.attach = () => Promise.reject(new Error('disk full'));
    await run();
    expect(warnings()).toEqual([expect.stringContaining('disk full')]);
    expect(await current()).toBeNull();
  });

  it("keeps the test's own error when teardown fails too", async () => {
    const { api, run } = setup('failed');
    await expect(
      run(() => {
        api.listPage = () => Promise.reject(new BridgeUnreachableError('http://vm:5151'));
        api.endSession = () => Promise.reject(new Error('end failed'));
        throw new Error('the assertion');
      }),
    ).rejects.toThrow('the assertion');
  });

  /** Like a request to a frozen VM: only its signal ends it. */
  const hang = (call?: CallOptions) =>
    new Promise<never>((_resolve, reject) => {
      const giveUp = () => reject(call!.signal!.reason as Error);
      if (call?.signal?.aborted) giveUp();
      else call?.signal?.addEventListener('abort', giveUp, { once: true });
    });

  const NO_TRANSCRIPT =
    '(speech transcript not available: the bridge took longer than the 10 s for the cleanup)';
  const MARKED = '[error marker] Test failed: Error: the assertion\n(no speech)';

  // From the named call on, the bridge no longer answers.
  it.each([
    ['passed', 'sessions', 3, NO_TRANSCRIPT],
    ['failed', 'sessions', 4, NO_TRANSCRIPT],
    ['failed', 'mark', 3, NO_TRANSCRIPT],
    ['failed', 'read', 2, NO_TRANSCRIPT],
    ['failed', 'end', 1, MARKED],
  ])(
    'ends a %s test within one budget when the bridge stops answering at: %s',
    async (status, from, warned, attachment) => {
      const { api, clock, attachments, warnings, run } = setup(status);
      const steps = ['sessions', 'mark', 'read', 'end'];
      const hangs = (step: string) => steps.indexOf(step) >= steps.indexOf(from);
      let ended = false;
      const test = run(() => {
        if (hangs('sessions')) api.listSessions = hang;
        if (hangs('mark')) api.mark = (_label, _level, call) => hang(call);
        if (hangs('read')) {
          api.readSpeech = async function* (_query, call) {
            yield await hang(call);
          };
        }
        if (hangs('end')) api.endSession = (_session, call) => hang(call);
      }).then(() => (ended = true));
      await clock.advance(TEARDOWN_BUDGET_MS - 1);
      expect(ended).toBe(false);
      await clock.advance(1);
      await test;
      expect(attachments).toEqual([attachment]);
      expect(warnings()).toHaveLength(warned);
    },
  );

  it('leaves no timer behind', async () => {
    const { clock, run } = setup();
    await run();
    expect(clock.pending).toBe(0);
  });

  it('still fails a test whose session cannot be started', async () => {
    const { api, run } = setup();
    api.failures = [new BridgeUnreachableError('http://vm:5151')];
    await expect(run()).rejects.toThrow(BridgeUnreachableError);
  });
});

describe('withTestSession and session ownership', () => {
  const lost = (testInfo: TestInfoLike) =>
    testInfo.annotations.filter(({ type }) => type === 'speech-session-lost');

  it('says nothing about a test that kept its session', async () => {
    const { testInfo, warnings, run } = setup();
    await run();
    expect(testInfo.annotations).toEqual([]);
    expect(warnings()).toEqual([]);
  });

  it("marks a test whose start replaced another client's session", async () => {
    const { api, testInfo, warnings, run } = setup();
    api.clientName = 'agent';
    await api.startSession({ name: 'audit' });
    api.clientName = 'worker';
    await run();
    expect(testInfo.annotations).toEqual([
      {
        type: 'speech-session-replaced',
        description: expect.stringContaining('session 1 "audit" of agent') as string,
      },
    ]);
    expect(warnings()).toHaveLength(1);
  });

  it("never ends another client's session", async () => {
    const { api, testInfo, attachments, run, current } = setup();
    api.clientName = 'worker';
    await run(async () => {
      api.speak('mine');
      api.clientName = 'agent';
      await api.startSession({ name: 'audit' });
      api.speak('theirs');
    });
    expect(await current()).toBe(2);
    expect(attachments).toEqual(['mine']);
    expect(lost(testInfo)).toEqual([
      {
        type: 'speech-session-lost',
        description: expect.stringContaining('session 2 "audit" of agent') as string,
      },
    ]);
  });

  it('marks a test whose session someone ended', async () => {
    const { api, testInfo, attachments, run } = setup();
    await run(async () => {
      api.speak('mine');
      await api.endSession();
      api.speak('after');
    });
    expect(attachments).toEqual(['mine']);
    expect(lost(testInfo)).toHaveLength(1);
  });

  it('ends a session the test started itself, without a report', async () => {
    const { api, testInfo, run, current } = setup();
    api.clientName = 'worker';
    await run(async () => {
      await api.startSession({ name: 'second half' });
    });
    expect(await current()).toBeNull();
    expect(testInfo.annotations).toEqual([]);
  });

  it.each([
    ['nothing was started since', false],
    ['another client started a session', true],
  ])('says that the bridge restarted when %s', async (_name, started) => {
    const { api, testInfo, attachments, run } = setup();
    await run(async () => {
      api.restart();
      if (started) {
        api.clientName = 'agent';
        await api.startSession({ name: 'after the restart' });
      }
    });
    expect(attachments).toEqual([
      '(speech transcript not available: the bridge restarted during the test)',
    ]);
    expect(lost(testInfo)).toHaveLength(1);
  });

  it('does not read or end the session that reuses its id on an older bridge', async () => {
    const { api, testInfo, attachments, run, current } = setup();
    api.reusesSessionIds = true;
    api.speak('before');
    await run(async () => {
      api.restart();
      api.clientName = 'agent';
      await api.startSession({ name: 'after the restart' });
      api.speak('theirs');
    });
    expect(await current()).toBe(1);
    expect(attachments).toEqual([
      '(speech transcript not available: the bridge restarted during the test)',
    ]);
    expect(lost(testInfo)).toHaveLength(1);
  });

  it('still tries to end its session when it cannot see whose is current', async () => {
    const { api, testInfo, warnings, run, current } = setup();
    const list = api.listSessions.bind(api);
    let calls = 0;
    api.listSessions = () =>
      calls++ === 0 ? Promise.reject(new BridgeUnreachableError('http://vm:5151')) : list();
    await run();
    expect(await current()).toBeNull();
    expect(lost(testInfo)).toEqual([]);
    expect(warnings()).toEqual([expect.stringContaining('whose session is current')]);
  });
});
