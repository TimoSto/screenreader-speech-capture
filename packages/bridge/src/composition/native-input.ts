import type { BridgeLog } from '../adapters/out/log/bridge-log.js';
import type { Clock } from '../application/ports/out/clock.js';
import type { InputInjector } from '../application/ports/out/input-injector.js';
import type { SpeechEventBus } from '../application/ports/out/speech-event-bus.js';
import type { ProcessTree } from '../application/ports/out/process-tree.js';
import type { WindowSystem } from '../application/ports/out/window-system.js';
import { InputCaptureService } from '../application/services/input-capture-service.js';
import { NativeInputService } from '../application/services/native-input-service.js';
import { WindowFocusService } from '../application/services/window-focus-service.js';
import { SerialInputQueue } from '../application/support/input-queue.js';
import type { ServiceProcesses } from '../application/contracts/service-processes.js';
import type { SpeechLog } from '../domain/speech-log.js';
import { createInputInjector } from './input.js';
import { replayPace } from './pace.js';
import type { Replacements } from './options.js';
import { createWindowSystem } from './window-system.js';

interface NativeInputOptions {
  replacements: Pick<Replacements, 'inputInjector' | 'windowSystem' | 'processTree'>;
  log: BridgeLog;
  clock: Clock;
  speechLog: SpeechLog;
  events: SpeechEventBus;
  /** The child services' processes (`ChildServicesService`). */
  processes: ServiceProcesses;
  /** Aborted when the shutdown begins: ends the queued input and the pending captures. */
  shutdown: AbortSignal;
}

export interface NativeInput {
  injector: InputInjector;
  windows: WindowSystem;
  processTree: ProcessTree;
  input: NativeInputService;
  captures: InputCaptureService;
  focus: WindowFocusService;
}

/**
 * Keys and clicks (robotjs, or the tests' injector), the window system (koffi) and the services
 * that use them. One queue serializes input and focus changes.
 */
export async function buildNativeInput(options: NativeInputOptions): Promise<NativeInput> {
  const { replacements, clock, speechLog, events, processes, shutdown } = options;
  const logger = options.log.for('native-input');
  const injector = replacements.inputInjector ?? (await createInputInjector(logger));
  const machine =
    replacements.windowSystem && replacements.processTree
      ? undefined
      : await createWindowSystem(logger);
  const windows = replacements.windowSystem ?? machine!.windows;
  const processTree = replacements.processTree ?? machine!.processTree;
  const queue = new SerialInputQueue({ shutdown, logger });
  const input = new NativeInputService({
    queue,
    injector,
    windows,
    processTree,
    processes,
    clock,
    log: speechLog,
    logger,
  });
  const captures = new InputCaptureService({
    input,
    log: speechLog,
    events,
    clock,
    pace: replayPace,
    shutdown,
  });
  const focus = new WindowFocusService({
    windows,
    processTree,
    queue,
    processes,
    clock,
    log: speechLog,
    logger,
  });
  return { injector, windows, processTree, input, captures, focus };
}
