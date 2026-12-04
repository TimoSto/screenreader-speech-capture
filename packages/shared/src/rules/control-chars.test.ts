import { describe, expect, it } from 'vitest';
import { stripControlChars } from './control-chars.js';

describe('stripControlChars', () => {
  const text = 'a\tb\r\nc\u001b[31md\u001b]0;title\u0007e\u009b2Jf\u001bMg\u0000\u007fh';

  it('removes escape sequences and control characters other than tab', () => {
    expect(stripControlChars(text)).toBe('a\tbcdefgh');
  });

  it('keeps line feeds when asked to', () => {
    expect(stripControlChars(text, { keepLineFeeds: true })).toBe('a\tb\ncdefgh');
  });

  it('removes a window title that a line feed is part of', () => {
    expect(stripControlChars('a\u001b]0;x\ny\u0007b', { keepLineFeeds: true })).toBe('ab');
  });
});
