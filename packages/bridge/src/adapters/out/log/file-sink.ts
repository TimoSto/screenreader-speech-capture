import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import fs from 'node:fs';
import path from 'node:path';
import type { LogSink } from './bridge-log.js';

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
  /** Milliseconds, for the check whether the file is still there. Default `Date.now`. */
  now?: () => number;
}

interface FileSink extends LogSink {
  /** Releases the file. A later write opens it again. */
  close(): void;
}

/** How often a write checks that the open file is still the one at its path. */
const CHECK_INTERVAL_MS = 1000;

/**
 * Bridge log file (docs/usage/operations.md#logging): no colours, includes the speech channel.
 * Writes synchronously so nothing is lost on a crash, to a file it keeps open, so a line doesn't
 * cost an open and a close (docs/implementation/decisions.md#the-log-file-is-written-synchronously).
 * The bridge never closes it: the process has one such sink, and its exit releases the file.
 *
 * A failure doesn't end the file log. A line that can't be written is lost, and the next one tries
 * again. A file that can't be rotated keeps growing, and rotation is tried again later.
 */
export function fileSink(file: string, options: FileSinkOptions = {}): FileSink {
  const { maxBytes = 10 * 1024 * 1024, keep = 5, now = Date.now } = options;
  const onError =
    options.onError ??
    ((error: Error) =>
      process.stderr.write(`screenreader-speech-capture-bridge: ${error.message}\n`));

  /**
   * The open file, with its current size and what identifies it on disk. `undefined`: closed, so
   * the next write creates the folder and opens the file again.
   */
  let current: { fd: number; size: number; dev: bigint; ino: bigint } | undefined;
  let checkedAt = 0;
  let writeFailed = false;
  let rotateFailed = false;
  /** After a failed rotation: don't try again before the file has this size. */
  let rotateFrom = 0;

  const report = (what: string, error: unknown) =>
    onError(new Error(`cannot ${what} the log file: ${errorMessage(error)}`, { cause: error }));

  const close = () => {
    if (current === undefined) return;
    const { fd } = current;
    current = undefined;
    try {
      fs.closeSync(fd);
    } catch {
      // The file is given up either way.
    }
  };

  const failedWrite = (error: unknown) => {
    close();
    if (!writeFailed) report('write', error);
    writeFailed = true;
  };

  const open = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const fd = fs.openSync(file, 'a');
    try {
      const { size, dev, ino } = fs.fstatSync(fd, { bigint: true });
      checkedAt = now();
      return (current = { fd, size: Number(size), dev, ino });
    } catch (error) {
      fs.closeSync(fd);
      throw error;
    }
  };

  /**
   * An open file stays writable after it was deleted or moved, and the lines would be lost without
   * an error. So now and then, close it if the path no longer leads to it.
   */
  const closeIfReplaced = () => {
    if (current === undefined || now() - checkedAt < CHECK_INTERVAL_MS) return;
    checkedAt = now();
    const found = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
    if (found?.dev !== current.dev || found.ino !== current.ino) close();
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

  /** Closes the file, rotates, and opens the file to write to. */
  const tryRotate = (size: number) => {
    // Windows renames an open file only if every handle on it allows that.
    close();
    try {
      rotate();
      rotateFailed = false;
      rotateFrom = 0;
    } catch (error) {
      if (!rotateFailed) report('rotate', error);
      rotateFailed = true;
      rotateFrom = size + Math.ceil(maxBytes / 10);
    }
    return open();
  };

  try {
    open();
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
        closeIfReplaced();
        let target = current ?? open();
        const { size } = target;
        if (size > 0 && size + bytes > maxBytes && size >= rotateFrom) target = tryRotate(size);
        fs.appendFileSync(target.fd, data);
        target.size += bytes;
        writeFailed = false;
      } catch (error) {
        failedWrite(error);
      }
    },
    close,
  };
}
