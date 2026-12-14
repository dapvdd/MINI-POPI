# MINI-POPI / MINPOP

A virtual-office experiment built around Popi, an animated agent character in a real-time 3D office. The project explores several ways to present the same office and agent state: a web dashboard, a browser extension, and a terminal client.

## Components

| Directory | What it is | Docs |
| --- | --- | --- |
| `hermes-office/` | Next.js 16 + React 19 web office using Three.js, React Three Fiber, and Drei. It connects to a local Hermes Gateway over WebSocket and streams state to browser tabs with Server-Sent Events. | [README](hermes-office/README.md) |
| `minpop-extension/` | Manifest V3 browser extension that docks the MINPOP 3D office beside Muse chat. This version runs offline on idle stubs, with no network calls or account access. | [README](minpop-extension/README.md) |
| `minpop-tui/` | Node.js terminal client for the Hermes Gateway, with streaming replies, tool-status events, reconnect backoff, and a bundled mock gateway for local testing. | [README](minpop-tui/README.md) |
| `hermes-ws-poc/` | Small WebSocket proof-of-concept scripts used to explore the Hermes Gateway protocol. | [README](hermes-ws-poc/README.md) |

## Repository map

```text
MINI-POPI/
├── hermes-office/       # Main web app (Next.js)
│   └── src/
│       ├── app/         # Pages and API routes (Hermes + runtimes)
│       ├── components/  # 3D office scene and runtime controls
│       └── lib/         # Agent state, gateway clients, office model, tests
├── minpop-extension/    # Standalone Manifest V3 extension
│   └── src/
│       ├── components/  # Office scene copied for the extension bundle
│       └── lib/         # Idle-state office model used offline
├── minpop-tui/          # Terminal client + mock gateway
└── hermes-ws-poc/       # Protocol exploration scripts (poc.js … poc5_state.js)
```

The office components exist in both `hermes-office/` and
`minpop-extension/` on purpose for now: the extension is bundled as a
single standalone content script and must run offline with no server, so
it carries its own copy of the scene instead of importing from the web
app. Keeping the two in sync is manual until a shared package is worth
the extra build plumbing.

## Getting started

### Web office

```bash
cd hermes-office
npm install
npm run dev
```

The web office expects a Hermes Gateway on the loopback interface. Session-token handling and recovery steps are documented in [`hermes-office/README.md`](hermes-office/README.md). Keep tokens in `.env.local`; never commit them.

### Browser extension

```bash
cd minpop-extension
npm install
npm run typecheck
npm run build
```

Then load the `minpop-extension/` directory as an unpacked Manifest V3 extension in a Chromium-based browser. The build output is written to `minpop-extension/dist/content.js`. See [`minpop-extension/README.md`](minpop-extension/README.md) for panel behaviour, debug mode, and current limitations.

### Terminal client

```bash
cd minpop-tui
npm install
npm run mock
```

In another terminal, set `HERMES_TOKEN` to the gateway session token and run:

```bash
npm start
```

See [`minpop-tui/README.md`](minpop-tui/README.md) for commands, environment variables, protocol notes, and current prototype limitations.

## Tech stack

- TypeScript, React 19, and Next.js 16
- Three.js, React Three Fiber, and Drei
- WebSocket and Server-Sent Events
- Manifest V3 browser extension APIs
- Node.js terminal UI with `ws`

## Status

This is an active prototype. The 3D office, extension shell, and terminal client are present in the repository, while live gateway integration and some presentation details are still evolving.

| Component | Status |
| --- | --- |
| `hermes-office/` | Main web office. Needs a local Hermes Gateway for live state; token recovery is documented in its README. |
| `minpop-extension/` | Offline shell: the office runs on idle stubs, with no network calls, permissions, or account access. Live page fit still needs checking in a real browser. |
| `minpop-tui/` | Working prototype against the real gateway or the bundled mock. Append-only display; multi-session is not implemented yet. |
| `hermes-ws-poc/` | Reference scripts from protocol exploration. Superseded by the TUI and web clients; kept as protocol notes. |
