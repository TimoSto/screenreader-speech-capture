import type {
  CaptureOptionsDto,
  InputAvailabilityDto,
  InputCaptureDto,
  ServiceStatusDto,
  SpeechEntryDto,
  StatusDto,
} from '@screenreader-speech-capture/shared';
import type { FeedState } from './speech.js';

/** The keys of the check: "read the window title" in NVDA and JAWS. */
export const CHECK_CHORD = 'Insert+T';
/** How long the check waits for speech someone makes by hand. */
export const LISTEN_TIMEOUT_MS = 30_000;
/** After the first speech, the check collects what follows until nothing came for this long. */
export const QUIET_MS = 1000;
/** Most entries the check shows. */
export const MAX_HEARD = 5;
/**
 * How the bridge records the speech {@link CHECK_CHORD} causes: nothing within 5 s is silence, and
 * speech that doesn't pause ends the capture after 10 s.
 */
export const CHECK_CAPTURE = {
  firstWithinMs: 5000,
  quietForMs: QUIET_MS,
  timeoutMs: 10_000,
} as const satisfies CaptureOptionsDto;

/** `manual`: someone makes the screen reader speak. `keys`: the check sends {@link CHECK_CHORD}. */
export type CheckVia = 'manual' | 'keys';

/** Whether a session would record the speech of the keys. `unknown`: the bridge didn't answer. */
export type SessionCheck = 'running' | 'none' | 'unknown';

export type SpeechProbeHandlers = {
  /** Speech entries and markers, in `seq` order. */
  onEntry(entry: SpeechEntryDto): void;
  /** `failed`: the stream is gone for good. */
  onState(state: Extract<FeedState, 'live' | 'reconnecting' | 'failed'>): void;
};

/** All speech after a point, whichever session it belongs to. */
export interface SpeechProbe {
  /** Follows the entries with `seq > since`; the returned function stops it. */
  listen(since: number, handlers: SpeechProbeHandlers): () => void;
}

/** Native key presses on the bridge's machine, through the BFF. */
export interface KeysApi {
  /**
   * Presses one chord such as `Insert+T` and answers with the speech it caused, once that paused.
   * Rejects with the bridge's message, or when `signal` aborts.
   */
  pressAndCapture(
    keys: string,
    capture: CaptureOptionsDto,
    signal: AbortSignal,
  ): Promise<InputCaptureDto>;
}

/** The id of the screen reader heading in the Setup instructions, where the check links to. */
export const SCREEN_READER_ID = 'screen-reader-heading';

const BLOB_URL = 'https://github.com/TimoSto/screenreader-speech-capture/blob';

/**
 * A file of the repository on GitHub, as of the bridge's release. Only stable releases are tagged,
 * so a preview, a development build and an unknown version read `main`.
 */
export function repoFileUrl(version: string | null, path: string): string {
  const released = version !== null && /^\d+\.\d+\.\d+$/.test(version);
  const ref = released ? `@screenreader-speech-capture/bridge@${version}` : 'main';
  return `${BLOB_URL}/${ref}/${path}`;
}

/** A page of `docs/`, as of the bridge's release (`repoFileUrl`). */
export function docsUrl(version: string | null, path: string): string {
  return repoFileUrl(version, `docs/${path}`);
}

/** Where the libraries behind a feature live, by the `backend` name the bridge reports. */
const LIBRARY_REPOS = new Map([
  ['robotjs', 'https://github.com/jitsi/robotjs'],
  ['koffi', 'https://github.com/Koromix/koffi'],
]);

export type CheckRowId = 'listener' | 'voice' | 'input' | 'focus' | 'playwright';
/** `neutral`: nothing wrong, but nothing to confirm either (yet). */
export type CheckTone = 'ok' | 'warning' | 'neutral';

/** A page of the docs (its URL), or the screen reader steps of the Setup instructions. */
export type RowHelp = { label: string } & ({ href: string } | { screenReader: true });

export type CheckRow = {
  id: CheckRowId;
  label: string;
  tone: CheckTone;
  /** The state in words, so it is never colour or icon alone. */
  state: string;
  /** The library that provides the feature; `href` is `null` for one without a known repository. */
  library: { name: string; href: string | null } | null;
  /** Where to read on, for a row that isn't ok. */
  help: RowHelp | null;
};

/**
 * A row's help as written below: a docs page is still only a path, without the release it is read
 * at.
 */
type Help = { label: string; path: string } | { label: string; screenReader: true };

/** What the bridge itself knows about the setup, one row each. */
export function deriveCheckRows(status: StatusDto): CheckRow[] {
  const link = (label: string, path: string) => ({
    label,
    href: docsUrl(status.bridge.version, path),
  });
  const row = (
    id: CheckRowId,
    label: string,
    tone: CheckTone,
    state: string,
    help: Help,
    library: CheckRow['library'] = null,
  ): CheckRow => ({
    id,
    label,
    tone,
    state,
    library,
    help: tone === 'ok' ? null : 'path' in help ? link(help.label, help.path) : help,
  });

  const { listening, port, encoding, connections } = status.tcp;
  const voices = [...new Set(connections.flatMap(({ voice }) => (voice === null ? [] : [voice])))];
  const count = connections.length === 1 ? '1 connection' : `${connections.length} connections`;

  const input = (
    id: CheckRowId,
    label: string,
    { available, backend, reason }: InputAvailabilityDto,
    help: Help,
  ) =>
    row(
      id,
      label,
      available ? 'ok' : 'warning',
      available ? 'Available' : `Not available: ${reason ?? 'no reason given'}`,
      help,
      backend === null ? null : { name: backend, href: LIBRARY_REPOS.get(backend) ?? null },
    );

  const service = (id: CheckRowId, label: string, { state, version }: ServiceStatusDto) => {
    const [tone, words]: [CheckTone, string] = {
      running: ['ok', `Running, version ${version}`],
      starting: ['neutral', `Starting, version ${version}`],
      stopped: ['neutral', 'Off'],
      crashed: ['warning', `Not running, version ${version}. The bridge keeps trying.`],
      failed: ['warning', `Failed, version ${version}`],
    }[state] as [CheckTone, string];
    return row(id, label, tone, words, {
      label: 'Child services',
      path: 'usage/operations.md#child-service-crashes',
    });
  };

  return [
    row(
      'listener',
      'Speech listener',
      listening ? 'ok' : 'warning',
      listening ? `Listening on port ${port} (${encoding})` : `Not listening on port ${port}`,
      { label: 'Troubleshooting', path: 'usage/troubleshooting.md#speech' },
    ),
    row(
      'voice',
      'Voice connected',
      connections.length > 0 ? 'ok' : 'neutral',
      connections.length > 0
        ? `${count}${voices.length > 0 ? ` (voice ${voices.join(', ')})` : ''}`
        : 'None yet: the voice connects with its first words',
      { label: 'Select the voice', screenReader: true },
    ),
    input('input', 'Native input', status.input.native, {
      label: 'Troubleshooting',
      path: 'usage/troubleshooting.md#browser-and-input',
    }),
    input('focus', 'Window focus', status.input.focus, {
      label: 'Bringing the browser to the front',
      path: 'usage/native-input.md#bringing-the-browser-to-the-front',
    }),
    service('playwright', 'Playwright server', status.playwright),
  ];
}
