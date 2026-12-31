// Shapes for painted layers, and the holographic look of shiny pets: a rainbow (the card's frame and
// behind the pet) and a sheen of diagonal light that slides across. `window` is the GPUI window
// global (paint_path). Painted paths aren't clipped by a parent's rounded corners, so every layer
// that reaches a corner is drawn with that corner's radius itself.
import { div, svg, image, PathBuilder, Background } from "gpui-kit";
import { auraSvg, beamsSvg, holoSvg, glowSvg, fxName, motesAt, RAINBOW_STOPS } from "./fx.js";

export const RAINBOW = ["#ff6b9d", "#ffd36b", "#7dffb0", "#6bd5ff", "#b98bff", "#ff6b9d"];

const layer = (el) => el.absolute().top(0).left(0).size_full();

// A w×h rectangle at x, in pixels, with corner radii [top-left, top-right, bottom-right, bottom-left].
export function rounded(x, w, h, [tl, tr, br, bl] = [0, 0, 0, 0]) {
  const b = PathBuilder.fill().move_to(x + tl, 0).line_to(x + w - tr, 0);
  if (tr) b.arc_to(tr, tr, 0, false, true, x + w, tr);
  b.line_to(x + w, h - br);
  if (br) b.arc_to(br, br, 0, false, true, x + w - br, h);
  b.line_to(x + bl, h);
  if (bl) b.arc_to(bl, bl, 0, false, true, x, h - bl);
  b.line_to(x, tl);
  if (tl) b.arc_to(tl, tl, 0, false, true, x + tl, 0);
  return b.close().build();
}

// A w×h box filled with the rainbow, its corners rounded by `radii`. GPUI gradients have two
// colours, so it is five bands side by side, each a gradient to the next.
export function rainbow(w, h, [tl, tr, br, bl] = [0, 0, 0, 0], opacity = 1) {
  const n = RAINBOW.length - 1, bw = w / n;
  return RAINBOW.slice(0, n).reduce((el, c, i) => {
    const radii = [i === 0 ? tl : 0, i === n - 1 ? tr : 0, i === n - 1 ? br : 0, i === 0 ? bl : 0];
    // Opaque, each band overlaps the next by a pixel so no seam shows; see-through, an overlap
    // would itself show as a brighter line, so the bands only touch.
    const path = rounded(i * bw, bw + (i < n - 1 && opacity === 1 ? 1 : 0), h, radii);
    return el.child(layer(window.paint_path(path, Background.linear_gradient(90, c, RAINBOW[i + 1]).opacity(opacity))));
  }, layer(div()));
}

// The round × that closes a card or the collection, on a dark disc so it reads on any hero.
export function closeButton(id, onClose, color = "#e8eaf2") {
  return div().id(id).absolute().top(10).right(10).size(28).rounded_full().bg("#0f1117").opacity(0.8)
    .flex().items_center().justify_center().cursor_pointer().hover((el) => el.opacity(1)).tooltip("Close")
    .on_click((_e, cx) => { cx.stop_propagation(); onClose(); })
    .child(svg("mods/workspace-chrome/x.svg").size(14).text_color(color));
}

const TWINKLES = [[0.14, 0.2, 6], [0.8, 0.15, 4], [0.1, 0.6, 4], [0.86, 0.64, 6], [0.24, 0.84, 4], [0.72, 0.82, 4]];

// Two pictures cross-fading forever: the native loop swings each one's opacity, opposite ways.
const crossfade = (a, b, w, h, period) => [
  layer(image(a).w(w).h(h)).loop("opacity", { from: 1, to: 0, period, easing: "ease-in-out" }),
  layer(image(b).w(w).h(h)).loop("opacity", { from: 0, to: 1, period, easing: "ease-in-out" }),
];

// What moves behind a pet in its card or the collection's panel:
// - Uncommon and up: a soft round light behind it, that breathes on an Epic;
// - Epic: motes of light rising and fading (moved by time: animates() asks for redraws);
// - Legendary: wide soft beams of gold drifting across, and sparkles that twinkle;
// - shiny: a holographic diagonal rainbow with fine light lines, shimmering, and rainbow motes and sparkles.
// The pictures come from fx.js through fx(name, make) → a path, or null until written; they're
// clipped to the hero's corners themselves, so they reach its top edge. Common and Rare stay still
// apart from the light. Everything here sits behind the pet.
export function heroFx(p, r, w, h, radii, fx, now) {
  const c = r.card, out = [], colors = p.shiny ? RAINBOW.slice(0, 5) : null;
  const pic = (kind, color, phase, make) => fx(fxName(kind, color, phase, w, h, radii.join(".")), make);
  if (r.stars >= 2) {
    const aura = pic("aura", r.color, 0, () => auraSvg(r.color, w, h, radii));
    if (aura) out.push(p.rarity === "epic"
      ? layer(image(aura).w(w).h(h)).loop("opacity", { from: 0.35, to: 1, period: 3200 })
      : layer(image(aura).w(w).h(h)));
  }
  if (p.rarity === "legendary") {
    const color = p.shiny ? "#ffffff" : c.hi;
    const a = pic("beams", color, 0, () => beamsSvg(color, w, h, radii, 0)), b = pic("beams", color, 1, () => beamsSvg(color, w, h, radii, 1));
    if (a && b) out.push(...crossfade(a, b, w, h, 6000));
  }
  if (p.shiny) {
    const a = pic("holo", "rainbow", 0, () => holoSvg(w, h, radii, 0)), b = pic("holo", "rainbow", 1, () => holoSvg(w, h, radii, 1));
    if (a && b) out.push(...crossfade(a, b, w, h, 4000));
  }
  if (p.rarity === "epic") {
    const top = Math.max(radii[0], radii[1]) + 8, span = h - 16 - top;
    motesAt(now).forEach((m, i) => out.push(div().absolute().left(Math.round(m.x * w)).top(Math.round(top + m.y * span)).size(m.size)
      .opacity(m.opacity).bg(colors ? colors[i] : i % 2 ? c.hi : r.color)));
  }
  if (p.rarity === "legendary") {
    TWINKLES.forEach(([x, y, size], i) => out.push(div().absolute().left(Math.round(x * w)).top(Math.round(y * h)).size(size)
      .bg(colors ? colors[i % 5] : i % 2 ? c.hi : "#ffffff")
      .loop("opacity", { from: 0.1, to: 1, period: 1600 + i * 250 })));
  }
  return out;
}

// Whether heroFx moves by time (and so needs a redraw every frame while it's shown).
export const animates = (p) => p?.rarity === "epic";

// The light around a whole card, in its rarity's colour (Uncommon and up) or the rainbow (shiny).
export function cardGlow(p, r, w, h, pad, fx) {
  const colors = p.shiny ? RAINBOW_STOPS : r.stars >= 2 ? [r.color] : null;
  if (!colors) return null;
  const path = fx(fxName("glow", colors.join("."), w, h, pad), () => glowSvg(colors, w, h, 14, pad));
  return path ? image(path).w(w + pad * 2).h(h + pad * 2) : null;
}
