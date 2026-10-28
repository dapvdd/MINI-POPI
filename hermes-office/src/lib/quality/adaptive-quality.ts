/**
 * Adaptive quality controller for the living office (Phase 5).
 *
 * Measures real render-loop cost and adjusts GPU work so the scene stays
 * interactive without exploding on weak/software devices:
 *
 *   - `quality` tiers change DPR (pixel density) only — never scene content,
 *     so the visual model is identical across tiers, only sharper/leaner.
 *   - The controller is reactive: it lowers quality before the frame time
 *     becomes a slideshow, and raises it again once headroom returns.
 *   - `pinch()` is a persistent manual override (user asked for less work);
 *     only `release()` clears it, so auto-tuning never overrides the operator.
 *   - Auto-tuning is throttled: the first pressure hit drops one tier
 *     responsively, further drops need a cooldown so one bad frame never
 *     cascades into a quality free-fall.
 */

/**
 * A single captured frame-time sample.
 */
export interface FrameSample {
  /** EMA of real wall-clock frame time, in ms. */
  frameMs: number;
  /** Cumulative frames dropped since the sampler was reset. */
  dropped: number;
  at: number;
}

export interface QualityDecision {
  tier: "low" | "medium" | "high";
  /** Recommended canvas device-pixel-ratio. */
  dpr: [number, number] | number;
  /** Fractional render scale applied by the render loop when needed. */
  renderScale: number;
  /** Why the current tier is in effect (operational transparency). */
  reason: string | null;
  /** True while a manual pinch override is in effect. */
  pinned: boolean;
}

/** Tuning constants (measured, conservative). */
export const QUALITY_TUNING = {
  /** Below this average frame time we have headroom to upscale. */
  headroomFrameMs: 9,
  /** Above this we must downscale (about 18fps). */
  pressureFrameMs: 28,
  /** Consecutive good samples required before auto-raising one tier. */
  raiseCooldownSamples: 6,
  /** Samples between consecutive auto-drops, so pressure cannot cascade. */
  dropCooldownSamples: 2,
} as const;

export type QualityTier = QualityDecision["tier"];

const TIERS: Record<QualityTier, { dpr: [number, number] | number; renderScale: number }> = {
  high: { dpr: [1, 2], renderScale: 1 },
  medium: { dpr: [1, 1.5], renderScale: 0.85 },
  low: { dpr: [1, 1], renderScale: 0.7 },
};

function tierAfter(tier: QualityTier, dir: 1 | -1): QualityTier {
  const order: QualityTier[] = ["low", "medium", "high"];
  const idx = order.indexOf(tier) + dir;
  return order[Math.max(0, Math.min(order.length - 1, idx))];
}

export interface QualityController {
  /** The active decision (live object; read-only fields). */
  readonly decision: QualityDecision;
  /** Observe one frame sample; may change the decision. */
  observe(sample: FrameSample): QualityDecision;
  /** Persistent manual override to a lower tier (never auto-raised). */
  pinch(): QualityDecision;
  /** Clear the manual override and let auto-tuning resume from current tier. */
  release(): QualityDecision;
}

export function createQualityController(
  initialTier: QualityTier = "high",
): QualityController {
  let tier: QualityTier = initialTier;
  let pinned = false;
  // Annotate as plain number — the tuning constants are `as const`, which
  // would otherwise narrow these to the literal types 6 and 2 respectively.
  let good: number = 0;
  let sinceDrop: number = QUALITY_TUNING.dropCooldownSamples;
  let lastDropped: number = 0;
  let reason: string | null = null;

  const build = (nextTier: QualityTier): QualityDecision => ({
    tier: nextTier,
    dpr: TIERS[nextTier].dpr,
    renderScale: TIERS[nextTier].renderScale,
    reason,
    pinned,
  });

  let decision: QualityDecision = build(initialTier);

  return {
    get decision() {
      return decision;
    },

    observe(sample: FrameSample): QualityDecision {
      const pressure =
        sample.frameMs >= QUALITY_TUNING.pressureFrameMs ||
        sample.dropped - lastDropped > 2;
      lastDropped = sample.dropped;

      if (pressure && !pinned) {
        good = 0;
        sinceDrop += 1;
        if (tier !== "low" && sinceDrop >= QUALITY_TUNING.dropCooldownSamples) {
          tier = tierAfter(tier, -1);
          sinceDrop = 0;
          reason = `frame time ${Math.round(sample.frameMs)}ms exceeded budget`;
          decision = build(tier);
        }
      } else if (!pressure && !pinned) {
        sinceDrop = Math.max(0, sinceDrop - 1);
        good += 1;
        if (tier !== "high" && good >= QUALITY_TUNING.raiseCooldownSamples) {
          tier = tierAfter(tier, 1);
          good = 0;
          reason = "recovered headroom";
          decision = build(tier);
        }
      }

      return decision;
    },

    pinch(): QualityDecision {
      if (tier !== "low") {
        tier = tierAfter(tier, -1);
      }
      pinned = true;
      reason = "manual quality override";
      decision = build(tier);
      return decision;
    },

    release(): QualityDecision {
      pinned = false;
      good = 0;
      sinceDrop = QUALITY_TUNING.dropCooldownSamples;
      reason = "manual override cleared";
      decision = build(tier);
      return decision;
    },
  };
}

/**
 * Rolling frame sampler that folds render-loop deltas into an EMA frame time
 * and a dropped-frame counter without touching React or the DOM.
 */
export function createFrameSampler(
  options?: { now?: () => number; emaAlpha?: number },
): {
  sample(delta: number): FrameSample;
  reset(): void;
} {
  const now = options?.now ?? (() => Date.now());
  const alpha = options?.emaAlpha ?? 0.15;
  let ema = 0;
  let lastAt: number | null = null;
  let dropped = 0;

  return {
    sample(delta: number): FrameSample {
      const at = now();
      if (lastAt != null) {
        const wallGap = at - lastAt;
        if (wallGap > delta * 1000 + 2 && wallGap > 30) {
          dropped += Math.max(1, Math.floor(wallGap / 16.7) - 1);
        }
      }
      lastAt = at;
      const frameMs = delta * 1000;
      ema = ema === 0 ? frameMs : ema * (1 - alpha) + frameMs * alpha;
      return { frameMs: ema, dropped, at };
    },
    reset() {
      ema = 0;
      lastAt = null;
      dropped = 0;
    },
  };
}
