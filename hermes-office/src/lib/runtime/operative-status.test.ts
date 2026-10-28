import { describe, expect, it } from "vitest";
import {
  getOperativeStatusVisual,
  operativeStatusForAgent,
  operativeStatusForAgentStatus,
  operativeStatusForOpenCodePhase,
  operativeStatusForWorker,
  operativeStatusForWorkerStatus,
  OPERATIVE_STATUS_ORDER,
  OPERATIVE_STATUS_VISUALS,
} from "./operative-status";
import type { AgentStatus } from "../hermes/types";
import type { WorkerStatus } from "../hermes/workers";
import type { PopiPresence } from "../popi";

const ALL_AGENT_STATUSES: AgentStatus[] = [
  "OFFLINE",
  "IDLE",
  "THINKING",
  "WORKING",
  "USING_TOOL",
  "TERMINAL",
  "ERROR",
];

const ALL_WORKER_STATUSES: WorkerStatus[] = [
  "queued",
  "running",
  "thinking",
  "using_tool",
  "completed",
  "failed",
  "error",
  "timeout",
  "interrupted",
];

const ALL_PRESENCES: PopiPresence[] = [
  "online",
  "gateway-down",
  "sse-down",
  "auth-error",
];

describe("operative-status vocabulary", () => {
  it("has a complete visual table with no gaps", () => {
    expect(OPERATIVE_STATUS_ORDER).toHaveLength(9);
    for (const status of OPERATIVE_STATUS_ORDER) {
      expect(OPERATIVE_STATUS_VISUALS[status]).toBeDefined();
      expect(getOperativeStatusVisual(status).label.length).toBeGreaterThan(0);
    }
  });

  it("never invents a busy status from silence", () => {
    // An unknown status must map to the honest fallback, never "executing".
    expect(operativeStatusForAgentStatus("OFFLINE")).toBe("disconnected");
    expect(getOperativeStatusVisual(operativeStatusForAgentStatus("OFFLINE")).active).toBe(false);
  });
});

describe("operativeStatusForAgentStatus", () => {
  it("maps every Hermes agent status to exactly one operative status", () => {
    for (const status of ALL_AGENT_STATUSES) {
      const mapped = operativeStatusForAgentStatus(status);
      expect(OPERATIVE_STATUS_ORDER).toContain(mapped);
    }
  });

  it("maps work states to executing, never idle", () => {
    for (const status of ["WORKING", "TERMINAL", "USING_TOOL"] as AgentStatus[]) {
      expect(operativeStatusForAgentStatus(status)).toBe("executing");
    }
  });

  it("maps thinking to planning", () => {
    expect(operativeStatusForAgentStatus("THINKING")).toBe("planning");
  });

  it("maps error to failed and idle to idle", () => {
    expect(operativeStatusForAgentStatus("ERROR")).toBe("failed");
    expect(operativeStatusForAgentStatus("IDLE")).toBe("idle");
  });
});

describe("operativeStatusForWorkerStatus", () => {
  it("maps every worker status exactly once", () => {
    for (const status of ALL_WORKER_STATUSES) {
      const mapped = operativeStatusForWorkerStatus(status);
      expect(OPERATIVE_STATUS_ORDER).toContain(mapped);
    }
  });

  it("never maps a tool-using worker to idle", () => {
    expect(operativeStatusForWorkerStatus("using_tool")).toBe("executing");
  });

  it("maps thinking to planning and running to executing", () => {
    expect(operativeStatusForWorkerStatus("thinking")).toBe("planning");
    expect(operativeStatusForWorkerStatus("running")).toBe("executing");
  });

  it("does NOT derive waiting-for-approval from a bare worker status", () => {
    // No worker status implies an approval gate; an optional explicit signal
    // must be provided before that status may be reported.
    for (const status of ALL_WORKER_STATUSES) {
      expect(operativeStatusForWorkerStatus(status)).not.toBe("waiting-for-approval");
    }
  });
});

describe("operativeStatusForAgent (presence composition)", () => {
  it.each(ALL_PRESENCES)("handles presence %s", (presence) => {
    const mapped = operativeStatusForAgent("WORKING", presence);
    expect(OPERATIVE_STATUS_ORDER).toContain(mapped);
  });

  it("presence wins: a down link can never look like executing", () => {
    for (const presence of ["sse-down", "gateway-down"] as PopiPresence[]) {
      expect(operativeStatusForAgent("WORKING", presence)).toBe("disconnected");
    }
  });

  it("auth rejection maps to failed, not disconnected", () => {
    expect(operativeStatusForAgent("WORKING", "auth-error")).toBe("failed");
  });

  it("online presence lets the real status through", () => {
    expect(operativeStatusForAgent("THINKING", "online")).toBe("planning");
    expect(operativeStatusForAgent("IDLE", "online")).toBe("idle");
  });
});

describe("operativeStatusForWorker (staleness + approval)", () => {
  it("stale workers are unknown, never re-busied", () => {
    expect(
      operativeStatusForWorker("running", { stale: true }),
    ).toBe("unknown");
    expect(
      operativeStatusForWorker("using_tool", { stale: true }),
    ).toBe("unknown");
  });

  it("approval pending surfaces only for non-terminal workers", () => {
    expect(
      operativeStatusForWorker("running", { approvalPending: true }),
    ).toBe("waiting-for-approval");
    expect(
      operativeStatusForWorker("completed", { approvalPending: true }),
    ).toBe("completed");
    expect(
      operativeStatusForWorker("failed", { approvalPending: true }),
    ).toBe("failed");
  });

  it("no approval flag means no approval status, even for live workers", () => {
    expect(operativeStatusForWorker("running")).toBe("executing");
  });
});

describe("operativeStatusForOpenCodePhase", () => {
  it("maps every classifier phase", () => {
    expect(operativeStatusForOpenCodePhase("started")).toBe("executing");
    expect(operativeStatusForOpenCodePhase("tool")).toBe("executing");
    expect(operativeStatusForOpenCodePhase("thinking")).toBe("planning");
    expect(operativeStatusForOpenCodePhase("completed")).toBe("completed");
    expect(operativeStatusForOpenCodePhase("failed")).toBe("failed");
  });
});
