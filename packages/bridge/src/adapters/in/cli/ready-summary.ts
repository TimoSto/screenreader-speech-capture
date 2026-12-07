import { describeAddress, reachableUrls } from '../../common/net/reachable-urls.js';
import type { BoundPorts } from '../../../application/ports/in/lifecycle.js';
import type { Status } from '../../../application/ports/in/get-status.js';
import { SERVICE_NAMES, SERVICE_TITLES, type ServiceName } from '../../../domain/child-service.js';
import type { Availability } from '../../../domain/availability.js';
import type { Config } from '../../../domain/config/index.js';

/** Where a child service is reached on the HTTP port. */
interface ServiceRoute {
  readonly path: string;
  readonly scheme: 'ws' | 'http';
}

interface SummaryInput {
  config: Config;
  /** Each child service's path and scheme on the HTTP port (the proxy's routes). */
  routes: Readonly<Record<ServiceName, ServiceRoute>>;
  ports: BoundPorts;
  services: Status['services'];
  /** Whether the web UI is served on the HTTP port. */
  webUi: boolean;
  /** Off: the reason is logged when it loads. */
  nativeInput: Availability;
  /** Milliseconds from the start of the bridge until now. */
  tookMs: number;
}

/**
 * The block logged when the bridge is ready: what listens where, and which child services run.
 * It is the one place to look for the URLs to use and for a component that did not start
 * (docs/usage/operations.md#line-format).
 */
export function readySummary(input: SummaryInput): string {
  const { config, ports, services } = input;
  const httpUrls = reachableUrls('http', config.http.host, ports.http).join(', ');
  const rows: [string, string][] = [];
  if (input.webUi) rows.push(['Web UI', httpUrls]);
  rows.push(
    ['speech capture', `${describeAddress(config.tcp.host, ports.tcp)} (${config.tcp.encoding})`],
    ['HTTP API', httpUrls],
  );
  for (const name of SERVICE_NAMES) {
    const { path, scheme } = input.routes[name];
    const { state, version } = services[name];
    const urls = reachableUrls(scheme, config.http.host, ports.http)
      .map((url) => `${url}${path}`)
      .join(', ');
    let value: string;
    if (!config[name].enabled) value = 'off (disabled in the config)';
    else if (state === 'running') value = `${urls} (${version})`;
    else value = `${state.toUpperCase()}, see the log above (${version})`;
    rows.push([SERVICE_TITLES[name], value]);
  }
  rows.push(['native input', input.nativeInput.available ? input.nativeInput.backend : 'off']);
  const width = Math.max(...rows.map(([label]) => label.length));
  const seconds = (input.tookMs / 1000).toFixed(1);
  return [
    `ready in ${seconds}s`,
    ...rows.map(([label, value]) => `  ${label.padEnd(width)}  ${value}`),
  ].join('\n');
}
