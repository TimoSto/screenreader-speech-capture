import type http from 'node:http';
import net from 'node:net';
import { API_PREFIX } from '@screenreader-speech-capture/shared';
import { AccessDeniedError } from './errors.js';

// Protection against DNS rebinding and cross-site requests
// (docs/usage/security.md#host-and-origin). A page in the VM's browser can point a domain of its
// own at the bridge and so become same-origin with it, or post a form to it. The `Host` header
// shows the first, the `Origin` header the second. A page can also make the browser send a read
// (`<img src>`, a navigation), which has no `Origin` but a `Sec-Fetch-Site` header.

export interface AccessRules {
  /** `http.allowedHosts`: more accepted host names. `*` accepts any. */
  allowedHosts: readonly string[];
  /** This machine's names (`os.hostname()`), accepted like `localhost`. */
  ownHostnames: readonly string[];
}

/** Methods that don't change anything. Other methods with a foreign `Origin` are refused. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** `Sec-Fetch-Site` values of a request the user made on the bridge's own page or address bar. */
const OWN_FETCH_SITES = new Set(['same-origin', 'none']);

export interface AccessOptions {
  /**
   * Refuse a foreign `Origin` for every method: for the proxied services, where a page could open
   * a WebSocket or read an event stream (docs/usage/security.md#host-and-origin).
   */
  strictOrigin?: boolean;
  /**
   * `refuse`: a request a browser sends for another site's page (`Sec-Fetch-Site` other than
   * `same-origin` or `none`) is refused, reads included: the API, the services and the web UI's
   * data routes. `navigations`: the same, except a top-level page navigation, which a link on
   * another site may make: the web UI's pages. `allow`: no check.
   */
  crossSite?: 'refuse' | 'navigations' | 'allow';
}

/** The parts of the bridge's HTTP port that get different rules. */
export type Surface = 'api' | 'service' | 'ui-data' | 'ui-page';

/**
 * Rules per surface. The web UI's data routes need the same as the API: its BFF calls the API from
 * the server, so the API never sees the browser's headers and can't refuse for it.
 */
const SURFACE_ACCESS: Record<Surface, AccessOptions> = {
  api: { crossSite: 'refuse' },
  service: { strictOrigin: true, crossSite: 'refuse' },
  'ui-data': { crossSite: 'refuse' },
  'ui-page': { crossSite: 'navigations' },
};

export function accessFor(surface: Surface): AccessOptions {
  return SURFACE_ACCESS[surface];
}

/** Whether `pathname` is the API's (`/api/v1`, `/api/v1/…`). An unknown one is an API 404. */
export function isApiPath(pathname: string): boolean {
  return pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`);
}

/**
 * Which surface a path belongs to. The UI says which of its paths carry data
 * (`UiHandler.isDataPath`); every other path outside the API and the services is a page.
 */
export function surfaceOf(
  pathname: string,
  isService: boolean,
  isUiData: (pathname: string) => boolean = () => false,
): Surface {
  if (isService) return 'service';
  if (isApiPath(pathname)) return 'api';
  return isUiData(pathname) ? 'ui-data' : 'ui-page';
}

/**
 * Throws an `AccessDeniedError` if the request comes through a foreign host name or from a foreign page
 * (docs/usage/security.md#host-and-origin).
 */
export function checkAccess(
  req: http.IncomingMessage,
  rules: AccessRules,
  { strictOrigin = false, crossSite = 'allow' }: AccessOptions = {},
): void {
  const host = (req.headers.host ?? '').toLowerCase();
  const hostname = hostnameOf(host);
  if (hostname === undefined) {
    throw new AccessDeniedError('The request has no valid Host header');
  }
  if (!hostAllowed(hostname, rules)) {
    throw new AccessDeniedError(
      `Host "${hostname}" is not allowed. Use the bridge's IP address, or add the name to ` +
        'http.allowedHosts (--allowed-hosts)',
      { host: hostname },
    );
  }

  const fetchSite = req.headers['sec-fetch-site'];
  if (
    crossSite !== 'allow' &&
    fetchSite !== undefined &&
    !OWN_FETCH_SITES.has(fetchSite) &&
    !(crossSite === 'navigations' && isPageNavigation(req))
  ) {
    throw new AccessDeniedError('Requests from another site are not allowed', { fetchSite });
  }

  const origin = req.headers.origin;
  if (origin === undefined) return;
  if (!strictOrigin && SAFE_METHODS.has(req.method ?? 'GET')) return;
  if (origin.toLowerCase() !== `http://${host}`) {
    throw new AccessDeniedError(`Requests from origin "${origin}" are not allowed`, {
      origin,
    });
  }
}

/** A browser opening a page (a link, the address bar): not a script, an image or a frame. */
function isPageNavigation(req: http.IncomingMessage): boolean {
  return (
    req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document'
  );
}

/** The host name in a `Host` header (`name:port`, `[::1]:port`), `undefined` if it isn't one. */
function hostnameOf(host: string): string | undefined {
  if (host === '') return undefined;
  try {
    const { hostname } = new URL(`http://${host}`);
    // `new URL` keeps the brackets around IPv6 addresses.
    return hostname.replace(/^\[(.*)\]$/, '$1');
  } catch {
    return undefined;
  }
}

function hostAllowed(hostname: string, { allowedHosts, ownHostnames }: AccessRules): boolean {
  if (net.isIP(hostname) !== 0 || hostname === 'localhost') return true;
  const names = [...allowedHosts, ...ownNames(ownHostnames)].map((name) => name.toLowerCase());
  return names.includes('*') || names.includes(hostname);
}

/**
 * `http.allowedHosts` plus `http.host` itself: whoever listens on a name means it to be used, and
 * the web UI's BFF calls the API by it.
 */
export function allowedHostsFor({
  host,
  allowedHosts,
}: {
  host: string;
  allowedHosts: readonly string[];
}): readonly string[] {
  return host === '*' ? allowedHosts : [...allowedHosts, host];
}

/**
 * The machine's names as given, plus their first label (`win-vm` for `win-vm.lab.example`). No
 * other suffixes: a page could register `win-vm.example.com` for itself.
 */
function ownNames(hostnames: readonly string[]): string[] {
  return hostnames.flatMap((name) => [name, name.split('.')[0]!]).filter((name) => name !== '');
}
