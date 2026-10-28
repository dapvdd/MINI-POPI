/**
 * Lightweight in-app notification system (Phase 6).
 *
 * MINPOP surfaces operational events (worker completion/failure, runtime link
 * loss, turn completion) as short-lived, severity-tagged notifications. The
 * store is browser-side, bounded, and pure enough to unit-test without a DOM:
 *
 *   - Bounded history (ring buffer), so a long session cannot grow memory.
 *   - Deduplication by stable `dedupeKey` so a replayed SSE frame cannot
 *     create a second notification for the same worker completion.
 *   - Severity-to-tone mapping for presentation (neutral/info/warn/error).
 *   - The store itself is a tiny external store suitable for
 *     `useSyncExternalStore`.
 */

export type NotificationTone = "info" | "success" | "warn" | "error";

export interface OfficeNotification {
  id: string;
  /** Stable identity for dedup; may be the same across several notifications
   *  only while at most one lives in the queue per key. */
  dedupeKey: string;
  tone: NotificationTone;
  title: string;
  message: string;
  /** Wall-clock time the notification was created. */
  at: number;
  /** Auto-dismiss after this many ms; 0 = sticky. */
  ttlMs: number;
}

export const NOTIFICATION_LIMIT = 12;

let nextId = 0;

function monotonicId(): number {
  nextId += 1;
  return nextId;
}

export interface NotificationInput {
  dedupeKey: string;
  tone: NotificationTone;
  title: string;
  message: string;
  at?: number;
  ttlMs?: number;
}

/**
 * Pure reducer for the notification list. Returns a new array only when
 * something changed (so React can skip renders) and enforces the bound.
 */
export function notificationReducer(
  state: readonly OfficeNotification[],
  input: NotificationInput,
): readonly OfficeNotification[] {
  const at = input.at ?? Date.now();
  const ttlMs = input.ttlMs ?? 6000;

  // Dedupe: if the same key already has a live entry, refresh it instead of
  // stacking duplicates (e.g. a replayed completion frame).
  const existing = state.find((n) => n.dedupeKey === input.dedupeKey);
  if (existing) {
    return state.map((n) =>
      n.dedupeKey === input.dedupeKey
        ? { ...n, ...input, id: n.id, at, ttlMs }
        : n,
    );
  }

  const next: OfficeNotification = {
    id: `notif-${monotonicId()}`,
    dedupeKey: input.dedupeKey,
    tone: input.tone,
    title: input.title,
    message: input.message,
    at,
    ttlMs,
  };

  const appended = [...state, next];
  return appended.length > NOTIFICATION_LIMIT
    ? appended.slice(appended.length - NOTIFICATION_LIMIT)
    : appended;
}

/**
 * Drop expired notifications (ttlMs elapsed and > 0). Pure; returns the same
 * array reference when nothing expired.
 */
export function pruneNotifications(
  state: readonly OfficeNotification[],
  now: number,
): readonly OfficeNotification[] {
  const alive = state.filter(
    (n) => n.ttlMs === 0 || now - n.at < n.ttlMs,
  );
  return alive.length === state.length ? state : alive;
}

export function removeNotification(
  state: readonly OfficeNotification[],
  id: string,
): readonly OfficeNotification[] {
  const next = state.filter((n) => n.id !== id);
  return next.length === state.length ? state : next;
}

/** Severity ranking used for ordering (most severe first). */
const TONE_ORDER: Record<NotificationTone, number> = {
  error: 0,
  warn: 1,
  success: 2,
  info: 3,
};

export function sortBySeverity(
  state: readonly OfficeNotification[],
): readonly OfficeNotification[] {
  const copy = [...state];
  copy.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
  return copy;
}

export function notificationToneFor(opts: {
  ok?: boolean;
  error?: boolean;
}): NotificationTone {
  if (opts.error) return "error";
  if (opts.ok === false) return "warn";
  return "info";
}
