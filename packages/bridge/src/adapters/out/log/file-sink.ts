import fs from 'node:fs';
import path from 'node:path';
import type { LogSink } from './bridge-log.js';
import { errorMessage } from '../../../domain/errors.js';

interface FileSinkOptions {
  /** Rotate when the file would grow past this size. Default 10 MB. */
  maxBytes?: number;
  /** Number of rotated files to keep (`bridge.log.1` … `.<keep>`). Default 5. */
  keep?: number;
  /**
   * Called when writing or rotating starts to fail, and not again until it has succeeded in
   * between. The sink keeps trying.
   */
  onError?: (error: Error) => void;
}

/**
 * Bridge log file (docs/usage/operations.md#logging): no colours, includes the speech channel.
 * Writes synchronously so nothing is lost on a crash. Log volume is small.
 *
 * A failure doesn't end the file log. A line that can't be written is lost, and the next one tries
 * again. A file that can't be rotated keeps growing, and rotation is tried again later.
 */
export function fileSink(file: string, options: FileSinkOptions = {}): LogSink {
  const { maxBytes = 10 * 1024 * 1024, keep = 5 } = options;
  const onError =
    options.onError ??
    ((error: Error) =>
      process.stderr.write(`screenreader-speech-capture-bridge: ${error.message}\n`));

  /**
   * Current file size. `undefined`: unknown, so the next write creates the folder and reads the
   * size again.
   */
  let size: number | undefined;
  let writeFailed = false;
  let rotateFailed = false;
  /** After a failed rotation: don't try again before the file has this size. */
  let rotateFrom = 0;

  const report = (what: string, error: unknown) =>
    onError(new Error(`cannot ${what} the log file: ${errorMessage(error)}`, { cause: error }));

  const failedWrite = (error: unknown) => {
    size = undefined;
    if (!writeFailed) report('write', error);
    writeFailed = true;
  };

  const open = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return fs.existsSync(file) ? fs.statSync(file).size : 0;
  };

  /**
   * Moves the older files up only as far as the first free number, dropping the oldest when there
   * is none. So a rotation that fails and is tried again doesn't push out one more file each time.
   */
  const rotate = () => {
    if (keep < 1) {
      fs.rmSync(file, { force: true });
      return;
    }
    let free = 1;
    while (free < keep && fs.existsSync(`${file}.${free}`)) free++;
    fs.rmSync(`${file}.${free}`, { force: true });
    for (let i = free - 1; i >= 1; i--) fs.renameSync(`${file}.${i}`, `${file}.${i + 1}`);
    fs.renameSync(file, `${file}.1`);
  };

  /** Rotates, and returns the size of the file to write to. */
  const tryRotate = (current: number) => {
    try {
      rotate();
      rotateFailed = false;
      rotateFrom = 0;
      return 0;
    } catch (error) {
      if (!rotateFailed) report('rotate', error);
      rotateFailed = true;
      rotateFrom = current + Math.ceil(maxBytes / 10);
      return current;
    }
  };

  try {
    size = open();
  } catch (error) {
    failedWrite(error);
  }

  return {
    colour: false,
    speech: true,
    write(line) {
      const data = `${line}\n`;
      const bytes = Buffer.byteLength(data);
      try {
        size ??= open();
        if (size > 0 && size + bytes > maxBytes && size >= rotateFrom) size = tryRotate(size);
        fs.appendFileSync(file, data);
        size += bytes;
        writeFailed = false;
      } catch (error) {
        failedWrite(error);
      }
    },
  };
}
