#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promisify, parseArgs } from 'node:util';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { homedir, cpus, freemem, loadavg } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { argv, cwd as processCwd, env, exit, stdout } from 'node:process';
import { pathToFileURL } from 'node:url';
import { baseBranch, currentBranch, git, mainCheckout, unpushedCount } from '../../../hooks/lib/task-context.mjs';
import { toKebab } from '../../../hooks/lib/issue-ref.mjs';
import { attentionItems } from './lib/rank.mjs';
import { epicBrief, freeBrief, hqBrief, taskBrief } from './lib/brief.mjs';
import { choosePlace } from './lib/place.mjs';
import { digestText } from './lib/digest.mjs';
import { ghJson, issue as readIssue, login, mergeFacts, openPrs, parseTask } from './lib/github.mjs';
import { laneAtMerge, laneAtStart } from './lib/lane.mjs';
import { hc, label, nameSoon, newSpaceId, newTabId, send, start } from './lib/herdr.mjs';
import { readLimits, tokensByModel } from './lib/usage.mjs';
import { linkedWorktrees } from './lib/worktrees.mjs';
import { schedule } from './lib/schedule.mjs';
import { listResumable, oneAtATime, pause, resume } from './lib/resume.mjs';
import { repoOf, snapshot } from './lib/pyramid.mjs';
import { appendEvent, cloudSessions, newId, openFindings, ownerLane, readEvents, readPolicy, repoPolicy, reviewIsClean } from './lib/store.mjs';

const run = promisify(execFile);
const DAY = 24 * 3_600_000;
const FINDING_KINDS = ['bug', 'improvement', 'debt', 'security', 'question'];
const MAX_WORKERS_PER_EPIC = 3;

const HELP = `bench-fleet: run many Claude Code sessions as one team

See
  status                     the pyramid: scrum master, epics, workers, PRs
  attention                  what needs the owner, most urgent first
  bar                        open worktrees, PRs waiting to merge, and Claude usage
  digest                     the daily digest (--deliver: through the scrum master)
  schedule <HH:MM|off>       deliver the digest every day
Start
  hq                         open the scrum master
  epic <ticket>              open a space for an epic, with its lead
  task <ticket>              start a worker (--epic, --lane ship|review, --place local|cloud, --dry-run)
  start <what to do>         start a worker with no ticket (--repo owner/repo, --name, --epic, --lane)
  close <name>               stop tracking a cloud session (done by itself when its ticket closes)
Talk
  tell <name|address> <text> message a session
  report <text>              message this session's lead
  find <title>               file something outside this ticket (--kind, --detail)
  triage                     findings to sort; triage close <id> [--issue <url>]
Decide
  lane <ticket|pr>           the lane and why (--set ship|review)
  place <ticket>             local or cloud, and why
  reviewed <pr>              record a clean code review of the PR's current commit
Recover
  sessions                   sessions that stopped
  resume [id...|--all]       reopen them; those cut off mid-work continue
  pause [name...] --yes      stop herdr sessions so they can be resumed (default: every one)

Add --json for machine output. A ticket is owner/repo#12, a URL, or 12 inside its repo.`;

const OPTIONS = {
  json: { type: 'boolean' }, all: { type: 'boolean' }, yes: { type: 'boolean' }, deliver: { type: 'boolean' }, 'dry-run': { type: 'boolean' },
  epic: { type: 'string' }, lane: { type: 'string' }, place: { type: 'string' }, set: { type: 'string' },
  kind: { type: 'string' }, detail: { type: 'string' }, issue: { type: 'string' }, repo: { type: 'string' }, name: { type: 'string' }, help: { type: 'boolean', short: 'h' },
};

const oneOf = (value, allowed, what) => {
  if (value !== undefined && !allowed.includes(value)) throw new Error(`${what} must be one of: ${allowed.join(', ')}`);
  return value;
};

function checkoutOf(repo) {
  const roots = [mainCheckout(processCwd()), repoPolicy(repo)?.path];
  const folder = env.BENCH_REPOS_DIR?.trim() || join(homedir(), 'repos');
  if (existsSync(folder)) roots.push(...readdirSync(folder).map((name) => join(folder, name)));
  const found = roots.find((root) => root && existsSync(join(root, '.git')) && repoOf(root)?.toLowerCase() === repo.toLowerCase());
  if (!found) throw new Error(`no checkout of ${repo} found in ${folder}. Clone it there first.`);
  return found;
}

const here = () => repoOf(processCwd());

async function taskFacts(task) {
  const [ticket, me] = await Promise.all([readIssue(task), login()]);
  return { ...ticket, ownRepo: task.repo.split('/')[0].toLowerCase() === me.toLowerCase(), policy: repoPolicy(task.repo) };
}

const machine = () => ({ freeMb: Math.round(availableMemory() / 1e6), loadPerCpu: loadavg()[0] / cpus().length });
const availableMemory = () => process.availableMemory?.() ?? freemem();

const TYPE_BY_LABEL = { bug: 'fix', fix: 'fix', feat: 'feat', enhancement: 'feat', chore: 'chore', docs: 'docs', documentation: 'docs', refactor: 'refactor', perf: 'perf', test: 'test', security: 'fix', infra: 'infra' };

export function branchFor(number, title, labels) {
  const prefix = title.match(/^(feat|fix|chore|docs|refactor|perf|test|infra)\b/i)?.[1].toLowerCase();
  const type = prefix ?? labels.map((l) => TYPE_BY_LABEL[l.toLowerCase()]).find(Boolean) ?? 'feat';
  const goal = toKebab(title.replace(/^\w+(\([^)]*\))?!?:\s*/, '')).split('-').slice(0, 5).join('-') || 'task';
  return { type, branch: `${type}/${number}_${goal}`, worktree: `${type}-${number}` };
}

async function ensureWorktree(root, task, ticket) {
  const { branch, worktree } = branchFor(task.number, ticket.title, ticket.labels);
  const path = join(root, '.claude', 'worktrees', worktree);
  if (existsSync(path)) return path;
  const base = baseBranch(root) ?? 'main';
  await run('git', ['-C', root, 'fetch', 'origin', base], { timeout: 60_000 });
  const exists = git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], root);
  const args = exists ? [path, branch] : ['--no-track', '-b', branch, path, `origin/${base}`];
  await run('git', ['-C', root, 'worktree', 'add', ...args], { timeout: 60_000 });
  return path;
}

const repoName = (repo) => repo.split('/')[1];

async function asksForTrust(address) {
  await sleep(2500);
  return /trust this (folder|repository)/i.test(await hc(['read', address, '--lines', '0']).catch(() => ''));
}

async function openTab({ name, cwd, role, epic, issue, lane, space, brief, tabName }) {
  const isNewSpace = !space;
  const spaceId = space ?? newSpaceId();
  const tabId = newTabId();
  const address = await start({
    name, cwd,
    labels: { 'herdr.space': spaceId, 'herdr.tab': tabId, 'bench.role': role, 'bench.epic': epic, 'bench.issue': issue, 'bench.lane': lane },
    argv: ['claude', '--name', name, '--remote-control', name, brief],
  });
  if (isNewSpace) await nameSoon('space.rename', { id: spaceId, name: tabName });
  await nameSoon('tab.rename', { id: tabId, name: tabName });
  return { address, space: spaceId, name, ...(await asksForTrust(address) ? { waiting: `open ${name} in herdr and answer the trust question; this happens once per folder` } : {}) };
}

const commands = {
  async status(_args, { json }) {
    const { nodes: _nodes, prs: _prs, ...tree } = await snapshot();
    return json ? tree : statusText(tree);
  },

  async attention(_args, { json }) {
    const snap = await snapshot();
    const items = attentionItems({ nodes: snap.nodes, prs: await ownPrs(snap.prs), findings: await allFindings() });
    if (json) return { items, failed: snap.failed };
    return items.length ? items.map((i) => `${String(Math.round(i.score)).padStart(3)}  ${i.title}: ${i.reason}${i.url ? `\n     ${i.url}` : ''}`).join('\n') : 'Nothing needs you.';
  },

  async bar(_args, { json }) {
    const checkouts = localCheckouts();
    const trees = (await Promise.all(checkouts.map(({ root, repo }) => linkedWorktrees(root, repo ?? root.split('/').at(-1))))).flat();
    const repos = new Set([...checkouts.filter(({ repo, root }) => repo && (repoPolicy(repo) || trees.some((t) => t.repo === repo) || git(['rev-list', '--count', '--since=30.days', 'HEAD'], root) > 0)).map(({ repo }) => repo), ...Object.keys(readPolicy().repos ?? {})]);
    const failed = [];
    const prs = await ownPrs((await Promise.all([...repos].map((repo) => openPrs(repo).catch(() => { failed.push(repo); return []; })))).flat());
    const bar = { worktrees: trees, prs, failed, usage: { limits: readLimits(), models: tokensByModel() } };
    return json ? bar : barText(bar);
  },

  async digest(_args, { json, deliver }) {
    if (deliver) {
      const opened = await commands.hq();
      if (opened.note && !opened.address) throw new Error('the scrum master is open outside herdr, so the digest cannot be typed into it');
      if (opened.note) await send(opened.address, 'Daily digest: run `bench-fleet digest`, show it, and propose the one thing to do next.');
      return { delivered: opened.name };
    }
    await closeFinishedCloud();
    const since = new Date(Date.now() - DAY).toISOString();
    const [snap, findings, me] = await Promise.all([snapshot({ maxAgeMs: 0 }), allFindings(), login()]);
    const merged = await ghJson(['search', 'prs', '--author', me, '--merged-at', `>=${since.slice(0, 10)}`, '--limit', '20', '--json', 'number,title,url,repository'])
      .then((prs) => prs.map((p) => ({ ...p, repo: p.repository.nameWithOwner })), () => []);
    const items = attentionItems({ nodes: snap.nodes, prs: await ownPrs(snap.prs), findings });
    const lanes = readEvents('lanes').filter((e) => e.type === 'lane' && e.at >= since);
    return json ? { items, merged, counts: snap.counts, findings } : digestText({ items, snapshot: snap, merged, findings, lanes });
  },

  async schedule([time]) {
    return schedule(time);
  },

  async hq() {
    const { hq } = await snapshot({ withPrs: false, strict: true });
    if (hq) return { note: 'the scrum master is already open', address: hq.address, name: hq.name };
    const folder = env.BENCH_REPOS_DIR?.trim() || join(homedir(), 'repos');
    return openTab({ name: 'scrum-master', cwd: folder, role: 'scrum', brief: hqBrief(), tabName: 'HQ' });
  },

  async epic([ticket]) {
    const task = parseTask(ticket, here());
    const snap = await snapshot({ withPrs: false, strict: true });
    const open = snap.epics.find((e) => e.id === task.id && e.lead);
    if (open) return { note: 'this epic already has a lead', address: open.lead.address, name: open.lead.name };
    const issue = await readIssue(task);
    return openTab({
      name: `${repoName(task.repo)}__epic-${task.number}`, cwd: checkoutOf(task.repo), role: 'epic', epic: task.id, issue: task.id,
      brief: epicBrief({ task, issue }), tabName: `${toKebab(issue.title).slice(0, 24)} #${task.number}`,
    });
  },

  async task([ticket], flags) {
    const task = parseTask(ticket, here());
    const epic = flags.epic ? parseTask(flags.epic, task.repo).id : null;
    const facts = await taskFacts(task);
    const root = checkoutOf(task.repo);
    const lane = laneAtStart({ ...facts, ownerLane: oneOf(flags.lane, ['ship', 'review'], '--lane') ?? ownerLaneOf(task.id) });
    const onBase = currentBranch(root) === (baseBranch(root) ?? 'main');
    const choice = choosePlace({
      ownerPlace: oneOf(flags.place, ['local', 'cloud'], '--place'), title: facts.title, labels: facts.labels,
      branchPushed: onBase && unpushedCount(root) === 0, machine: machine(),
    });
    if (choice.place === 'cloud' && !onBase) throw new Error(`a cloud session copies the branch that is checked out in ${root}. Switch it to the base branch first.`);
    const name = `${repoName(task.repo)}__${task.number}`;
    const plan = { task: task.id, title: facts.title, lane, ...choice, name };
    if (flags['dry-run']) return plan;

    await closeFinishedCloud();
    const snap = await snapshot({ withPrs: false, strict: true });
    const running = snap.nodes.find((n) => n.issue === task.id && n.role === 'task');
    if (running) return { note: 'a session already works on this ticket', name: running.name, address: running.address, url: running.url };
    const home = snap.epics.find((e) => e.id === epic);
    const active = (home?.workers ?? []).filter((w) => w.status !== 'idle').length;
    if (epic && active >= MAX_WORKERS_PER_EPIC && choice.place === 'local') throw new Error(`${active} workers already run for this epic. Wait for one, or use --place cloud.`);

    const brief = taskBrief({ task, issue: facts, place: choice.place, lane, epic });
    appendEvent('lanes', { type: 'lane', task: task.id, ...lane });
    if (choice.place === 'cloud') return { ...plan, ...(await startCloud({ root, name, brief, task, epic, lane })) };
    const cwd = await ensureWorktree(root, task, facts);
    return { ...plan, cwd, ...(await openTab({ name, cwd, role: 'task', epic, issue: task.id, lane: lane.lane, space: home?.space, brief, tabName: `#${task.number} ${toKebab(facts.title).slice(0, 20)}` })) };
  },

  async start(words, flags) {
    const text = words.join(' ').trim();
    if (!text) throw new Error('usage: bench-fleet start "<what to do>" [--repo owner/repo] [--name <name>]');
    const repo = flags.repo ?? here();
    if (!repo) throw new Error('name the repo with --repo owner/repo');
    const cwd = checkoutOf(repo);
    const epic = flags.epic ? parseTask(flags.epic, repo).id : null;
    const lane = oneOf(flags.lane, ['ship', 'review'], '--lane') ?? 'review';
    const goal = toKebab(flags.name ?? text).split('-').slice(0, 5).join('-') || 'work';
    const snap = await snapshot({ withPrs: false, strict: true });
    return openTab({
      name: `${repoName(repo)}__${goal}`, cwd, role: 'task', epic, lane, space: snap.epics.find((e) => e.id === epic)?.space ?? spaceOf(snap.nodes, repo),
      brief: freeBrief({ text, lane, epic }), tabName: goal,
    });
  },

  async close([target]) {
    const session = cloudSessions().find((c) => c.name === target || c.id === target || c.url === target);
    if (!session) throw new Error(`no cloud session called "${target}"`);
    appendEvent('cloud', { type: 'closed', id: session.id });
    return { closed: session.name };
  },

  async tell([target, ...words]) {
    const text = words.join(' ').trim();
    if (!target || !text) throw new Error('usage: bench-fleet tell <name|address> <text>');
    const { nodes } = await snapshot({ withPrs: false });
    const node = nodes.find((n) => n.address === target || n.name === target || n.issue === target);
    if (!node) throw new Error(`no session called "${target}"`);
    if (!node.address) throw new Error(`"${node.name}" is not in a herdr terminal. Use the SendMessage tool with its name.`);
    await send(node.address, text);
    return { sent: node.name, address: node.address };
  },

  async report(words) {
    const text = words.join(' ').trim();
    if (!text) throw new Error('usage: bench-fleet report <text>');
    const { nodes, hq, epics } = await snapshot({ withPrs: false });
    const self = nodes.find((n) => n.address && n.address === env.HC_TERMINAL_ID);
    const lead = self?.role !== 'epic' ? epics.find((e) => e.id === self?.epic)?.lead : null;
    const target = lead ?? hq;
    if (!target?.address || target.address === self?.address) {
      appendEvent('findings', { type: 'finding', id: newId(), kind: 'question', title: text.slice(0, 200), detail: 'report with no lead to receive it', from: self?.name ?? null, repo: self?.repo ?? here() });
      return { stored: 'no lead is open, so the report waits in triage' };
    }
    await send(target.address, `[report from ${self?.name ?? 'a session'}] ${text}`);
    return { sent: target.name, address: target.address };
  },

  async find(words, flags) {
    const title = words.join(' ').trim();
    if (!title) throw new Error('usage: bench-fleet find <title> [--kind bug] [--detail "..."]');
    const kind = oneOf(flags.kind, FINDING_KINDS, '--kind') ?? 'improvement';
    const id = newId();
    appendEvent('findings', { type: 'finding', id, kind, title, detail: flags.detail ?? '', repo: here(), branch: currentBranch(processCwd()), from: env.HC_TERMINAL_ID ?? null });
    return { filed: id, kind, title };
  },

  async triage([action, id], flags) {
    if (action === 'close') {
      if (!openFindings().some((f) => f.id === id)) throw new Error(`no open finding with the id "${id}"`);
      appendEvent('findings', { type: 'closed', id, issue: flags.issue ?? null });
      return { closed: id, issue: flags.issue ?? null };
    }
    const findings = await allFindings();
    if (flags.json) return { findings };
    return findings.length ? findings.map((f) => `${f.id}  [${f.kind}] ${f.title}${f.repo ? ` (${f.repo})` : ''}${f.detail ? `\n          ${f.detail}` : ''}`).join('\n') : 'The triage inbox is empty.';
  },

  async lane([ticket], flags) {
    const task = parseTask(ticket, here());
    if (flags.set) {
      const lane = { lane: oneOf(flags.set, ['ship', 'review'], '--set'), source: 'owner', reasons: [`the owner chose ${flags.set}`] };
      appendEvent('lanes', { type: 'lane', task: task.id, ...lane });
      return lane;
    }
    const ticketFacts = await ghJson(['api', `repos/${task.repo}/issues/${task.number}`]);
    return ticketFacts.pull_request ? mergeLane(task) : laneAtStart({ ...(await taskFacts(task)), ownerLane: ownerLaneOf(task.id) });
  },

  async place([ticket], flags) {
    const task = parseTask(ticket, here());
    const facts = await taskFacts(task);
    return choosePlace({ ownerPlace: flags.place, title: facts.title, labels: facts.labels, machine: machine() });
  },

  async reviewed([pr]) {
    const task = parseTask(pr, here());
    const { sha } = await mergeFacts(task);
    appendEvent('lanes', { type: 'review', pr: task.id, sha, clean: true });
    return { reviewed: task.id, sha };
  },

  async sessions(_args, { json }) {
    const sessions = await listResumable();
    if (json) return { sessions };
    return sessions.length ? sessions.map((s) => `${s.sessionId}  ${s.state.padEnd(11)}  ${s.name}  ${s.cwd}`).join('\n') : 'No stopped sessions.';
  },

  async resume(ids, { all }) {
    return oneAtATime(async () => {
      const sessions = await listResumable();
      const chosen = ids.length ? sessions.filter((s) => ids.includes(s.sessionId)) : sessions.filter((s) => all || s.state === 'interrupted');
      const unknown = ids.filter((id) => !sessions.some((s) => s.sessionId === id));
      const failed = unknown.map((id) => `${id} (not a stopped session)`);
      const resumed = [];
      for (const session of chosen) {
        try { resumed.push(await resume(session)); } catch (error) { failed.push(`${session.name} (${String(error.stderr || error.message).trim()})`); }
      }
      if (failed.length) throw new Error(`${resumed.length} reopened, ${failed.length} not: ${failed.join(', ')}`);
      return { resumed };
    });
  },

  async pause(names, { yes }) {
    if (!yes) throw new Error('this stops Claude sessions in herdr. Run it again with --yes.');
    return { paused: await pause({ names, exceptPid: Number(env.CLAUDE_PID) || null }) };
  },

  async adopt([role, ticket], flags) {
    oneOf(role, ['scrum', 'epic', 'task'], 'role');
    const address = env.HC_TERMINAL_ID;
    if (!address) throw new Error('this session is not in a herdr terminal');
    const task = ticket ? parseTask(ticket, here()).id : null;
    const epic = role === 'epic' ? task : flags.epic ? parseTask(flags.epic, here()).id : null;
    await label(address, { 'bench.role': role, 'bench.issue': task, 'bench.epic': epic });
    return { address, role, issue: task, epic };
  },
};

function localCheckouts() {
  const folder = env.BENCH_REPOS_DIR?.trim() || join(homedir(), 'repos');
  if (!existsSync(folder)) return [];
  return readdirSync(folder).map((name) => join(folder, name)).filter((root) => existsSync(join(root, '.git'))).map((root) => ({ root, repo: repoOf(root) }));
}

const spaceOf = (nodes, repo) => nodes.find((n) => n.repo === repo && n.space && n.role !== 'scrum' && !n.epic)?.space ?? null;

const ownerLaneOf = (...ids) => {
  const lanes = ids.map((id) => ownerLane(id)).filter(Boolean);
  return lanes.includes('review') ? 'review' : lanes[0] ?? null;
};

async function ticketReasons(repo, number, facts, chosen) {
  if (!number) return [];
  const ticket = await readIssue({ repo, number }).catch(() => ({ title: '', labels: [] }));
  const lane = laneAtStart({ ...ticket, ownerLane: chosen, ownRepo: facts.ownRepo, policy: repoPolicy(repo) });
  return lane.lane === 'review' ? lane.reasons : [];
}

export async function mergeLane(task) {
  const facts = await mergeFacts(task);
  const number = facts.branch.match(/(?:^|[/_-])(\d+)_/)?.[1];
  const chosen = ownerLaneOf(task.id, ...(number ? [`${task.repo}#${number}`] : []));
  const lane = laneAtMerge({
    ...facts, ownerLane: chosen, policy: repoPolicy(task.repo), reviewClean: reviewIsClean(task.id, facts.sha),
    ticketReasons: await ticketReasons(task.repo, number, facts, chosen),
  });
  return { ...lane, sha: facts.sha, base: facts.base };
}

async function ownPrs(prs) {
  const me = await login().catch(() => null);
  return me ? prs.filter((pr) => pr.author === me) : prs;
}

async function allFindings() {
  const repos = new Set([...cloudSessions().map((s) => s.repo), ...Object.keys(readPolicy().repos ?? {})]);
  const remote = await Promise.all([...repos].map((repo) => ghJson(['api', `repos/${repo}/issues?labels=triage&state=open&per_page=50`]).catch(() => [])));
  return [...openFindings(), ...remote.flat().map((i) => ({ id: `${i.html_url}`, kind: 'question', title: i.title, detail: i.html_url, repo: null, at: i.created_at }))];
}

const CLOUD_WAIT_MS = 90_000;

export function cloudAnswer(screen) {
  const url = screen.match(/https:\/\/claude\.ai\/code\/(session_\w+)/);
  if (url) return { id: url[1], url: url[0] };
  if (/trust this folder/i.test(screen)) return { error: 'this repo was never opened in Claude Code here. Run `claude` in it once, answer the trust question, and try again' };
  const error = screen.match(/^\s*(Error: .+)$/m);
  return error ? { error: error[1] } : null;
}

async function closeFinishedCloud() {
  await Promise.all(cloudSessions().map(async (session) => {
    const ticket = await readIssue(parseTask(session.issue)).catch(() => null);
    if (ticket?.state === 'closed') appendEvent('cloud', { type: 'closed', id: session.id });
  }));
}

async function startCloud({ root, name, brief, task, epic, lane }) {
  const address = await start({ name: `cloud-${name}`, cwd: root, labels: {}, argv: ['claude', '--cloud', brief, '--name', name], keep: false });
  const deadline = Date.now() + CLOUD_WAIT_MS;
  let answer = null;
  while (!answer && Date.now() < deadline) {
    await sleep(1500);
    answer = cloudAnswer(await hc(['read', address, '--lines', '60']).catch(() => ''));
  }
  await hc(['kill', address]).catch(() => null);
  await hc(['rm', address]).catch(() => null);
  if (!answer?.url) throw new Error(`the cloud session did not start: ${answer?.error ?? 'no answer in 90 seconds'}`);
  appendEvent('cloud', { type: 'started', id: answer.id, url: answer.url, name, repo: task.repo, issue: task.id, epic, role: 'task', lane: lane.lane });
  return { url: answer.url };
}

const percent = (window) => (window ? `${Math.round(window.used)}%` : 'unknown');

export function barText({ worktrees, prs, usage, failed }) {
  const ready = prs.filter((pr) => !pr.isDraft && pr.checks !== 'fail' && pr.reviewDecision !== 'CHANGES_REQUESTED').length;
  return [
    `${worktrees.length} worktrees open`,
    `${prs.length} PRs to merge (${ready} ready, ${prs.length - ready} not ready)`,
    `Claude: 5 hours ${percent(usage.limits?.five_hour)}, week ${percent(usage.limits?.seven_day)}`,
    ...usage.models.map((m) => `  ${m.model}: ${m.week.toLocaleString('en')} tokens this week on this computer`),
    ...(failed.length ? [`could not read PRs of: ${failed.join(', ')}`] : []),
  ].join('\n');
}

const STATUS_MARK = { working: '●', blocked: '!', done: '✓', idle: '·', cloud: '☁' };
const PR_CHECKS = { pass: 'checks passed', fail: 'checks failed', pending: 'checks running', none: 'no checks', unknown: 'checks unknown' };

function nodeText(node, indent) {
  const pr = node.pr ? `  PR #${node.pr.number}${node.pr.isDraft ? ' draft' : ''}, ${PR_CHECKS[node.pr.checks]}` : '';
  return `${indent}${STATUS_MARK[node.status] ?? '?'} ${node.name}${node.waitingFor ? ` (${node.waitingFor})` : ''}${node.lane ? ` [${node.lane}]` : ''}${pr}`;
}

export function statusText({ hq, epics, loose, counts, failed }) {
  const lines = [hq ? nodeText(hq, '') : 'no scrum master is open (bench-fleet hq)'];
  for (const epic of epics) {
    lines.push(epic.lead ? nodeText(epic.lead, '  ') : `  ${epic.id} (no lead)`);
    epic.workers.forEach((w) => lines.push(nodeText(w, '    ')));
  }
  loose.forEach((n) => lines.push(nodeText(n, '  ')));
  lines.push('', `${counts.working} working, ${counts.blocked} waiting for you, ${counts.done} done, ${counts.idle} idle, ${counts.cloud} in the cloud`);
  failed?.forEach((f) => lines.push(`could not read ${f.repo}: ${f.error}`));
  return lines.join('\n');
}

export async function main(args = argv.slice(2)) {
  const { values, positionals } = parseArgs({ args, options: OPTIONS, allowPositionals: true });
  const [name, ...rest] = positionals;
  if (!name || values.help) return HELP;
  if (!Object.hasOwn(commands, name)) throw new Error(`unknown command "${name}". Run bench-fleet --help.`);
  return commands[name](rest, values);
}

if (argv[1] && existsSync(argv[1]) && import.meta.url === pathToFileURL(realpathSync(argv[1])).href) {
  main().then(
    (result) => stdout.write(`${typeof result === 'string' ? result : JSON.stringify(result, null, 2)}\n`),
    (error) => { console.error(`bench-fleet: ${String(error.stderr || error.message).trim()}`); exit(1); },
  );
}
