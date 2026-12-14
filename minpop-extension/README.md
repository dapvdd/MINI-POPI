# MINPOP Office for Muse — browser extension

A Manifest V3 extension that docks the MINPOP 3D virtual office beside
Muse chat as a fixed side panel (380 px, collapsible to a 48 px rail).

This version is deliberately offline: the office runs on hardcoded idle
stubs, so Popi stays in her autonomous idle behaviour. The extension
makes **no network calls**, requests **no permissions** and **no host
permissions**, and never reads a token or account data. See
`manifest.json` — the only match is `https://muse.ai/*`, for the
content script itself.

## Build and load

```bash
cd minpop-extension
npm install
npm run typecheck
npm run build
```

The build bundles `src/content.ts` with esbuild into
`dist/content.js` (git-ignored). Then load this directory as an
unpacked extension in a Chromium-based browser
(`chrome://extensions` → Developer mode → Load unpacked).

## How it mounts

The content script does not depend on Muse's class names or DOM
structure. It creates its own fixed overlay host with a shadow-DOM
panel and reserves space by setting a right margin on the page, so the
chat is not covered. If the margin does not fit the real page, the
panel still works as a floating overlay and can collapse to the rail.

Debug mode: open Muse with `?minpop-debug=1` and the script logs the
page's top-level landmarks to the console, to help fine-tune the fit.

## Layout

```text
minpop-extension/
├── manifest.json   # MV3 manifest, no permissions
├── theme.css       # MINPOP theme injected with the content script
├── icons/          # Extension icons (48 px, 128 px)
└── src/
    ├── content.ts  # Content-script entry: overlay host + page margin
    ├── entry.tsx   # Shadow-DOM panel and 3D canvas mount
    ├── components/ # Office scene (copied from hermes-office, see below)
    └── lib/        # Idle-state office model, Popi behaviour, workers
```

## Why the office code is duplicated

`src/components/office/` and parts of `src/lib/` are copies of the
`hermes-office` scene. The extension is bundled as one standalone
content script and must run offline with no server, so it cannot import
from the Next.js app. Until a shared package is worth the build
plumbing, changes to the scene need to be applied in both places.

## Status and limitations

- Prototype v0.1.0. Live rendering and panel fit on muse.ai still
  need verification in a real browser; use `?minpop-debug=1` if the
  panel overlaps the chat.
- No live agent state: status is stubbed idle, there is no
  Muse-response detection, and the speech bubble / turn celebration
  are follow-ups.
- Chromium-based browsers only, loaded unpacked; it is not published
  to a web store.
