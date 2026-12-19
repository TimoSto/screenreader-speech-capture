import { describeAddress, reachableUrls } from '../../common/net/reachable-urls.js';
import { SERVICE_ROUTES } from '../../common/net/service-route.js';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { ReadyFacts, ReadyReport } from '../../../application/ports/out/ready-report.js';
import { SERVICE_NAMES, SERVICE_TITLES } from '../../../domain/child-service.js';

/**
 * The block logged when the bridge is ready: what listens where, and which child services run.
 * It is the one place to look for the URLs to use and for a component that did not start
 * (docs/usage/operations.md#line-format). Native input that is off has its reason logged when it
 * loads.
 */
export class ReadySummary implements ReadyReport {
  readonly #logger: Logger;

  constructor(logger: Logger) {
    this.#logger = logger;
  }

  ready(facts: ReadyFacts): void {
    this.#logger.info(readySummary(facts));
  }
}

/** The text of {@link ReadySummary}. */
export function readySummary(facts: ReadyFacts): string {
  const { tcp, http, services } = facts;
  const httpUrls = reachableUrls('http', http.host, http.port).join(', ');
  const rows: [string, string][] = [];
  if (facts.webUi !== 'off') {
    rows.push(['Web UI', facts.webUi === 'running' ? httpUrls : 'FAILED, see the log above']);
  }
  rows.push(
    ['speech capture', `${describeAddress(tcp.host, tcp.port)} (${tcp.encoding})`],
    ['HTTP API', httpUrls],
  );
  for (const name of SERVICE_NAMES) {
    const { path, scheme } = SERVICE_ROUTES[name];
    const { enabled, state, version } = services[name];
    const urls = reachableUrls(scheme, http.host, http.port)
      .map((url) => `${url}${path}`)
      .join(', ');
    let value: string;
    if (!enabled) value = 'off (disabled in the config)';
    else if (state === 'running') value = `${urls} (${version})`;
    else value = `${state.toUpperCase()}, see the log above (${version})`;
    rows.push([SERVICE_TITLES[name], value]);
  }
  rows.push(['native input', facts.nativeInput.available ? facts.nativeInput.backend : 'off']);
  const width = Math.max(...rows.map(([label]) => label.length));
  const seconds = (facts.tookMs / 1000).toFixed(1);
  return [
    `ready in ${seconds}s`,
    ...rows.map(([label, value]) => `  ${label.padEnd(width)}  ${value}`),
  ].join('\n');
}
