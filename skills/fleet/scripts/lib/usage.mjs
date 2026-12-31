import { closeSync, openSync, readSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { configDir } from '../../../../hooks/lib/task-context.mjs';
import { readJson, writeJson } from './store.mjs';

const HOUR = 3_600_000;
const WEEK_HOURS = 7 * 24;
const CHUNK = 8 * 1024 * 1024;
const CACHE = 'cache/usage.json';
const LIMITS = 'limits.json';

export function saveLimits(rateLimits, now = Date.now()) {
  const kept = {};
  for (const window of ['five_hour', 'seven_day']) {
    const { used_percentage: used, resets_at: resets } = rateLimits?.[window] ?? {};
    if (Number.isFinite(used) && Number.isFinite(resets)) kept[window] = { used, resetsAt: resets * 1000 };
  }
  if (!Object.keys(kept).length) return;
  const { at = 0, ...before } = readJson(LIMITS, {});
  for (const [window, seen] of Object.entries(kept)) {
    const last = before[window];
    if (last?.resetsAt === seen.resetsAt) seen.used = Math.max(seen.used, last.used);
    if (last?.resetsAt > seen.resetsAt) kept[window] = last;
  }
  const merged = { ...before, ...kept };
  const same = JSON.stringify(before) === JSON.stringify(merged);
  if (!same || now - at > 5 * 60_000) writeJson(LIMITS, { at: now, ...merged });
}

export function readLimits(now = Date.now()) {
  const { at, ...windows } = readJson(LIMITS, {});
  const current = Object.fromEntries(Object.entries(windows).map(([k, w]) => [k, w.resetsAt <= now ? { used: 0, resetsAt: null } : w]));
  return at ? { at, ...current } : null;
}

export function countLines(text, state) {
  for (const line of text.split('\n')) {
    if (!line.includes('"usage"') || !line.includes('"assistant"')) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    const { id, model, usage } = entry.message ?? {};
    const hour = Math.floor(Date.parse(entry.timestamp) / HOUR);
    if (entry.type !== 'assistant' || !usage || !model?.startsWith('claude') || !Number.isFinite(hour)) continue;
    const counts = [usage.input_tokens, usage.output_tokens, usage.cache_read_input_tokens, usage.cache_creation_input_tokens].map((n) => n ?? 0);
    const repeated = id && id === state.last?.id ? state.last.counts : [0, 0, 0, 0];
    const bucket = ((state.hours[hour] ??= {})[model] ??= [0, 0, 0, 0]);
    counts.forEach((n, i) => { bucket[i] += n - repeated[i]; });
    state.last = { id, counts };
  }
  return state;
}

function readNew(path, size, state) {
  const file = openSync(path, 'r');
  try {
    let carry = Buffer.alloc(0);
    let at = state.offset;
    while (at < size) {
      const chunk = Buffer.alloc(Math.min(CHUNK, size - at));
      const read = readSync(file, chunk, 0, chunk.length, at);
      if (!read) break;
      at += read;
      const data = Buffer.concat([carry, chunk.subarray(0, read)]);
      const end = data.lastIndexOf(10) + 1;
      countLines(data.toString('utf8', 0, end), state);
      state.offset += end;
      carry = data.subarray(end);
    }
  } finally {
    closeSync(file);
  }
}

export function tokensByModel(now = Date.now(), root = join(configDir(), 'projects')) {
  const oldest = Math.floor(now / HOUR) - WEEK_HOURS;
  const cached = readJson(CACHE, { files: {} }).files;
  const files = {};
  let names = [];
  try { names = readdirSync(root, { recursive: true }).filter((name) => name.endsWith('.jsonl')); } catch { /* no transcripts yet */ }
  for (const name of names) {
    const path = join(root, name);
    let info;
    try { info = statSync(path); } catch { continue; }
    if (info.mtimeMs < oldest * HOUR) continue;
    const known = cached[name];
    const state = known && known.offset <= info.size ? known : { offset: 0, hours: {}, last: null };
    try { readNew(path, info.size, state); } catch { continue; }
    for (const hour of Object.keys(state.hours)) if (Number(hour) < oldest) delete state.hours[hour];
    files[name] = state;
  }
  writeJson(CACHE, { files });
  return totals(Object.values(files), now);
}

export function totals(states, now) {
  const recent = Math.floor(now / HOUR) - 4;
  const models = new Map();
  for (const { hours } of states) {
    for (const [hour, byModel] of Object.entries(hours)) {
      for (const [model, [input, output, cacheRead, cacheWrite]] of Object.entries(byModel)) {
        const row = models.get(model) ?? { model, fiveHours: 0, week: 0, output: 0, cacheRead: 0 };
        const fresh = input + output + cacheWrite;
        row.week += fresh;
        row.output += output;
        row.cacheRead += cacheRead;
        if (Number(hour) >= recent) row.fiveHours += fresh;
        models.set(model, row);
      }
    }
  }
  return [...models.values()].sort((a, b) => b.week - a.week);
}
