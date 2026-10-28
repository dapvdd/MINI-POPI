"use client";

/**
 * Adaptive quality hook for the R3F Canvas (Phase 5).
 *
 * Creates a `QualityController` and exposes:
 *   - `dpr` for the Canvas (numeric or range based on tier),
 *   - `frameloop` control (suspended while hidden),
 *   - a `reportFrame(delta)` function to feed the sampler from `useFrame`,
 *   - the current tier for the HUD badge,
 *   - `pinch()` / `release()` for the operator.
 *
 * The controller holds decision state in a ref so per-frame updates never
 * cause React re-renders; only tier *changes* (rare, throttled) commit to
 * state.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createFrameSampler,
  createQualityController,
  type QualityDecision,
  type QualityTier,
} from "@/lib/quality/adaptive-quality";

export function useAdaptiveQuality(initialTier: QualityTier = "high") {
  const controllerRef = useRef(createQualityController(initialTier));
  const [decision, setDecision] = useState<QualityDecision>(
    controllerRef.current.decision,
  );

  const commit = useCallback((d: QualityDecision) => {
    const prev = controllerRef.current.decision;
    if (prev.tier !== d.tier || prev.renderScale !== d.renderScale) {
      setDecision(d);
    }
  }, []);

  // Re-bind the observe path so tier changes commit to React only when they
  // actually change (rare, throttled).
  const samplerRef = useRef(createFrameSampler());

  const reportFrame = useCallback((delta: number) => {
    const sample = samplerRef.current.sample(delta);
    const target = controllerRef.current.observe(sample);
    // Throttle React commits: only update state when the tier flips. The
    // controller returns a decision object each frame; compare tier.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    commit(target);
  }, [commit]);

  useEffect(() => {
    // Reset on unmount not needed; controller is per-instance.
  }, []);

  const pinch = useCallback(() => {
    const d = controllerRef.current.pinch();
    commit(d);
  }, [commit]);

  const release = useCallback(() => {
    const d = controllerRef.current.release();
    commit(d);
  }, [commit]);

  return {
    dpr: decision.dpr,
    tier: decision.tier as QualityTier,
    renderScale: decision.renderScale,
    decision,
    reportFrame,
    pinch,
    release,
  };
}

/** Feed the sampler from inside the scene (`useFrame`). */
export const FRAME_REPORT_INTERVAL = 1; // report every frame
