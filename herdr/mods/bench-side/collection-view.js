// The collection page: every species as a tile in the colours of the best pet met of it (a grey
// shadow until one is), and on the right the chosen pet, big, with everyone met of its species.
// `window` is the GPUI window global (paint_path).
import { div, PathBuilder, Background } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { SPECIES, RARITIES, rarity } from "./sprites.js";
import { bySpecies, summary, better } from "./collection.js";
import { rainbow, rounded, heroFx, closeButton } from "./holo.js";

// The panel is 299 wide inside its left border; its hero meets the page's 15px inner corner.
const PANEL_W = 300, HERO_W = 299, HERO_H = 170, TILE_W = 96, TILE_H = 116, COLS = 6;
const BG = "#171922", LINE = "#2c3040", INK = "#e8eaf2", DIM = "#a9b1c2", NOT_MET = "#7c8496";
const day = (iso) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };
const stars = (e) => "★".repeat(rarity(e.rarity).stars) + (e.shiny ? "  ✦ shiny" : "");

// state: { species, id } chosen (id: the encounter, null for the best); sprite(pet, pose, size) →
// element or null; pick(species, id);
// live: ids of pets whose agent is still running; error: why the file couldn't be read, if so.
// fx(name, make): an effect picture's path or null (holo.js); shown(pet): told which pet the panel shows.
export function collectionPage({ col, error, state, sprite, pick, live, close, fx, shown }) {
  if (error) {
    return v_flex().size_full().bg(BG).border(1).border_color(LINE).rounded(16).p(24).gap(8).text_color(INK)
      .child(div().text_size(20).font_weight(800).child("Collection"))
      .child(div().text_size(13).text_color("#ff8a8a").child(`Can't read the collection: ${error}`))
      .child(div().text_size(12).text_color(DIM).child("The file isn't overwritten. Pets met meanwhile wait, until Herdr closes, to be saved once it can be read."));
  }
  if (!col) return v_flex().size_full().bg(BG).border(1).border_color(LINE).rounded(16).p(24).text_color(DIM).child("Loading the collection…");
  const species = bySpecies(col), sum = summary(col);
  const chosen = state.species ?? [...species.values()].reduce((b, s) => (!b || better(s.best, b.best) > 0 ? s : b), null)?.best.species ?? SPECIES[0].id;
  const since = col.pets.length ? day(col.pets.reduce((a, e) => (e.metAt < a ? e.metAt : a), col.pets[0].metAt)) : null;

  const tile = (sp) => {
    const s = species.get(sp.id), on = sp.id === chosen;
    const base = v_flex().id(`dex-${sp.id}`).w(TILE_W).h(TILE_H).items_center().justify_center().gap(2).rounded(12).cursor_pointer()
      .on_click((_e, cx) => { pick(sp.id, null); cx.notify(); });
    if (!s) {
      const shadow = { species: sp.id, rarity: "common", eyes: "dot", hat: null, shiny: false };
      return base.bg("#191b24").border(on ? 2 : 1).border_color(on ? DIM : "#3a3f4f").border_dashed().tooltip("Not met yet")
        .child(sprite(shadow, "shadow", 48) ?? div().size(48))
        .child(div().text_size(12).font_weight(700).text_color(NOT_MET).child("???"))
        .child(div().text_size(10).text_color(NOT_MET).child("not met"));
    }
    const r = rarity(s.best.rarity), c = r.card;
    const inner = base.bg(c.bg).text_color(c.ink).tooltip(`${sp.name}: best ${r.name}${s.best.shiny ? " shiny" : ""}`)
      .when(!s.best.shiny, (el) => el.border(on ? 2 : 1).border_color(r.color))
      .child(sprite(s.best, "plain", 48) ?? div().size(48))
      .child(div().text_size(12).font_weight(700).child(sp.name))
      .child(div().text_size(10).text_color(r.color).child(`${"★".repeat(r.stars)}${s.best.shiny ? " ✦" : ""}  ×${s.count}`));
    // A shiny's tile sits in a rainbow frame, thicker when chosen.
    return s.best.shiny ? div().relative().w(TILE_W).h(TILE_H).rounded(14).p(on ? 3 : 2).child(rainbow(TILE_W, TILE_H, [14, 14, 14, 14])).child(inner.relative().size_full()) : inner;
  };

  const rows = [];
  for (let i = 0; i < SPECIES.length; i += COLS) rows.push(h_flex().gap(10).children(SPECIES.slice(i, i + COLS).map(tile)));
  const bar = h_flex().h(8).w_full().rounded(4).overflow_hidden().bg("#262a37").gap(2)
    .children(RARITIES.filter((r) => sum.best[r.id]).map((r) => div().h_full().w(`${(sum.best[r.id] / SPECIES.length) * 100}%`).bg(r.color)));

  const left = v_flex().flex_1().min_w(0).h_full().p(22).gap(14)
    .child(h_flex().justify_between().items_end()
      .child(v_flex().gap(4)
        .child(div().text_size(24).font_weight(800).text_color(INK).child("Collection"))
        .child(div().text_size(12).text_color(DIM).child(since
          ? `${sum.met} pets met · ${sum.shiny} shiny · since ${since}`
          : "No pet met yet: every agent you start draws one.")))
      .child(div().text_size(13).font_weight(700).text_color(INK).child(`${sum.species} / ${SPECIES.length} species`)))
    .child(bar)
    .child(v_flex().gap(10).children(rows))
    .child(div().mt_auto().text_size(11).text_color(DIM).child("Each tile wears the colours of the best pet met of its species. Pick one, then anyone met of it."));

  return h_flex().relative().size_full().bg(BG).border(1).border_color(LINE).rounded(16).overflow_hidden()
    .child(left)
    .child(panel(species.get(chosen), SPECIES.find((s) => s.id === chosen), state, sprite, pick, live, fx, shown))
    .child(closeButton("dex-close", close));
}

function panel(s, sp, state, sprite, pick, live, fx, shown) {
  const box = v_flex().w(PANEL_W).flex_none().h_full().border_l(1).border_color(LINE);
  if (!s) {
    return box.bg("#1f222c")
      .child(h_flex().h(HERO_H).flex_none().justify_center().items_center().bg("#2a2e3a")
        .child(sprite({ species: sp.id, rarity: "common", eyes: "dot", hat: null, shiny: false }, "shadow", 120) ?? div()))
      .child(v_flex().p(16).gap(10)
        .child(div().text_size(22).font_weight(800).text_color(INK).child("???"))
        .child(div().text_size(13).text_color(DIM).child("Not met yet. Every new agent draws one of the 18 species at random.")));
  }
  // By encounter, not by place in the list: a pet met meanwhile doesn't change who is shown.
  const chosen = state.species === sp.id && state.id ? s.met.findIndex((e) => e.id === state.id) : -1;
  const index = chosen >= 0 ? chosen : s.met.indexOf(s.best);
  const p = s.met[index], r = rarity(p.rarity), c = r.card;
  shown?.(p);
  const hero = div().relative().h(HERO_H).w_full().flex_none().overflow_hidden().border_b(2).border_color(r.color)
    .child(div().absolute().top(0).left(0).size_full().child(window.paint_path(rounded(0, HERO_W, HERO_H, [0, 15, 0, 0]), Background.linear_gradient(180, c.light, c.hero)).size_full()))
    .children(heroFx(p, r, HERO_W, HERO_H, [0, 15, 0, 0], fx, Date.now()))
    .child(h_flex().relative().size_full().justify_center().items_center().child(sprite(p, "plain", 120) ?? div()))
    .child(div().absolute().top(12).left(12).px(10).py(3).rounded_full().bg(r.color).text_color(c.bg).text_size(12).font_weight(800).child("★".repeat(r.stars)))
    .when(p.shiny, (el) => el.child(div().absolute().top(12).right(46).px(10).py(3).rounded_full().bg("#fff3c4").text_color("#22163a").text_size(11).font_weight(800).child("✦ shiny")));
  const row = (e, k) => {
    const er = rarity(e.rarity), here = live.has(e.id);
    return h_flex().id(`met-${e.id}`).gap(10).items_center().px(10).py(8).rounded(10).bg(c.web).cursor_pointer()
      .border(1).border_color(k === index ? er.color : c.web)
      .on_click((_e, cx) => { pick(sp.id, e.id); cx.notify(); })
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).items_center()
          .child(div().text_size(13).font_weight(700).child(e.name))
          .child(div().text_size(10).text_color(er.color).child(stars(e))))
        .child(div().text_size(11).text_color(c.label).truncate().child([e.agent, e.place, day(e.metAt)].filter(Boolean).join(" · "))))
      .child(div().text_size(11).font_weight(600).text_color(here ? "#7fe08f" : c.label).child(here ? "● with you" : "gone"));
  };
  return box.bg(c.bg).text_color(c.ink)
    .child(hero)
    .child(v_flex().flex_1().min_h(0).p(16).gap(12)
      .child(h_flex().justify_between().items_center()
        .child(div().flex_1().min_w(0).text_size(22).font_weight(800).truncate().child(p.name))
        .child(h_flex().gap(6).flex_none()
          .child(div().px(10).py(3).rounded_full().border(1).border_color(r.color).bg(c.web).text_color(c.hi).text_size(11).font_weight(700).child(sp.name))
          .child(div().px(8).py(3).rounded_full().bg(c.web).text_color(c.label).text_size(11).font_weight(700).child(`met ${s.count} ${s.count === 1 ? "time" : "times"}`))))
      .child(v_flex().id("dex-met").flex_1().min_h(0).gap(6).overflow_y_scrollbar().children(s.met.map(row))));
}
