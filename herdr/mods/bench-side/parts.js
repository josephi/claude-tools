// Pure pieces of the pets' rows and overlays, outside the gpui files so Node can test them.
import { rarity } from "./sprites.js";

// Shared state: terminal address -> its pet, so every copy and every overlay agrees.
export const CAST_KEY = "pets.cast";
// Eggs given a pet from the collection (address -> when): they show it at once, without hatching.
export const PLACED_KEY = "pets.placed";
// How long a hatch lasts at most: past it, a placed mark is no longer needed.
export const HATCH_MAX_MS = 10000;

// What a row shows after its pet's name: Rare and up their stars, a shiny also ✦; nothing for a
// plain Common or Uncommon pet, nor for an egg.
export function starsOf(pet) {
  const r = pet ? rarity(pet.rarity) : null;
  if (r?.stars >= 3) return "★".repeat(r.stars) + (pet.shiny ? " ✦" : "");
  return pet?.shiny ? "✦" : null;
}

// The overlays this mod opens on itself, each named by the prop it's opened with.
export const OVERLAYS = ["petCard", "petSwap", "collection", "petsMenu"];
export const overlayOf = (props) => OVERLAYS.find((k) => Boolean(props?.[k])) ?? null;
