import {
  SpeechTimeoutError,
  type InputAvailability,
  type OutputFormat,
  type SpeechMatch,
  type SpeechWaits,
  type WordsPattern as WaitWords,
} from '@screenreader-speech-capture/client';
import {
  expect,
  KeyWalkError,
  ScreenReaderKeyError,
  test,
  type AttachMode,
  type ExpectWalkOptions,
  type FocusedElement,
  type KeyWalkFailure,
  type RecordDefaults,
  type Said,
  type SaidText,
  type SayOptions,
  type SayPattern,
  type ScreenReader,
  type ScreenReaderCommand,
  type ScreenReaderKeys,
  type ScreenReaderName,
  type SpeechRecorder,
  type TestSpeech,
  type WalkKeysOptions,
  type WalkStep,
  type WalkStop,
  type WalkToOptions,
  type WalkToStep,
  type WordsPattern,
} from '@screenreader-speech-capture/client/playwright';

// Types a project may want to name.
export const named: [
  InputAvailability?,
  OutputFormat?,
  AttachMode?,
  SpeechWaits?,
  WaitWords?,
  FocusedElement?,
  KeyWalkFailure?,
  WalkKeysOptions?,
  WalkStep?,
  WalkStop?,
  WalkToStep?,
  WalkToOptions?,
  SayPattern?,
  WordsPattern?,
  Said?,
  SaidText?,
  SayOptions?,
  ExpectWalkOptions?,
  RecordDefaults?,
  ScreenReaderKeys?,
  ScreenReaderName?,
  ScreenReaderCommand?,
  TestSpeech?,
] = [];

// What a helper takes: the whole `screenReader`, or some of its members.
export async function helper(screenReader: ScreenReader, speech: SpeechRecorder): Promise<void> {
  const { recordKeys, recordClick, pressKeys, click } = screenReader;
  const { walkKeys, walkTo, expectWalk, setFocus, sayAtFocus } = screenReader;
  await setFocus();
  await setFocus(undefined);
  await speech.record(() => click({ x: 1, y: 1 }));
  const save: SpeechMatch = { words: 'Save' };
  await screenReader.speech.waitForOutput(save);
  await pressKeys('h');
  await recordClick({ x: 1, y: 1 });
  const reached = await walkTo('Tab', 'Save');
  await walkKeys('Tab', { max: 1 });
  await expectWalk('Tab', [{ say: 'Save' }]);
  await sayAtFocus({ words: 'Save' }, { tries: 2, pause: 100 });
  expect(await recordKeys('h')).toSay(reached.text);
}

// Every fixture and option, so a type that a Playwright version lacks shows here.
test.use({
  speechCaptureFocus: false,
  speechCaptureSteps: true,
  speechCaptureRecordDefaults: { firstWithin: 5000, quietFor: 1500 },
  speechCaptureScreenReader: 'jaws',
});

test('uses the fixtures', async ({
  page,
  screenReader: { speech, setFocus, recordKeys, recordClick },
}) => {
  await setFocus();
  await page.goto('about:blank');
  await speech.waitForOutput('Submit');
  const keys = await recordKeys('h', { quietFor: 500 });
  const click = await recordClick({ x: 1, y: 1 });
  expect([...keys.entries, ...click.entries]).toBeDefined();
});

test('records page loads', async ({ page, screenReader }) => {
  const { gotoAndListen, recordNavigation, pressKeys } = screenReader;
  const opened = await gotoAndListen('/form', { page, timeout: 60_000 });
  expect(opened.result?.status()).toBe(200);
  await gotoAndListen();
  const reloaded = await recordNavigation(() => page.reload(), { quietFor: 4000 });
  expect(reloaded.result?.ok()).toBe(true);
  expect(await recordNavigation(() => pressKeys('Enter'))).toSay('Form');
});

test('uses the screen reader keys', async ({ screenReader: { keys, walkTo } }) => {
  await walkTo(keys.nextLandmark, /Status/, { max: 4 });
  await walkTo(keys.nextHeadingAt(2), /Sessions/);
  if (keys.supports('nextLink')) await walkTo(keys.nextLink, /Docs/);
  try {
    keys.elementsList;
  } catch (error) {
    expect(error instanceof ScreenReaderKeyError).toBe(true);
  }
});

test('uses the input fixtures', async ({ screenReader: { click, pressKeys } }) => {
  await click({ x: 1, y: 1 });
  await pressKeys(['h', 'h'], { delay: 10 });
});

test('walks with a key', async ({ screenReader: { walkKeys } }) => {
  try {
    const steps = await walkKeys('Tab', { max: 3, until: /Sign in/, settle: 100 });
    expect(steps.map((step) => [step.text, step.focused?.role])).toBeDefined();
  } catch (error) {
    // The root entry's error classes are the ones a walk's `cause` is an instance of.
    if (error instanceof KeyWalkError && error.cause instanceof SpeechTimeoutError) {
      expect(error.steps.length + error.cause.entries.length).toBeDefined();
    }
    throw error;
  }
});

test('asserts a walk', async ({ page, screenReader: { expectWalk } }) => {
  const steps = await expectWalk(
    'Tab',
    [
      { say: /Email/, check: () => expect(page.getByLabel('Email')).toBeFocused() },
      { say: ['Password', /protected/], label: 'Password', note: 'Masked field.' },
      { say: null },
      { sayNot: [/unavailable/, { words: 'Help' }] },
      { key: 'Shift+Tab', say: 'Password', sayNot: 'Email' },
    ],
    { quietFor: 500 },
  );
  expect(steps.map((step) => step.text)).toBeDefined();
  expect(await expectWalk('Tab', [])).toEqual([]);
  try {
    await expectWalk('Tab', [{ sayNot: 'Sign in' }]);
  } catch (error) {
    if (error instanceof KeyWalkError) expect(error.unwanted).toEqual(['Sign in']);
    throw error;
  }
});

test('asserts what was said', async ({ screenReader: { speech, recordKeys, walkKeys } }) => {
  const keys = await recordKeys('Tab');
  expect(keys).toSay({ words: 'Sign in' });
  expect(keys).not.toSay(['Help', /unavailable/]);
  expect(keys).toSay(/button/, { times: 1 });
  const steps = await walkKeys('Tab', { max: 3, until: { words: 'Sign in' } });
  expect(steps).toSayInOrder(['Email', { words: 'Sign in' }]);
  expect(steps.at(-1)!).toSay('Sign in');
  const recording = await speech.record(() => Promise.resolve());
  expect([recording, ...steps]).toSay('Email');
  // @ts-expect-error A string is no recording: assert on the recording itself.
  expect(keys.text).toSay('Sign in');
});

test('walks to a known end', async ({ screenReader: { recordKeys, walkKeys, walkTo } }) => {
  await recordKeys('Control+Home');
  const save = await walkTo('Tab', { words: 'Save' }, { settle: 100 });
  await walkTo('Tab', /cancel/, { max: 3 });
  expect(save).toSay(/unavailable/);
  expect(save.steps).toSayInOrder(['Email', 'Save']);
  expect(save.focused?.name).toBeDefined();
  const lines = await walkKeys('ArrowDown', { until: 'end' });
  expect(lines.length).toBeDefined();
  // @ts-expect-error Without until a walk needs max.
  await walkKeys('Tab', { settle: 100 });
});

test('passes another page to setFocus', async ({ context, screenReader: { setFocus } }) => {
  await setFocus(await context.newPage());
});

// What the fixtures are built from, and what would end or wipe the test's session, isn't typed.
// Never runs: only the type check reads it.
// A worker option can't be set inside a describe group, so this one is in a function never called.
export function setsAnInternal(): void {
  // @ts-expect-error internal
  test.use({ speechBridgeUrl: '' });
  // Members of screenReader, not fixtures of their own. Playwright checks parameter names when it
  // loads a file, also of skipped tests.
  // @ts-expect-error a member of screenReader
  test('speech', ({ speech }) => void speech);
  // @ts-expect-error a member of screenReader
  test('recordKeys', ({ recordKeys }) => void recordKeys);
}

test.describe.skip('internals', () => {
  // @ts-expect-error internal
  test('speechClient', ({ speechClient }) => void speechClient);
  // @ts-expect-error internal
  test('speechSessions', ({ speechSessions }) => void speechSessions);
  // @ts-expect-error internal
  test('speechSession', ({ speechSession }) => void speechSession);
  // @ts-expect-error internal
  test('speechPages', ({ speechPages }) => void speechPages);
  test('the session', async ({ screenReader: { speech } }) => {
    // @ts-expect-error the fixture's session
    await speech.startSession('mine');
    // @ts-expect-error the fixture's session
    await speech.endSession();
    // @ts-expect-error the fixture's session
    await speech.clear();
    // @ts-expect-error the fixture's session
    await speech.deleteSession(1);
  });
});
