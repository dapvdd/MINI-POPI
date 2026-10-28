# MINPOP Visual System

**Project:** MINPOP — virtual AI-office dashboard for the Hermes / OpenCode ecosystem
**Document:** the visual system (palette, layout, character, motion, camera, DOM chrome)
**Revision baseline:** repo `c222c82` + OPERATION GENESIS refinements
**Status:** matches the working checkout (`hermes-office`) as of this audit

---

## 1. Principles

MINPOP's visuals exist to make *real runtime state legible* without inventing
any. Five rules govern every pixel:

1. **Truth over spectacle** — a status may only look busy when the runtime
   substantiates it. Stale workers are dimmed, not re-animated.
2. **One model, both layers** — the DOM and the 3D scene read the same colour
   tables, so a light in the Activity list and a light on a 3D bot agree.
3. **Determinism** — layout, zoning, workstation assignment and the character's
   autonomous activities are pure functions of verified inputs; nothing is
   placed or animated by luck (or by random numbers) that could be tested.
4. **Economy by design** — where a cheaper construction was possible it was
   chosen up front (procedural textures, shared materials, memoized stations)
   instead of adding re-performance passes per release.
5. **Reduced-motion not hostile-motion** — the scene respects
   `prefers-reduced-motion` everywhere and never halts the data read-out.

---

## 2. Palette

Dark navy/charcoal with electric-cyan structure, one violet fill and a single
warm amber family. Deliberately avoids near-black values so every surface stays
readable under the key light.

| Role | Color | Hex | Used for |
|---|---|---|---|
| Background | deep navy | `#0b1526` | scene background |
| Floor / wall | charcoal | `#1d2537` / `#232c3f` | primary masses |
| Structure | slate blue | `#2c3854` / `#3d4c6d` | panels, trim, desk edge |
| Accent (cyan) | electric cyan | `#22d3ee` / `#38bdf8` | Popi, LEDs, key light |
| Violet fill | violet | `#8b5cf6` | collaboration zone |
| Warm family | amber | `#fbbf24` / `#fcd34d` | human-life accents |
| Plant green | sage | `#34d399` / `#1f9d6b` | vegetation, lounge |
| Metal | steel blue | `#28304a` / `#4a567a` | frames, hardware |
| Paper | zinc | `#e4e4e7` | documents, whiteboard |
| Error | red | `#ef4444` | failure surfaces |

**Semantic status colours** (shared between DOM and 3D):

| Status | Colour |
|---|---|
| queued / idle | `#71717a` |
| running / executing | `#38bdf8` (sky) |
| thinking / planning | `#a78bfa` (violet) |
| using tool | `#fb923c` (orange) |
| completed | `#34d399` (emerald) |
| failed / error | `#ef4444` (red) |
| timeout | `#fbbf24` |
| interrupted | `#a1a1aa` |

Primary `AgentStatus` shell and the unified `OperativeStatus` use the same
families, so `WORKING` ⇒ `executing` ⇒ sky everywhere.

---

## 3. World layout (`src/lib/office.ts`)

Data-driven world, pure of three.js. Floor 32×22 centred at (0,0,2), back wall
at z −9, left wall at x −13, right enclosing wall at x 15.5, ceiling y 4.8.

| Region | Placement |
|---|---|
| Popi workstation | world origin, anchored `POPI_WORKSTATION` |
| Worker floor | 18 physical desks, three rows of six, nearest-first; capped by `MAX_WORKER_WORKSTATIONS`; overflow reported as `+N more` badge |
| Server rack | infrastructure pocket at (0.8, 0, −8.55), flush against back wall |
| Zones | Primary · Open Workspace · Collaboration · Lounge · Infrastructure (data-driven footprints + hanging signs) |
| Furniture | collab table + 6 chairs + whiteboard; lounge sofa/table/plants/cooler |
| Partitions | three low dividers with a clear central walkway to Popi |

Layout is **testable data**: `assignWorkerWorkstations` proves desks never
overlap and stay in-room; `zoneAt` resolves any point to a zone; props are
verified against the room bounds — not eyeballed.

---

## 4. The character ("Popi")

- Rig scale `POPI_SCALE = 1.34` — she reads as the focal point of the room, not
  an ornament behind a four-metre desk.
- Standing anchor at floor; seated anchor `POPI_SEAT_ANCHOR = [-0.1, 0.27, 0.47]`
  puts her hips on the cushion for every seated behaviour.
- Behaviour state machine (`lib/popi-behavior.ts`) is pure and deterministic:
  no timers that can leak, no per-frame randomness, no React involvement. It
  owns locomotion and an **integer counter with cooldowns** selects autonomous
  activities, so a unit test can prove she never repeats, locks up or escapes
  her bounds.
- Pose target hands a single harness to the render component.
- Colour comes from `getBodyColor(status)`; the StatusLight uses
  `getPointLightIntensity` with presence so an offline agent cools to terminal
  grey.

---

## 5. Motion model

`WorkerMotion` buckets: `dormant | working | thinking | tool | settled | failed`.

**Truthful animation rule:** `active` is a distinct flag — only live work
animates. Terminal workers are `settled`/`failed`, and a **stale** worker flips to
`dormant` because the office only animates what the runtime substantiates.

Terminal workers stay rendered for `WORKER_TERMINAL_TTL_MS` (30 s) then leave
the 3D scene while the Activity list keeps full history.

Reduced motion: pose helpers collapse to a single stable frame (no oscillation),
structural lights hold a static value, and DOM transitions drop.

---

## 6. Camera

- Target between Popi and her workstation: `CAMERA_TARGET = [0, 1.15, 0.7]`,
  elevated direction `(0.72, 1.25, 1.05)` normalized so desks, monitors, workers
  and the walkable floor read together.
- Elevated fallback camera before the rig takes over: `(6.2, 9.4, 8.9)` fov 50.
- Framing distance `computeFramingDistance(aspect, extent)` keeps the room
  fitting narrow and wide screens alike.
- OrbitControls with zoom-in/out, reset and wheel-zoom opt-in toolbar.

---

## 7. Lighting

Lighting answers to a shared atmosphere model (`lib/environment.ts`):

- Ambient + hemisphere base, one key directional (the **only** shadow caster).
- **StatusLight** at Popi (point light, colour/intensity from real status +
  presence) with a cyan rim + violet bounce pair that breathe on the atmosphere
  mood.
- Under reduced motion the breath holds a single static value.
- In "phantom" visor mode the room cools to terminal cyan and the violet bounce
  drops away.
- `PCFShadowMap` is set explicitly (the old `PCFSoftShadowMap` is removed in
  r186 and silently fell back to PCF — now it is deliberate).

---

## 8. DOM chrome

| Piece | Role |
|---|---|
| Header | LIVING AI OFFICE · MINPOP branding + status & link badges |
| Status badge | live `AgentStatus` with its semantic colour |
| Link badges | Gateway / SSE up-down |
| Activity panel | live fields (gateway, tool, command, output, latest response, workers) |
| Worker list | colour dot, runtime pill, kind, activity, stale flag; select → detail + interrupt |
| Event stream | unified runtime events, de-duplicated, newest first |
| Conversation | prompt/response turns per runtime, error states, pending states |
| Composer | runtime target (Hermes / OpenCode), hint, send, run-test |
| Notifications (Phase 6) | severity-tagged toasts, deduped, ttl-bounded, aria-live, reduced-motion aware |
| Quality HUD (Phase 5) | live render tier + manual pinch / auto release |
| Visor toggle | opt out of the "terminal phantom" effect |

---

## 9. Origins

- Layout data: `src/lib/office.ts` (pure, unit-tested).
- Status visuals: `src/lib/worker-visuals.ts`, `src/lib/popi.ts`,
  `src/lib/runtime/operative-status.ts` (pure, tested).
- Character behaviour + pose: `src/lib/popi-behavior.ts`,
  `src/lib/popi-behavior-pose.ts` (pure, tested).
- Scene graph: `src/components/office/OfficeScene.tsx` (R3F) + per-entity
  components (`WorkerStation`, `Workstation`, `Room`, `Zones`, `ServerRack`,
  `PopiSpeechBubble`, `NotificationCenter`).
- Label sprites: `src/components/office/label-texture.ts` (procedural Canvas
  textures, Phase 5 memoized).

---

## 10. Performance guardrails baked into the visual system

- Procedural label textures are **memoized** (bounded LRU) — the same label
  never re-rasterises (Phase 5).
- Adaptive DPR via the quality controller: tiers change pixel density only,
  never scene content; a manual pinch is a persistent override auto-tuning
  cannot silently undo (Phase 5).
- Terminal workers are retained on a TTL then removed; the worker registry is
  bounded at 200 records / 120 s terminal retention.
- `memo` on `WorkerStation` + frozen slot specs keep React from churning
  stations on unrelated updates.
