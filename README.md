# MINI-POPI / MINPOP

A virtual-office experiment built around Popi, an animated agent character in a real-time 3D office. The project explores several ways to present the same office and agent state: a web dashboard, a browser extension, and a terminal client.

## Components

| Directory | What it is |
| --- | --- |
| `hermes-office/` | Next.js 16 + React 19 web office using Three.js, React Three Fiber, and Drei. It connects to a local Hermes Gateway over WebSocket and streams state to browser tabs with Server-Sent Events. |
| `minpop-extension/` | Manifest V3 browser extension that docks the MINPOP 3D office beside Muse chat. This version runs offline on idle stubs, with no network calls or account access. |
| `minpop-tui/` | Node.js terminal client for the Hermes Gateway, with streaming replies, tool-status events, reconnect backoff, and a bundled mock gateway for local testing. |
| `hermes-ws-poc/` | Small WebSocket proof-of-concept scripts used to explore the Hermes Gateway protocol. |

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

Then load the `minpop-extension/` directory as an unpacked Manifest V3 extension in a Chromium-based browser. The build output is written to `minpop-extension/dist/content.js`.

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
