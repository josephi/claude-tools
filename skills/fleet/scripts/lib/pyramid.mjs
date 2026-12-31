import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { git, currentBranch } from '../../../../hooks/lib/task-context.mjs';
import { issueRefFromBranch } from '../../../../hooks/lib/issue-ref.mjs';
import { terminals } from './herdr.mjs';
import { openPrs } from './github.mjs';
import { cloudSessions, readPolicy, readSession } from './store.mjs';

const run = promisify(execFile);
const STATUS = { busy: 'working', waiting: 'blocked', idle: 'idle' };

export function repoOf(cwd) {
  const url = git(['remote', 'get-url', 'origin'], cwd);
  return url?.match(/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? null;
}

export async function localSessions() {
  const { stdout } = await run('claude', ['agents', '--json'], { timeout: 15_000 });
  return JSON.parse(stdout);
}

function claudeAncestor(pid, sessionPids) {
  let current = pid;
  for (let hop = 0; current && hop < 6; hop++) {
    if (sessionPids.has(current)) return current;
    try { current = Number(execFileSync('ps', ['-o', 'ppid=', '-p', String(current)], { encoding: 'utf8' }).trim()); } catch { return null; }
  }
  return null;
}

export function localNodes(sessions, terms) {
  const byPid = new Map(sessions.map((s) => [s.pid, s]));
  const terminalByPid = new Map();
  for (const t of terms) {
    const pid = byPid.has(t.pid) ? t.pid : claudeAncestor(t.foreground?.pid, byPid);
    if (pid) terminalByPid.set(pid, t);
  }
  return sessions.filter((s) => s.kind !== 'print').map((s) => {
    const term = terminalByPid.get(s.pid);
    const labels = term?.labels ?? {};
    const saved = readSession(s.sessionId)?.labels ?? {};
    const pick = (key) => labels[`bench.${key}`] ?? saved[`bench.${key}`] ?? null;
    const reported = term?.status?.state;
    return {
      name: s.name ?? term?.name ?? s.sessionId.slice(0, 8), sessionId: s.sessionId, address: term?.address ?? null, place: 'local',
      role: pick('role'), epic: pick('epic'), issue: pick('issue'), lane: pick('lane'),
      status: ['blocked', 'done', 'working'].includes(reported) ? reported : STATUS[s.status] ?? 'idle',
      waitingFor: s.waitingFor ?? null, summary: term?.status?.msg ?? null, since: term?.status_ms ? new Date(term.status_ms).toISOString() : null,
      cwd: s.cwd, space: labels['herdr.space'] ?? null, url: null,
    };
  });
}

// Until its folder is trusted, a session is not in `claude agents`, but its terminal already carries the labels.
export function startingNodes(terms, nodes) {
  const known = new Set(nodes.map((n) => n.address));
  return terms.filter((t) => t.labels?.['bench.role'] && !known.has(t.address) && [t.foreground?.name, t.foreground?.argv?.[0], t.argv?.[0]].includes('claude')).map((t) => ({
    name: t.name ?? t.address, sessionId: null, address: t.address, place: 'local', role: t.labels['bench.role'], epic: t.labels['bench.epic'] ?? null,
    issue: t.labels['bench.issue'] ?? null, lane: t.labels['bench.lane'] ?? null, status: 'blocked', waitingFor: 'starting, or waiting for you to trust the folder', summary: null,
    since: t.created_ms ? new Date(t.created_ms).toISOString() : null, cwd: t.cwd, space: t.labels['herdr.space'] ?? null, url: null,
  }));
}

export const cloudNodes = (sessions = cloudSessions()) => sessions.map((s) => ({
  name: s.name, sessionId: s.id, address: null, place: 'cloud', role: s.role ?? 'task', epic: s.epic ?? null, issue: s.issue ?? null,
  lane: s.lane ?? null, status: 'cloud', waitingFor: null, since: s.at, cwd: null, space: null, repo: s.repo, url: s.url, branch: s.branch ?? null,
}));

function locate(node) {
  if (node.place === 'cloud') return node;
  const repo = node.issue?.split('#')[0] ?? repoOf(node.cwd);
  const branch = currentBranch(node.cwd);
  const number = issueRefFromBranch(branch)?.number ?? null;
  return { ...node, repo, branch, issue: node.issue ?? (repo && number ? `${repo}#${number}` : null) };
}

export function matchPr(node, prs) {
  const own = prs.filter((pr) => pr.repo === node.repo);
  const number = node.issue?.split('#')[1];
  return own.find((pr) => node.branch && pr.branch === node.branch)
    ?? own.find((pr) => number && new RegExp(`(^|[/_-])${number}_`).test(pr.branch))
    ?? null;
}

const issueUrl = (id) => (id ? `https://github.com/${id.replace('#', '/issues/')}` : null);

export function buildPyramid(nodes) {
  const epics = new Map();
  const epicOf = (id) => {
    if (!epics.has(id)) epics.set(id, { id, title: id, url: issueUrl(id), space: null, lead: null, workers: [] });
    return epics.get(id);
  };
  let hq = null;
  const loose = [];
  for (const node of nodes) {
    if (node.role === 'scrum' && !hq) hq = node;
    else if (node.role === 'epic' && node.epic) {
      const epic = epicOf(node.epic);
      Object.assign(epic, { lead: node, title: node.name, space: node.space });
    } else if (node.epic) epicOf(node.epic).workers.push(node);
    else loose.push(node);
  }
  const counts = { working: 0, blocked: 0, done: 0, idle: 0, cloud: 0 };
  for (const node of nodes) counts[node.status] = (counts[node.status] ?? 0) + 1;
  return { hq, epics: [...epics.values()], loose, counts };
}

export async function snapshot({ maxAgeMs, withPrs = true, strict = false } = {}) {
  const failed = [];
  const readable = localSessions().catch((error) => {
    if (strict) throw new Error(`the running sessions could not be read, so nothing was started: ${String(error.message).split('\n')[0]}`);
    failed.push({ repo: 'the session list', error: String(error.message).split('\n')[0] });
    return [];
  });
  const [sessions, terms] = await Promise.all([readable, terminals()]);
  const local = localNodes(sessions, terms);
  const nodes = [...local, ...(failed.length ? [] : startingNodes(terms, local)), ...cloudNodes()].map(locate);
  const repos = new Set([...nodes.map((n) => n.repo).filter(Boolean), ...Object.keys(readPolicy().repos ?? {})]);
  const prs = withPrs
    ? (await Promise.all([...repos].map((repo) => openPrs(repo, { maxAgeMs }).catch((error) => {
      failed.push({ repo, error: String(error.stderr || error.message).split('\n')[0] });
      return [];
    })))).flat()
    : [];
  for (const node of nodes) {
    node.issueUrl = issueUrl(node.issue);
    node.pr = matchPr(node, prs);
    node.title = node.pr?.title ?? node.issue ?? null;
  }
  return { generatedAt: new Date().toISOString(), nodes, prs, failed, ...buildPyramid(nodes) };
}
