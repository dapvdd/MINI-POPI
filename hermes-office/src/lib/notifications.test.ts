import { describe, expect, it } from "vitest";
import {
  notificationReducer,
  notificationToneFor,
  NOTIFICATION_LIMIT,
  pruneNotifications,
  removeNotification,
  sortBySeverity,
  type OfficeNotification,
} from "./notifications";

const base = {
  tone: "info" as const,
  title: "Runtime",
  message: "ping",
};

describe("notificationReducer", () => {
  it("appends and returns a new array", () => {
    const state = notificationReducer([], { ...base, dedupeKey: "a" });
    expect(state).toHaveLength(1);
    expect(state[0].dedupeKey).toBe("a");
    expect(state[0].id).toMatch(/^notif-/);
  });

  it("dedupes by dedupeKey, refreshing the live entry", () => {
    const state = notificationReducer([], { ...base, dedupeKey: "a" });
    const again = notificationReducer(state, {
      ...base,
      dedupeKey: "a",
      tone: "error",
      message: "changed",
    });
    expect(again).toHaveLength(1);
    expect(again[0].message).toBe("changed");
    expect(again[0].tone).toBe("error");
  });

  it("bounded: never exceeds the limit", () => {
    let state: readonly OfficeNotification[] = [];
    for (let i = 0; i < NOTIFICATION_LIMIT + 5; i += 1) {
      state = notificationReducer(state, { ...base, dedupeKey: `k${i}` });
    }
    expect(state.length).toBe(NOTIFICATION_LIMIT);
  });
});

describe("pruneNotifications", () => {
  it("drops expired entries only when their ttl lapses", () => {
    const t0 = 1000;
    let state = notificationReducer([], { ...base, dedupeKey: "a", at: t0, ttlMs: 100 });
    state = notificationReducer(state, { ...base, dedupeKey: "b", at: t0, ttlMs: 100 });

    const atTime = pruneNotifications(state, t0 + 50);
    expect(atTime).toHaveLength(2);

    const later = pruneNotifications(state, t0 + 5000);
    expect(later).toHaveLength(0);
  });

  it("returns the same reference when nothing expired", () => {
    const state = notificationReducer([], { ...base, dedupeKey: "a", ttlMs: 0 });
    expect(pruneNotifications(state, Date.now() + 100000)).toBe(state);
  });
});

describe("removeNotification", () => {
  it("removes matching id, keeps order", () => {
    let state: readonly OfficeNotification[] = notificationReducer([], { ...base, dedupeKey: "a" });
    state = notificationReducer(state, { ...base, dedupeKey: "b" });
    const after = removeNotification(state, state[0]!.id);
    expect(after).toHaveLength(1);
    expect(after[0].dedupeKey).toBe("b");
  });
});

describe("sortBySeverity", () => {
  it("orders error before warn before success before info", () => {
    const state = notificationReducer([], { ...base, dedupeKey: "info", tone: "info" });
    const withWarn = notificationReducer(state, { ...base, dedupeKey: "warn", tone: "warn" });
    const withErr = notificationReducer(withWarn, { ...base, dedupeKey: "err", tone: "error" });
    const sorted = sortBySeverity(withErr);
    expect(sorted[0].tone).toBe("error");
    expect(sorted[1].tone).toBe("warn");
    expect(sorted[2].tone).toBe("info");
  });
});

describe("notificationToneFor", () => {
  it("maps ok/error to tones", () => {
    expect(notificationToneFor({})).toBe("info");
    expect(notificationToneFor({ ok: false })).toBe("warn");
    expect(notificationToneFor({ error: true })).toBe("error");
  });
});
