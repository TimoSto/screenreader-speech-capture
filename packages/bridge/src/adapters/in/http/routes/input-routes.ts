import type http from 'node:http';
import {
  ClickRequestSchema,
  FocusRequestSchema,
  KeysRequestSchema,
} from '@screenreader-speech-capture/shared';
import type {
  CaptureInput,
  CaptureOptions,
  InputCaptureResult,
} from '../../../../application/ports/in/capture-input.js';
import type { FocusWindow } from '../../../../application/ports/in/focus-window.js';
import type {
  SendNativeInput,
  SentInput,
} from '../../../../application/ports/in/send-native-input.js';
import type { Logger } from '../../../../application/ports/out/logger.js';
import {
  toCaptureOptions,
  toClickRequest,
  toFocusedWindowDto,
  toFocusRequest,
  toInputCaptureDto,
  toInputResultDto,
  toPressKeysRequest,
} from '../dto/input.js';
import { hangUpSignal } from '../hang-up.js';
import { typedBody } from '../request.js';
import { sendJson } from '../response.js';
import type { Router } from '../router.js';

interface InputRoutesDeps {
  input: SendNativeInput;
  captures: CaptureInput;
  focus: FocusWindow;
  logger: Logger;
}

interface Exchange {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  logger: Logger;
}

/**
 * Runs `task` and answers with `reply`. A client that hangs up first cancels the input that isn't
 * sent yet (docs/usage/native-input.md#when-the-client-gives-up).
 */
async function whileConnected<T>(
  { req, res, logger }: Exchange,
  task: (signal: AbortSignal) => Promise<T>,
  reply: (result: T) => void,
): Promise<void> {
  const signal = hangUpSignal(req, res);
  const noticed = () => logger.debug('input: the client hung up before the answer');
  if (signal.aborted) noticed();
  else signal.addEventListener('abort', noticed, { once: true });
  let result: T;
  try {
    result = await task(signal);
  } catch (error) {
    // Nobody left to answer, and a client hanging up is not an error.
    if (signal.aborted) return;
    throw error;
  }
  reply(result);
}

/**
 * Without `capture`: sends the input and answers with the window it went to
 * (docs/usage/native-input.md#which-window-received-the-input). With it: also records the speech
 * the input causes (docs/usage/native-input.md#capturing-the-speech-an-input-causes).
 */
function answer(
  exchange: Exchange,
  capture: CaptureOptions | undefined,
  send: (signal: AbortSignal) => Promise<SentInput>,
  record: (capture: CaptureOptions, signal: AbortSignal) => Promise<InputCaptureResult>,
): Promise<void> {
  const { res } = exchange;
  if (capture === undefined) {
    return whileConnected(exchange, send, (sent) => sendJson(res, 200, toInputResultDto(sent)));
  }
  return whileConnected(
    exchange,
    (signal) => record(capture, signal),
    (result) => sendJson(res, 200, toInputCaptureDto(result)),
  );
}

/** `POST /input/click`, `POST /input/keys`, `POST /input/focus` (docs/usage/http-api.md#endpoints). */
export function inputRoutes(router: Router, deps: InputRoutesDeps): void {
  const { input, captures, focus, logger } = deps;
  router
    .add('POST', '/input/focus', { body: FocusRequestSchema }, async ({ req, res, body }) => {
      const request = toFocusRequest(typedBody(FocusRequestSchema, body));
      await whileConnected(
        { req, res, logger },
        (signal) => focus.focus({ ...request, signal }),
        (focused) => sendJson(res, 200, toFocusedWindowDto(focused)),
      );
    })
    .add('POST', '/input/click', { body: ClickRequestSchema }, async ({ req, res, body }) => {
      const dto = typedBody(ClickRequestSchema, body);
      const request = toClickRequest(dto);
      await answer(
        { req, res, logger },
        dto.capture && toCaptureOptions(dto.capture),
        (signal) => input.click(request, { signal }),
        (capture, signal) => captures.click({ ...request, capture, signal }),
      );
    })
    .add('POST', '/input/keys', { body: KeysRequestSchema }, async ({ req, res, body }) => {
      const dto = typedBody(KeysRequestSchema, body);
      const request = toPressKeysRequest(dto);
      await answer(
        { req, res, logger },
        dto.capture && toCaptureOptions(dto.capture),
        (signal) => input.pressKeys(request, { signal }),
        (capture, signal) => captures.pressKeys({ ...request, capture, signal }),
      );
    });
}
