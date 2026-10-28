# MINPOP Runtime Contract

**Project:** MINPOP — virtual AI-office dashboard for the Hermes / OpenCode ecosystem
**Document:** LIVING-OFFICE runtime contract (Phase M "Multi-runtime", Phase L workers, lifecycle, trust)
**Revision baseline:** repo `c222c82` + OPERATION GENESIS refinements
**Status:** matches the working checkout (`hermes-office`) as of this audit

---

## 1. Purpose

MINPOP is a *local control surface* that renders real Hermes and OpenCode
runtime activity in a 3D office and lets the operator act through it. This
document is the behavioural contract between the browser dashboard, the
Next.js API layer, the two runtime bridges, and the runtime-cli processes they
talk to. Every endpoint, event and reducer described here is verified against
the working source; nothing in this document describes unbuilt behaviour.

The contract is organised the same way the runtime layer is organised:

1. **Identity model** (composite IDs, normalisation)
2. **API surface** (what the browser can call)
3. **Event streams** (SSE contracts, de-duplication, reconnects)
4. **Worker registry** (merge, staleness, terminal stability, bounds)
5. **Operative status vocabulary** (mission-oriented status derived from verified signals)
6. **Trust boundary** (loopback-only lifecycle controls)
7. **Contract expectations** (operations, privacy, deployment)

---

## 2. Identity model

Every runtime entity is normalised to a **composite ID** so both runtimes can
live in one office without collisions.

```
CompositeId := "${runtime}:${sourceId}"        // e.g. "hermes:sub-abc123"
RuntimeId   := "hermes" | "opencode"
```

- `toCompositeId(runtime, sourceId)` builds the ID.
- `splitCompositeId(id)` splits on the **first** `:` and returns
  `{ runtime, sourceId }`; an ID without the known runtime prefix is returned
  with `runtime: null` rather than guessed.
- A worker record is the structural subset of Hermes `WorkerState` (the same
  `status` union of 9 keys is reused), so the existing status visuals and
  selectors work unchanged for OpenCode.

### Model invariants

1. **No invented secrets.** Discovery and auth use per-runtime files/env; the
   dashboard never fabricates a token, session or worker.
2. **Additive fields only.** Phase L additions to `RuntimeWorker`
   (`sessionId`, `name`, `kind`, `stale`, `lastSeenAt`, `taskIndex`,
   `taskCount`) are all optional, so existing producers keep compiling.
3. **Stable identity.** The registry de-dupes by composite ID; a worker's
   `id` never changes while it is alive.

---

## 3. API surface

All endpoints are Next.js Route Handlers under `src/app/api`. Responses are
JSON. State-changing lifecycle endpoints enforce the trust guard (§6).

### 3.1 Hermes bridge (`api/hermes/*`)

| Endpoint | Method | Purpose |
|---|---|---|
| `api/hermes` | GET | Hermes server snapshot / health |
| `api/hermes/events` | GET (SSE) | Hermes state frames (`SseState`) |
| `api/hermes/prompt` | POST | Send a prompt to the primary agent |
| `api/hermes/session` | POST | Ensure / create a Hermes session |
| `api/hermes/subagent/interrupt` | POST | Interrupt a Hermes subagent |

### 3.2 Unified runtime layer (`api/runtimes/*`)

| Endpoint | Method | Purpose |
|---|---|---|
| `api/runtimes/events` | GET (SSE) | Unified `runtime.event` stream (both runtimes) |
| `api/runtimes/workers` | GET | Polled worker roster + per-runtime health |
| `api/runtimes/status` | GET | Unified runtime health/capabilities |
| `api/runtimes/health` | GET | Cached health (see `health-cache.ts`) |
| `api/runtimes/lifecycle` | POST | Start / retry a runtime (**trust-guarded**) |
| `api/runtimes/interrupt` | POST | Interrupt a worker on either runtime |
| `api/runtimes/sessions` | GET | List sessions per runtime |
| `api/runtimes/sessions/[runtime]/[sessionId]/prompt` | POST | Prompt a session (OpenCode) |

### 3.3 Response shape conventions

- Success: `{ ok: true, ...data }`.
- Failure: `{ ok: false, error: "<message>" }` with a suitable HTTP status.
- Prompt POSTs return `{ ok, result }`; the browser **never** treats a 200 POST
  as proof of completion — completion only counts when the event stream reports
  it (see §4.3).

---

## 4. Event streams (SSE)

### 4.1 Hermes state stream

`GET /api/hermes/events` emits a JSON `SseState` frame per message:

| Field | Meaning |
|---|---|
| `status` | `AgentStatus` (`OFFLINE`, `IDLE`, `THINKING`, `WORKING`, `USING_TOOL`, `TERMINAL`, `ERROR`) |
| `tool` / `command` / `lastOutput` | live activity when present |
| `lastError` / `lastResponse` / `lastResponseStatus` | turn outcomes |
| `turnSeq` | monotonically increasing turn counter (server-side) |
| `gatewayConnected` | link to the Gateway process |
| `connectionError` | `"transient"` \| `"auth"` \| ... `GatewayErrorKind` |
| `workers` | `Record<string, WorkerState>` (Hermes subagents) |

**Conversation sync contract:** the first frame fixes a baseline `turnSeq` so a
reconnect never replays history; every later increment attaches the finished
response to the matching pending prompt **exactly once**.

### 4.2 Unified runtime stream

`GET /api/runtimes/events` emits one envelope per message:

```json
{ "type": "runtime.event", "payload": { "id", "runtime", "type", "sourceId", "sessionId", "workerId", "payload", "at" } }
```

The event type vocabulary is classified in `lib/opencode/turn.ts` onto the
phases `started | thinking | tool | completed | failed`. Only these are mapped
to operative status (§5); anything else stays `null` rather than guessed.

### 4.3 Reliability contract (browser side)

Implemented as pure, tested helpers in `lib/runtime/sse.ts`:

- **De-duplication.** `createEventIdTracker(limit=250)` returns `true` only for
  the first sighting of an event id; replays after reconnect are dropped. The
  window is bounded so a long session cannot grow memory.
- **Backoff.** `nextRetryDelay(current, max=15000)` doubles the delay, clamped
  to `[1, 15s]`; yearly/overlapping reconnect timers are guarded by the call
  sites so two error events can never schedule duplicate reconnects.
- **Never fabricate completion.** A POST proves *submission*; completion comes
  from the stream, and a late frame after completion can never create a second
  reply (guard flags in the page: `opencodeAwaitingRef`, `seenEventIdsRef`).

---

## 5. Worker registry contract (`lib/runtime/workers.ts`)

Pure reducer-based registry keyed by composite ID. All transitions are
immutable and tested.

| Operation | Contract |
|---|---|
| `upsertRuntimeWorker` | Dedupe by ID; **terminal states are immutable** (never resurrected); out-of-order frames (`updatedAt` older than seen) are ignored; late frames enrich, never erase; bumps `lastSeenAt`. |
| `markStaleWorkers` | Non-terminal workers with no evidence in `WORKER_STALE_AFTER_MS` (45 s) become `stale: true`; staleness is sticky until fresh evidence arrives. **Never fabricates failure.** |
| `reconcileRuntimeWorkers` | After a reconnect, workers of that runtime no longer reported are flagged `stale` (kept, distinguishable from actively working). |
| `resetRuntimeWorkers` | Drops **only** the named runtime's records (runtime isolation). |
| `boundRegistry` | Prunes terminal workers older than `WORKER_TERMINAL_RETENTION_MS` (120 s), then caps at `WORKER_REGISTRY_CAPACITY` (200), evicting oldest terminals first. |
| `registryWorkers` | Ordered snapshot for stable rendering. |

History bounds: 200 live/tracked workers, terminal retention 120 s, staleness
window 45 s.

---

## 6. Operative status vocabulary (`lib/runtime/operative-status.ts`)

A single, mission-oriented status per entity, derived *only* from verified
signals:

```
idle | planning | executing | waiting-for-approval | reviewing
failed | completed | disconnected | unknown
```

| Rule | Derivation |
|---|---|
| **Presence wins** | `sse-down` / `gateway-down` ⇒ `disconnected`, regardless of last status. |
| **Auth failure** | `auth-error` ⇒ `failed` (a real rejection, not silence). |
| Agent status | `THINKING`→`planning`; `WORKING`/`TERMINAL`/`USING_TOOL`→`executing`; `ERROR`→`failed`; `IDLE`→`idle`; `OFFLINE`→`disconnected`. |
| Worker status | `queued`→`idle`; `running`/`using_tool`→`executing`; `thinking`→`planning`; `completed`/`interrupted`→`completed`; `failed`/`error`/`timeout`→`failed`. |
| **No silent approval** | `waiting-for-approval` is only reported when an *explicit* `approvalPending` signal is passed with a non-terminal worker. A bare worker status can never imply it. |
| **Staleness ⇒ unknown** | A stale worker reports `unknown`, never re-busied. |
| OpenCode phases | `started`/`tool`→`executing`; `thinking`→`planning`; `completed`→`completed`; `failed`→`failed`; all other phases declined. |

Presentation facts (label, colour, `active`, motion bucket) live in
`OPERATIVE_STATUS_VISUALS` and are shared by the DOM and 3D layers so a status
reads identically everywhere.

---

## 7. Trust boundary (`lib/runtime/trust.ts`)

Lifecycle endpoints (start / retry) are restricted to the local trusted
operator context:

1. `Host` header must resolve to a loopback hostname (`localhost`, `127.0.0.1`,
   `::1`, IPv6 literal, `0.0.0.0`).
2. If an `Origin` header is present it must also be loopback.
3. Missing/opaque Host or invalid Origin ⇒ **fail closed** (`ok: false`).

This blocks CSRF / DNS rebinding from any random website driving the operator's
local runtimes through the browser.

---

## 8. Operational expectations

- **Truthfulness.** MINPOP renders only what the runtimes substantiate. There
  is no simulated activity, no fabricated replies, no implied failure, no
  auto-derived approval gates.
- **Resilience.** Every stream reconnects with bounded backoff; every frame is
  de-duplicated; history is bounded everywhere.
- **Isolation.** Runtime resets never cross runtime boundaries.
- **Local-only.** Lifecycle control is loopback-only. The dashboard is a local
  control surface, not a public service.
- **Legacy stability.** `applyRuntimeWorkerEvent` delegates to the richer
  `upsertRuntimeWorker`, so older producers behave identically.
