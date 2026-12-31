// Pets in sheet-side's agents list: everything the `// pets:` lines of agents.js and main.js call.
// One PetRows per list copy (AgentList), so its pets, eggs and hatchings live as long as the list.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, appHome, checking, layout, terminals, machines, nextCommand, notify, props, readTextFile, setShared, shared, writeTextFile } from "herdr";
import { reconcile, dropPredicate, hatchedBy, rested } from "./roll.js";
import { poseOf } from "./sprite-view.js";
import { EGG } from "./store.js";
import { rarity } from "./sprites.js";
import { rowFilter, allHidden, spaceFilter } from "./row-visibility.js";
import { hatchStage, HATCH_STEPS } from "./hatch.js";
import { AGENT_TYPE_KEY, agentTypeStyle, styleFromCommand } from "./options.js";
import { saveNew, makeRecorder, COLLECTION_PATH } from "./collection.js";
import { SpriteCache } from "./sprite-cache.js";
import { openCard, openCollection, openPetsMenu, openSwap } from "./overlays.js";
import { roleMark, runFleetCommand } from "./fleet.js";
import { CAST_KEY, HATCH_MAX_MS, PLACED_KEY, starsOf } from "./parts.js";

// A wide row is this tall for its 32px pet (upstream's is 30px, for a 15px icon).
export const PET_ROW_H = 40;
const ROW_SPRITE = 32;
// Sub-agent rows and the rail's cells are 26px tall.
const SMALL_SPRITE = 18;

// The program's logo from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

const typeStyle = () => agentTypeStyle(shared(AGENT_TYPE_KEY));

export class PetRows {
  // cx: the list copy's AsyncContext from init(); persist: false under `herdr-app check`.
  constructor(cx, persist) {
    this.cx = cx;
    this.sprites = new SpriteCache(cx);
    // Listed agents (address -> status) and their pets, as of the last render.
    this.listed = new Map();
    this.cast = {};
    // Listed agents showing an egg in the last render, and pets hatching now (address -> start, ms).
    this.eggs = new Set();
    this.hatching = new Map();
    // Listed agents Herdr has seen idle: only their working counts as a first prompt (rested()).
    this.rest = new Set();
    if (!persist) return;
    // The command palette's entries (mod.json) run "pets.<command>" on the shown list copy.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "collection") openCollection();
        runFleetCommand(command, cx);
        const style = styleFromCommand(command);
        if (style) setShared(AGENT_TYPE_KEY, style);
        cx.notify();
      }
    });
  }

  // Each render, before any row: every listed agent, shown or not, gets its pet (kept in shared
  // state, so every copy and the card agree), its hatching and its place in the collection.
  see(list, all) {
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    this.roles = new Map(all.map((k) => [k.address, k.labels?.["bench.role"]]));
    this.rest = rested(this.rest, list);
    // A pet goes only when its terminal is gone and its machine has answered: right after a start,
    // and while a remote machine is still loading or unreachable, every pet stays.
    const r = reconcile(shared(CAST_KEY), list.map((a) => a.address), dropPredicate(all, machines()), Math.random, hatchedBy(list, all, this.rest));
    if (r.corrupt) console.warn(`pets: the stored pets weren't readable; rolled new ones`);
    for (const a of r.rerolled) console.warn(`pets: the stored pet for ${a} was unreadable; rolled a new one`);
    if (r.changed) setShared(CAST_KEY, r.cast);
    this.cast = r.cast;
    this.hatch(list);
    this.record(list);
  }

  // The rowVisibility prop's filter (row-visibility.js), or null when every row shows.
  filter() {
    const source = props()?.rowVisibility;
    return source ? rowFilter(source, layout(), shared) : null;
  }

  // Agents or terminals on machines the layout's source has folded away. Presentation only: see()
  // has already counted every agent.
  visible(items) {
    const filter = this.filter();
    return filter ? items.filter(filter) : items;
  }

  // The spaceVisibility prop's filter (row-visibility.js), or null when every space shows.
  spaces(all) {
    const source = props()?.spaceVisibility;
    return source ? spaceFilter(source, layout(), shared, all) : null;
  }

  // The agents rows: rowVisibility's, then only those in the spaces spaceVisibility lists.
  // Helpers are not filtered by space: they hang under an agent that shows.
  shownAgents(list, all) {
    const inSpaces = this.spaces(all);
    const mine = this.visible(list);
    return inSpaces ? mine.filter(inSpaces) : mine;
  }

  // An egg that got its pet in this render starts hatching; redraws at each stage's start.
  hatch(list) {
    const now = Date.now();
    // A hatch whose agent left, or that is long over, is forgotten.
    for (const [address, start] of this.hatching) if (!this.listed.has(address) || now - start > HATCH_MAX_MS) this.hatching.delete(address);
    // An egg given a pet from the collection skips the hatch; a mark outlives every copy's render, then goes.
    const placed = shared(PLACED_KEY) ?? {};
    const fresh = Object.fromEntries(Object.entries(placed).filter(([, at]) => now - at < HATCH_MAX_MS));
    if (Object.keys(fresh).length !== Object.keys(placed).length) setShared(PLACED_KEY, fresh);
    for (const a of list) {
      if (!this.eggs.has(a.address) || !this.cast[a.address] || this.hatching.has(a.address) || fresh[a.address]) continue;
      this.hatching.set(a.address, now);
      for (const ms of HATCH_STEPS) this.cx.timer.after(ms, (cx) => cx.notify());
    }
    this.eggs = new Set(list.filter((a) => !this.cast[a.address]).map((a) => a.address));
  }

  // Every pet met goes into the collection file, once. One queue per Herdr session (globalThis is
  // shared by every copy): a pet seen is kept until it's saved, even if its agent ends meanwhile;
  // a failed save is logged, shown once, and tried again a minute later.
  record(list) {
    if (checking()) return;
    // globalThis outlives a reload of this mod: a queue made by older code is replaced, keeping its pets.
    let rec = globalThis.__benchPetsRecorder;
    if (rec?.make !== makeRecorder) {
      const old = rec;
      rec = globalThis.__benchPetsRecorder = makeRecorder({
        save: (items) => saveNew(readTextFile, writeTextFile, items, Date.now(), `${appHome()}/${COLLECTION_PATH}`),
        onError: (e) => {
          const why = e?.message ?? String(e);
          console.error(`pets: ${why}`);
          if (!globalThis.__benchPetsDexToasted) {
            globalThis.__benchPetsDexToasted = true;
            notify({ title: "Pets", body: `New pets aren't being added to the collection: ${why}`, level: "error" });
          }
        },
      });
      rec.make = makeRecorder;
      rec.see(old?.items?.() ?? []);
    }
    rec.see(list.filter((a) => this.cast[a.address])
      .map((a) => ({ address: a.address, pet: this.cast[a.address], agent: a.program?.name ?? "", place: a.space_name ?? "" })));
    if (!rec.pending()) return;
    // When a save ends, a redraw drains what was seen during it.
    this.cx.spawn(async (cx) => { if (await rec.flush()) cx.notify(); });
  }

  // The pet for an address; while it hatches, the egg wobbling, cracking and bursting; an egg for a
  // listed agent that hasn't had a prompt yet; else `fallback` (also while frames aren't written).
  pet(address, status, size, fallback) {
    const p = this.cast[address];
    const start = this.hatching.get(address);
    if (p && start !== undefined) {
      const stage = hatchStage(Date.now() - start);
      if (stage) {
        // A stage whose frame isn't written yet shows the plain egg, never the pet early.
        const egg = this.sprites.sprite(EGG, stage === "wobble" ? "egg" : `egg-${stage}`, size) ?? this.sprites.sprite(EGG, "egg", size);
        if (egg) return stage === "wobble" ? div().relative().child(egg).loop("left", { from: -1.5, to: 1.5, period: 180 }) : egg;
        return fallback;
      }
      this.hatching.delete(address);
    }
    if (p) return this.sprites.sprite(p, poseOf(status), size) ?? fallback;
    if (!this.listed.has(address)) return fallback;
    // Write the hatching frames now, so the first prompt can play them at once.
    this.sprites.sprite(EGG, "egg-crack", size);
    this.sprites.sprite(EGG, "egg-burst", size);
    return this.sprites.sprite(EGG, "egg", size) ?? fallback;
  }

  // Right-click on a pet: swap it for one from the collection (not mid-hatch). 
  swapTarget(address) {
    return (_e, cx) => {
      cx.stop_propagation();
      const start = this.hatching.get(address);
      if (start !== undefined && hatchStage(Date.now() - start)) return;
      openSwap(address);
    };
  }

  // The "badge" agent type: the program's logo in a small dark disc on the pet's corner.
  badged(t, el, a, size) {
    const small = size < ROW_SPRITE;
    const logo = typeStyle() === "badge" ? icon(a.program, small ? 8 : 11, t.foreground) : null;
    if (!logo) return el;
    const d = small ? 13 : 17;
    return div().relative().child(el).child(div().absolute().right(-4).bottom(-3).size(d).rounded_full()
      .bg(t.popover).border(1).border_color(t.border).flex().items_center().justify_center().child(logo));
  }

  // A wide row's pet, in the program icon's place (`fallback`, shown until the frames are written):
  // a click opens its card, a right-click swaps it. An egg says when it hatches.
  rowPet(t, a, fallback) {
    const p = this.cast[a.address];
    const sprite = this.pet(a.address, a.status, ROW_SPRITE, fallback ?? div().size(16));
    return div().id(`pet-${a.address}`).flex_none().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
      .when(Boolean(p), (el) => el.on_mouse_down("right", this.swapTarget(a.address))
        .tooltip(`${p.name} · ${rarity(p.rarity)?.name ?? p.rarity} · Right-click to swap`))
      .when(!p, (el) => el.tooltip("An egg: it hatches at your first prompt, when Herdr sees this agent go from waiting to working"))
      .on_click((_e, cx) => { cx.stop_propagation(); if (p) openCard(a.address); })
      .child(this.badged(t, sprite, a, ROW_SPRITE));
  }

  // A sub-agent with a pane (listed) shows its pet, whose click opens its card; one without a pane,
  // or parked since, keeps its program icon (`fallback`).
  subPet(k, status, fallback) {
    if (!this.listed.has(k.address) || !this.cast[k.address]) return fallback;
    return div().id(`pet-${k.address}`).cursor_pointer()
      .on_click((_e, cx) => { cx.stop_propagation(); openCard(k.address); })
      .on_mouse_down("right", this.swapTarget(k.address))
      .child(this.pet(k.address, status, SMALL_SPRITE, fallback ?? div().size(14)));
  }

  // The rail's pet, in the program icon's place; a click on it focuses the agent like the cell.
  railPet(t, a, fallback) {
    const pet = this.pet(a.address, a.status, SMALL_SPRITE, null);
    if (!pet) return fallback;
    return div().id(`rail-pet-${a.address}`).flex_none()
      .when(Boolean(this.cast[a.address]), (el) => el.on_mouse_down("right", this.swapTarget(a.address)))
      .child(this.badged(t, pet, a, SMALL_SPRITE));
  }

  // Upstream's title (`inner`) with the agent type and the pet's stars: "inline" puts the program's
  // logo before it, "line" adds a line with the program; the stars go under the title, or after
  // the program on that line.
  title(t, a, inner) {
    const TITLE_MIN = 56;
    const style = typeStyle();
    const p = this.cast[a.address];
    const stars = starsOf(p);
    const starLabel = () => div().flex_none().whitespace_nowrap().text_size(10).line_height("12px").text_color(rarity(p.rarity)?.color ?? t.dim).child(stars);
    const logo = style === "inline" ? icon(a.program, 13, t.muted) : null;
    // min_w: the name and the stars keep room next to the machine label, time and helpers.
    return v_flex().flex_1().min_w(TITLE_MIN).justify_center()
      .child(h_flex().w_full().min_w(0).gap(6).items_center().when(Boolean(logo), (el) => el.child(logo))
        .map((el) => { const role = roleMark(this.roles.get(a.address)); return role ? el.child(role) : el; }).child(inner))
      .when(style === "line", (el) => el.child(h_flex().min_w(0).gap(5).items_center().text_size(11).text_color(t.dim)
        .child(icon(a.program, 11, t.dim) ?? div())
        .child(div().min_w(0).truncate().child(a.program?.name ?? ""))
        .when(Boolean(stars), (el) => el.child(starLabel()))))
      .when(style !== "line" && Boolean(stars), (el) => el.child(starLabel()));
  }

  // The "right" agent type: the program's logo in grey before the time.
  typeRight(el, t, a) {
    const logo = typeStyle() === "right" ? icon(a.program, 13, t.dim) : null;
    return logo ? el.child(logo) : el;
  }

  // The heading's ✦, before upstream's sort button: the collection and the agent type.
  beside(t, sort) {
    return h_flex().items_center().child(h_flex().id("pets-menu").size(26).flex_none().items_center().justify_center().rounded(7)
      .text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .tooltip("Pets: collection and agent type")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(openPetsMenu).child("✦"))
      .child(sort);
  }

  hiddenNote(el, t, narrow) {
    if (narrow) return el;
    const list = agents(), folds = this.filter();
    const note = (text) => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim).child(text));
    if (allHidden(list, folds)) return note("Agents are hidden on collapsed machines. Expand a machine to see them.");
    if (list.length && !this.shownAgents(list, terminals()).length) return note("No agents in the spaces shown.");
    return el;
  }
}
