import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { AppError, invalidField } from '../../domain/errors.js';
import { findTargetWindow, type TargetService } from '../../domain/native-input.js';
import type { FocusedWindow, FocusRequest, FocusWindow } from '../ports/in/focus-window.js';
import type { Clock } from '../ports/out/clock.js';
import type { Logger } from '../ports/out/logger.js';
import type { ServiceProcesses } from '../contracts/service-processes.js';
import type { ProcessTree } from '../ports/out/process-tree.js';
import type { AppWindow, WindowSystem } from '../ports/out/window-system.js';
import { parseTarget } from '../../domain/native-input.js';
import { addInputMarker } from '../support/input-marker.js';
import type { InputQueue } from '../support/input-queue.js';
import { requireAvailable } from '../support/require-available.js';
import type { SpeechLog } from '../../domain/speech-log.js';

interface WindowFocusServiceDeps {
  windows: WindowSystem;
  processTree: ProcessTree;
  /** The input queue: a focus and a key press never interleave. */
  queue: InputQueue;
  /** The processes of the services whose browsers can be focused. */
  processes: ServiceProcesses;
  clock: Pick<Clock, 'now' | 'sleep'>;
  /** Gets a marker for every focus that worked. */
  log: Pick<SpeechLog, 'addMarker'>;
  logger: Logger;
}

/** How long a `title` may take to show up in the window title, and how often it is looked for. */
export const TITLE_WAIT = {
  timeoutMs: API_LIMITS.input.focusTitleWaitMs,
  pollMs: 50,
} as const;

/**
 * Brings a window of a browser the bridge started to the front
 * (docs/usage/native-input.md#bringing-the-browser-to-the-front): the front-most visible
 * top-level window of the target service's process tree, or with `title` the front-most one
 * whose title contains it.
 */
export class WindowFocusService implements FocusWindow {
  readonly #deps: WindowFocusServiceDeps;

  constructor(deps: WindowFocusServiceDeps) {
    this.#deps = deps;
  }

  async focus({ target, title, signal }: FocusRequest): Promise<FocusedWindow> {
    const known = parseTarget('target', target);
    if (title !== undefined && (title === '' || title.length > API_LIMITS.input.focusTitleLength)) {
      throw invalidField('title', `must be 1 to ${API_LIMITS.input.focusTitleLength} characters`);
    }
    // Read again for every look at the windows: the service may restart while this waits.
    const { service } = known;
    const rootPid = () => {
      const pid = this.#deps.processes.pid(service);
      if (pid === null) {
        throw new AppError('not-found', `${capitalize(known.name)} is not running`, { target });
      }
      return pid;
    };
    requireAvailable(this.#deps.windows.availability, "Windows can't be brought to the front");
    // A stopped service is refused at once, not only when the queue gets to the request.
    rootPid();

    return this.#deps.queue.exclusive(async (stop) => {
      const window = await this.#find(rootPid, title, stop);
      if (!window) throw notFound(known, target, title);
      // Bringing it forward sends input (an Alt tap): not if nobody waits for it any more.
      stop.throwIfAborted();
      if (!(await this.#deps.windows.bringToFront(window))) {
        throw new AppError(
          'focus-failed',
          `Windows did not bring "${window.title}" to the front (is the desktop locked, or ` +
            'does an elevated window have the focus?)',
        );
      }
      // The marker leaves out the title: a caller may have set a random one just to find the
      // window.
      addInputMarker(this.#deps.log, this.#deps.clock, `focus: ${target}`);
      this.#deps.logger.debug(`focus ${target}: "${window.title}" (pid ${window.pid})`);
      return { title: window.title, pid: window.pid };
    }, signal);
  }

  /**
   * The front-most window of the tree below `rootPid` with a title (containing `title`, if given).
   * The browser sets its window title a moment after `document.title` changes, so a `title` is
   * looked for again until {@link TITLE_WAIT} runs out.
   */
  async #find(
    rootPid: () => number,
    title: string | undefined,
    signal: AbortSignal,
  ): Promise<AppWindow | undefined> {
    const { windows, processTree, clock } = this.#deps;
    const tries = title === undefined ? 1 : TITLE_WAIT.timeoutMs / TITLE_WAIT.pollMs + 1;
    for (let attempt = 0; attempt < tries; attempt++) {
      if (attempt > 0) await clock.sleep(TITLE_WAIT.pollMs, signal);
      const tree = await processTree.treeOf(rootPid());
      const found = findTargetWindow(await windows.topLevelWindows(), tree, title);
      if (found) return found;
    }
    return undefined;
  }
}

/** `target` is the requested target, reported in the error's `details`. */
function notFound(known: TargetService, target: string, title: string | undefined): AppError {
  const message =
    title !== undefined
      ? `No window of ${known.name} has "${title}" in its title (a browser the bridge didn't start?)`
      : `${capitalize(known.name)} has no browser window yet (${known.firstWindow})`;
  return new AppError('not-found', message, { target });
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
