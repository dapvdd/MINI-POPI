# hermes-ws-poc — Hermes Gateway protocol exploration

Small Node.js scripts used to explore the Hermes Gateway WebSocket
protocol (`ws://127.0.0.1:9119/api/ws`) before the real clients were
built. They are kept as protocol reference; day-to-day use belongs in
[`../minpop-tui/`](../minpop-tui/README.md) and
[`../hermes-office/`](../hermes-office/README.md).

## Scripts

| Script | What it explores |
| --- | --- |
| `poc.js` | Connect and dump every gateway event. |
| `poc2_session_create.js` | Wait for `gateway.ready`, then send `session.create`. |
| `poc3_prompt_stream.js` | Create a session and stream a prompt reply. |
| `poc4_tool.js` | Prompt flow with tool events. |
| `poc5_state.js` | Map gateway events to a tiny terminal office status display. |

The protocol is JSON-RPC 2.0 over WebSocket: wait for the
`gateway.ready` event, send `session.create`, then `prompt.submit`
with `{ session_id, text }`, and handle streaming events such as
`message.delta` and `message.complete`.

## Run

The gateway must be running locally and you need its session token.
Token handling and recovery are documented in
[`../hermes-office/README.md`](../hermes-office/README.md); never
commit a token.

```bash
cd hermes-ws-poc
npm install
HERMES_TOKEN=<session-token> node poc.js
```

`poc.js`–`poc4_tool.js` read `HERMES_TOKEN`; `poc5_state.js` reads
`HERMES_SESSION_TOKEN`.

## Status

Reference only. These scripts print raw events, have no reconnect or
error recovery beyond exiting, and are not maintained as clients.
