// Sprite frames as SVG files under the app home, written once with herdr's writeTextFile and shown
// with image(): two images per pet instead of hundreds of native blocks (which kept the window busy).
// Pure: the file functions come in, so node tests use an in-memory stand-in.
import { compose, eggGrid } from "./sprites.js";
import { toRuns } from "./runs.js";

export const SPRITE_DIR = "data/pets/sprites";
// Bump when the art changes, so old files aren't shown for new looks.
const ART_VERSION = 10;

// width/height: GPUI rasterizes an SVG at its declared size, so 24 would blur the 136 px card pet.
export function toSvg(grid, dy) {
  const rects = toRuns(grid).map(({ x, y, w, c }) => {
    const fill = c.length === 9 ? `fill="${c.slice(0, 7)}" fill-opacity="${(parseInt(c.slice(7), 16) / 255).toFixed(3)}"` : `fill="${c}"`;
    return `<rect x="${x}" y="${y + dy}" width="${w}" height="1" ${fill}/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="192" height="192" shape-rendering="crispEdges">${rects.join("")}</svg>`;
}

// "shadow": the pet's shape in one grey, the collection's mark for a species not met yet.
const SHADOW = "#3a3f4f";
// The egg an agent shows before its first prompt, as a pet for spriteKey; pose "egg" draws it.
export const EGG = { species: "egg", rarity: "common", eyes: "dot", hat: null, shiny: false };

function art(pet, pose, frame) {
  if (pose === "egg") return { grid: eggGrid(), dy: 0 };
  if (pose === "egg-crack") return { grid: eggGrid("crack"), dy: 0 };
  if (pose === "egg-burst") return { grid: eggGrid("burst"), dy: 0 };
  if (pose !== "shadow") return compose(pet, pose, frame);
  const { grid } = compose(pet, "plain", 0);
  return { grid: grid.map((row) => row.map((c) => (c ? SHADOW : c))), dy: 0 };
}

// Only working and needs-you pets move. Every other pose (idle and done can last hours, the
// collection's shadows and still pets) is one image: a loop redraws the whole window about 30
// times a second while it's shown.
export const framesOf = (pose) => (pose === "work" || pose === "blocked" ? [0, 1] : [0]);

export const spriteKey = (pet, pose, frame) =>
  `v${ART_VERSION}-${pet.species}-${pet.rarity}-${pet.eyes}-${pet.hat ?? "none"}-${pet.shiny ? "shiny" : "plain"}-${pose}-${frame}`;

// read(path) -> text|null and write(path, text, expected) are herdr's readTextFile/writeTextFile.
export function makeStore({ root, read, write }) {
  const done = new Set();
  const inflight = new Map();
  // Writes the file at rel (under root) once, from make() when it's missing or not whole.
  function ensureFile(rel, make) {
    if (done.has(rel)) return Promise.resolve(rel);
    if (inflight.has(rel)) return inflight.get(rel);
    const path = `${root}/${rel}`;
    const job = (async () => {
      try {
        const old = await read(path);
        // A file that isn't a whole drawn picture (empty, truncated) is written again over itself.
        const whole = (t) => typeof t === "string" && t.startsWith("<svg") && t.includes("<rect") && t.endsWith("</svg>");
        if (!whole(old)) {
          try {
            await write(path, make(), old);
          } catch (e) {
            // Another copy (the card, another window) may have written it first: that's fine.
            if (!whole(await read(path))) throw e;
          }
        }
        done.add(rel);
        return rel;
      } catch (e) {
        throw new Error(`can't write ${path}: ${e?.message ?? e}`);
      } finally {
        inflight.delete(rel);
      }
    })();
    inflight.set(rel, job);
    return job;
  }
  return {
    ensure(pet, pose, frame) {
      return ensureFile(`${SPRITE_DIR}/${spriteKey(pet, pose, frame)}.svg`, () => { const { grid, dy } = art(pet, pose, frame); return toSvg(grid, dy); });
    },
    // Any other picture (the rarity effects), under its own relative path.
    ensureFile,
  };
}
