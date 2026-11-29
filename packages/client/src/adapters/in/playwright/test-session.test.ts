import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { FakeBridgeApi, FakeClock } from '../../../../test/fakes.js';
import { SpeechCaptureService } from '../../../application/services/speech-capture-service.js';
import { BridgeHttpError, BridgeUnreachableError, TRUNCATED_HINT } from '../../../domain/errors.js';
import { withTestSession, type TestInfoLike } from './test-session.js';

function setup(status = 'passed') {
  const api = new FakeBridgeApi();
  const speech = new SpeechCaptureService({ api, clock: new FakeClock() });
  const attachments: string[] = [];
  const testInfo: TestInfoLike = {
    titlePath: ['a.spec.ts', 'works'],
    status,
    expectedStatus: 'passed',
    attach: (_name, { body }) => {
      attachments.push(body);
      return Promise.resolve();
    },
  };
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  const warnings = () => warn.mock.calls.map((call) => call.join(' '));
  /** Runs one test through the fixture's session handling. */
  const run = (use: () => void | Promise<void> = () => api.speak('Submit, button')) =>
    withTestSession(speech, testInfo, { run: 'r', attach: 'always' }, async () => {
      await use();
    });
  const current = async () => (await api.listSessions()).currentId;
  return { api, testInfo, attachments, warnings, run, current };
}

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

  it.each([
    ['the session is gone', new BridgeHttpError(404, 'NOT_FOUND', 'Session 1 does not exist')],
    ['the bridge is unreachable', new BridgeUnreachableError('http://vm:5151')],
  ])('passes the test and ends the session when %s for the read', async (_name, error) => {
    const { api, attachments, warnings, run, current } = setup();
    await run(() => {
      api.failures = [error];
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
        api.failures = [new BridgeUnreachableError('http://vm:5151')];
        api.endSession = () => Promise.reject(new Error('end failed'));
        throw new Error('the assertion');
      }),
    ).rejects.toThrow('the assertion');
  });

  it('still fails a test whose session cannot be started', async () => {
    const { api, run } = setup();
    api.failures = [new BridgeUnreachableError('http://vm:5151')];
    await expect(run()).rejects.toThrow(BridgeUnreachableError);
  });
});
