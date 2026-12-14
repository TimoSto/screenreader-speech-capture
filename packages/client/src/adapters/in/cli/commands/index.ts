import type { Command } from '../command.js';
import { config } from './config.js';
import { dossier } from './dossier.js';
import { click, focus, press } from './input.js';
import { session } from './session.js';
import { clear, mark, speech, status, tail, text, wait, waitSilence } from './speech.js';
import { walk } from './walk.js';

/** The commands by name, grouped as `--help` lists them. */
export const COMMAND_GROUPS: readonly Readonly<Record<string, Command>>[] = [
  { status, session, clear, speech, text, wait, 'wait-silence': waitSilence, mark, tail },
  { focus, click, press, walk },
  { config },
  { dossier },
];

export const COMMANDS: Readonly<Record<string, Command>> = Object.fromEntries(
  COMMAND_GROUPS.flatMap((group) => Object.entries(group)),
);
