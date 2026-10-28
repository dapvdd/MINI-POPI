"use client";

/**
 * Notification toasts for the living office (Phase 6).
 *
 * Consumes the pure notification store (`lib/notifications.ts`) through
 * `useSyncExternalStore`. Rendering is deliberately DOM-only (no R3F): toasts
 * overlay the viewport, respect `prefers-reduced-motion`, are focusable, and
 * expose an aria-live region for screen readers while staying out of the 3D
 * scene.
 */

import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  notificationReducer,
  pruneNotifications,
  removeNotification,
  type NotificationInput,
  type OfficeNotification,
} from "@/lib/notifications";
import { usePrefersReducedMotion } from "./office/use-prefers-reduced-motion";

type Listener = () => void;

let notifications: readonly OfficeNotification[] = [];
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

/** Subscribe to the notification feed (external store contract). */
function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): readonly OfficeNotification[] {
  return notifications;
}

/** Public push API used by the page to raise operational notifications. */
export function notify(input: NotificationInput): void {
  notifications = notificationReducer(notifications, input);
  emit();
}

/** Drop a single notification. */
export function dismiss(id: string): void {
  notifications = removeNotification(notifications, id);
  emit();
}

/** Clear everything (e.g. on "clear" or unmount). */
export function clearNotifications(): void {
  notifications = [];
  emit();
}

const TONE_STYLE: Record<string, string> = {
  info: "border-cyan-500/40 bg-cyan-950/40 text-cyan-100",
  success: "border-emerald-500/40 bg-emerald-950/40 text-emerald-100",
  warn: "border-amber-500/40 bg-amber-950/40 text-amber-100",
  error: "border-red-500/50 bg-red-950/50 text-red-100",
};

const TONE_ICON: Record<string, string> = {
  info: "ℹ",
  success: "✓",
  warn: "⚠",
  error: "✕",
};

export function NotificationCenter() {
  const feed = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const reducedMotion = usePrefersReducedMotion();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Prune expired toasts on a low-frequency interval.
  useEffect(() => {
    if (reducedMotion) return;
    timer.current = setInterval(() => {
      const before = notifications;
      notifications = pruneNotifications(before, Date.now());
      if (notifications !== before) emit();
    }, 1500);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [reducedMotion]);

  if (feed.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed right-4 top-16 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {feed.map((notification) => (
        <div
          key={notification.id}
          data-notification
          data-tone={notification.tone}
          className={`pointer-events-auto flex items-start gap-2 rounded-xl border px-3 py-2 shadow-xl backdrop-blur-md ${TONE_STYLE[notification.tone]}`}
        >
          <span
            aria-hidden
            className="mt-0.5 text-xs leading-none"
          >
            {TONE_ICON[notification.tone]}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider">
              {notification.title}
            </div>
            {notification.message ? (
              <div className="mt-0.5 whitespace-pre-wrap break-words text-[11px] leading-snug opacity-90">
                {notification.message}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dismiss(notification.id)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded border border-current/30 px-1.5 text-[10px] opacity-60 transition hover:opacity-100"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

/** Convenience builders so the page never hand-crafts payloads. */
export function notifyWorkerDone(worker: { title: string }, ok: boolean): void {
  notify({
    dedupeKey: `worker-done:${worker.title}`,
    tone: ok ? "success" : "error",
    title: ok ? "Worker complete" : "Worker failed",
    message: worker.title,
    ttlMs: ok ? 5000 : 8000,
  });
}

export function notifyLinkChange(label: string, up: boolean): void {
  notify({
    dedupeKey: `link:${label}`,
    tone: up ? "success" : "warn",
    title: `${label} ${up ? "connected" : "disconnected"}`,
    message: up
      ? "Runtime link restored."
      : "Runtime link lost; reconnecting.",
    ttlMs: up ? 4000 : 0,
  });
}

export function notifyTurnComplete(ok: boolean): void {
  notify({
    dedupeKey: `turn:${Date.now()}`,
    tone: ok ? "success" : "warn",
    title: ok ? "Turn completed" : "Turn finished with errors",
    message: "",
    ttlMs: 4000,
  });
}
