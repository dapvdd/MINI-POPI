/**
 * Unified operational status vocabulary for the living office (Phase 3).
 *
 * MINPOP must represent real operational states without inventing activity.
 * This module derives a single, human-meaningful status for an agent entity
 * from the signals the runtimes actually emit:
 *
 *   - Hermes `AgentStatus` (the primary agent's turn lifecycle)
 *   - Hermes/OpenCode `WorkerStatus` (delegated subagents & sessions)
 *   - `PopiPresence` (SSE + Gateway link health)
 *
 * The vocabulary deliberately matches the mission-states operators care
 * about, but every branch maps FROM a verified signal — there is no
 * spontaneous state, no fabrication, and no status that implies activity
 * when the runtime does not substantiate it.
 *
 * Mapping rules (unchanged from the existing models):
 *   - Link health wins: with no SSE there is nothing to observe, so the
 *     entity is `disconnected` regardless of the last reported status.
 *   - A terminal worker is immutable; it is never resurrected into a busy
 *     state by a late frame.
 *   - "waiting-for-approval" is only derived from explicit approval/permission
 *     events the runtime exposes (OpenCode permission requests; Hermes when a
 *     permission event is observed) — never from silence.
 *   - `reviewing` is only used where the runtime reports a review phase
 *     (Hermes subagent progress summaries; OpenCode turn classification).
 */

import type { AgentStatus } from "../hermes/types";
import type { WorkerStatus } from "../hermes/workers";
import type { PopiPresence } from "../popi";

export type OperativeStatus =
  | "idle"
  | "planning"
  | "executing"
  | "waiting-for-approval"
  | "reviewing"
  | "failed"
  | "completed"
  | "disconnected"
  | "unknown";

/** Per-status presentation facts shared by DOM + 3D layers. */
export interface OperativeStatusVisual {
  label: string;
  color: string;
  /** Whether live work animation is substantiated for this status. */
  active: boolean;
  /** Coarse motion bucket for agent avatars. */
  motion: "idle" | "working" | "thinking" | "awaiting" | "settled" | "failed" | "off";
}

export const OPERATIVE_STATUS_VISUALS: Record<
  OperativeStatus,
  OperativeStatusVisual
> = {
  idle: {
    label: "idle",
    color: "#34d399",
    active: false,
    motion: "idle",
  },
  planning: {
    label: "planning",
    color: "#a78bfa",
    active: true,
    motion: "thinking",
  },
  executing: {
    label: "executing",
    color: "#38bdf8",
    active: true,
    motion: "working",
  },
  "waiting-for-approval": {
    label: "awaiting approval",
    color: "#fbbf24",
    active: false,
    motion: "awaiting",
  },
  reviewing: {
    label: "reviewing",
    color: "#fb923c",
    active: true,
    motion: "working",
  },
  failed: {
    label: "failed",
    color: "#ef4444",
    active: false,
    motion: "failed",
  },
  completed: {
    label: "completed",
    color: "#34d399",
    active: false,
    motion: "settled",
  },
  disconnected: {
    label: "disconnected",
    color: "#71717a",
    active: false,
    motion: "off",
  },
  unknown: {
    label: "unknown",
    color: "#71717a",
    active: false,
    motion: "off",
  },
};

export function getOperativeStatusVisual(
  status: OperativeStatus,
): OperativeStatusVisual {
  return OPERATIVE_STATUS_VISUALS[status] ?? OPERATIVE_STATUS_VISUALS.unknown;
}

/**
 * Map a Hermes primary `AgentStatus` to the unified vocabulary.
 * Link-presence derived `disconnected` must be decided OUTSIDE this function
 * (presence wins over status), so the caller composes:
 *
 *   `operativeStatusForAgent(agentStatus, presence)`
 */
export function operativeStatusForAgentStatus(
  status: AgentStatus,
): OperativeStatus {
  switch (status) {
    case "THINKING":
      return "planning";
    case "WORKING":
    case "TERMINAL":
      return "executing";
    case "USING_TOOL":
      return "executing";
    case "ERROR":
      return "failed";
    case "IDLE":
      return "idle";
    case "OFFLINE":
      return "disconnected";
    default:
      return "unknown";
  }
}

/**
 * Map a Hermes/OpenCode `WorkerStatus` to the unified vocabulary.
 * `waiting-for-approval` and `reviewing` are never derived from a worker
 * status that does not name them; Hermes uses `using_tool` (tool previews)
 * for tool-execution work, and no worker status implies an approval gate.
 */
export function operativeStatusForWorkerStatus(
  status: WorkerStatus,
): OperativeStatus {
  switch (status) {
    case "queued":
      return "idle";
    case "running":
      return "executing";
    case "thinking":
      return "planning";
    case "using_tool":
      return "executing";
    case "completed":
      return "completed";
    case "failed":
    case "error":
    case "timeout":
      return "failed";
    case "interrupted":
      return "completed";
    default:
      return "unknown";
  }
}

/**
 * Compose an agent status with presence into the single operative status.
 * Presence (link health) wins: no SSE means nothing can be truthfully
 * observed.
 */
export function operativeStatusForAgent(
  status: AgentStatus,
  presence: PopiPresence,
): OperativeStatus {
  if (presence === "sse-down" || presence === "gateway-down") {
    return "disconnected";
  }
  if (presence === "auth-error") {
    return "failed";
  }
  return operativeStatusForAgentStatus(status);
}

/**
 * Truthfully derive a worker's operative status, honouring staleness:
 * a stale (no longer substantiated) worker is `unknown`, never re-busied.
 * Optional approval signal: when `approvalPending` is true AND the worker is
 * not terminal, report `waiting-for-approval`.
 */
export function operativeStatusForWorker(
  status: WorkerStatus,
  options?: {
    stale?: boolean;
    approvalPending?: boolean;
  },
): OperativeStatus {
  if (options?.stale) {
    return "unknown";
  }
  if (
    options?.approvalPending &&
    status !== "completed" &&
    status !== "failed" &&
    status !== "error" &&
    status !== "timeout" &&
    status !== "interrupted"
  ) {
    return "waiting-for-approval";
  }
  return operativeStatusForWorkerStatus(status);
}

/**
 * Parse the OpenCode turn-phase vocabulary used by the event classifier
 * (`lib/opencode/turn.ts`) onto the operative status. Only maps phases the
 * classifier actually emits; anything else stays `null` so callers can
 * decline to guess.
 */
export type OpenCodeTurnPhase = "started" | "thinking" | "tool" | "completed" | "failed";

export function operativeStatusForOpenCodePhase(
  phase: OpenCodeTurnPhase,
): OperativeStatus {
  switch (phase) {
    case "started":
    case "tool":
      return "executing";
    case "thinking":
      return "planning";
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    default:
      return "unknown";
  }
}

/** Stable ordering of statuses for legend/list render (never changes order). */
export const OPERATIVE_STATUS_ORDER: readonly OperativeStatus[] = [
  "idle",
  "planning",
  "executing",
  "waiting-for-approval",
  "reviewing",
  "failed",
  "completed",
  "disconnected",
  "unknown",
];
