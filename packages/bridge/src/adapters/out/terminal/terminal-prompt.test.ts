import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createTerminalPrompt, TerminalPrompt } from './terminal-prompt.js';

function setup(options: { terminal?: boolean; signal?: AbortSignal } = {}) {
  const input = new PassThrough();
  const output = new PassThrough();
  let written = '';
  output.on('data', (chunk: Buffer) => (written += chunk.toString()));
  const events: string[] = [];
  const warnings: string[] = [];
  const prompt = new TerminalPrompt({
    input,
    output,
    flush: () => {
      events.push(`flush, written: ${JSON.stringify(written)}`);
      return Promise.resolve();
    },
    warn: (message) => warnings.push(message),
    terminal: options.terminal ?? false,
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  });
  return { prompt, input, output, events, warnings, written: () => written };
}

/** Lets the prompt write its question and start reading. */
const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('createTerminalPrompt', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
    [undefined, undefined, false],
  ])('stdin a terminal: %s, stdout: %s → a prompt: %s', (stdin, stdout, prompts) => {
    const stream = (isTTY: boolean | undefined) =>
      Object.assign(new PassThrough(), isTTY === undefined ? {} : { isTTY });
    const prompt = createTerminalPrompt(
      { flush: () => Promise.resolve(), warn: () => undefined },
      { input: stream(stdin), output: stream(stdout) },
    );
    expect(prompt !== undefined).toBe(prompts);
  });
});

describe('TerminalPrompt', () => {
  it('flushes the log, asks, and resolves with the trimmed answer', async () => {
    const { prompt, input, events, written } = setup();
    const answer = prompt.ask('Port? ');
    await tick();
    input.write('  4450 \n');
    await expect(answer).resolves.toBe('4450');
    expect(events).toEqual(['flush, written: ""']);
    expect(written()).toContain('Port? ');
  });

  it('asks again on the same input', async () => {
    const { prompt, input } = setup();
    const first = prompt.ask('Port? ');
    await tick();
    input.write('abc\n');
    await expect(first).resolves.toBe('abc');
    const second = prompt.ask('Port? ');
    await tick();
    input.write('4450\n');
    await expect(second).resolves.toBe('4450');
  });

  it('cancels at Ctrl+C in a terminal', async () => {
    const { prompt, input } = setup({ terminal: true });
    const answer = prompt.ask('Port? ');
    await tick();
    input.write('\x03');
    await expect(answer).resolves.toBeUndefined();
  });

  it('cancels at the end of the input', async () => {
    const { prompt, input } = setup();
    const answer = prompt.ask('Port? ');
    await tick();
    input.end();
    await expect(answer).resolves.toBeUndefined();
  });

  it('cancels when the start is cancelled, and asks nothing after that', async () => {
    const cancel = new AbortController();
    const { prompt, written } = setup({ signal: cancel.signal });
    const answer = prompt.ask('Port? ');
    await tick();
    cancel.abort();
    await expect(answer).resolves.toBeUndefined();

    const before = written();
    await expect(prompt.ask('Port? ')).resolves.toBeUndefined();
    expect(written()).toBe(before);
  });

  it('lets go of the input after each question', async () => {
    const { prompt, input } = setup();
    const answer = prompt.ask('Port? ');
    await tick();
    input.write('1\n');
    await answer;
    expect(input.isPaused()).toBe(true);
    expect(input.listenerCount('data')).toBe(0);
  });
});

describe('TerminalPrompt.askForPort', () => {
  it('names the failed port and asks until the answer is a number', async () => {
    const { prompt, input, warnings, written } = setup();
    const answer = prompt.askForPort(4449);
    await tick();
    input.write('abc\n');
    await tick();
    input.write(' 6002 \n');
    await expect(answer).resolves.toBe(6002);
    expect(written()).toContain(
      "TCP port 4449 can't be used. TCP port for the socket voice (Enter to quit): ",
    );
    expect(warnings).toEqual(['"abc" is not a port number']);
  });

  it.each([[''], ['q'], ['QUIT'], ['exit']])('quits at %j', async (line) => {
    const { prompt, input, warnings } = setup();
    const answer = prompt.askForPort(4449);
    await tick();
    input.write(`${line}\n`);
    await expect(answer).resolves.toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it('quits at the end of the input', async () => {
    const { prompt, input } = setup();
    const answer = prompt.askForPort(4449);
    await tick();
    input.end();
    await expect(answer).resolves.toBeUndefined();
  });
});
