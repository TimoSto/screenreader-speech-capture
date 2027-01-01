# Limitations

What this project can't do, so you can decide early whether it fits your tests.

## What is captured

- **Text sent to speech, not what was heard.** The socket voice gets text when the screen reader
  asks for it to be spoken. Speech that was interrupted a moment later is still recorded, and there
  is no audio, no speech rate and no information on how long speaking took
  ([Wire format](speech-capture.md#wire-format)).
- **No timing from the screen reader.** `receivedAt` is when the bridge received the line, which is
  close to, but not exactly, when the screen reader decided to speak.
- **No braille.** Braille display output doesn't go through SAPI and is not captured.
- **No prosody or markup.** SSML and pitch changes are not forwarded.
- **No sounds.** Beeps and other sounds of the screen reader (for example NVDA's signal for switching
  between browse and focus mode) don't go through the voice, so they are not captured. They should
  still play on the machine's audio device, because the socket voice only replaces the speech.

## What can be lost or differ

The recording can miss speech or change it, mostly without any error. Keep this in mind above all
when a test asserts that something was **not** said. *(Inferred)* marks behaviour concluded from
the [engine's source](../implementation/text-to-socket-engine/quirks.md) or from how Windows and
TCP usually behave, not observed.

Speech can be missing:

- **The engine drops text silently.** If it can't send, it retries once and then gives up. The
  screen reader and the bridge learn nothing of it ([Wire format](speech-capture.md#wire-format)).
  So whatever is said while the bridge isn't running is lost.
- **The first phrase after a bridge restart can vanish**, because the engine may only notice on the
  next one that its old connection is gone *(inferred)*.
- **Some parts of a phrase are never sent.** The engine forwards only the text SAPI marks to be
  spoken normally. It skips text marked to be spelled out or to be pronounced from phonemes
  ([`Speak`](../implementation/text-to-socket-engine/speak-and-tcp.md#speak)). NVDA marks
  **single characters** that way, so they are lost when it spells a word, moves by character or
  echoes typed characters: spelling "Alpha pear" recorded only "space". Characters it says as words
  ("space", "dash") and its phonetic spelling ("Alfa", "Lima") arrive. JAWS's
  single characters all arrive.
- **A full buffer drops the oldest entries.** Reads say so with `truncated: true`
  ([Buffer](speech-capture.md#buffer)).

Text can differ from what the screen reader passed on:

- Characters outside the VM's ANSI code page arrive as `?`, and a wrong `tcp.encoding` garbles
  others ([Wire format](speech-capture.md#wire-format)).
- A phrase containing a line break becomes several entries.
- If the engine loses its connection in the middle of a phrase, only part of it may arrive
  *(inferred)*.
- The bridge doesn't record blank lines, takes a connection's first line for the voice header if it
  looks like `voice=<id>`, and cuts very long lines
  ([TCP capture](../implementation/tcp-capture.md#framing-and-decoding)).

**Asserting that something was not said:** a missing entry alone doesn't prove it. In the same step,
also assert something that *is* expected to be said, which shows that speech arrived at that time,
and [wait for silence](client-api.md#waiting-for-speech-that-comes-late) before you check. Even then
a single phrase or a part of one can be missing. Don't restart the bridge during a run; after a
[restart](operations.md#restarting-the-bridge), make the screen reader say something before the
steps that count.

## Screen readers and platforms

- **NVDA and JAWS on Windows only.** Both can use SAPI 5 voices, and capture was tested with both.
  Not every key was ([which ones were](../../packages/client/skills/references/screen-reader-keys.md)).
- **One test rarely passes with both.** They word their speech, move and wait differently, so plan
  expectations, and sometimes steps, for each
  ([why, and what to share](nvda-and-jaws.md#why-one-test-rarely-passes-with-both)).
- **Not Narrator.** Narrator doesn't use third-party SAPI 5 voices.
- **Not VoiceOver, TalkBack, Orca or mobile.** They don't use SAPI. A different capture would be a
  new driving adapter (see [Architecture](../implementation/architecture.md#bridge-hexagonal-ports--adapters)).
- **Wording is not portable.** The text depends on the screen reader, its version, the language and
  the verbosity settings. A test written against NVDA needs its own expectations for JAWS, and may
  need updating after a screen reader update.
- **Names come from the page, roles and messages from the screen reader.** The accessible name and
  the content are read in the language of the app or page, while the role, the state and the screen
  reader's own messages are spoken in the language the screen reader itself runs in: a German JAWS on
  an English button speaks the name `Submit` and the German role word `Schaltfläche` in one breath, and
  a German NVDA says `Eingabefeld` where these docs show `edit`. This is what that user hears, so it
  is what the capture holds. The voice and its language decide **who speaks**, never these words
  ([JAWS language detection](vm-setup.md#jaws-language-detection)); they change with the screen
  reader's language and with nothing the bridge, the socket voice or the registry sets. So assert on
  the names the page sets and check a role by its navigation key
  ([Writing tests](writing-tests.md#assert-on-what-the-page-controls)).

## Browsers

- **Chrome, Edge and Playwright's Chromium** are the target.
- **A browser that translated the page changes the speech.** Chrome and Edge offer to translate, and
  once they have, the page's text really is translated, so the screen reader reads that and the
  capture shows another language than the app serves. Refuse the offer, or
  [turn it off](vm-setup.md#chromes-offer-to-translate),
  before reading a German text on an English page as a localization bug.
- **Chrome's offer to translate is read out too**, and can replace the page's title in the speech of a
  load. It comes when the page's language isn't the browser's, such as an English page in a German
  Chrome, and Playwright turns it off only up to 1.64. In a page of your own, put
  `<meta name="google" content="notranslate">` in the `<head>`; `translate="no"` on `<html>` didn't
  stop it. Playwright's `launchOptions.args` don't help: its server ignores them.
- **Firefox** may work but is not verified.
- **WebKit** is not supported: Playwright's WebKit build on Windows doesn't expose an accessibility
  tree that screen readers can use.

## Scale and parallelism

- **One screen reader, one foreground window per VM.** Tests that use the screen reader run
  serially (`workers: 1`). To run in parallel, use several VMs, each with its own bridge.
- **An agent's browser and test browsers share the screen.** Use only one at a time.
- **Memory only.** Speech is kept in memory and lost on restart. If you need a record, save it
  before that: read it with [`GET /speech`](http-api.md#endpoints) or the CLI's
  [`speech --json`](client-cli.md), or use the
  [transcript of the Playwright fixture](client.md#sessions-and-the-transcript). Export from the web
  UI is *(planned, [Later](../ROADMAP.md#later))*.

## Environment

- Needs an **interactive, unlocked desktop session**. No Windows service, no locked screen, no
  disconnected RDP session ([Running on the VM](vm-setup.md#running-on-the-vm)).
- Native clicks assume **100 % display scaling** and one monitor ([Native input](native-input.md)).
- **No authentication.** Only use it on isolated test networks ([Security](security.md)).
