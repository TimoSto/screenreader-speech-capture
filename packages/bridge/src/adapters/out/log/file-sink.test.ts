import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileSink } from './file-sink.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-log-'));
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const read = (file: string) => fs.readFileSync(file, 'utf8');

describe('fileSink', () => {
  it('creates the directory, appends lines and accepts the speech channel without colours', () => {
    const file = path.join(dir, 'nested', 'logs', 'bridge.log');
    const sink = fileSink(file);
    expect(sink).toMatchObject({ colour: false, speech: true });
    sink.write('one');
    sink.write('two');
    expect(read(file)).toBe('one\ntwo\n');
  });

  it('appends to an existing file', () => {
    const file = path.join(dir, 'bridge.log');
    fs.writeFileSync(file, 'old\n');
    fileSink(file).write('new');
    expect(read(file)).toBe('old\nnew\n');
  });

  it('rotates at maxBytes and keeps only `keep` old files', () => {
    const file = path.join(dir, 'bridge.log');
    const sink = fileSink(file, { maxBytes: 10, keep: 2 });
    for (const line of ['aaaa', 'bbbb', 'cccc', 'dddd', 'eeee']) sink.write(line);
    // 5 bytes per line, 10 bytes per file: [aaaa bbbb] [cccc dddd] [eeee]
    expect(read(file)).toBe('eeee\n');
    expect(read(`${file}.1`)).toBe('cccc\ndddd\n');
    expect(read(`${file}.2`)).toBe('aaaa\nbbbb\n');
    expect(fs.existsSync(`${file}.3`)).toBe(false);

    for (const line of ['ffff', 'gggg']) sink.write(line);
    expect(read(`${file}.2`)).toBe('cccc\ndddd\n');
    expect(fs.existsSync(`${file}.3`)).toBe(false);
  });

  it('reports a write problem once, and writes again when the cause is gone', () => {
    const errors: string[] = [];
    const blocker = path.join(dir, 'not-a-dir');
    fs.writeFileSync(blocker, '');
    const file = path.join(blocker, 'bridge.log');
    const sink = fileSink(file, { onError: (error) => errors.push(error.message) });
    sink.write('a');
    sink.write('b');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('cannot write the log file');

    fs.rmSync(blocker);
    sink.write('c');
    expect(read(file)).toBe('c\n');

    // A new failure is news again.
    fs.rmSync(blocker, { recursive: true });
    fs.writeFileSync(blocker, '');
    sink.write('d');
    expect(errors).toHaveLength(2);
  });

  it('creates the folder again after it was removed', () => {
    const file = path.join(dir, 'logs', 'bridge.log');
    const sink = fileSink(file, { onError: () => {} });
    sink.write('a');
    fs.rmSync(path.dirname(file), { recursive: true });
    sink.write('lost');
    sink.write('b');
    expect(read(file)).toBe('b\n');
  });

  it('keeps writing to the file while it cannot rotate, and rotates later', () => {
    const errors: string[] = [];
    const file = path.join(dir, 'bridge.log');
    // A folder where the old file goes: it can't be removed like a file.
    fs.mkdirSync(`${file}.1`);
    fs.writeFileSync(path.join(`${file}.1`, 'x'), '');
    const sink = fileSink(file, {
      maxBytes: 10,
      keep: 1,
      onError: (error) => errors.push(error.message),
    });
    for (const line of ['aaaa', 'bbbb', 'cccc', 'dddd']) sink.write(line);
    expect(read(file)).toBe('aaaa\nbbbb\ncccc\ndddd\n');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('cannot rotate the log file');

    fs.rmSync(`${file}.1`, { recursive: true });
    sink.write('eeee');
    expect(read(file)).toBe('eeee\n');
    expect(read(`${file}.1`)).toBe('aaaa\nbbbb\ncccc\ndddd\n');
  });

  it('loses at most the oldest file to a rotation that keeps failing', () => {
    const file = path.join(dir, 'bridge.log');
    for (const i of [1, 2, 3]) fs.writeFileSync(`${file}.${i}`, `old ${i}\n`);
    const rename = fs.renameSync;
    // The current file is locked, the older ones are not.
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (from === file) throw new Error('EBUSY');
      rename(from, to);
    });
    const sink = fileSink(file, { maxBytes: 10, keep: 3, onError: () => {} });
    for (let i = 0; i < 20; i++) sink.write('aaaa');

    expect(read(file)).toBe('aaaa\n'.repeat(20));
    expect(read(`${file}.2`)).toBe('old 1\n');
    expect(read(`${file}.3`)).toBe('old 2\n');
  });
});
