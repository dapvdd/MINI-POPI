# hermes-office — MINPOP web office

The main MINI-POPI web app: a real-time 3D virtual office (Next.js 16,
React 19, Three.js, React Three Fiber, Drei) where Popi and the worker
agents reflect live agent state. The Next.js server holds one WebSocket
connection to a local Hermes Gateway and streams state to browser tabs
with Server-Sent Events, so extra tabs do not open extra gateway
connections.

This is one component of the [MINI-POPI repository](../README.md); the
offline browser extension and the terminal client live in
[`../minpop-extension/`](../minpop-extension/README.md) and
[`../minpop-tui/`](../minpop-tui/README.md).

## Run

Requires Node.js and a Hermes Gateway reachable on the loopback
interface (`127.0.0.1:9119`).

```bash
cd hermes-office
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The gateway
session token goes in `hermes-office/.env.local` as
`HERMES_SESSION_TOKEN` (git-ignored, never commit it). If the Gateway
badge shows an auth failure after a gateway restart, follow the token
recovery steps below.

Other scripts:

```bash
npm test    # Vitest unit tests
npm run lint
npm run build
npm start   # serve the production build
```

## Layout

```text
hermes-office/
└── src/
    ├── app/         # Page, layout, and API routes
    │   └── api/     # Hermes events/prompt/session + runtime controls
    ├── components/  # 3D office scene and RuntimeControl
    └── lib/         # Agent/office model, Hermes + OpenCode clients,
                     # runtime registry/SSE, and unit tests beside the code
```

The office scene under `src/components/office/` is also copied into
`minpop-extension/`, which must bundle standalone and run offline;
scene changes currently need to be applied in both places.

## Connection reliability (Hermes Gateway)

MINPOP has two independent links, shown separately in the UI header:

- **Gateway** — the Next.js server holds one `HermesClient` that opens a single
  WebSocket to `ws://127.0.0.1:9119/api/ws?token=…`. Transient drops reconnect
  with capped exponential backoff (1s → 15s). A rejected token (HTTP 401/403)
  is treated as a permanent auth failure: the retry loop stops so it cannot
  hammer the Gateway, and a sanitized recovery hint is shown.
- **SSE** — each browser tab opens `GET /api/hermes/events` (`text/event-stream`).
  Every tab subscribes to the same single upstream `HermesClient`; connecting
  more tabs does **not** open additional WebSocket connections.

### Session token lifecycle

In loopback/headless mode the Gateway mints a fresh dashboard session token on
every start and injects the current value into its root HTML as
`window.__HERMES_SESSION_TOKEN__` (`hermes_cli/web_server.py::_resolve_session_token`).
`HERMES_SESSION_TOKEN` in `.env.local` must match that value. After a Gateway
restart the old `.env.local` token is stale and the WebSocket upgrade fails with
401/403.

### Recovering from a stale token

1. Read the current token from the Gateway root HTML (never commit or paste it
   into source):

   ```powershell
   (Invoke-WebRequest http://localhost:9119/).Content
   # copy the value of window.__HERMES_SESSION_TOKEN__
   ```

2. Write it to `HERMES_SESSION_TOKEN` in `hermes-office/.env.local`
   (git-ignored).
3. Restart the Next.js dev server — the environment is read once at boot.
4. Verify home returns 200, the **Gateway** badge is `up`, and SSE delivers a
   state frame.

### Optional: pin the token across Gateway restarts

The Gateway reads `HERMES_DASHBOARD_SESSION_TOKEN` at startup
(`_resolve_session_token`) and will use it instead of minting a random value.
Setting it in the Gateway's launch environment (or `~/.hermes/.env` for a
manually launched gateway) makes the token stable, so `.env.local` never goes
stale. This is documented in the Gateway's
`website/docs/reference/environment-variables.md`.

Security note: a pinned token does not rotate, so use a strong random value,
keep it loopback-only, never commit it, and keep `.env.local` ignored. If in
doubt, prefer the per-start token plus the recovery procedure above.
