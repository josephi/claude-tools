// A pet on screen: its two frames as images, swapped with a native opacity loop (no timers, no re-render).
import { div, image } from "gpui-kit";

// Loops only ease: the opacity swings far past 0..1, so it crosses from one frame to the other in a
// sliver of a millisecond. A narrower swing (it was -6..7) left about one drawn frame per swap with
// both images half see-through: the pet looked to blink dim.
const SWAP_LOW = -500;
const SWAP_HIGH = 501;
const PERIOD = { work: 800, blocked: 700 };

export const poseOf = (status) => status === "working" ? "work" : status === "blocked" ? "blocked" : status === "done" ? "done" : "idle";

// frames: the two image paths (relative to the app home) of the pose.
export function petImage(frames, pose, size) {
  const still = (path) => image(path).w(size).h(size).flex_none();
  if (frames.length === 1) return still(frames[0]);
  // Both frames stacked in one box; each is shown for half the period, in turn.
  const shown = (i) => ({ from: i ? SWAP_LOW : SWAP_HIGH, to: i ? SWAP_HIGH : SWAP_LOW, period: PERIOD[pose], easing: "linear" });
  return frames.reduce((box, path, i) => box.child(still(path).absolute().top(0).left(0).loop("opacity", shown(i))),
    div().relative().size(size).flex_none());
}
