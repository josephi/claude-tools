// The rarity effects behind a pet, as SVG pictures: GPUI paints neither radial gradients nor
// many-stop diagonal ones, and doesn't clip painted layers to rounded corners; an SVG does all three.
// Each picture is written once (like the sprites) and shown with image(); the card animates them
// natively by cross-fading two phases. Pure: strings in, strings out.
export const FX_VERSION = 1;
export const FX_DIR = "data/pets/fx";
export const RAINBOW_STOPS = ["#ff6b9d", "#ffd36b", "#7dffb0", "#6bd5ff", "#b98bff", "#ff6b9d"];

const n = (v) => Number(v.toFixed(2));
// A rounded rectangle's outline, radii [top-left, top-right, bottom-right, bottom-left].
export function roundedD(w, h, [tl, tr, br, bl] = [0, 0, 0, 0]) {
  return `M${tl},0 H${w - tr} A${tr},${tr} 0 0 1 ${w},${tr} V${h - br} A${br},${br} 0 0 1 ${w - br},${h} H${bl} A${bl},${bl} 0 0 1 0,${h - bl} V${tl} A${tl},${tl} 0 0 1 ${tl},0 Z`;
}
// Drawn at twice the size it shows, so it stays sharp on HiDPI screens.
const svg = (w, h, defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}">` +
  `<defs>${defs}</defs>${body}</svg>`;
const clip = (w, h, radii) => `<clipPath id="c"><path d="${roundedD(w, h, radii)}"/></clipPath>`;
const stops = (colors, opacity) => colors.map((c, i) =>
  `<stop offset="${n(i / (colors.length - 1))}" stop-color="${c}" stop-opacity="${opacity}"/>`).join("");

// A soft round light behind the pet (Uncommon and up; it breathes on an Epic).
export function auraSvg(color, w, h, radii) {
  return svg(w, h, clip(w, h, radii) +
    `<radialGradient id="g" cx="0.5" cy="0.58" r="0.55"><stop offset="0" stop-color="${color}" stop-opacity="0.95"/>` +
    `<stop offset="0.5" stop-color="${color}" stop-opacity="0.35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`,
  `<rect width="${w}" height="${h}" fill="url(#g)" clip-path="url(#c)"/>`);
}

// Wide, soft slanted beams of light (Legendary); phase 0 or 1 puts them half a gap apart.
export function beamsSvg(color, w, h, radii, phase) {
  const gap = 120, beam = 54, slant = n(h * 0.36), shift = phase * gap / 2;
  const bands = [];
  for (let x = -gap - slant + shift; x < w + gap; x += gap) {
    bands.push(`<polygon points="${n(x + slant)},0 ${n(x + slant + beam)},0 ${n(x + beam)},${h} ${n(x)},${h}" fill="url(#b)"/>`);
  }
  return svg(w, h, clip(w, h, radii) +
    `<linearGradient id="b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${color}" stop-opacity="0"/>` +
    `<stop offset="0.5" stop-color="${color}" stop-opacity="0.45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>`,
  `<g clip-path="url(#c)"><rect width="${w}" height="${h}" fill="none"/>${bands.join("")}</g>`);
}

// The holographic sheen of a shiny: a diagonal rainbow and fine diagonal light lines, the rainbow
// shifted by phase (0 or 1) so the two phases cross-fade into a shimmer.
export function holoSvg(w, h, radii, phase) {
  const offset = phase * 0.5;
  return svg(w, h, clip(w, h, radii) +
    `<linearGradient id="r" x1="${-offset}" y1="0" x2="${1 - offset + 0.6}" y2="1" spreadMethod="reflect">${stops(RAINBOW_STOPS, 0.42)}</linearGradient>` +
    `<pattern id="s" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(28) translate(${phase * 11},0)">` +
    `<rect width="5" height="22" fill="#ffffff" fill-opacity="0.2"/></pattern>`,
  `<g clip-path="url(#c)"><rect width="${w}" height="${h}" fill="url(#r)"/><rect width="${w}" height="${h}" fill="url(#s)"/></g>`);
}

// A blurred light around the whole card, in its rarity's colour or the rainbow for a shiny.
export function glowSvg(colors, w, h, radius, pad) {
  const W = w + pad * 2, H = h + pad * 2;
  const paint = colors.length > 1 ? "url(#k)" : colors[0];
  return svg(W, H,
    `<filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${n(pad / 2.2)}"/></filter>` +
    (colors.length > 1 ? `<linearGradient id="k" x1="0" y1="0" x2="1" y2="1">${stops(colors, 1)}</linearGradient>` : ""),
  `<rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${radius}" fill="none" stroke="${paint}" stroke-width="${n(pad * 0.7)}" stroke-opacity="0.75" filter="url(#f)"/>`);
}

// A file name for an effect: it changes with everything that changes the picture.
export const fxName = (...parts) => `v${FX_VERSION}-${parts.join("-").replace(/[^a-z0-9.-]/gi, "")}`;

// Epic motes, driven by time rather than a native loop (those swing back and forth): each rises
// from the bottom, fading in then out, and starts again. now in ms; returns [x, y, opacity] shares.
export const MOTES = [[0.19, 6, 3600, 0], [0.33, 4, 4000, 0.35], [0.48, 6, 4400, 0.7], [0.62, 4, 4800, 0.2], [0.76, 6, 5200, 0.55]];
export function motesAt(now) {
  return MOTES.map(([x, size, period, offset]) => {
    const t = ((now / period) + offset) % 1;
    return { x, size, y: 1 - t, opacity: Math.sin(Math.PI * t) };
  });
}
