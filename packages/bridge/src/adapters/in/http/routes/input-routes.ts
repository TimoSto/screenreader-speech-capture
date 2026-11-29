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
import type { FocusTarget, FocusWindow } from '../../../../application/ports/in/focus-window.js';
import type {
  MouseButton,
  SendNativeInput,
} from '../../../../application/ports/in/send-native-input.js';
import { invalidField } from '../../../../domain/errors.js';
import { toFocusedWindowDto, toInputCaptureDto } from '../dto/input.js';
import {
  keysField,
  numberField,
  optionalNumberField,
  optionalObjectField,
  optionalStringField,
  stringField,
} from '../request.js';
import { sendJson, sendNoContent } from '../response.js';
import type { Router } from '../router.js';

interface InputRoutesDeps {
  input: SendNativeInput;
  captures: CaptureInput;
  focus: FocusWindow;
}

/** The `capture` object of an input request, `undefined` without one. */
function captureField(body: unknown): CaptureOptions | undefined {
  const capture = optionalObjectField(body, 'capture');
  if (capture === undefined) return undefined;
  const ms = (name: string) => {
    try {
      return optionalNumberField(capture, name);
    } catch {
      throw invalidField(`capture.${name}`, 'must be a number');
    }
  };
  return {
    quietForMs: ms('quietForMs'),
    firstWithinMs: ms('firstWithinMs'),
    timeoutMs: ms('timeoutMs'),
    settleMs: ms('settleMs'),
  };
}

/**
 * Without `capture`: sends the input and answers 204. With it: records the speech the input
 * causes and answers 200 (docs/usage/native-input.md#capturing-the-speech-an-input-causes).
 */
async function answer(
  res: http.ServerResponse,
  capture: CaptureOptions | undefined,
  send: () => Promise<void>,
  record: (capture: CaptureOptions, signal: AbortSignal) => Promise<InputCaptureResult>,
): Promise<void> {
  if (capture === undefined) {
    await send();
    sendNoContent(res);
    return;
  }
  const controller = new AbortController();
  // The client went away before the answer: stop recording.
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  let result: InputCaptureResult;
  try {
    result = await record(capture, controller.signal);
  } catch (error) {
    // Nobody left to answer, and a client hanging up is not an error.
    if (controller.signal.aborted) return;
    throw error;
  }
  sendJson(res, 200, toInputCaptureDto(result));
}

/** `POST /input/click`, `POST /input/keys`, `POST /input/focus` (docs/usage/http-api.md#endpoints). */
export function inputRoutes(router: Router, { input, captures, focus }: InputRoutesDeps): void {
  router
    .add('POST', '/input/focus', { body: FocusRequestSchema }, async ({ res, body }) => {
      const target = stringField(body, 'target');
      if (target !== 'mcp' && target !== 'playwright') {
        throw invalidField('target', 'must be mcp or playwright');
      }
      const focused = await focus.focus({
        target: target satisfies FocusTarget,
        title: optionalStringField(body, 'title'),
      });
      sendJson(res, 200, toFocusedWindowDto(focused));
    })
    .add('POST', '/input/click', { body: ClickRequestSchema }, async ({ res, body }) => {
      const button = optionalStringField(body, 'button');
      if (button !== undefined && button !== 'left' && button !== 'right' && button !== 'middle') {
        throw invalidField('button', 'must be left, right or middle');
      }
      // Narrowed by the check above.
      const mouseButton: MouseButton | undefined = button;
      const request = { x: numberField(body, 'x'), y: numberField(body, 'y'), button: mouseButton };
      await answer(
        res,
        captureField(body),
        () => input.click(request),
        (capture, signal) => captures.click({ ...request, capture, signal }),
      );
    })
    .add('POST', '/input/keys', { body: KeysRequestSchema }, async ({ res, body }) => {
      const request = {
        keys: keysField(body, 'keys'),
        delayMs: optionalNumberField(body, 'delayMs'),
      };
      await answer(
        res,
        captureField(body),
        () => input.pressKeys(request),
        (capture, signal) => captures.pressKeys({ ...request, capture, signal }),
      );
    });
}
