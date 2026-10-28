import { describe, expect, it } from "vitest";
import {
  createFrameSampler,
  createQualityController,
  QUALITY_TUNING,
} from "./adaptive-quality";

describe("createQualityController", () => {
  it("starts at the requested tier with a matching DPR budget", () => {
    const ctrl = createQualityController("high");
    expect(ctrl.decision.tier).toBe("high");
    expect(ctrl.decision.renderScale).toBe(1);
    expect(ctrl.decision.dpr).toEqual([1, 2]);
    expect(ctrl.decision.pinned).toBe(false);
  });

  it("pinch is a persistent manual override that auto-tuning cannot raise", () => {
    const ctrl = createQualityController("high");
    const pinned = ctrl.pinch();
    expect(pinned.tier).toBe("medium");
    expect(pinned.pinned).toBe(true);

    // Even very fast, calm frames must not silently undo the operator's choice.
    let d = ctrl.decision;
    for (let i = 0; i < 30; i += 1) {
      d = ctrl.observe({ frameMs: 4, dropped: 0, at: i });
    }
    expect(d.tier).toBe("medium");
  });

  it("pinch can only go down; release restores auto-tuning", () => {
    const ctrl = createQualityController("high");
    ctrl.pinch(); // high -> medium
    ctrl.pinch(); // medium -> low
    ctrl.pinch(); // already low: stays low
    expect(ctrl.decision.tier).toBe("low");

    ctrl.release();
    expect(ctrl.decision.pinned).toBe(false);
    // Auto-tuning may now raise again once headroom returns.
    let d = ctrl.decision;
    for (let i = 0; i < QUALITY_TUNING.raiseCooldownSamples + 2; i += 1) {
      d = ctrl.observe({ frameMs: 4, dropped: 0, at: i });
    }
    expect(d.tier).toBe("medium");
  });

  it("drops exactly one tier under sustained frame pressure", () => {
    const ctrl = createQualityController("high");
    // First pressure sample drops immediately (allowed by initial cooldown).
    let d = ctrl.observe({ frameMs: QUALITY_TUNING.pressureFrameMs + 5, dropped: 0, at: 1 });
    expect(d.tier).toBe("medium");
    expect(d.dpr).toEqual([1, 1.5]);

    // Sustained pressure cannot cascade into a free-fall within the cooldown.
    d = ctrl.observe({ frameMs: QUALITY_TUNING.pressureFrameMs + 5, dropped: 0, at: 2 });
    expect(d.tier).toBe("medium");
  });

  it("raises only after cooldown once headroom recovers", () => {
    const ctrl = createQualityController("medium");
    let d = ctrl.decision;
    for (let i = 0; i < QUALITY_TUNING.raiseCooldownSamples - 1; i += 1) {
      d = ctrl.observe({ frameMs: 4, dropped: 0, at: i });
    }
    expect(d.tier).toBe("medium");

    d = ctrl.observe({ frameMs: 4, dropped: 0, at: 99 });
    expect(d.tier).toBe("high");
  });

  it("does not thrash: a single hitch drops a tier then holds it", () => {
    const ctrl = createQualityController("high");
    let d = ctrl.observe({ frameMs: 60, dropped: 0, at: 1 });
    expect(d.tier).toBe("medium");
    d = ctrl.observe({ frameMs: 4, dropped: 0, at: 2 });
    expect(d.tier).toBe("medium");
  });

  it("honours dropped-frame pressure from the sampler", () => {
    const ctrl = createQualityController("high");
    const d = ctrl.observe({ frameMs: 12, dropped: 6, at: 1 });
    expect(d.tier).toBe("medium");
  });
});

describe("createFrameSampler", () => {
  it("folds deltas into an EMA frame time", () => {
    let t = 0;
    const sampler = createFrameSampler({ now: () => (t += 16.7) });
    const s = sampler.sample(0.0167);
    expect(s.frameMs).toBeGreaterThan(12);
    expect(s.frameMs).toBeLessThan(18);
  });

  it("counts dropped frames when wall clock outpaces delta", () => {
    let t = 0;
    const sampler = createFrameSampler({ now: () => (t += 200) });
    const a = sampler.sample(0.0167);
    expect(a.dropped).toBe(0);
    sampler.sample(0.0167);
    const b = sampler.sample(0.0167);
    expect(b.dropped).toBeGreaterThan(5);
  });

  it("reset clears state", () => {
    let t = 0;
    const sampler = createFrameSampler({ now: () => (t += 200) });
    sampler.sample(0.0167);
    const a = sampler.sample(0.0167);
    expect(a.dropped).toBeGreaterThan(0);
    sampler.reset();
    const b = sampler.sample(0.0167);
    expect(b.dropped).toBe(0);
  });

  it("does not count a single slow normal frame as dropped", () => {
    let t = 0;
    const sampler = createFrameSampler({ now: () => (t += 25) });
    sampler.sample(0.0167);
    const s = sampler.sample(0.0167);
    expect(s.dropped).toBe(0);
  });
});
