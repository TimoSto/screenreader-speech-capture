// The fixture's per-test session handling against a real bridge (no browser needed).
import { describe, expect, it } from 'vitest';
import { RecordingInputInjector } from '../../bridge/test/fakes.js';
import { freePort, send, start } from '../../bridge/test/helpers.js';
import { FAKE_SERVICE } from '../../bridge/test/processes.js';
import { checkServerVersion } from '../src/adapters/in/playwright/check-version.js';
import {
  sessionName,
  withTestSession,
  type TestInfoLike,
} from '../src/adapters/in/playwright/test-session.js';
import { KeyWalkError, PlaywrightVersionError, TRUNCATED_HINT } from '../src/domain/errors.js';
import type { AttachMode } from '../src/application/ports/in/test-sessions.js';
import { createKeyWalks, createTestSessions, SpeechCaptureClient } from '../src/main.js';

const env = { SR_SPEECH_CLIENT_CONFIG: '/nonexistent/client.json' };

async function setup() {
  const b = await start();
  const say = (...lines: string[]) => send(b.tcpPort, lines.map((l) => `${l}\r\n`).join(''));
  const client = new SpeechCaptureClient({ baseUrl: `http://127.0.0.1:${b.httpPort}`, env });
  return { say, client };
}

const sessionsOf = (client: SpeechCaptureClient) => createTestSessions(client, () => {});

function testInfo(status: string, titlePath = ['a.spec.ts', 'suite', 'works']) {
  const attachments: { name: string; body: string }[] = [];
  const info: TestInfoLike = {
    titlePath,
    status,
    expectedStatus: 'passed',
    annotations: [],
    errors: status === 'passed' ? [] : [{ message: 'Error: boom\n\nCall log:\n  - waiting' }],
    attach: (name, o) => {
      attachments.push({ name, body: o.body });
      return Promise.resolve();
    },
  };
  return { info, attachments };
}

describe('sessionName', () => {
  it('joins the title path', () => {
    expect(sessionName(['a.spec.ts', 'suite', 'works'])).toBe('a.spec.ts › suite › works');
  });
});

describe('withTestSession', () => {
  async function run(attach: AttachMode, status: string) {
    const { say, client } = await setup();
    const { info, attachments } = testInfo(status);
    await say('before');
    await withTestSession(
      sessionsOf(client),
      info,
      { run: 'run 1', attach, markFailures: true },
      async () => {
        await say('Submit, button');
      },
    );
    return { client, attachments };
  }

  it('runs the test in its own session and keeps the buffer', async () => {
    const { client } = await run('off', 'passed');
    const { sessions, currentId } = await client.sessions();
    expect(currentId).toBeNull();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ name: 'a.spec.ts › suite › works', run: 'run 1' });
    const all = await client.getSpeech({ since: 0 });
    expect(all.map((e) => e.text)).toEqual(['before', 'Submit, button']);
  });

  it('attaches only the test session transcript', async () => {
    const { attachments } = await run('always', 'passed');
    expect(attachments).toEqual([{ name: 'speech-transcript', body: 'Submit, button' }]);
  });

  it('attaches on failure only when asked to', async () => {
    expect((await run('on-failure', 'passed')).attachments).toEqual([]);
    expect((await run('on-failure', 'failed')).attachments).toHaveLength(1);
  });

  it('passes a test that said more than the buffer holds, and says so', async () => {
    const b = await start({ buffer: { maxEntries: 5 } });
    const client = new SpeechCaptureClient({ baseUrl: `http://127.0.0.1:${b.httpPort}`, env });
    const { info, attachments } = testInfo('passed');
    const lines = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`);
    await withTestSession(
      sessionsOf(client),
      info,
      { run: 'r', attach: 'always', markFailures: true },
      async () => {
        await send(b.tcpPort, lines.map((line) => `${line}\r\n`).join(''));
        await client.waitForOutput('line 12');
      },
    );
    expect((await client.sessions()).currentId).toBeNull();
    expect(attachments[0]?.body).toBe(
      `[incomplete: ${TRUNCATED_HINT}]\n${lines.slice(-5).join('\n')}`,
    );
  });

  it("leaves another client's session running, and says that its own was replaced", async () => {
    const b = await start();
    const url = `http://127.0.0.1:${b.httpPort}`;
    const [mine, other] = ['worker', 'agent'].map(
      (clientName) => new SpeechCaptureClient({ baseUrl: url, env, clientName }),
    );
    const { info, attachments } = testInfo('passed');
    await withTestSession(
      sessionsOf(mine!),
      info,
      { run: 'r', attach: 'always', markFailures: true },
      async () => {
        await send(b.tcpPort, 'mine\r\n');
        await mine!.waitForOutput('mine');
        await other!.startSession('audit');
      },
    );
    expect((await mine!.sessions()).currentId).toBe(2);
    expect(attachments[0]?.body).toBe('mine');
    expect(info.annotations).toEqual([
      {
        type: 'speech-session-lost',
        description: expect.stringContaining('"audit" of agent') as string,
      },
    ]);
  });

  it('ends the session and attaches, with the failure marked, when the test body throws', async () => {
    const { say, client } = await setup();
    const { info, attachments } = testInfo('failed');
    await expect(
      withTestSession(
        sessionsOf(client),
        info,
        { run: 'r', attach: 'on-failure', markFailures: true },
        async () => {
          await say('oops');
          throw new Error('boom');
        },
      ),
    ).rejects.toThrow('boom');
    expect((await client.sessions()).currentId).toBeNull();
    expect(attachments[0]?.body).toBe('oops\n[error marker] Test failed: Error: boom');
  });
});

describe('checkServerVersion', () => {
  it("reports another version than the bridge's Playwright server runs", async () => {
    const port = await freePort();
    const b = await start(
      { playwright: { enabled: true, port, version: '1.62.0' } },
      {
        playwrightLaunch: () =>
          Promise.resolve({
            command: process.execPath,
            args: [FAKE_SERVICE, '--port', String(port)],
          }),
      },
    );
    const client = new SpeechCaptureClient({ baseUrl: `http://127.0.0.1:${b.httpPort}`, env });
    await expect(checkServerVersion(client, '1.65.1')).rejects.toThrow(PlaywrightVersionError);
    await expect(checkServerVersion(client, '1.62.5')).resolves.toBeUndefined();
  });

  it('says nothing about a bridge without a Playwright server', async () => {
    const { client } = await setup();
    await expect(checkServerVersion(client, '1.0.0')).resolves.toBeUndefined();
  });
});

describe('the setFocus fixture (setFocus with reload)', () => {
  it('sends a native click at the content corner to the bridge, then reloads', async () => {
    const inputInjector = new RecordingInputInjector();
    const b = await start({}, { inputInjector });
    const client = new SpeechCaptureClient({ baseUrl: `http://127.0.0.1:${b.httpPort}`, env });
    const page = {
      evaluate: () =>
        Promise.resolve({
          screenX: 100,
          screenY: 50,
          outerWidth: 1000,
          outerHeight: 800,
          innerWidth: 984,
          innerHeight: 700,
          devicePixelRatio: 1,
        }),
      reload: () => {
        inputInjector.calls.push('reload');
        return Promise.resolve();
      },
      bringToFront: () => {
        inputInjector.calls.push('page.bringToFront');
        return Promise.resolve();
      },
    };
    await client.setFocus(page, { reload: true });
    expect(inputInjector.calls).toEqual(['page.bringToFront', 'click left 109,143', 'reload']);
  });
});

describe('walkKeys against a real bridge', () => {
  /** A bridge whose screen reader says the next of `stops` for each Tab; `''`: nothing. */
  async function walkOn(stops: string[]) {
    const inputInjector = new RecordingInputInjector();
    const b = await start({}, { inputInjector });
    const tap = inputInjector.keyTap.bind(inputInjector);
    inputInjector.keyTap = async (key) => {
      await tap(key);
      const stop = stops.shift();
      if (stop !== undefined && stop !== '') await send(b.tcpPort, `${stop}\r\n`);
    };
    const client = new SpeechCaptureClient({ baseUrl: `http://127.0.0.1:${b.httpPort}`, env });
    let reads = 0;
    const hooks = {
      readFocused: () => Promise.resolve({ role: 'textbox', name: `field ${++reads}` }),
    };
    return { walks: createKeyWalks(client), hooks, client, inputInjector };
  }
  const timing = { quietFor: 100, firstWithin: 300 };

  it('records each press after its own marker, up to until', async () => {
    const { walks, hooks, client, inputInjector } = await walkOn([
      'Email',
      'Password',
      'Sign in',
      'Help',
    ]);
    const steps = await walks.walkKeys('Tab', { max: 5, until: /Sign in/, ...timing }, hooks);
    expect(steps.map((s) => s.text)).toEqual(['Email', 'Password', 'Sign in']);
    expect(steps.map((s) => s.focused?.name)).toEqual(['field 1', 'field 2', 'field 3']);
    expect(inputInjector.calls).toEqual(['tap tab', 'tap tab', 'tap tab']);
    // Each press starts after its own marker, past the speech of the one before.
    const starts = steps.map((s) => s.startSeq);
    expect(starts[1]).toBeGreaterThan(steps[0]!.entries[0]!.seq);
    expect(starts[2]).toBeGreaterThan(steps[1]!.entries[0]!.seq);
    const markers = (await client.getSpeech({ since: 0, includeMarkers: true })).filter(
      (e) => e.kind === 'marker',
    );
    expect(markers.map((m) => m.text)).toEqual(['keys: Tab', 'keys: Tab', 'keys: Tab']);
  });

  it('ends with KeyWalkError at a press that says nothing, holding the steps before', async () => {
    const { walks, hooks } = await walkOn(['Email', '']);
    const error = await walks
      .walkKeys('Tab', { max: 5, ...timing }, hooks)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KeyWalkError);
    expect(error).toMatchObject({ failure: 'silent', press: 2 });
    expect((error as KeyWalkError).message).toBe(
      [
        'Walk with Tab stopped at press 2 of at most 5: it said nothing.',
        'Steps (1):',
        '  1 "Email" (focus: textbox "field 1")',
        '  2 (no speech) (focus: textbox "field 2")',
      ].join('\n'),
    );
  });

  it('expectWalk checks each press against its stop and stops at the first one not met', async () => {
    const { walks, hooks, inputInjector } = await walkOn([
      'Email, edit',
      'Password',
      'Help',
      'Sign in',
    ]);
    const focusChecks: (string | undefined)[] = [];
    const error = await walks
      .expectWalk(
        'Tab',
        [
          { say: 'email', check: (step) => void focusChecks.push(step.focused?.name) },
          { say: [/password/] },
          { say: /Sign in/, label: 'Sign in button' },
          { say: /Sign in/ },
        ],
        timing,
        hooks,
      )
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KeyWalkError);
    expect(focusChecks).toEqual(['field 1']);
    expect(inputInjector.calls).toEqual(['tap tab', 'tap tab', 'tap tab']);
    expect((error as KeyWalkError).message).toBe(
      [
        'Walk with Tab stopped at press 3 of at most 4 ("Sign in button"): the speech did not match /Sign in/.',
        'Steps (2):',
        '  1 "Email, edit" (focus: textbox "field 1")',
        '  2 "Password" (focus: textbox "field 2")',
        '  3 "Help" (focus: textbox "field 3")',
      ].join('\n'),
    );
  });
});
