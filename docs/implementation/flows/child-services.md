# Child service flows

Sequence diagrams of how `SupervisedService` (`application/services`, on the `ProcessRunner` that
`adapters/out/process` implements) runs the Playwright server: prepare (install),
spawn, wait for the port, restart after a crash. The behaviour is described in
[Operations → Child service crashes](../../usage/operations.md#child-service-crashes) and
[Remote Playwright → Install](../../usage/playwright-server.md#install).

**Contents**

1. [Start: install, spawn, wait for the port](#start-install-spawn-wait-for-the-port)
2. [Crash and restart with backoff](#crash-and-restart-with-backoff)
3. [Too many crashes in a row](#too-many-crashes-in-a-row)

## Start: install, spawn, wait for the port

`prepare` installs what the version needs (the npm package once per version, Chromium on every
start, a download only when missing). The service is `running` once its port accepts connections,
at most 60 s after the spawn.

Details: [Install](../../usage/playwright-server.md#install).

```mermaid
sequenceDiagram
    accTitle: Starting the Playwright server
    accDescr: The supervisor has the pinned Playwright version and its browser installed if they are missing, checks that the port is free, spawns the process and polls the port for up to 60 seconds until the state is running. A failed installation is tried again without end. A port that doesn't open in time counts as a crash.
    participant S as SupervisedService
    participant N as npm-package /<br/>playwright-installer
    participant P as Child process<br/>(playwright run-server)

    S->>S: state "starting", log "starting playwright 1.66.1"
    S->>N: prepare(settings)
    N->>N: remove stale temp folders, npm install playwright@1.66.1 into a temp folder (10 min limit, killed with its tree), rename when complete (once)
    N->>N: playwright install --no-shell chromium (downloads only if missing)
    N-->>S: command
    S->>S: port already open? → crash "port 3000 is already in use", no spawn
    S->>P: spawn (own process group), output piped to the bridge log
    loop every 200 ms, up to 60 s
        S->>P: port 3000 open?
    end
    S->>S: state "running", log "playwright running"
    alt prepare fails (offline, proxy)
        N-->>S: error → state "crashed", prepare again after a delay, without end
    else port not open in time
        S->>P: kill the process tree → counts as a crash
    end
```

## Crash and restart with backoff

A crash kills what is left of the process tree and restarts after a growing delay (1 s, 2 s, 4 s,
… up to 30 s). 60 s of stable running resets the count (`nextAfterCrash` in the domain).

Details: [Child service crashes](../../usage/operations.md#child-service-crashes).

```mermaid
sequenceDiagram
    accTitle: Crash and restart with backoff
    accDescr: When the child process exits, the supervisor kills the rest of its process tree, sets the state to crashed and restarts it after 1 second. If it exits again within 60 seconds, the next restart waits 2 seconds.
    participant P as Child process
    participant S as SupervisedService
    participant OS as OS process tree
    participant St as GET /status

    P--xS: exit code 1
    S->>OS: kill the rest of its tree (browsers)
    S->>S: nextAfterCrash(crashesInRow, ranForMs) → restart in 1 s
    S->>S: state "crashed", log "playwright exited with code 1, restart 1 in 1 s"
    St-->>St: state "crashed", exitCode 1, restarts 0
    Note over S: 1 s later
    S->>S: restarts = 1, launch (prepare, spawn, wait for the port)
    P--xS: exits again before 60 s
    S->>S: restart 2 in 2 s
```

## Too many crashes in a row

After 5 crashes without 60 s of stable running in between, the supervisor gives up: `failed` until
the bridge restarts.

Details: [Child service crashes](../../usage/operations.md#child-service-crashes).

```mermaid
sequenceDiagram
    accTitle: Too many crashes in a row
    accDescr: After the fifth crash in a row the supervisor sets the state to failed and gives up. A client that then connects to the Playwright path gets 503 SERVICE_UNAVAILABLE.
    participant P as Child process
    participant S as SupervisedService
    participant Ch as PlaywrightService
    participant C as Client

    P--xS: 5th crash in a row
    S->>S: state "failed", log "5 crashes in a row: giving up"
    C->>S: ws://vm:5151/playwright (through the proxy)
    S-->>C: 503 SERVICE_UNAVAILABLE (state: failed)
```
