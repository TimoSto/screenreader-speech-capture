import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { Terminal } from '../adapters/out/log/async-console.js';
import type { LogSink } from '../adapters/out/log/bridge-log.js';
import {
  DEFAULT_CONFIG,
  mergeConfig,
  validatePatch,
  type ConfigPatch,
} from '../domain/config/index.js';
import { createLogging } from './logging.js';

function sink(): LogSink & { lines: string[] } {
  const lines: string[] = [];
  return { colour: false, speech: true, lines, write: (line) => void lines.push(line) };
}
const config = (patch: ConfigPatch = {}) => mergeConfig(DEFAULT_CONFIG, validatePatch(patch));
/** The message part of a log line, after prefix, time and level. */
const message = (line: string) => line.replace(/^\[\S+\]\s+\S+ \S+\s+/, '');

describe('createLogging', () => {
  it('always writes the startup lines, whatever the level', () => {
    const out = sink();
    createLogging(config({ log: { level: 'error' } }), {
      version: '1.2.3',
      configLocation: '/cfg.json',
      sinks: [out],
    });
    expect(out.lines.map(message)).toEqual([
      'version 1.2.3',
      'config  /cfg.json',
      'log     level error, console only',
      'speech text is logged at debug',
    ]);
  });

  it('notes in the log file that the console closed', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-speech-logging-'));
    onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, 'bridge.log');
    let close: (error: Error) => void = () => undefined;
    const terminal: Terminal = {
      writer: () => () => undefined,
      flush: () => Promise.resolve(),
      onClosed: (listener) => void (close = listener),
    };
    createLogging(config({ log: { file } }), {
      version: '1.2.3',
      configLocation: '/cfg.json',
      terminal,
    });

    close(new Error('write EPIPE'));

    expect(fs.readFileSync(file, 'utf8')).toContain(
      'WARN  console output closed (write EPIPE), logging to the file only',
    );
  });
});
