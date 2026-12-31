// Rolling pets and keeping one per live agent. Pet traits use the supplied rnd().
import { randomUUID } from "crypto";
import { SPECIES, RARITIES, HATS, EYES, STATS } from "./sprites.js";

const NAMES = ["Biscuit", "Pixel", "Tofu", "Mochi", "Pepper", "Nugget", "Bolt", "Comet", "Rusty", "Sage", "Pumpkin", "Blueberry",
  "Meatball", "Button", "Storm", "Noodle", "Pistachio", "Caramel", "Sprocket", "Sparky", "Rosemary", "Gnocchi", "Ember", "Brass"];
const HAT_IDS = Object.keys(HATS);
const EYE_IDS = Object.keys(EYES);
const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

// Each pet is a shiny with this chance, whatever its rarity.
export const SHINY_ODDS = 0.02;

function pickRarity(rnd) {
  let r = rnd() * 100;
  for (const t of RARITIES) if ((r -= t.weight) < 0) return t;
  return RARITIES[0];
}

// The species is a fair draw of the 18, repeats included: a full collection takes luck, about
// 62 agents on average, not just 18 agents open at once.
export function rollPet(rnd) {
  const species = pick(SPECIES, rnd).id;
  const rar = pickRarity(rnd);
  const floor = rar.floor;
  const peak = Math.floor(rnd() * STATS.length);
  let dump = Math.floor(rnd() * STATS.length);
  if (dump === peak) dump = (dump + 2) % STATS.length;
  const top = Math.min(100, floor + 40 + Math.floor(rnd() * (61 - floor)));
  // One clear best stat, one weak one, the rest in between; the card highlights the best.
  const stats = STATS.map((_, i) => i === peak ? top : i === dump ? floor + Math.floor(rnd() * 5) : floor + Math.floor(rnd() * (top - floor)));
  return {
    species,
    rarity: rar.id,
    eyes: pick(EYE_IDS, rnd),
    hat: rar.id === "common" ? null : pick(HAT_IDS, rnd),
    shiny: rnd() < SHINY_ODDS,
    name: pick(NAMES, rnd),
    stats,
  };
}

export function validPet(p) {
  return !!p && typeof p === "object"
    && SPECIES.some((s) => s.id === p.species)
    && RARITIES.some((r) => r.id === p.rarity)
    && EYE_IDS.includes(p.eyes)
    && (p.hat === null || HAT_IDS.includes(p.hat))
    && typeof p.shiny === "boolean" && typeof p.name === "string"
    && Array.isArray(p.stats) && p.stats.length === STATS.length && p.stats.every((v) => Number.isFinite(v));
}

export const peakOf = (stats) => stats.indexOf(Math.max(...stats));

// Whether a pet whose agent isn't listed may go: its terminal is gone and its machine's layout is
// ready (this computer is name null). Null while no terminal is known, as right after a start.
export function dropPredicate(terminals, machines) {
  if (!terminals.length) return null;
  const live = new Set(terminals.filter((t) => t.state === "live").map((t) => t.address));
  const answered = machineAnswered(machines);
  return (address) => !live.has(address) && answered(address);
}

// Whether the machine of an address has answered (its layout is ready; this computer is name null).
// If this computer isn't listed at all, its terminals are what we have.
function machineAnswered(machines) {
  const ready = new Set(machines.filter((m) => m.layout === "ready").map((m) => m.name ?? ""));
  if (!machines.some((m) => m.name === null)) ready.add("");
  const machineOf = (address) => (address.includes("/") ? address.split("/")[0] : "");
  return (address) => ready.has(machineOf(address));
}

// Whether the pet at an address is out: its agent is listed, or its machine hasn't answered yet
// (a loading or unreachable remote lists no agents, though they may be running). A pet in a shell
// whose agent quit is not out: the swap menu may take it.
export function heldBy(agents, machines) {
  const listed = new Set(agents);
  const answered = machineAnswered(machines);
  return (address) => listed.has(address) || !answered(address);
}

// An agent has had a prompt once Herdr sees it working or done. Not needs-you: a fresh agent can
// open on a trust or permission prompt before anyone wrote to it.
export const worked = (status) => status === "working" || status === "done";

// The listed agents Herdr has seen idle, given those seen before. An agent can report working before
// anyone wrote to it: Codex spins its title while its MCP servers start, and Herdr reads the spinner
// as work. Working counts as a prompt only after idle. Needs-you isn't a rest: Codex can show a trust
// prompt, then the spinner. An agent started with its prompt on the command line never rests first,
// so it hatches at its second prompt.
export function rested(before, agents) {
  const listed = new Set(agents.map((a) => a.address));
  const seen = new Set([...before].filter((address) => listed.has(address)));
  for (const a of agents) if (a.status === "idle") seen.add(a.address);
  return seen;
}

// Whether each listed agent may have its pet: a main agent once it has worked after idle (the
// person wrote to it), a sub-agent at once (its parent started it with a task). terminals() says
// who has a parent; rest is the set from rested().
export function hatchedBy(agents, terminals, rest) {
  const status = new Map(agents.map((a) => [a.address, a.status]));
  const child = new Set(terminals.filter((t) => t.parent).map((t) => t.address));
  return (address) => child.has(address) || (rest.has(address) && worked(status.get(address)));
}

// The cast after this render. canDrop(address) says whether a pet whose agent isn't listed may go
// (its terminal ended and its machine is known); null means nothing may go yet, as right after a
// start. A listed agent always keeps its pet. Listed agents without a valid pet get one; rerolled
// names the addresses whose stored pet was unreadable, corrupt says the whole stored cast was.
// hatched(address): whether that agent has had a prompt; until then it gets no pet (an egg shows).
export function reconcile(stored, agents, canDrop, rnd, hatched = () => true) {
  const corrupt = stored !== null && stored !== undefined && (typeof stored !== "object" || Array.isArray(stored));
  const cast = corrupt || !stored ? {} : { ...stored };
  const listed = new Set(agents);
  const rerolled = [];
  let changed = corrupt;
  if (canDrop) for (const address of Object.keys(cast)) {
    if (!listed.has(address) && canDrop(address)) { delete cast[address]; changed = true; }
  }
  for (const address of agents) {
    if (validPet(cast[address])) continue;
    // An unreadable entry goes now, egg or not: everything else may trust that a pet is a pet.
    if (cast[address] !== undefined) { rerolled.push(address); delete cast[address]; changed = true; }
    if (!hatched(address)) continue;
    cast[address] = { ...rollPet(rnd), id: randomUUID() };
    changed = true;
  }
  return { cast, changed, rerolled, corrupt };
}
