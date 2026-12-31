// The pictures one copy of the mod shows: pet frames (store.js) and rarity effects (fx.js), written
// once under data/pets/ and shown once written. What a render asks for is written right after it,
// on the copy's own context, and the copy redraws when the files are there.
import { appHome, readTextFile, writeTextFile, checking, notify } from "herdr";
import { petImage } from "./sprite-view.js";
import { makeStore, spriteKey, SPRITE_DIR, framesOf } from "./store.js";
import { FX_DIR } from "./fx.js";

// A picture that failed to write is asked for again after this long (a later redraw comes back to it).
const RETRY_MS = 60000;

export class SpriteCache {
  // cx: the copy's AsyncContext from init(), which may start timers and tasks from a render.
  constructor(cx) {
    this.cx = cx;
    this.store = makeStore({ root: appHome(), read: readTextFile, write: writeTextFile });
    this.ready = new Set();
    this.asked = new Set();
    this.failedAt = new Map();
    this.wanted = [];
    this.flushing = false;
  }

  // The pet's frames for a pose as an image, or null until every frame is written.
  sprite(p, pose, size) {
    const frames = framesOf(pose).map((f) => ({ path: `${SPRITE_DIR}/${spriteKey(p, pose, f)}.svg`, write: () => this.store.ensure(p, pose, f) }));
    if (frames.every((f) => this.ready.has(f.path))) return petImage(frames.map((f) => f.path), pose, size);
    for (const f of frames) this.want(f.path, f.write);
    return null;
  }

  // An effect picture's path, or null until it's written.
  fx(name, make) {
    const path = `${FX_DIR}/${name}.svg`;
    if (this.ready.has(path)) return path;
    this.want(path, () => this.store.ensureFile(path, make));
    return null;
  }

  want(path, write) {
    const due = !this.asked.has(path) || Date.now() - (this.failedAt.get(path) ?? Infinity) > RETRY_MS;
    if (!due) return;
    this.asked.add(path);
    this.failedAt.delete(path);
    this.wanted.push({ path, write });
    // `herdr-app check` ends before async work does: it writes nothing.
    if (this.flushing || checking()) return;
    this.flushing = true;
    this.cx.timer.after(0, (cx) => {
      this.flushing = false;
      this.write(cx);
    });
  }

  // A picture that can't be written leaves the program icon in its place, says why in the log,
  // and posts one toast per Herdr session (globalThis is shared by every copy).
  write(cx) {
    const jobs = this.wanted.splice(0);
    cx.spawn(async (cx) => {
      const results = await Promise.allSettled(jobs.map((j) => j.write()));
      results.forEach((r, i) => {
        if (r.status === "fulfilled") { this.ready.add(r.value); return; }
        this.failedAt.set(jobs[i].path, Date.now());
        const why = r.reason?.message ?? String(r.reason);
        console.error(`pets: ${why}`);
        if (!globalThis.__benchPetsToasted) {
          globalThis.__benchPetsToasted = true;
          notify({ title: "Pets", body: `Can't save pet sprites (${why}). Agents show their program icon instead.`, level: "error" });
        }
      });
      cx.notify();
    });
  }
}
