# Web UI flows

Sequence diagrams of how the SvelteKit BFF is mounted in the bridge and how a page request reaches
the API. The design is in [the web UI](../architecture.md#the-web-ui-a-sveltekit-bff).

**Contents**

1. [Mounting the UI at startup](#mounting-the-ui-at-startup)
2. [A page request](#a-page-request)
3. [The setup check](#the-setup-check)

## Mounting the UI at startup

The handler loads after the HTTP port is known, because SvelteKit reads `SR_BRIDGE_API_URL` when it
loads. Requests that arrive earlier wait. A failed load is logged and leaves the API working
([serving the UI](../architecture.md#serving-the-ui)).

```mermaid
sequenceDiagram
    accTitle: Mounting the UI at startup
    accDescr: The composition root creates the UI mount and the HTTP server. The lifecycle service starts the server first. The mount then sets the bridge's API address in the environment and imports the SvelteKit handler. Requests that arrived meanwhile wait for it.
    participant Main as main.ts
    participant LC as BridgeLifecycleService
    participant L as HttpWithUi<br/>(adapters/in/web-ui/http-with-ui.ts)
    participant H as HttpServer
    participant M as UI mount<br/>(adapters/in/web-ui/ui-mount.ts)
    participant UI as dist/ui/handler.js<br/>(SvelteKit, adapter-node)

    Main->>M: createUiMount(dist/ui) (undefined if handler.js is missing)
    Main->>H: new HttpServer({ ui: mount.handler })
    Main->>L: new HttpWithUi(server, config.http, mount)
    Main->>LC: start()
    LC->>L: start()
    L->>H: start(config.http) → port
    L->>M: mount(bridgeApiUrl(host, port))
    M->>M: env SR_BRIDGE_API_URL = http://127.0.0.1:port
    M->>UI: import handler.js
    UI-->>M: handler (requests waiting for it now run)
    M-->>L: running (or failed)
    L-->>LC: port, web UI state (off without a UI), for the ready report
```

## A page request

The bridge's UI mount (`adapters/in/web-ui/ui-mount.ts`) redirects `/` to `/ui/` and marks a request from the
bridge's own machine with `x-sr-bridge-local: 1` (stripped from every other request), so the UI can
[hide its log from the local screen reader](../decisions.md#a-ui-opened-on-the-bridges-machine-hides-its-log-from-the-screen-reader).
`hooks.server.ts` builds a `BridgeApi` per request.

```mermaid
sequenceDiagram
    accTitle: A page request
    accDescr: The bridge checks access and redirects the root path to /ui/. For a UI path, the mount marks whether the browser runs on the same machine and calls the SvelteKit handler, which reads the status from the bridge's own API over loopback, checks it and returns server-rendered HTML.
    participant B as Browser
    participant H as HttpServer<br/>(adapters/in/http)
    participant M as UI mount<br/>(adapters/in/web-ui/ui-mount.ts)
    participant UI as SvelteKit handler<br/>(BFF, hooks.server.ts)
    participant API as HttpServer<br/>/api/v1 (same process)

    B->>H: GET /
    H->>H: checkAccess (Host, origin)
    H->>M: not /api/v1, no proxy path
    M-->>B: 302 Location: /ui/
    B->>H: GET /ui/
    H->>H: checkAccess
    H->>M: not /api/v1, no proxy path
    M->>M: set x-sr-bridge-local: 1 if the peer is this machine, else remove it
    M->>UI: handler(req, res)
    UI->>UI: handle: locals.local, locals.bridge (BridgeApi on event.fetch)
    UI->>API: GET http://127.0.0.1:port/api/v1/status (lib/server/bridge-api.ts)
    API-->>UI: StatusDto
    UI->>UI: checkDto(StatusSchema) (mismatch → 502)
    UI-->>B: HTML (server-rendered)
```

## The setup check

**Send Insert+T** on the Setup page ([what it does](../../usage/web-ui.md#speech-test)). The bridge
records the speech the keys cause. **Listen** sends nothing: it reads the newest `seq` from the
status and follows the speech stream from there. The pieces are in
[the web UI](../architecture.md#the-web-ui-a-sveltekit-bff).

```mermaid
sequenceDiagram
    accTitle: The setup check
    accDescr: The voice check store in the browser posts Insert+T with capture to the UI's backend, which passes it to the bridge API. The bridge sends the keys and records until 1 second of quiet. Entries in the answer mean the voice was heard, none mean silence.
    participant S as voice check store<br/>(browser)
    participant UI as BFF routes<br/>(/ui/api)
    participant API as Bridge API<br/>/api/v1

    S->>UI: POST input/keys { keys: "Insert+T", capture }
    UI->>API: POST /input/keys
    API->>API: send the keys, record until 1 s quiet
    API-->>UI: InputCapture (no speech within 5 s: no entries)
    UI-->>S: InputCapture
    S->>S: entries: heard, none: silent
    Note over S,API: Stop or leaving the page aborts the request, which ends the capture
```

