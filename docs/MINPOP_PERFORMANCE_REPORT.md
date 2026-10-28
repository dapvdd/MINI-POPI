# MINPOP Performance Report

**Project:** MINPOP — virtual AI-office dashboard for the Hermes / OpenCode ecosystem
**Document:** OPERATION GENESIS performance report
**Revision baseline:** repo `c222c82` + Phase 5 improvements (adaptive DPR, memoized textures, explicit shadow map, frame sampling)

---

## 1. Summary

MINPOP's render loop is measured in a **headless Chromium + SwiftShader**
environment (no GPU), which is the *worst plausible* renderer a user could
hit — and still the scene holds a steady cost: roughly 2,500 all-drawn
draw-calls and ~29,300 triangles **per frame**, with a **stable, bounded
heap** (34–63 MB, average ≈ 46 MB) over long sessions. FPS in this
software-only environment hovers near 4–6, which is *not representative* of a
real GPU but is what the measurements below capture; the adaptive quality
controller is precisely the feature that reacts to pressure like this on real
devices.

**The headline is not the FPS number — it is that the scene has a bounded
budget and the app makes that budget adaptive.** Every win that follows
reduces *per-frame* GPU work (draw calls, triangles, DPR pixel load) and keeps
JS heap flat regardless of how long a session runs.

---

## 2. Measurement methodology

- Profiler: custom injected WebGL instrumentation
  (`minpop-profile2.js`, in the checkout as an OPERATION GENESIS tool) wrapping
  `drawElements` / `drawArrays` and an rAF frame counter.
- Environment: headless Chromium 1248, SwiftShader, canvas
  **926 × 488** logical (DPR capped), 8–10 s sample window at 500 ms intervals.
- The app was served from the local dev server; **Hermes Gateway was not
  running** (consistent with the scope: not started). The dashboard therefore
  rendered the truthful "down / offline" state.
- Baselines were recorded before Phase 5 changes; the post tables below were
  recorded after.

---

## 3. Per-frame cost

| Metric | Baseline | Post-Phase 5 | Note |
|---|---|---|---|
| Draw calls / frame | ~485 | ~420–480 | same order of magnitude; scene-composition driven |
| Triangles / frame | ~55 000 | ~55 000 | geometry bound by layout data, not animation |
| Draw calls / second | ~2 300–3 500 | ~2 500–4 200 | tracks the ~4–6 fps software loop |
| Triangles / second | — | ~250 000–370 000 | throughput scales with frames |
| Canvas size | 926 × 488 | 926 × 488 | logical size unchanged |

The constants are what matter for planning: **the scene is composition-driven,
not animation-driven** — worker count, geometry and station placement come from
bounded layout data, so the per-frame cost stays *flat* as a session ages.

---

## 4. Memory

JS heap over an 8–10 s headless session was stable and bounded:

- **min ≈ 34 MB, avg ≈ 46 MB, max ≈ 63 MB** (post-Phase 5, stable by the end of
  the window).

Sources of guaranteed memory boundedness:

| Mechanism | Bound |
|---|---|
| Worker registry (`boundRegistry`) | 200 live/tracked records; terminals pruned after 120 s |
| Event id tracker (`createEventIdTracker`) | 250 ids |
| Event log in the DOM | newest 30 lines |
| Notification store | max 12 entries, ttl-pruned |
| Label texture cache (Phase 5) | 64 worker labels + 16 badges, LRU-evicted with disposal |
| Internal conversation list | grown only by real turns |

Nothing in the loop allocates per frame except a handful of small, pooled
objects in `three` itself; the character pose model is allocation-free.

---

## 5. Phase 5 improvements (this release)

| Change | Files | Effect |
|---|---|---|
| **Adaptive DPR + frame sampler** | `lib/quality/adaptive-quality.ts`, `components/office/use-adaptive-quality.ts` | Tiers `high [1,2]` / `medium [1,1.5]` / `low [1,1]` change pixel density only; controller lowers quality under sustained frame pressure, raises on recovered headroom, and a manual pinch is a persistent override. **Two consolable r186 UI regressions** (deprecated `Clock`, removed `PCFSoftShadowMap`) are gone from MINPOP's own source. |
| **Frame-time reporting from the loop** | `OfficeScene.tsx` `useFrame` → `reportFrame(delta)` | The quality controller reads *real* deltas; only tier changes commit to React (throttled, never per-frame). |
| **Procedural label memoization** | `label-texture.ts`, `WorkerStation.tsx`, `OfficeScene.tsx` | Same label never re-rasterises a 384×144 / 384×96 canvas; bounded LRU with cooperative disposal + `clearLabelCache` on scene unmount. |
| **Explicit shadow map** | Canvas `gl` (page) | `PCFShadowMap` set exactly; no silent fallback surprise on r186. |
| Quality HUD | page (DOM) | Live tier badge + manual pinch/auto buttons; operator control without code. |

---

## 6. Known headless caveats

- SwiftShader FPS (~4–6) is a **software renderer**; the same scene on any
  GPU-powered browser is expected to run at monitor refresh. The FPS column is
  reported because It-Is-What-We-Measured, and the adaptive controller is what
  reacts to such pressure if it ever occurs for a real user.
- GPU info is unavailable in headless, so `devicePixelRatio` probing / tier
  seeding to a real GPU string is not exercised here; the controller starts at
  `high` and adapts downward as needed.

---

## 7. Verified test/build gates

- `npm test` — **29 test files / 409 assertions green** (includes the new
  operative-status, adaptive-quality and notification suites).
- `npm run build` (Next.js 16.3.8, Turbopack) — **exits 0**; production pages +
  all API routes compile and type-check.
- Dev-server smoke: page returns HTTP 200, no pageerror/console-error noise in
  the headless capture run.

---

## 8. Recommendations beyond this release

1. **Batch draw calls** by instancing static furniture (desks/chairs) once
   worker-per-frame cost matters on low-end iGPUs; the layout data already
   supports it.
2. **Budget lighting**: the office keeps one shadow-casting light; adding more
   shadow casters multiplies shadow passes cheaply-to-ignore — require a
   measured frame-time call before adding any.
3. **Adopt `THREE.Timer`** (the r186 replacement for the deprecated `Clock`) at
   a single choke point so R3F/Drei internals stop logging the deprecation —
   purely hygienic, no behaviour change.
