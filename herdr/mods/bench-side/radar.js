// The stats pentagon of the pet card, in the card's pixels. Pure, so it can be tested.
// Axis k points (-90 + 72k) degrees from the right: the first stat straight up, then clockwise.
const AXES = [0, 1, 2, 3, 4].map((k) => (-90 + 72 * k) * Math.PI / 180);
const at = (cx, cy, r) => AXES.map((a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r]);

export function radar(stats, cx, cy, r) {
  const shape = stats.map((v, k) => {
    const d = r * Math.max(0, Math.min(100, v)) / 100;
    return [cx + Math.cos(AXES[k]) * d, cy + Math.sin(AXES[k]) * d];
  });
  return { shape, outer: at(cx, cy, r), inner: at(cx, cy, r / 2) };
}
