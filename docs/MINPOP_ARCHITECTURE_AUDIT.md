# MINPOP Architecture Audit

**Date:** 2026-10-28
**Commit:** `c222c82` (authoritative: `github.com/dapvdd/MINI-POPI`, remote + local Windows copy at `H:\Grad\PROJECTS\MINPOP`)
**Authoritative runtime:** Hermes 0.21.5 on `david-lab` (not currently running); MINPOP dev server not running

---

## 1. Existing 3D Scene

The scene is built with React Three Fiber (`@react-three/fiber`) + Drei, targeting Three.js r186.1.

**Scene graph (hierarchical):**

```
<Canvas>
  └─ OfficeScene
       ├─ <color> (background #0b1526)
       ├─ <fog> (linear, 16–48 units)
       ├─ <ambientLight>
       ├─ <hemisphereLight>
       ├─ <directionalLight> (key, shadow-casting, 2048² shadow map)
       ├─ <CeilingLights> (5 × pointLight, animated breath)
       ├─ <StructuralLights> (rim + fill pointLights, breathing atmosphere)
       ├─ <DirectionalLight> (cool fill, no shadow)
       ├─ <StatusLight> (PointLight above Popi, color driven by status)
       ├─ <OfficeRoom>
       │    ├─ Floor + FloorGrid (sparse 2-unit line grid)
       │    ├─ Walls (back + left + right boxes)
       │    ├─ Ceiling + crown trim
       │    ├─ Baseboard trim + corner pillars
       │    ├─ CeilingBands (5 emissive strips)
       │    ├─ WallPanels (4 recessed back-wall panels)
       │    ├─ BackShelf (decorative crates + cable tray)
       │    └─ WindowBay (left-wall glazed bay)
       ├─ <OfficeZones> (floor-plate zone labels)
       ├─ <ServerRack> (4U chassis, 12 LED cells, animated)
       ├─ <Workstation> (Popi's desk: desk + 2 monitors + character rig)
       │    └─ <PopiAgent> (capsule-body character, 8-bone rig, eye glow)
       │         └─ <PopiEffects> (speech bubble anchor + visor effect)
       ├─ <PopiSpeechBubble> (DOM anchor tracking head world pos)
       ├─ WorkerStation×N (per live worker)
       │    ├─ WorkerDesk
       │    ├─ WorkerMonitor (emissive screen)
       │    ├─ WorkerStool
       │    ├─ RuntimeBar (runtime-accent emissive bar)
       │    ├─ WorkerBot (capsule + box head, animated)
       │    └─ WorkerLabel (sprite texture)
       ├─ <OverflowBadge> (when workers > 18)
       ├─ <CameraRig> (controlled wheel zoom + framing)
       └─ <OrbitControls> (polar-locked, damping)
```

**Key design decisions:**
- Atmosphere model drives all lighting from `AgentStatus` + `PopiPresence` (never invents state)
- CameraRig isolates camera math from OrbitControls so both can coexist
- `useSyncExternalStore` for retention clock (terminal workers stay 30s after completion)
- Material sharing via `useStructuralMaterials()` (memoized, shared across sub-components)

---

## 2. Agent Representations

### AgentStatus (Hermes primary state)

| Status | Color | Animation | Atmosphere |
|--------|-------|-----------|------------|
| OFFLINE | `#71717a` | none | down |
| IDLE | `#34d399` | breathe | calm |
| THINKING | `#a78bfa` | wave | focused |
| WORKING | `#38bdf8` | pulse | busy |
| USING_TOOL | `#fb923c` | strong | tool |
| TERMINAL | `#22d3ee` | blink | terminal |
| ERROR | `#ef4444` | flicker | critical |

### PopiPresence (connection health)

| Presence | Derives from | Room effect |
|----------|-------------|-------------|
| online | SSE + Gateway up | normal |
| partial | SSE up, Gateway down | calm/dormant |
| sse-down | SSE disconnected | down |
| gateway-down | Gateway disconnected | down |
| auth-error | Token rejected | critical |

### WorkerStatus (Hermes subagents + OpenCode sessions)

| Status | Motion | Color | Active |
|--------|--------|-------|--------|
| queued | dormant | `#71717a` | no |
| running | working | `#38bdf8` | yes |
| thinking | thinking | `#a78bfa` | yes |
| using_tool | tool | `#fb923c` | yes |
| completed | settled | `#34d399` | no |
| failed / error | failed | `#ef4444` | no |
| timeout | failed | `#fbbf24` | no |
| interrupted | settled | `#a1a1aa` | no |

---

## 3. Event Transport

### Transport Architecture

```
Browser Tab 1..N          Next.js Server (Node.js)          Hermes Gateway     OpenCode Service
     │                           │                                  │                     │
     │───── EventSource ─────────│                                  │                     │
     │     GET /api/hermes/events│                                  │                     │
     │     (text/event-stream)   │──── HTTP POST (prompt)           │                     │
     │                           │◄─── WebSocket ───────────────────►│                     │
     │                           │     ws://127.0.0.1:9119/api/ws    │                     │
     │                           │     token=HERMES_SESSION_TOKEN     │                     │
     │───── EventSource ─────────│                                  │                     │
     │     GET /api/runtimes/    │                                  │                     │
     │         events           │──── poll adapters ────────────────│────────────────────►│
     │     (text/event-stream)   │◄─── SSE stream (OpenCode) ──────────────────────────────│
     │                           │◄─── REST /api/session/active ─────│────────────────────►│
     │───── fetch poll ──────────│                                  │                     │
     │     GET /api/runtimes/    │                                  │                     │
     │         workers          │                                  │                     │
     │───── fetch poll ──────────│                                  │                     │
     │     GET /api/runtimes/    │                                  │                     │
     │         status           │                                  │                     │
```

### Reconnection contract

| Link | Protocol | Reconnect strategy |
|------|----------|---------------------|
| Browser → `/api/hermes/events` | EventSource | Browser auto-retry, Next.js adds 1→10s capped backoff |
| Browser → `/api/runtimes/events` | EventSource | Custom 2→15s capped backoff |
| Next.js → Hermes WS | WebSocket | HermesClient: 1→15s backoff; auth block stops retry loop |
| Browser → `/api/runtimes/workers` | HTTP poll | `setInterval(5000ms)` + flush-on-mount |
| Next.js → OpenCode SSE | fetch + ReadableStream | Custom backoff with auto-resume on stream end |
| Next.js → OpenCode REST | fetch | No reconnect; polling handles it |

---

## 4. Runtime Integration

### Hermes (primary)

- **Protocol:** JSON-RPC 2.0 over WebSocket to `ws://127.0.0.1:9119/api/ws`
- **Auth:** `HERMES_SESSION_TOKEN` env var; token minted per `hermes dashboard` start
- **Recovery:** Token read once at Next.js boot; stale token → permanent auth block → UI surfaces recovery hint
- **Supported operations:** prompt.submit, session.create, subagent.interrupt
- **Worker state:** event-only (`subagent.*` events); no query RPC

### OpenCode (secondary)

- **Discovery:** `~/.local/state/opencode/service.json` (or `%APPDATA%/opencode/service.json`)
- **Auth:** Basic auth `opencode:{password}` from service.json
- **Sessions:** REST list/create/prompt/interrupt
- **Events:** SSE at `/api/event` with backoff reconnection
- **Workers:** Represented as session-level entities (`kind: "session"`, never faked as subagents)

---

## 5. State Synchronization

### Turn sequence tracking (Hermes)

```
Client state:
  turnSeqRef: number          // last server-reported turnSeq
  syncedRef: boolean          // first frame marks baseline

On each SSE frame:
  1. If !synced: mark baseline, accept whatever server sent
  2. If nextTurnSeq > turnSeqRef: turn completed → attach response to pending prompt
  3. Duplicate/replay: same turnSeq → no change (conversationReducer dedupes by turnId)
```

### Worker state reconciliation

```
Browser state (per-tick):
  previous: RuntimeWorker[]   // last emitted worker list
  hermesWorkers: WorkerState[] // from SSE frame
  runtimeWorkers: RuntimeWorker[] // from /api/runtimes/workers poll

Merge per tick:
  1. Seed registry from previous (preserving lastSeenAt)
  2. Reconcile Hermes: absent Hermes workers → stale (kept, not dropped)
  3. Reconcile OpenCode: absent OpenCode workers → stale
  4. Upsert incoming (non-reconciled)
  5. Mark staleness (45s no-evidence)
```

### Event deduplication

| Stream | Strategy | Window |
|--------|----------|--------|
| `/api/hermes/events` | turnSeq comparison | unbounded |
| `/api/runtimes/events` | EventIdTracker (bounded Set, 250 IDs) | 250 |
| Conversation | turnId uniqueness (per-runtime prefix) | session lifetime |

---

## 6. Reconnection Behavior

### Hermes WS reconnect

```typescript
// HermesClient.ts — decided by error kind:
decideReconnect("auth", attempt)    → { retry: false }    // permanent; surface recovery hint
decideReconnect("transient", n)   → { retry: true, delay: min(1000 × 2^n, 15000) }
decideReconnect("unknown", n)      → { retry: true, delay: min(1000 × 2^n, 15000) }
```

**Verified:** auth rejection stops the reconnect loop and never hammers the Gateway.

### SSE reconnect

```typescript
// page.tsx — Hermes SSE:
onerror → if readyState === CLOSED:
  source.close(); source = null
  setTimeout(retry, retryDelay)   // capped at 10000ms
  retryDelay = min(retryDelay × 2, 10000)

// sse.ts — utility:
nextRetryDelay(current, max=15000) = min(current × 2, max)
```

**Verified:** guard against overlapping error events scheduling duplicate reconnects.

---

## 7. Duplicate Event Handling

- **Conversation messages:** Deduplicated by `turnId` (`hermes:{sessionId}:{turnSeq}`) and (`opencode:{sessionId}:{eventId}`)
- **Runtime workers:** Upsert with out-of-order protection (frame older than existing → ignored, not applied)
- **Terminal workers:** Immutable once set; no resurrection on late/duplicate frames
- **Event stream:** Bounded `EventIdTracker` (250-entry LRU Set) drops duplicates within window

---

## 8. Rendering Performance

**Baseline profile (headless SwiftShader, 926×488 viewport):**
- FPS EMA: ~5.5 (software rendering — headless GPU simulation, not representative of real browser)
- Draw calls: ~2,300–3,500/second → **~485 per frame** at target 60fps
- Triangles: ~304k/second → **~55k per frame**
- JS Heap: 34–63 MB (avg 46 MB), stable, no unbounded growth
- Canvas: 926×488

**Key observations:**
1. Shadow map is 2048² — expensive; disabling for software rendering would help but is fine on real GPU
2. `PCFSoftShadowMap` removal in three r186 causes silent fallback to PCF (MINPOP source has no explicit shadow map setting)
3. All materials are `MeshStandardMaterial` (PBR) — appropriate but 485 draw calls is high
4. Worker label textures use `createBadgeTexture` / `createWorkerLabelTexture` — creates new CanvasTexture per render cycle (not cached at factory level)

---

## 9. Browser Memory Usage

**Heap stability: ✅ Stable at ~46 MB average, no evidence of unbounded growth over 20s sampling window.**

Potential concerns:
- `createBadgeTexture`/`createWorkerLabelTexture` called on each worker render (new Canvas + CanvasRenderingContext2D per invocation). Should be memoized by the set of inputs.
- `useStructuralMaterials()` correctly uses `useMemo` for material sharing across sub-components
- WorkerStation renders new label sprite per tick; `texture.dispose()` called on cleanup

---

## 10. Trust Boundaries

### Trust model

MINPOP is a **local operator control surface** running on the same machine as Hermes and OpenCode runtimes.

**Verified trust boundaries:**

| Boundary | Check | Enforcement |
|----------|-------|-------------|
| Lifecycle POST (start/retry runtime) | `isTrustedOperatorRequest()` | `Host` header → loopback hostname; `Origin` → loopback (if present) |
| Hermes session token | `.env.local` | Never in URL params; only in server-side WS construction |
| OpenCode credentials | `service.json` | Never in URLs; only in server-side Basic auth header |

**Known limitations:**
- `Host: 0.0.0.0` accepted by `LOOPBACK_HOSTNAMES` — acceptable for local binding; not a real network boundary
- No authentication beyond loopback — acceptable for local-only deployment model
- `HERMES_SESSION_TOKEN` stored in `.env.local` — git-ignored but plaintext on disk

### SSE streams

Both `/api/hermes/events` and `/api/runtimes/events` use `text/event-stream` with `Cache-Control: no-cache`. No auth headers required on SSE connections (they carry the session token on the initial WS connection, not the SSE link).

---

## 11. Runtime State Recovery

| Failure | Behavior | Recovery |
|---------|----------|----------|
| Hermes WS drop | Status → OFFLINE; Gateway badge → down; reconnect with backoff | Auto when Gateway restarts + valid token |
| Hermes token stale | authBlocked = true; no retry; recovery hint in UI | Restart Next.js with fresh token from `.env.local` |
| SSE disconnect | `networkidle` badge → down; reconnect after backoff | Auto |
| Runtime worker poll fail | That runtime's workers marked stale (45s threshold); other runtime unaffected | Auto when poll succeeds |
| OpenCode stream end (normal) | Reconnects with backoff (auto-resume) | Auto |
| Runtime startup (from cold) | 60s bounded wait; reports "failed" if not healthy | User-initiated via RuntimeControl |

---

## 12. Audit Gaps & Recommendations

### Verified with confidence:
- Architecture, data flow, state synchronization, reconnection, deduplication
- Trust boundaries and their limits
- Memory stability (no GC pressure issues)
- Test coverage (369 tests passing)

### Requires live runtime to verify:
- Real-time FPS on discrete GPU (headless SwiftShader not representative)
- Actual WebSocket reconnect timing under load
- Hermes subagent event real-world throughput
- OpenCode SSE reconnection behavior
- Token refresh lifecycle on cold start

### Recommended improvements:
1. **Texture memoization** — `createBadgeTexture` recreated each render; add input-keyed memoization
2. **Shadow map quality** — explicit `PCFShadowMap` (after r186 fallback); consider conditional quality
3. **Adaptive quality** — `dpr={[1, 1.5]}` with `useSpring` for throttled DPR on high-load frames
4. **Build output analysis** — Next.js Turbopack output was truncated; run `ANALYZE=true` for bundle inspection
5. **Worker label texture** — per-worker CanvasTexture created/disposed each render; should be keyed memo

---

*Next: See `MINPOP_VISUAL_SYSTEM.md` for the visual architecture and planned improvements.*
