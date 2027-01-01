import { kill } from 'node:process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { uptime } from 'node:os';
import { join } from 'node:path';
import { WORKTREES_DIR } from '../../../../hooks/lib/worktree-path.mjs';
import { closedAddresses, hc, newSpaceId, newTabId, start, terminals, typeInShell } from './herdr.mjs';
import { localSessions } from './pyramid.mjs';
import { fleetDir, readSession, readSessions, removeSession, writeSession } from './store.mjs';
import { CONTINUE, WORKTREE_GONE } from './brief.mjs';

const KEEP_MS = 14 * 24 * 3_600_000;
const SHELL = /^-?(ba|z|fi|da)?sh$/;

const closedByOwner = (record, { closed, bootedAt }) =>
  record.state !== 'working' && !record.paused && closed.has(record.terminal) && Date.parse(record.at) > bootedAt;

export function resumable(records, liveIds, { now = Date.now(), closed = new Set(), bootedAt = 0, exists = existsSync } = {}) {
  return records
    .filter((r) => r.state !== 'ended' && !liveIds.has(r.sessionId) && now - Date.parse(r.at) < KEEP_MS)
    .filter((r) => !closedByOwner(r, { closed, bootedAt }))
    .filter((r) => !r.transcript || exists(r.transcript))
    .map((r) => ({ sessionId: r.sessionId, name: r.name ?? r.sessionId.slice(0, 8), cwd: r.cwd, state: r.state === 'working' ? 'interrupted' : 'idle', since: r.at }))
    .sort((a, b) => (a.state === b.state ? b.since.localeCompare(a.since) : a.state === 'interrupted' ? -1 : 1));
}

export function folderFor(cwd, exists = existsSync) {
  if (exists(cwd)) return { cwd, worktreeGone: false };
  const marker = join('/', WORKTREES_DIR, '/');
  const at = cwd.indexOf(marker);
  if (at <= 0) return null;
  const main = cwd.slice(0, at);
  const worktree = join(main, WORKTREES_DIR, cwd.slice(at + marker.length).split('/')[0]);
  if (exists(worktree)) return { cwd: worktree, worktreeGone: false };
  return exists(main) ? { cwd: main, worktreeGone: true } : null;
}

export async function listResumable() {
  const [sessions, closed] = await Promise.all([localSessions(), closedAddresses()]);
  return resumable(readSessions(), new Set(sessions.map((s) => s.sessionId)), { closed, bootedAt: Date.now() - uptime() * 1000 });
}

const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;

export function resumeArgv(session) {
  const resumed = ['claude', '--resume', session.sessionId];
  if (session.state !== 'interrupted') return session.worktreeGone ? [...resumed, '--system-prompt-snapshot', 'off', '--append-system-prompt', WORKTREE_GONE] : resumed;
  return [...resumed, session.worktreeGone ? `${CONTINUE} ${WORKTREE_GONE}` : CONTINUE];
}

const LOCK_MS = 3 * 60_000;

export async function oneAtATime(work) {
  const lock = join(fleetDir(), 'resume.lock');
  mkdirSync(fleetDir(), { recursive: true });
  try {
    if (Date.now() - statSync(lock).mtimeMs > LOCK_MS) rmSync(lock, { recursive: true, force: true });
  } catch { /* no lock is held */ }
  try { mkdirSync(lock); } catch { throw new Error('another resume is running'); }
  try { return await work(); } finally { rmSync(lock, { recursive: true, force: true }); }
}

export const isSamePane = (terminal, record) => Boolean(record.labels?.['herdr.tab']) && terminal.labels?.['herdr.tab'] === record.labels['herdr.tab'];

const isFreeShell = (t) => t && t.state === 'live' && (!t.foreground || SHELL.test(t.foreground.name ?? ''));

export async function resume(stopped) {
  const folder = folderFor(stopped.cwd);
  if (!folder) throw new Error(`folder is gone: ${stopped.cwd}`);
  const session = { ...stopped, ...folder };
  const record = readSession(session.sessionId);
  const argv = resumeArgv(session);
  const old = record?.terminal ? (await terminals()).find((t) => t.address === record.terminal) : null;
  if (isFreeShell(old) && isSamePane(old, record)) {
    await typeInShell(old.address, `cd ${quoted(session.cwd)} && ${argv.map(quoted).join(' ')}`);
    return { ...session, address: old.address };
  }
  const labels = { ...(record?.labels ?? {}) };
  labels['herdr.space'] ??= newSpaceId();
  labels['herdr.tab'] = newTabId();
  const address = await start({ name: session.name, cwd: session.cwd, labels, argv });
  return { ...session, address };
}

export async function pause({ names = [], exceptPid } = {}) {
  const [sessions, terms] = await Promise.all([localSessions(), terminals()]);
  const paused = [];
  for (const s of sessions) {
    const term = terms.find((t) => t.pid === s.pid || t.foreground?.pid === s.pid);
    if (!term || s.pid === exceptPid || (names.length && !names.includes(s.name) && !names.includes(term.address))) continue;
    writeSession({
      ...readSession(s.sessionId), sessionId: s.sessionId, name: s.name, cwd: s.cwd, terminal: term.address, labels: keptLabels(term.labels),
      state: s.status === 'idle' ? 'idle' : 'working', at: new Date().toISOString(), paused: true,
    });
    kill(s.pid, 'SIGTERM');
    paused.push({ name: s.name, state: s.status });
  }
  return paused;
}

export const keptLabels = (labels = {}) => Object.fromEntries(
  Object.entries(labels).filter(([k]) => k.startsWith('bench.') || k === 'herdr.space' || k === 'herdr.tab'),
);

export const forget = removeSession;
export const terminalLabels = async (address) => keptLabels(JSON.parse(await hc(['get', address, '--json'], { timeout: 1000 })).labels);
