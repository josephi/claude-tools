import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { env } from 'node:process';
import { atomicWriteFileSync } from '../../../../hooks/lib/atomic-write.mjs';

export const fleetDir = () => env.BENCH_FLEET_DIR?.trim() || join(homedir(), '.claude', 'bench-fleet');
const file = (name) => join(fleetDir(), name);

function ensureDir(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
}

export const newId = () => randomBytes(4).toString('hex');

export function appendEvent(log, event) {
  ensureDir(fleetDir());
  appendFileSync(file(`${log}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`, { mode: 0o600 });
}

export function readEvents(log) {
  let raw;
  try { raw = readFileSync(file(`${log}.jsonl`), 'utf8'); } catch { return []; }
  return raw.split('\n').flatMap((line) => {
    if (!line) return [];
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

export function readJson(name, fallback) {
  try { return JSON.parse(readFileSync(file(name), 'utf8')); } catch { return fallback; }
}

export function writeJson(name, value) {
  const path = file(name);
  ensureDir(join(path, '..'));
  atomicWriteFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function openFindings(events = readEvents('findings')) {
  const open = new Map();
  for (const e of events) {
    if (e.type === 'finding') open.set(e.id, e);
    if (e.type === 'closed') open.delete(e.id);
  }
  return [...open.values()];
}

export function ownerLane(task, events = readEvents('lanes')) {
  return events.findLast((e) => e.type === 'lane' && e.task === task && e.source === 'owner')?.lane ?? null;
}

export function reviewIsClean(pr, sha, events = readEvents('lanes')) {
  const last = events.findLast((e) => e.type === 'review' && e.pr === pr && e.sha === sha);
  return last?.clean === true;
}

export function cloudSessions(events = readEvents('cloud')) {
  const open = new Map();
  for (const e of events) {
    if (e.type === 'started') open.set(e.id, e);
    if (e.type === 'closed') open.delete(e.id);
  }
  return [...open.values()];
}

export const policyPath = () => file('policy.json');
export const readPolicy = () => readJson('policy.json', { repos: {} });
export const repoPolicy = (repo, policy = readPolicy()) => policy.repos?.[repo] ?? null;

const SESSION_ID = /^[0-9a-f-]{36}$/i;

export function writeSession(record) {
  if (!SESSION_ID.test(record.sessionId ?? '')) return;
  writeJson(join('sessions', `${record.sessionId}.json`), record);
}

export function readSession(sessionId) {
  return SESSION_ID.test(sessionId ?? '') ? readJson(join('sessions', `${sessionId}.json`), null) : null;
}

export function removeSession(sessionId) {
  if (SESSION_ID.test(sessionId ?? '')) rmSync(file(join('sessions', `${sessionId}.json`)), { force: true });
}

export function readSessions() {
  let names;
  try { names = readdirSync(file('sessions')); } catch { return []; }
  return names.filter((n) => n.endsWith('.json')).map((n) => readSession(n.slice(0, -5))).filter(Boolean);
}
