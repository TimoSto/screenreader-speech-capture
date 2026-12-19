import type http from 'node:http';
import { describe, expect, it } from 'vitest';
import { AccessDeniedError } from './errors.js';
import {
  type AccessOptions,
  type AccessRules,
  accessFor,
  allowedHostsFor,
  checkAccess,
  surfaceOf,
} from './access.js';

const rules: AccessRules = { allowedHosts: [], ownHostnames: ['WIN-VM.lab.example'] };

function request(headers: http.IncomingHttpHeaders, method = 'GET') {
  return { method, headers } as http.IncomingMessage;
}

/** The error `checkAccess` throws, `undefined` if it lets the request through. */
function refusal(req: http.IncomingMessage, with_: Partial<AccessRules> = {}) {
  try {
    checkAccess(req, { ...rules, ...with_ });
    return undefined;
  } catch (error) {
    return error as AccessDeniedError;
  }
}

describe('checkAccess', () => {
  it.each([
    '127.0.0.1:5151',
    '10.0.0.7',
    '[::1]:5151',
    '[fe80::1]',
    'localhost:5151',
    'LOCALHOST',
    'win-vm.lab.example:5151',
    'win-vm',
    'Win-VM:5151',
  ])('accepts Host %s', (host) => {
    expect(refusal(request({ host }))).toBeUndefined();
  });

  it.each(['evil.example:5151', 'win-vm.evil.example', 'localhost.evil.example', 'sub.localhost'])(
    'refuses Host %s with FORBIDDEN, naming the setting',
    (host) => {
      const error = refusal(request({ host }));
      expect(error).toBeInstanceOf(AccessDeniedError);
      expect(error?.code).toBe('FORBIDDEN');
      expect(error?.message).toContain('http.allowedHosts');
    },
  );

  it('refuses a missing or broken Host header', () => {
    expect(refusal(request({}))?.code).toBe('FORBIDDEN');
    expect(refusal(request({ host: 'a b' }))?.code).toBe('FORBIDDEN');
  });

  it('accepts names from allowedHosts, case-insensitively, and any name with *', () => {
    const req = request({ host: 'bridge.lab.example:5151' });
    expect(refusal(req)?.code).toBe('FORBIDDEN');
    expect(refusal(req, { allowedHosts: ['Bridge.Lab.Example'] })).toBeUndefined();
    expect(refusal(req, { allowedHosts: ['*'] })).toBeUndefined();
  });

  it('refuses a state-changing request from another origin', () => {
    for (const origin of ['http://evil.example', 'null', 'https://127.0.0.1:5151']) {
      const error = refusal(request({ host: '127.0.0.1:5151', origin }, 'POST'));
      expect(error?.code).toBe('FORBIDDEN');
    }
  });

  it('accepts a state-changing request from its own origin or without an origin', () => {
    expect(
      refusal(request({ host: '127.0.0.1:5151', origin: 'http://127.0.0.1:5151' }, 'PUT')),
    ).toBeUndefined();
    expect(refusal(request({ host: '127.0.0.1:5151' }, 'POST'))).toBeUndefined();
  });

  it('lets reads from another origin through (the browser keeps the answer from the page)', () => {
    expect(
      refusal(request({ host: '127.0.0.1:5151', origin: 'http://evil.example' })),
    ).toBeUndefined();
  });

  it('refuses reads from another origin too with strictOrigin (the proxied services)', () => {
    const strict = (headers: http.IncomingHttpHeaders) => {
      try {
        checkAccess(request(headers), rules, { strictOrigin: true });
        return undefined;
      } catch (error) {
        return (error as AccessDeniedError).code;
      }
    };
    expect(strict({ host: '127.0.0.1:5151', origin: 'http://evil.example' })).toBe('FORBIDDEN');
    expect(strict({ host: '127.0.0.1:5151', origin: 'http://127.0.0.1:5151' })).toBeUndefined();
    expect(strict({ host: '127.0.0.1:5151' })).toBeUndefined();
    expect(strict({ host: 'evil.example' })).toBe('FORBIDDEN');
  });

  describe('Sec-Fetch-Site', () => {
    const fetchSite = (
      value: string | undefined,
      crossSite?: AccessOptions['crossSite'],
      more: http.IncomingHttpHeaders = {},
    ) => {
      const headers: http.IncomingHttpHeaders = { host: '127.0.0.1:5151', ...more };
      if (value !== undefined) headers['sec-fetch-site'] = value;
      try {
        checkAccess(request(headers), rules, crossSite ? { crossSite } : {});
        return undefined;
      } catch (error) {
        return error as AccessDeniedError;
      }
    };

    // `same-site`: a page on localhost:8080 is the bridge's site, ports don't count.
    it.each(['cross-site', 'same-site'])('refuses a read with %s when told to', (value) => {
      const error = fetchSite(value, 'refuse');
      expect(error?.code).toBe('FORBIDDEN');
      expect(error?.details).toEqual({ fetchSite: value });
    });

    it.each(['same-origin', 'none', undefined])('accepts %s', (value) => {
      expect(fetchSite(value, 'refuse')).toBeUndefined();
    });

    it('lets a cross-site request through by default (the web UI)', () => {
      expect(fetchSite('cross-site')).toBeUndefined();
      expect(fetchSite('cross-site', 'allow')).toBeUndefined();
    });

    describe('navigations (the web UI pages)', () => {
      const navigate = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };

      it.each(['cross-site', 'same-site'])('lets a page navigation from %s through', (value) => {
        expect(fetchSite(value, 'navigations', navigate)).toBeUndefined();
      });

      it.each([
        { 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' },
        { 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'image' },
        { 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'script' },
        { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' },
        { 'sec-fetch-mode': 'navigate' },
        {},
      ])('refuses everything else from another site: %j', (more) => {
        expect(fetchSite('cross-site', 'navigations', more)?.code).toBe('FORBIDDEN');
      });

      it.each(['same-origin', 'none', undefined])('accepts %s whatever the mode', (value) => {
        expect(fetchSite(value, 'navigations', { 'sec-fetch-mode': 'cors' })).toBeUndefined();
      });
    });
  });

  describe('surfaces', () => {
    it.each([
      ['/api/v1', false, 'api'],
      ['/api/v1/speech/stream', false, 'api'],
      ['/api/v10', false, 'ui-page'],
      ['/playwright', true, 'service'],
      ['/data/speech', false, 'ui-data'],
      ['/ui/', false, 'ui-page'],
      ['/ui/settings', false, 'ui-page'],
      ['/', false, 'ui-page'],
      // The API and the services win over what the UI claims.
      ['/api/v1/data/x', false, 'api'],
      ['/data/x', true, 'service'],
    ] as const)('%s (service: %s) is %s', (path, isService, surface) => {
      // A UI whose data routes are `/data/…`: the server only asks, it doesn't know the names.
      expect(surfaceOf(path, isService, (p) => p.startsWith('/data/'))).toBe(surface);
    });

    it('treats every path as a page when there is no UI to ask', () => {
      expect(surfaceOf('/ui/api/speech', false)).toBe('ui-page');
    });

    it("gives the UI data the API's cross-site rule and the pages a navigation-only one", () => {
      expect(accessFor('ui-data')).toEqual(accessFor('api'));
      expect(accessFor('ui-page').crossSite).toBe('navigations');
      expect(accessFor('service').strictOrigin).toBe(true);
    });
  });
});

describe('allowedHostsFor', () => {
  it('accepts the name in http.host besides http.allowedHosts', () => {
    const allowedHosts = allowedHostsFor({ host: 'Bridge.lab.example', allowedHosts: ['other'] });
    expect(refusal(request({ host: 'bridge.lab.example:5151' }), { allowedHosts })).toBeUndefined();
    expect(refusal(request({ host: 'bridge:5151' }), { allowedHosts })).toBeDefined();
  });

  it('does not take a host of * as "any name"', () => {
    expect(allowedHostsFor({ host: '*', allowedHosts: [] })).toEqual([]);
  });
});
