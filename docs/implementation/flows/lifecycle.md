# Lifecycle flows

Sequence diagrams of how the bridge starts and stops, as wired in `main.ts` / `composition/` and
driven by `BridgeLifecycleService`. The behaviour is described in
[Operations](../../usage/operations.md#startup).

**Contents**

1. [Startup](#startup)
2. [Shutdown](#shutdown)

## Startup

The TCP listener starts first, so no speech is lost while the rest starts. If its port can't be
used, it asks for another one on the console
([TCP capture](../tcp-capture.md#listening-and-connections)). The Playwright server
starts in the background: the API already answers while it installs and starts, and
`bridge.state` turns `ready` once it is running, has failed, keeps failing to install or is disabled.

```mermaid
sequenceDiagram
    accTitle: Startup
    accDescr: The CLI starts the bridge, which loads the config and then opens the TCP listener. If that port can't be used, the bridge exits with an error or asks at the console for another one. Next come the HTTP server and the web UI, then the Playwright server without waiting for it. Once that is settled, the state is ready.
    participant CLI as cli.ts
    participant Main as startBridge (main.ts)
    participant Cfg as ConfigBootstrapService<br/>(load)
    participant TS as TcpStartupService
    participant TCP as TcpListener
    participant Op as TerminalPrompt
    participant HTTP as HTTP Listener<br/>(adapters/in/web-ui/http-with-ui.ts)
    participant LC as BridgeLifecycleService
    participant CS as PlaywrightService

    CLI->>Main: flags + env
    Main->>Cfg: flags > env > config.json > defaults
    alt invalid value
        Cfg-->>CLI: error naming flag / variable / file, exit code 2
    end
    Main->>LC: start()
    LC->>TS: start()
    TS->>TCP: start (tcp.port)
    alt port in use or not allowed
        TCP-->>TS: PortUnavailableError
        alt flag sets the port, no terminal, or port 0
            TS-->>LC: rejects with a hint
            LC-->>Main: rejects
            Main-->>CLI: logged, rejects: stderr, exit code 1
        else console
            loop until a port listens, or the person quits (then as above)
                TS->>Op: askForPort: asks until the answer is a number
                TS->>TS: check the value (ConfigService.check)
                TS->>TCP: start (new port)
            end
            TS->>TS: ConfigService.useTcpPort: tcp.port in use now<br/>ConfigService.update: save it (a failure is only logged)
        end
    end
    LC->>HTTP: start (config.http)
    Note over LC,HTTP: a failure here stops the TCP listener,<br/>then is reported the same way
    Note over HTTP: answers now, state "starting"
    Note over HTTP: then loads the web UI (a failure is logged and shown in the ready report)
    LC->>CS: start() (not awaited)
    LC-->>Main: the bound ports
    CS->>CS: supervisor, if enabled: install if needed, spawn, wait for its port
    CS-->>LC: running, failed, failing to install or disabled
    LC->>LC: state "ready", ReadyReport: log what runs where
```

## Shutdown

On `SIGINT`, `SIGBREAK`, `SIGHUP`, `SIGTERM` or a crash, `stop()` runs once. Each part stops even
if the one before failed. The child service's whole process tree is killed; last it waits for the
input queue, so a chord being sent is completed. A crash while the bridge still starts doesn't run
`stop()`: it is logged and the process exits.

Details: [Shutdown](../../usage/operations.md#shutdown).

```mermaid
sequenceDiagram
    accTitle: Shutdown
    accDescr: A signal makes the lifecycle service abort pending waits and captures, stop HTTP, TCP and the Playwright server with its process tree, and let the chord being sent finish. The process then exits with 0, or with 1 if a step failed or hangs for 10 seconds, or on a second signal.
    participant Sig as Signal handler<br/>(adapters/in/cli)
    participant LC as BridgeLifecycleService
    participant W as Pending waits<br/>and input captures
    participant HTTP as HttpServer
    participant TCP as TcpListener
    participant CS as PlaywrightService
    participant OS as OS process tree
    participant Q as InputQueue

    Sig->>LC: stop("SIGINT")
    LC->>LC: state "stopping", log "stopping (SIGINT)"
    LC->>W: abort the shutdown signal: pending waits,<br/>captures and input answer 503
    LC->>HTTP: stop (no new connections, SSE streams end,<br/>connections to the child service are broken off)
    LC->>TCP: stop
    LC->>CS: stop()
    CS->>OS: Windows: taskkill /T /F /PID<br/>Linux/macOS: SIGTERM to the group, SIGKILL after 3 s
    Note over CS,OS: waits for the trees of running installs<br/>and crashed services too
    LC->>Q: drain() (a chord being sent is completed,<br/>no key stays held down)
    LC-->>Sig: done (log "stopped")
    Sig->>Sig: flush console, exit 0 (1 if a step failed)
    Note over Sig: a step hangs: exit 1 after 10 s<br/>a second signal: exit 1 at once
```
