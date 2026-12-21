import {
  SpeechTimeoutError,
  type InputAvailability,
  type OutputFormat,
  type SpeechWaits,
} from '@screenreader-speech-capture/client';
import {
  expect,
  KeyWalkError,
  ScreenReaderKeyError,
  test,
  type AttachMode,
  type Click,
  type ExpectWalk,
  type ExpectWalkOptions,
  type FocusedElement,
  type KeyWalkFailure,
  type PressKeys,
  type RecordClick,
  type RecordDefaults,
  type RecordKeys,
  type Said,
  type SaidText,
  type SayOptions,
  type SayPattern,
  type ScreenReaderCommand,
  type ScreenReaderKeys,
  type ScreenReaderName,
  type SayAtFocus,
  type SetFocus,
  type SpeechRecorder,
  type TestSpeech,
  type WalkKeys,
  type WalkKeysOptions,
  type WalkStep,
  type WalkStop,
  type WalkTo,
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

// The fixture types a helper takes.
export async function helper(
  recordKeys: RecordKeys,
  recordClick: RecordClick,
  pressKeys: PressKeys,
  click: Click,
  walkKeys: WalkKeys,
  walkTo: WalkTo,
  expectWalk: ExpectWalk,
  setFocus: SetFocus,
  sayAtFocus: SayAtFocus,
  speech: SpeechRecorder,
): Promise<void> {
  await setFocus();
  await setFocus(undefined);
  await speech.record(() => click({ x: 1, y: 1 }));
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

test('uses the fixtures', async ({ page, speech, setFocus, recordKeys, recordClick }) => {
  await setFocus();
  await page.goto('about:blank');
  await speech.waitForOutput('Submit');
  const keys = await recordKeys('h', { quietFor: 500 });
  const click = await recordClick({ x: 1, y: 1 });
  expect([...keys.entries, ...click.entries]).toBeDefined();
});

test('uses the screen reader keys', async ({ keys, walkTo }) => {
  await walkTo(keys.nextLandmark, /Status/, { max: 4 });
  await walkTo(keys.nextHeadingAt(2), /Sessions/);
  if (keys.supports('nextLink')) await walkTo(keys.nextLink, /Docs/);
  try {
    keys.elementsList;
  } catch (error) {
    expect(error instanceof ScreenReaderKeyError).toBe(true);
  }
});

test('uses the input fixtures', async ({ click, pressKeys }) => {
  await click({ x: 1, y: 1 });
  await pressKeys(['h', 'h'], { delay: 10 });
});

test('walks with a key', async ({ walkKeys }) => {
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

test('asserts a walk', async ({ page, expectWalk }) => {
  const steps = await expectWalk(
    'Tab',
    [
      { say: /Email/, check: () => expect(page.getByLabel('Email')).toBeFocused() },
      { say: ['Password', /protected/], label: 'Password', note: 'Masked field.' },
      { say: null },
    ],
    { quietFor: 500 },
  );
  expect(steps.map((step) => step.text)).toBeDefined();
});

test('asserts what was said', async ({ speech, recordKeys, walkKeys }) => {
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

test('walks to a known end', async ({ recordKeys, walkKeys, walkTo }) => {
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

test('passes another page to setFocus', async ({ context, setFocus }) => {
  await setFocus(await context.newPage());
});

// What the fixtures are built from, and what would end or wipe the test's session, isn't typed.
// Never runs: only the type check reads it.
// A worker option can't be set inside a describe group, so this one is in a function never called.
export function setsAnInternal(): void {
  // @ts-expect-error internal
  test.use({ speechBridgeUrl: '' });
}

test.describe.skip('internals', () => {
  // @ts-expect-error internal
  test('speechClient', ({ speechClient }) => void speechClient);
  // @ts-expect-error internal
  test('speechSessions', ({ speechSessions }) => void speechSessions);
  // @ts-expect-error internal
  test('speechKeyOptions', ({ speechKeyOptions }) => void speechKeyOptions);
  // @ts-expect-error internal
  test('speechRecordKeys', ({ speechRecordKeys }) => void speechRecordKeys);
  // @ts-expect-error internal
  test('speechWalks', ({ speechWalks }) => void speechWalks);
  // @ts-expect-error internal
  test('speechWalkOptions', ({ speechWalkOptions }) => void speechWalkOptions);
  test('speech', async ({ speech }) => {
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
