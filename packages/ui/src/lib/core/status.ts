import type { ServiceStatusDto, StatusDto } from '@screenreader-speech-capture/shared';

/** Where the status comes from (the HTTP adapter asks the BFF, which asks the bridge). */
export interface StatusApi {
  fetch(): Promise<StatusDto>;
}

export type ChipId = 'playwright' | 'bridge';
export type ChipTone = 'ok' | 'error' | 'warning' | 'neutral';

/** Material Symbols names. Each has its own shape: in a small window only the icon shows the state. */
export type ChipIcon = 'check_circle' | 'warning' | 'radio_button_unchecked' | 'cloud_off';

export type Chip = {
  id: ChipId;
  /** What the chip shows. */
  text: string;
  tone: ChipTone;
  icon: ChipIcon;
  /** Spoken name of the state, so it is never colour alone. */
  description: string;
  /** Not connected or not ready: the icon is red while the chip itself stays neutral. */
  down?: boolean;
};

/**
 * Only what needs attention gets a chip: a stopped (not enabled) service has none, and sessions are
 * left to the sessions pane. An unreachable bridge gets a chip of its own.
 */
export function deriveChips(status: StatusDto | null, reachable: boolean): Chip[] {
  if (!reachable) {
    return [
      {
        id: 'bridge',
        text: 'Bridge unreachable',
        tone: 'error',
        icon: 'cloud_off',
        description: 'Bridge unreachable',
      },
    ];
  }
  if (status === null) return [];
  return [serviceChip('playwright', 'Playwright', status.playwright)].filter(
    (chip): chip is Chip => chip !== null,
  );
}

function serviceChip(id: ChipId, name: string, service: ServiceStatusDto): Chip | null {
  const base = `${name} ${service.version}`;
  switch (service.state) {
    case 'running':
      return { id, text: base, tone: 'ok', icon: 'check_circle', description: `${base}, running` };
    case 'crashed':
    case 'failed':
      return {
        id,
        text: `${base} · ${service.state}`,
        tone: 'warning',
        icon: 'warning',
        description: `${base}, ${service.state}`,
      };
    case 'starting':
      return {
        id,
        text: base,
        tone: 'neutral',
        icon: 'radio_button_unchecked',
        description: `${base}, starting`,
        down: true,
      };
    case 'stopped':
      return null;
  }
}

/**
 * What a screen reader hears after **Refresh status**: whether the bridge answered, and the services
 * in trouble. A page load says nothing of its own: its chips are read with the page.
 */
export function refreshResult(chips: Chip[], reachable: boolean): string {
  if (!reachable) return 'Bridge still unreachable.';
  return [
    'Bridge connected.',
    ...chips
      .filter((chip) => chip.tone === 'error' || chip.tone === 'warning')
      .map((chip) => `${chip.description}.`),
  ].join(' ');
}
