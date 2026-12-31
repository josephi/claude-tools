// Every pet ever met, kept in one file so the collection outlives the agents. Pure: the file
// functions come in (herdr's readTextFile/writeTextFile), so node tests use an in-memory stand-in.
import { RARITIES } from "./sprites.js";
import { validPet } from "./roll.js";

export const COLLECTION_PATH = "data/pets/collection.json";
// Herdr's readTextFile reads at most 1 MiB: past this the file couldn't be read back.
export const MAX_BYTES = 1000000;
const RANK = Object.fromEntries(RARITIES.map((r, i) => [r.id, i]));
const empty = () => ({ v: 1, pets: [] });
const total = (stats) => stats.reduce((a, b) => a + b, 0);

// Pets with an ID carry it to their next terminal. Older rolls keep their original derived ID.
export const entryId = (address, p) =>
  p.id ?? `${address}|${p.species}|${p.rarity}|${p.eyes}|${p.hat ?? "none"}|${p.shiny ? "shiny" : "plain"}|${p.name}|${p.stats.join(",")}`;
const validEntry = (e) => validPet(e) && typeof e.id === "string" && typeof e.agent === "string" && typeof e.place === "string"
  && typeof e.metAt === "string" && !Number.isNaN(Date.parse(e.metAt))
  && e.stats.every((v) => Number.isInteger(v) && v >= 0 && v <= 100);

// The file's text (null when there is none yet) as a collection. Throws on anything that isn't a
// version-1 collection, so it is reported and never overwritten. Damaged rows are left out of what's
// shown and counted in `bad`: saveNew then refuses to write, since the rewrite would lose them.
export function parseCollection(text) {
  if (text === null || text === undefined) return empty();
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`the pet collection isn't valid JSON (${e.message})`); }
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.pets)) {
    throw new Error("the pet collection file isn't a collection (no pets list)");
  }
  if (data.v !== 1) throw new Error(`the pet collection file is version ${JSON.stringify(data.v ?? null)}, this Pets reads version 1`);
  const pets = data.pets.filter(validEntry);
  return { v: 1, pets, bad: data.pets.length - pets.length };
}

// items: [{ address, pet, agent, place }]. Returns the collection with the new ones and how many.
export function addPets(col, items, now) {
  const known = new Set(col.pets.map((e) => e.id));
  const fresh = [];
  for (const { address, pet: p, agent, place } of items) {
    const id = entryId(address, p);
    if (known.has(id)) continue;
    known.add(id);
    fresh.push({ id, species: p.species, rarity: p.rarity, eyes: p.eyes, hat: p.hat, shiny: p.shiny, name: p.name,
      stats: [...p.stats], agent: agent ?? "", place: place ?? "", metAt: new Date(now).toISOString() });
  }
  return { col: fresh.length ? { v: 1, pets: [...col.pets, ...fresh] } : { v: 1, pets: col.pets }, added: fresh.length };
}

// The ids of the pets that are out. held(address) says whether the pet there is (roll.js heldBy):
// one in a shell whose agent quit stays in the cast, so a restart there finds it, but it's free
// to take. Without held, every pet in the cast is out.
export function assignedIds(cast, held = () => true) {
  const ids = new Set();
  for (const [address, pet] of Object.entries(cast)) {
    if (validPet(pet) && held(address)) ids.add(entryId(address, pet));
  }
  return ids;
}

// The cast with pet at address, taken from any terminal whose agent has quit.
function moveTo(cast, address, pet) {
  const next = {};
  for (const [a, p] of Object.entries(cast)) if (!validPet(p) || entryId(a, p) !== pet.id) next[a] = p;
  return { ...next, [address]: pet };
}

const strongestFirst = (a, b) => better(b, a) || Date.parse(b.metAt) - Date.parse(a.metAt);
const look = (p) => `${p.rarity}|${p.shiny}|${p.eyes}|${p.hat ?? "none"}`;

// The swap menu: the best pet of each species, and how many looks of it were met.
export function swapChoices(col, cast, held) {
  const assigned = assignedIds(cast, held);
  const species = new Map();
  for (const pet of col.pets) {
    const s = species.get(pet.species) ?? { pet, looks: new Set() };
    if (strongestFirst(pet, s.pet) < 0) s.pet = pet;
    s.looks.add(look(pet));
    species.set(pet.species, s);
  }
  return [...species.values()].sort((a, b) => strongestFirst(a.pet, b.pet))
    .map(({ pet, looks }) => ({ pet, assigned: assigned.has(pet.id), versions: looks.size }));
}

// Every look met of one species, best first. Pets that look the same share a row: the best one
// that is free, or the best one when all are out.
export function swapVersions(col, species, cast, held) {
  const assigned = assignedIds(cast, held);
  const byLook = new Map();
  for (const pet of col.pets.filter((p) => p.species === species).sort(strongestFirst)) {
    const kept = byLook.get(look(pet));
    if (!kept || (assigned.has(kept.id) && !assigned.has(pet.id))) byLook.set(look(pet), pet);
  }
  return [...byLook.values()].sort(strongestFirst).map((pet) => ({ pet, assigned: assigned.has(pet.id) }));
}

export function restorePet(cast, address, pet, held) {
  if (!validPet(cast[address]) || assignedIds(cast, held).has(pet.id)) return null;
  return moveTo(cast, address, pet);
}

// An egg takes a pet from the collection. Null when the agent already has a pet or that pet is out with another agent.
export function placePet(cast, address, pet, held) {
  if (validPet(cast[address]) || assignedIds(cast, held).has(pet.id)) return null;
  return moveTo(cast, address, pet);
}

// Which of two pets is better: rarity first, then shiny, then the higher stat total.
export function better(a, b) {
  return (RANK[a.rarity] - RANK[b.rarity]) || (Number(a.shiny) - Number(b.shiny)) || (total(a.stats) - total(b.stats));
}

// species → { best, count, met (newest first) }, only for species met at least once.
export function bySpecies(col) {
  const out = new Map();
  for (const e of col.pets) {
    const s = out.get(e.species) ?? { best: e, count: 0, met: [] };
    s.count++;
    s.met.push(e);
    if (better(e, s.best) > 0) s.best = e;
    out.set(e.species, s);
  }
  for (const s of out.values()) s.met.sort((x, y) => y.metAt.localeCompare(x.metAt));
  return out;
}

export function summary(col) {
  const best = Object.fromEntries(RARITIES.map((r) => [r.id, 0]));
  const species = bySpecies(col);
  for (const s of species.values()) best[s.best.rarity]++;
  return { met: col.pets.length, shiny: col.pets.filter((e) => e.shiny).length, species: species.size, best };
}

// Adds the new pets to the file. Reads, merges and writes against what it read; if another copy
// wrote in between, it reads again. Rejects when the file can't be read as a collection.
export async function saveNew(read, write, items, now, path = COLLECTION_PATH, maxBytes = MAX_BYTES) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const text = await read(path);
    const old = parseCollection(text);
    if (old.bad) throw new Error(`the pet collection has ${old.bad} damaged ${old.bad === 1 ? "entry" : "entries"}; it isn't written until fixed, so none is lost`);
    const { col, added } = addPets(old, items, now);
    if (!added) return 0;
    const next = JSON.stringify(col);
    if (utf8Length(next) > maxBytes) throw new Error(`the pet collection is full (Herdr reads files up to 1 MiB): new pets aren't saved`);
    try {
      await write(path, next, text);
      return added;
    } catch (e) {
      if (attempt === 4) throw new Error(`couldn't save the pet collection to ${path}: ${e?.message ?? e}`);
    }
  }
  return 0;
}

// Bytes of a string in UTF-8. Herdr's QuickJS has no TextEncoder.
export function utf8Length(str) {
  let n = 0;
  for (const ch of str) {
    const c = ch.codePointAt(0);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

// Keeps every pet seen until it is saved, whatever happens to its agent meanwhile. see() queues new
// pets; flush() saves the queue (one save at a time, pets seen during it go in the next); a failure
// keeps the queue, reports through onError and waits retryMs before trying again.
export function makeRecorder({ save, now = Date.now, retryMs = 60000, onError }) {
  const pending = new Map(), saved = new Set();
  let busy = false, retryAt = 0;
  return {
    see(items) {
      for (const it of items) {
        const id = entryId(it.address, it.pet);
        if (!saved.has(id) && !pending.has(id)) pending.set(id, it);
      }
    },
    pending: () => pending.size,
    items: () => [...pending.values()],
    async flush() {
      if (busy || !pending.size || now() < retryAt) return false;
      busy = true;
      const batch = [...pending];
      try {
        await save(batch.map(([, it]) => it));
        for (const [id] of batch) { pending.delete(id); saved.add(id); }
        return true;
      } catch (e) {
        retryAt = now() + retryMs;
        onError?.(e);
        return false;
      } finally {
        busy = false;
      }
    },
  };
}
