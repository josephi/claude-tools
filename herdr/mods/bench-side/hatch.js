// The hatching an egg plays when its agent gets its first prompt: it wobbles, cracks, bursts, and the
// pet is there. Pure: elapsed milliseconds in, the stage out (null once the pet shows).
export const HATCH_MS = 1800;
const STAGES = [[700, "wobble"], [1300, "crack"], [HATCH_MS, "burst"]];

export function hatchStage(elapsed) {
  for (const [until, stage] of STAGES) if (elapsed < until) return stage;
  return null;
}

// When each stage starts, for the timers that redraw at its boundaries.
export const HATCH_STEPS = STAGES.map(([until]) => until);
