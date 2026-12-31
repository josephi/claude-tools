import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readJson, writeJson } from './store.mjs';

const run = promisify(execFile);
const CACHE_MS = 60_000;
const REPO = /^[\w.-]+\/[\w.-]+$/;
const TASK = /^([\w.-]+\/[\w.-]+)#(\d+)$/;

export function parseTask(text, defaultRepo = null) {
  const url = String(text).match(/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)/);
  if (url) return { repo: url[1], number: Number(url[2]), id: `${url[1]}#${url[2]}` };
  const full = String(text).match(TASK);
  if (full) return { repo: full[1], number: Number(full[2]), id: full[0] };
  const bare = String(text).match(/^#?(\d+)$/);
  if (bare && defaultRepo) return { repo: defaultRepo, number: Number(bare[1]), id: `${defaultRepo}#${bare[1]}` };
  throw new Error(`"${text}" is not a ticket: use owner/repo#number, a GitHub URL, or a number inside its repo`);
}

export async function gh(args, options = {}) {
  const { stdout } = await run('gh', args, { timeout: 20_000, maxBuffer: 16 * 1024 * 1024, ...options });
  return stdout;
}

export const ghJson = async (args, options) => JSON.parse(await gh(args, options));

const ROLLUP = { SUCCESS: 'pass', FAILURE: 'fail', ERROR: 'fail', PENDING: 'pending', EXPECTED: 'pending' };
export const checksState = (rollup) => (rollup ? ROLLUP[rollup.state] ?? 'unknown' : 'none');

const OPEN_PRS = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){pullRequests(states:OPEN,first:50,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{number title url isDraft headRefName reviewDecision updatedAt author{login} commits(last:1){nodes{commit{statusCheckRollup{state}}}}}}}}`;

export async function openPrs(repo, { maxAgeMs = CACHE_MS } = {}) {
  if (!REPO.test(repo)) return [];
  const cacheName = `cache/${repo.replace('/', '__')}.json`;
  const cached = readJson(cacheName, null);
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.prs;
  const [owner, name] = repo.split('/');
  const answer = await ghJson(['api', 'graphql', '-f', `query=${OPEN_PRS}`, '-f', `owner=${owner}`, '-f', `name=${name}`]);
  const prs = answer.data.repository.pullRequests.nodes.map((pr) => ({
    repo, number: pr.number, title: pr.title, url: pr.url, isDraft: pr.isDraft, branch: pr.headRefName,
    state: 'OPEN', reviewDecision: pr.reviewDecision, updatedAt: pr.updatedAt, author: pr.author?.login ?? null,
    checks: checksState(pr.commits.nodes[0]?.commit.statusCheckRollup),
  }));
  writeJson(cacheName, { at: Date.now(), prs });
  return prs;
}

export async function issue(task) {
  const { title, body, labels, html_url: url, state } = await ghJson(['api', `repos/${task.repo}/issues/${task.number}`]);
  return { title, body: body ?? '', labels: labels.map((l) => l.name), url, state };
}

export async function login() {
  const cached = readJson('cache/login.json', null);
  if (cached) return cached.login;
  const value = (await gh(['api', 'user', '-q', '.login'])).trim();
  writeJson('cache/login.json', { login: value });
  return value;
}

export async function mergeFacts(task) {
  const base = `repos/${task.repo}`;
  const [pr, files, me] = await Promise.all([
    ghJson(['pr', 'view', String(task.number), '-R', task.repo, '--json', 'title,labels,isDraft,reviewDecision,headRefOid,headRefName,baseRefName,changedFiles,statusCheckRollup']),
    ghJson(['api', '--paginate', '--slurp', `${base}/pulls/${task.number}/files?per_page=100`]).then((pages) => pages.flat()),
    login(),
  ]);
  const complete = files.length === pr.changedFiles;
  return {
    title: pr.title, labels: pr.labels.map((l) => l.name), isDraft: pr.isDraft, reviewDecision: pr.reviewDecision,
    sha: pr.headRefOid, branch: pr.headRefName, base: pr.baseRefName, checks: rollupOf(pr.statusCheckRollup),
    files: complete ? files.map((f) => ({ path: f.filename, additions: f.additions, deletions: f.deletions })) : null,
    ownRepo: task.repo.split('/')[0].toLowerCase() === me.toLowerCase(),
  };
}

export function rollupOf(checks) {
  if (!checks?.length) return 'none';
  const results = checks.map((c) => (c.__typename === 'StatusContext' ? c.state : c.status === 'COMPLETED' ? c.conclusion : 'PENDING'));
  if (results.some((r) => ['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'STALE'].includes(r))) return 'fail';
  if (results.some((r) => ['PENDING', 'EXPECTED', 'QUEUED'].includes(r))) return 'pending';
  return results.includes('SUCCESS') ? 'pass' : 'none';
}
