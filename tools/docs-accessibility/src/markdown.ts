/** A barrier in a Markdown page, with the line it is on (counted from 1). */
export interface Problem {
  line: number;
  message: string;
}

interface Fence {
  line: number;
  marker: string;
  language: string;
  text: string[];
}

/**
 * What a machine can check of the documentation's accessibility (ACCESSIBILITY.md#what-we-aim-for):
 * one top heading and no skipped levels, an alt text on every image, a title and a description in
 * every mermaid diagram. Whether these texts say the right thing is for the review.
 */
export function findProblems(markdown: string): Problem[] {
  const problems: Problem[] = [];
  const prose: string[] = [];
  let level = 0;
  let fence: Fence | undefined;

  for (const [index, text] of markdown.split(/\r?\n/).entries()) {
    const line = index + 1;
    if (fence !== undefined) {
      prose.push('');
      if (closes(text, fence.marker)) {
        problems.push(...diagramProblems(fence));
        fence = undefined;
      } else {
        fence.text.push(text);
      }
      continue;
    }
    const opened = /^\s*(?:[-*+]\s+|\d+\.\s+|>\s*)*(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/.exec(text);
    if (opened) {
      fence = { line, marker: opened[1]!, language: opened[2]!, text: [] };
      prose.push('');
      continue;
    }
    prose.push(text);
    const heading = /^ {0,3}(#{1,6})\s/.exec(text);
    if (heading) {
      const next = heading[1]!.length;
      if (level === 0 && next !== 1) {
        problems.push({ line, message: 'the first heading is not a level 1 heading' });
      } else if (level !== 0 && next === 1) {
        problems.push({ line, message: 'a second level 1 heading' });
      } else if (next > level + 1) {
        problems.push({ line, message: `heading level ${next} follows level ${level}` });
      }
      level = next;
    }
  }
  if (fence !== undefined) problems.push({ line: fence.line, message: 'a code block never ends' });
  if (level === 0) problems.push({ line: 1, message: 'no heading' });
  problems.push(...imageProblems(prose.join('\n')));
  return problems.sort((a, b) => a.line - b.line);
}

function closes(text: string, marker: string): boolean {
  const end = text.replace(/^[\s>]*/, '').trimEnd();
  return end.length >= marker.length && end === marker[0]!.repeat(end.length);
}

function diagramProblems({ language, line, text }: Fence): Problem[] {
  if (language !== 'mermaid') return [];
  const has = (pattern: RegExp): boolean => text.some((entry) => pattern.test(entry));
  return [
    ...(has(/^\s*accTitle\s*:\s*\S/) ? [] : [{ line, message: 'a diagram without accTitle' }]),
    ...(has(/^\s*accDescr\s*(?::\s*\S|\{)/)
      ? []
      : [{ line, message: 'a diagram without accDescr' }]),
  ];
}

function imageProblems(prose: string): Problem[] {
  // Inline code shows markup, it isn't an image. Blanked with its length and line breaks kept.
  const text = prose.replace(/(?<!`)(`+)(?!`)[^`]+\1(?!`)/g, (code) => code.replace(/[^\n]/g, ' '));
  const lineAt = (index: number): number => text.slice(0, index).split('\n').length;
  const markdownImages = [...text.matchAll(/!\[([^\]]*)\][([]/g)].filter(([, alt]) => !alt!.trim());
  const htmlImages = [...text.matchAll(/<img\b[^>]*>/gi)].filter(
    ([tag]) => !/\salt\s*=\s*(?:"\s*[^"\s]|'\s*[^'\s])/i.test(tag),
  );
  return [...markdownImages, ...htmlImages].map(({ index }) => ({
    line: lineAt(index),
    message: 'an image without alt text',
  }));
}
