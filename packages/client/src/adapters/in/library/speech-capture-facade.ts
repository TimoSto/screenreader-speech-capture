// The library's driving adapter: the methods of `SpeechCaptureClient`, forwarded to the in-ports.
// Forwarding instead of extending a service keeps the services' internals out of the public type
// surface (docs/implementation/architecture.md#client-hexagonal). `main.ts` wires it.
import { playwrightEndpoint } from '../../../domain/playwright-endpoint.js';
import type { PlaywrightServer } from '../../../application/ports/in/playwright-server.js';
import type {
  ClearOptions,
  EndSessionOptions,
  FindMarkerOptions,
  MarkOptions,
  GetSpeechOptions,
  GetTextOptions,
  OnSpeechOptions,
  ReadyOptions,
  Recording,
  RecordOptions,
  SilenceOptions,
  SilenceResult,
  SpeechCapture,
  StartSessionOptions,
  WaitOptions,
} from '../../../application/ports/in/speech-capture.js';
import type {
  ClickOptions,
  FocusablePage,
  InputRecording,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
  SetFocusOptions,
  WindowFocusClick,
  WindowFocusRecording,
} from '../../../application/ports/in/native-input.js';
import type { CallOptions } from '../../../domain/call-options.js';
import type { BridgeStatus } from '../../../domain/bridge-status.js';
import type { SessionList, StartedSession } from '../../../domain/session.js';
import type {
  BrowserTarget,
  FocusedWindow,
  InputResult,
  ScreenPoint,
} from '../../../domain/native-input.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import type { SpeechMatch } from '../../../domain/text-match.js';

export interface SpeechCaptureFacadeDeps {
  speech: SpeechCapture;
  input: NativeInput;
  /** The bridge's URL, resolved on the first request. */
  bridgeUrl: () => Promise<string>;
}

export class SpeechCaptureFacade implements SpeechCapture, NativeInput, PlaywrightServer {
  readonly #service: SpeechCapture;
  readonly #input: NativeInput;
  readonly #bridgeUrl: () => Promise<string>;

  constructor({ speech, input, bridgeUrl }: SpeechCaptureFacadeDeps) {
    this.#service = speech;
    this.#input = input;
    this.#bridgeUrl = bridgeUrl;
  }

  click(point: ScreenPoint, options?: ClickOptions): Promise<InputResult> {
    return this.#input.click(point, options);
  }

  pressKeys(keys: string | readonly string[], options?: PressKeysOptions): Promise<InputResult> {
    return this.#input.pressKeys(keys, options);
  }

  recordClick(
    point: ScreenPoint,
    options?: ClickOptions & InputRecordOptions,
  ): Promise<InputRecording> {
    return this.#input.recordClick(point, options);
  }

  recordKeys(
    keys: string | readonly string[],
    options?: PressKeysOptions & InputRecordOptions,
  ): Promise<InputRecording> {
    return this.#input.recordKeys(keys, options);
  }

  setFocus(page: FocusablePage, options?: SetFocusOptions): Promise<void> {
    return this.#input.setFocus(page, options);
  }

  focusWindow(geometry: unknown, options?: ClickOptions): Promise<WindowFocusClick> {
    return this.#input.focusWindow(geometry, options);
  }

  recordFocusWindow(
    geometry: unknown,
    options?: ClickOptions & InputRecordOptions,
  ): Promise<WindowFocusRecording> {
    return this.#input.recordFocusWindow(geometry, options);
  }

  bringToFront(page: FocusablePage, options?: CallOptions): Promise<FocusedWindow | null> {
    return this.#input.bringToFront(page, options);
  }

  focusBrowser(target: BrowserTarget, options?: CallOptions): Promise<FocusedWindow> {
    return this.#input.focusBrowser(target, options);
  }

  /** @deprecated Playwright MCP is going away (#942). Use `focusBrowser`. */
  focusMcpBrowser(options?: CallOptions): Promise<FocusedWindow> {
    return this.#input.focusMcpBrowser(options);
  }

  async playwrightEndpoint(): Promise<string> {
    return playwrightEndpoint(await this.#bridgeUrl());
  }

  getSpeech(options?: GetSpeechOptions): Promise<SpeechEntry[]> {
    return this.#service.getSpeech(options);
  }

  getText(options?: GetTextOptions): Promise<string> {
    return this.#service.getText(options);
  }

  clear(options?: ClearOptions): Promise<void> {
    return this.#service.clear(options);
  }

  startSession(name: string, options?: StartSessionOptions): Promise<StartedSession> {
    return this.#service.startSession(name, options);
  }

  endSession(options?: EndSessionOptions): Promise<boolean> {
    return this.#service.endSession(options);
  }

  deleteSession(id: number, options?: CallOptions): Promise<void> {
    return this.#service.deleteSession(id, options);
  }

  sessions(options?: CallOptions): Promise<SessionList> {
    return this.#service.sessions(options);
  }

  mark(label: string, options?: MarkOptions): Promise<SpeechEntry> {
    return this.#service.mark(label, options);
  }

  findMarker(label: string, options?: FindMarkerOptions): Promise<SpeechEntry | undefined> {
    return this.#service.findMarker(label, options);
  }

  status(options?: CallOptions): Promise<BridgeStatus> {
    return this.#service.status(options);
  }

  waitForReady(options?: ReadyOptions): Promise<BridgeStatus> {
    return this.#service.waitForReady(options);
  }

  waitForOutput(match: SpeechMatch, options?: WaitOptions): Promise<SpeechEntry> {
    return this.#service.waitForOutput(match, options);
  }

  waitForSequence(matches: readonly SpeechMatch[], options?: WaitOptions): Promise<SpeechEntry[]> {
    return this.#service.waitForSequence(matches, options);
  }

  waitForSilence(options?: SilenceOptions): Promise<SilenceResult> {
    return this.#service.waitForSilence(options);
  }

  record<T>(fn: () => T | Promise<T>, options?: RecordOptions): Promise<Recording<T>> {
    return this.#service.record(fn, options);
  }

  onSpeech(listener: (entry: SpeechEntry) => void, options?: OnSpeechOptions): () => void {
    return this.#service.onSpeech(listener, options);
  }

  cursor(): number {
    return this.#service.cursor();
  }

  setCursor(seq: number): void {
    this.#service.setCursor(seq);
  }
}
