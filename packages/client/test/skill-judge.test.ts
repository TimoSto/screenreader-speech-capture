import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// evaluate-as-blind-user reads text, not sound (issue #669). What a model then does with the skill
// is for the evals (#673); this pins that the skill and its report say so.
const root = fileURLToPath(new URL('../skills', import.meta.url));
const read = (path: string) => readFile(join(root, path), 'utf8');
const front = (markdown: string) => parse(markdown.split(/^---$/m)[1]!) as Record<string, unknown>;

describe('evaluate-as-blind-user', () => {
  it('runs in the blind-listener agent, which can change nothing but its own report', async () => {
    const skill = front(await read('evaluate-as-blind-user/SKILL.md'));
    expect(skill).toMatchObject({
      context: 'fork',
      agent: 'screenreader-speech-capture:blind-listener',
      background: false,
    });
    const agent = front(await read('agents/blind-listener.md'));
    expect(agent['name']).toBe('blind-listener');
    const tools = String(agent['tools']).split(/,\s*/);
    expect(tools).toEqual(['Read', 'Glob', 'Grep', 'Bash', 'Write']);
  });

  it('claims nothing about sound, and rates findings as likely issues', async () => {
    const skill = await read('evaluate-as-blind-user/SKILL.md');
    const agent = await read('agents/blind-listener.md');
    const template = await read('evaluate-as-blind-user/references/report-template.md');
    for (const text of [skill, agent]) {
      expect(text).toMatch(
        /Never (claim|say) anything about timing, pauses, speed, pitch, the voice/,
      );
      expect(text).toMatch(/never "fails"/);
    }
    expect(template).toContain("## What this can't judge");
    expect(template).toMatch(/Timing, pauses, speed, pitch, the voice/);
    expect(template).toContain('likely issue | worth a listen');
    expect(template).not.toMatch(/\bFAIL|\bfails?\b|PASS/);
  });

  it("never reads the tester's steps or findings", async () => {
    const skill = await read('evaluate-as-blind-user/SKILL.md');
    expect(skill).toContain('**first four lines only**');
    expect(await read('agents/blind-listener.md')).toContain(
      'Never the steps, findings or decisions',
    );
  });
});
