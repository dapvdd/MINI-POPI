# MINPOP Deployment Guide

**Project:** MINPOP — virtual AI-office dashboard for the Hermes / OpenCode ecosystem
**Revision baseline:** repo `c222dc8`/`c222c82` main checkout `hermes-office`
**Status:** local dev verified; **remote deployment intentionally NOT executed** (requires approval per OPERATION GENESIS scope)

---

## 1. What MINPOP is

A Next.js (App Router) dashboard that renders Hermes + OpenCode runtime state
in a 3D office and lets a **local operator** act on it. It is a *local control
surface*: lifecycle endpoints are loopback-only by design (`lib/runtime/trust.ts`).

---

## 2. Runtime requirements

| Component | Version / detail |
|---|---|
| Node.js | >= 20 (verified on Node 24) |
| npm | via `npm.cmd` on Windows (`.ps1` disabled by policy) |
| Next.js | 16.3.8 (Turbopack) |
| three / R3F | r186-era (`three@0.186.1`) |
| Browser | any Chromium-family with WebGL1/2 |
| Runtimes observed | Hermes Gateway (WebSocket :9119) and/or OpenCode `opencode serve` |

### Required environment
`.env.local` at the repo root of `hermes-office`:

```
HERMES_SESSION_TOKEN=<token from the Gateway root page HTML>
```

No other secrets are required. Absent the token (or with the Gateway stopped),
the app runs and truthfully renders the "offline" state — it never fakes
connectivity.

---

## 3. Verified local run

```powershell
cd H:\Grad\PROJECTS\MINPOP\hermes-office
npm.cmd install           # first time only
npm.cmd run dev           # http://localhost:3000
```

**Gate:**
- `npm.cmd test` → 29 files / 409 tests green
- `npm.cmd run build` → exit 0

For a production-local serve instead of dev:

```powershell
npm.cmd run build
npm.cmd start             # http://localhost:3000
```

---

## 4. Verification checklist (manual smoke)

1. Open `http://localhost:3000` → the office renders a 3D room and the header
   shows `MINPOP`.
2. With the Gateway **stopped**, the UI shows Gateway/`gateway offline`, SSE
   down when disconnected, and the 3D scene settles into an offline palette —
   no fabricated "working" state.
3. Workers list, Event stream, Conversations, composer target (Hermes /
   OpenCode) and the interrupt/detail controls operate as described in
   MINPOP_RUNTIME_CONTRACT.md.
4. The Camera toolbar Zoom/Reset and the quality HUD (render tier −/auto)
   respond without console errors.
5. `prefers-reduced-motion` stops the ambient breathing and pose oscillation.

---

## 5. Connecting a real runtime (approval-gated)

To observe live activity, one of the observed runtimes must be running:

- **Hermes Gateway** exposed on `localhost:9119` (MINPOP's server bridge
  connects from Node via the configured token). Do **not** start this on
  DavidLab or any shared machine without approval — the host has had port 9119
  confirmed closed specifically so nothing unintended runs there.
- **OpenCode** with `service.json` discoverable per the adapter, plus at least
  one active session for the composer's `sessions` endpoint.

Starting either is an operational action on the environment and is **out of
scope to perform without explicit sign-off**.

---

## 6. Production deployment (NOT executed — for approval)

Because MINPOP is a local control surface, "deployment" means running its
built app wherever the operator needs it, beside the runtimes it observes:

| Environment | Path |
|---|---|
| Operator workstation | `npm.cmd run build && npm.cmd start` on loopback |
| DavidLab (shared) | **requires approval**; bind to loopback only, keep lifecycle trust guard, never expose the dashboard publicly |
| Docker | a `Dockerfile` running `next start` on an internal port, bound to 127.0.0.1; no public ingress |

### Deployment do-nots
- Do not bind to a public interface (trust guard would fail-closed and the
  dashboard is meant to be private).
- Do not proxy it behind a public domain.
- Do not start Hermes Gateway on a shared host as part of MINPOP deployment.
- Do not rotate or share `HERMES_SESSION_TOKEN`.

---

## 7. Rollback

MINPOP has no database or mutable server state; rollback is a code checkout:

```powershell
git -C H:\Grad\PROJECTS\MINPOP checkout c222c82 -- hermes-office
npm.cmd run build
```

The 3 in-checkout, uncommitted camera refinements (`page.tsx` camera prop,
`OfficeScene.tsx` framing, `WorkerStation.tsx` `completed` prop) must be
preserved — they are part of the baseline, not to be reverted by accident.

---

## 8. Deliverable artifacts

| Artifact | Location |
|---|---|
| Architecture audit | `MINPOP_ARCHITECTURE_AUDIT.md` |
| Visual system | `MINPOP_VISUAL_SYSTEM.md` |
| Runtime contract | `MINPOP_RUNTIME_CONTRACT.md` |
| Performance report | `MINPOP_PERFORMANCE_REPORT.md` |
| This guide | `MINPOP_DEPLOYMENT.md` |
| Tests | `npm test` (29 files / 409) + unit suites under `src/lib/**/*.test.ts` |
