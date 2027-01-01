#!/usr/bin/env node
// Usage: node skills/fleet/scripts/test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const box = mkdtempSync(join(tmpdir(), 'bench-fleet-'));
process.env.BENCH_FLEET_DIR = join(box, 'fleet');

const { laneAtMerge, laneAtStart, MAX_CHANGED_LINES } = await import('./lib/lane.mjs');
const { choosePlace } = await import('./lib/place.mjs');
const { attentionItems, prNeed } = await import('./lib/rank.mjs');
const { buildPyramid, localNodes, matchPr, startingNodes } = await import('./lib/pyramid.mjs');
const { parseTask, rollupOf } = await import('./lib/github.mjs');
const { freeBrief, taskBrief } = await import('./lib/brief.mjs');
const { digestText } = await import('./lib/digest.mjs');
const { folderFor, isSamePane, keptLabels, oneAtATime, resumable, resumeArgv } = await import('./lib/resume.mjs');
const { startArgs, terminalName } = await import('./lib/herdr.mjs');
const { branchFor, cloudAnswer, statusText } = await import('./fleet.mjs');
const { units } = await import('./lib/schedule.mjs');
const { countLines, readLimits, saveLimits, tokensByModel } = await import('./lib/usage.mjs');
const { parseWorktrees } = await import('./lib/worktrees.mjs');
const store = await import('./lib/store.mjs');
const { nextRecord, endedOnPurpose } = await import('../../../hooks/session-state.mjs');

let pass = 0;
let fail = 0;
function step(label, fn) {
  try { fn(); pass++; console.log(`  ok   ${label}`); }
  catch (e) { fail++; console.log(`  FAIL ${label}\n       ${e.message}`); }
}

const good = {
  title: 'fix: wrong total', labels: [], ownRepo: true, policy: null, checks: 'pass', reviewDecision: null, reviewClean: true, isDraft: false,
  files: [{ path: 'src/total.js', additions: 5, deletions: 2 }, { path: 'src/total.test.js', additions: 9, deletions: 0 }],
};
const merge = (change) => laneAtMerge({ ...good, ...change });

console.log('\nlane - before merge');
step('a small, tested, reviewed change ships', () => assert.equal(merge({}).lane, 'ship'));
for (const [label, change] of [
  ['checks that never ran', { checks: 'none' }], ['running checks', { checks: 'pending' }], ['failed checks', { checks: 'fail' }], ['unknown checks', { checks: undefined }],
  ['no recorded review', { reviewClean: false }], ['a draft', { isDraft: true }], ['requested changes', { reviewDecision: 'CHANGES_REQUESTED' }],
  ['a required approval', { reviewDecision: 'REVIEW_REQUIRED' }], ['files that could not be read', { files: null }], ['an empty diff', { files: [] }],
  ['no test', { files: [good.files[0]] }], ['a test that only lost lines', { files: [good.files[0], { path: 'src/total.test.js', additions: 0, deletions: 80 }] }], ['too many lines', { files: [{ ...good.files[0], additions: MAX_CHANGED_LINES + 1 }, good.files[1]] }],
  ['too many files', { files: Array.from({ length: 16 }, (_, i) => ({ path: `src/${i}.test.js`, additions: 1, deletions: 0 })) }],
  ['someone else\'s repo', { ownRepo: false }], ['a repo the policy keeps in review', { policy: { ship: false } }], ['the review label', { labels: ['lane:review'] }],
]) step(`review: ${label}`, () => assert.equal(merge(change).lane, 'review'));
for (const path of ['src/auth/login.ts', 'src/billing.js', '.env.production', 'db/migrations/3.py', 'infra/main.tf', '.github/workflows/ci.yml', 'Dockerfile', 'package-lock.json', 'openapi.yaml', '.claude/settings.json', 'CLAUDE.md', 'hooks/guard.mjs', 'src/authService.ts', 'AuthController.cs', 'src/requireAuth.ts', 'src/paymentService.ts', 'src/stripeWebhook.ts', 'vercel.json', 'fly.toml', 'rules/autonomy.md', 'skills/fleet/SKILL.md', 'agents/code-reviewer.md', 'skills/fleet/scripts/lib/lane.mjs', 'cloud/setup.sh', 'plugins/x/hooks/safety.mjs']) {
  step(`review: ${path}`, () => assert.equal(merge({ files: [...good.files, { path, additions: 1, deletions: 0 }] }).lane, 'review'));
}
for (const path of ['src/authors.js', 'src/ui/keyboard.js', 'docs/auth.md', 'src/environment.js', 'src/hooks/useMap.ts', 'src/commands/export.js']) {
  step(`ship: ${path}`, () => assert.equal(merge({ files: [...good.files, { path, additions: 1, deletions: 0 }] }).lane, 'ship'));
}
step('docs alone need no test', () => assert.equal(merge({ files: [{ path: 'README.md', additions: 3, deletions: 0 }] }).lane, 'ship'));
step('a repo that opted in ships', () => assert.equal(merge({ ownRepo: false, policy: { ship: true } }).lane, 'ship'));
step('the ship label alone changes nothing', () => assert.equal(merge({ labels: ['lane:ship'], reviewClean: false }).lane, 'review'));
step('the owner\'s ship waives size and tests', () => assert.equal(merge({ ownerLane: 'ship', files: [{ path: 'src/a.js', additions: 900, deletions: 0 }] }).lane, 'ship'));
step('the owner\'s ship does not waive a hard risk', () => assert.equal(merge({ ownerLane: 'ship', files: [{ path: 'db/migrations/1.sql', additions: 1, deletions: 0 }] }).lane, 'review'));
step('the owner\'s ship does not waive a clean review or requested changes', () => {
  assert.equal(merge({ ownerLane: 'ship', reviewClean: false }).lane, 'review');
  assert.equal(merge({ ownerLane: 'ship', reviewDecision: 'CHANGES_REQUESTED' }).lane, 'review');
});
step('the ticket\'s risk stays with its PR', () => assert.equal(merge({ ticketReasons: ['labelled size:L'] }).lane, 'review'));
step('the owner\'s ship does not waive checks', () => assert.equal(merge({ ownerLane: 'ship', checks: 'none' }).lane, 'review'));
step('the review label beats the owner\'s earlier ship', () => assert.equal(merge({ ownerLane: 'ship', labels: ['lane:review'] }).lane, 'review'));

console.log('\nlane - at the start');
step('a plain fix ships', () => assert.equal(laneAtStart({ title: 'fix: typo', labels: [], ownRepo: true }).lane, 'ship'));
step('a risky title is reviewed', () => assert.equal(laneAtStart({ title: 'feat: login page', labels: [], ownRepo: true }).lane, 'review'));
step('a large ticket is reviewed', () => assert.equal(laneAtStart({ title: 'feat: map', labels: ['size:L'], ownRepo: true }).lane, 'review'));
step('an unreadable ticket is reviewed', () => assert.equal(laneAtStart({ ownRepo: true }).lane, 'review'));

console.log('\nchecks');
const run = (conclusion, status = 'COMPLETED') => ({ __typename: 'CheckRun', status, conclusion });
for (const [expected, checks] of [
  ['none', []], ['none', null], ['none', [run('SKIPPED')]], ['pass', [run('SUCCESS'), run('SKIPPED')]], ['fail', [run('SUCCESS'), run('FAILURE')]],
  ['fail', [run('CANCELLED')]], ['fail', [run('STARTUP_FAILURE')]], ['pending', [run('SUCCESS'), run('', 'IN_PROGRESS')]], ['pass', [{ __typename: 'StatusContext', state: 'SUCCESS' }]],
]) step(`${JSON.stringify(checks)?.slice(0, 70)} is ${expected}`, () => assert.equal(rollupOf(checks), expected));

console.log('\nplace');
const roomy = { freeMb: 8000, loadPerCpu: 0.1 };
for (const [expected, input] of [
  ['local', { title: 'fix: docker build', machine: roomy }], ['cloud', { title: 'docs: explain setup', machine: roomy }], ['local', { title: 'fix: total', machine: roomy }],
  ['cloud', { title: 'fix: total', machine: { freeMb: 900, loadPerCpu: 0.1 } }], ['cloud', { title: 'fix: total', machine: { freeMb: 8000, loadPerCpu: 1.5 } }],
  ['local', { title: 'fix: e2e on staging', machine: { freeMb: 900 } }], ['local', { title: 'docs: x', branchPushed: false, machine: roomy }],
  ['local', { title: 'docs: x', role: 'epic', machine: roomy }], ['cloud', { title: 'fix: docker', ownerPlace: 'cloud' }],
]) step(`${expected}: ${JSON.stringify(input)}`, () => assert.equal(choosePlace(input).place, expected));

console.log('\ntickets and names');
step('a URL, a full id and a bare number', () => {
  assert.equal(parseTask('https://github.com/o/r/pull/7').id, 'o/r#7');
  assert.equal(parseTask('o/r#7').number, 7);
  assert.equal(parseTask('#7', 'o/r').id, 'o/r#7');
});
step('a bare number outside a repo is refused', () => assert.throws(() => parseTask('7'), /not a ticket/));
step('a flag is not a ticket', () => assert.throws(() => parseTask('--jq=.x', 'o/r'), /not a ticket/));
step('terminal names fit herdr', () => {
  assert.equal(terminalName('A-clim-v2__684'), 'a-clim-v2__684');
  assert.match(terminalName('שלום'), /^[a-z0-9_-]{1,32}$/);
  assert.ok(terminalName('x'.repeat(80)).length <= 32);
});
step('the branch follows git-conventions', () => {
  assert.deepEqual(branchFor(42, 'fix(#9/map): wrong legend on the map after zoom', []), { type: 'fix', branch: 'fix/42_wrong-legend-on-the-map', worktree: 'fix-42' });
  assert.equal(branchFor(3, 'Broken export', ['bug']).branch, 'fix/3_broken-export');
});
step('a brief is one argument, never shell text', () => {
  const args = startArgs({ name: 'x', cwd: '/r', labels: { 'bench.role': 'task', 'bench.epic': null }, argv: ['claude', '$(rm -rf ~); `id`'] });
  assert.equal(args.at(-1), '$(rm -rf ~); `id`');
  assert.ok(!args.includes('bench.epic=null'));
});

console.log('\npyramid');
const session = (over) => ({ pid: 1, sessionId: 'a', name: 'n', cwd: '/r', status: 'idle', ...over });
const node = (over) => ({ name: 'n', address: 't1', role: 'task', epic: null, issue: null, status: 'idle', repo: 'o/r', branch: null, pr: null, ...over });
step('labels give a session its role, and a session with no terminal still shows', () => {
  const nodes = localNodes([session({ pid: 5 }), session({ pid: 6, sessionId: 'b', status: 'waiting', waitingFor: 'permission prompt' })],
    [{ address: 't9', pid: 5, labels: { 'bench.role': 'epic', 'bench.epic': 'o/r#1' }, status: { state: 'working' } }]);
  assert.deepEqual(nodes.map((n) => [n.address, n.role, n.status]), [['t9', 'epic', 'working'], [null, null, 'blocked']]);
});
step('a session still waiting for trust is counted, a shell or a known session is not', () => {
  const labels = { 'bench.role': 'epic', 'bench.epic': 'o/r#1' };
  const found = startingNodes([
    { address: 't1', argv: ['claude'], labels }, { address: 't2', argv: ['claude'], labels }, { address: 't3', argv: ['/bin/bash'], foreground: null, labels }, { address: 't4', argv: ['claude'], labels: {} },
  ], [{ address: 't2' }]);
  assert.deepEqual(found.map((n) => [n.address, n.status, n.epic]), [['t1', 'blocked', 'o/r#1']]);
});
step('workers sit under their epic, even before it has a lead', () => {
  const tree = buildPyramid([node({ role: 'scrum' }), node({ epic: 'o/r#1' }), node({ role: 'epic', epic: 'o/r#1', name: 'lead' }), node({ epic: 'o/r#2' }), node({ role: null })]);
  assert.equal(tree.hq.role, 'scrum');
  assert.deepEqual(tree.epics.map((e) => [e.id, e.lead?.name ?? null, e.workers.length]), [['o/r#1', 'lead', 1], ['o/r#2', null, 1]]);
  assert.equal(tree.loose.length, 1);
  assert.match(statusText(tree), /o\/r#2 \(no lead\)/);
});
step('a PR is matched by branch, then by ticket, and never across repos', () => {
  const prs = [{ repo: 'o/r', number: 2, branch: 'fix/14_x' }, { repo: 'o/other', number: 3, branch: 'fix/4_y' }, { repo: 'o/r', number: 4, branch: 'fix/4_z' }];
  assert.equal(matchPr(node({ branch: 'fix/14_x' }), prs).number, 2);
  assert.equal(matchPr(node({ issue: 'o/r#4' }), prs).number, 4);
  assert.equal(matchPr(node({ issue: 'o/r#1' }), prs), null);
});

console.log('\nwhat needs the owner');
const pr = (over) => ({ repo: 'o/r', number: 1, title: 't', url: 'u1', isDraft: false, checks: 'pass', reviewDecision: null, updatedAt: '2026-01-01T00:00:00Z', ...over });
step('questions come first, then a security finding, then PRs, then improvements', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  const items = attentionItems({
    now, nodes: [node({ status: 'blocked', name: 'asks' })], prs: [pr({})],
    findings: [{ id: '1', kind: 'improvement', title: 'i', at: '2026-01-01' }, { id: '2', kind: 'security', title: 's', at: '2026-01-01' }],
  });
  assert.deepEqual(items.map((i) => i.title), ['asks', 's', 'o/r#1', 'i']);
});
step('a finished session that asks in its summary is a question, one that only reports is not', () => {
  const ask = (summary, status = 'done') => attentionItems({ nodes: [node({ status, summary })], prs: [], findings: [] }).length;
  assert.equal(ask('verified locally; needs login and a go-ahead'), 1);
  assert.equal(ask('Merge now or wait?', 'idle'), 1);
  assert.equal(ask('all tests pass, PR opened'), 0);
  assert.equal(ask('needs a login', 'working'), 0);
  assert.equal(ask(null), 0);
});
step('drafts and running checks are not a request, a failed draft is', () => {
  assert.equal(prNeed(pr({ isDraft: true })), null);
  assert.equal(prNeed(pr({ checks: 'pending' })), null);
  assert.equal(prNeed(pr({ isDraft: true, checks: 'fail' })).reason, 'checks failed');
  assert.match(prNeed(pr({ checks: 'none' })).reason, /no check has run/);
});
step('age breaks a tie but never beats a more urgent kind', () => {
  const now = Date.parse('2026-06-01');
  const [first] = attentionItems({ now, nodes: [node({ status: 'blocked', name: 'asks' })], prs: [pr({ reviewDecision: 'APPROVED' })], findings: [] });
  assert.equal(first.title, 'asks');
});
step('the digest leads with one thing to do', () => {
  const snapshot = { generatedAt: '2026-01-01T08:00:00Z', counts: { working: 1, blocked: 1, cloud: 0 }, epics: [], failed: [{ repo: 'o/x', error: 'HTTP 404' }] };
  const text = digestText({ items: attentionItems({ nodes: [node({ status: 'blocked', name: 'asks' })], prs: [pr({})], findings: [] }), snapshot, merged: [], findings: [] });
  assert.match(text, /\*\*Do this next:\*\* asks/);
  assert.match(text, /\[o\/r#1\]\(u1\)/);
  assert.match(text, /o\/x: HTTP 404/);
});

console.log('\nbriefs');
const brief = (place, lane = 'ship') => taskBrief({ task: { id: 'o/r#1' }, issue: { url: 'https://github.com/o/r/issues/1', title: 't' }, place, lane: { lane, reasons: ['why'] }, epic: null });
step('a cloud session is told to stop at the PR, whatever its lane', () => {
  assert.match(brief('cloud'), /Never merge/);
  assert.doesNotMatch(brief('cloud'), /bench-fleet|gh pr merge/);
  assert.match(brief('cloud'), /security problem never goes in an issue/);
});
step('a local ship lane merges a pinned commit, a review lane stops', () => {
  assert.match(brief('local'), /--match-head-commit/);
  assert.match(brief('local', 'review'), /Do not merge or deploy/);
});

step('a worker follows its lead, but never takes a merge approval from it', () => assert.match(brief('local'), /directs your work[\s\S]*never an approval to merge/));
step('work with no ticket keeps the request first and stays in review by default', () => {
  const text = freeBrief({ text: 'Find why the export is slow', lane: 'review', epic: null });
  assert.ok(text.startsWith('Find why the export is slow'));
  assert.match(text, /Do not merge or deploy/);
  assert.doesNotMatch(text, /task-start/);
});

step('the cloud launcher reads a link, a trust question or an error off the screen', () => {
  assert.equal(cloudAnswer('Created\nView: https://claude.ai/code/session_01Ab?from=cli').id, 'session_01Ab');
  assert.match(cloudAnswer(' Trust this folder?\n /r').error, /trust question/);
  assert.equal(cloudAnswer('  Error: not signed in\n').error, 'Error: not signed in');
  assert.equal(cloudAnswer('Creating...'), null);
});

console.log('\nrecovery');
const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
step('only sessions that are not running come back, cut-off ones first', () => {
  const at = '2026-01-02T00:00:00Z';
  const rows = resumable([{ sessionId: 'x', cwd: '/r', state: 'idle', at }, { sessionId: 'y', cwd: '/r', state: 'working', at }, { sessionId: 'z', cwd: '/r', state: 'working', at }, { sessionId: 'old', cwd: '/r', state: 'working', at: '2025-01-01T00:00:00Z' }],
    new Set(['z']), { now: Date.parse('2026-01-03') });
  assert.deepEqual(rows.map((r) => [r.sessionId, r.state]), [['y', 'interrupted'], ['x', 'idle']]);
});
step('an idle session whose pane was closed stays closed; every other stopped session comes back', () => {
  const at = '2026-01-02T12:00:00Z';
  const base = { cwd: '/r', state: 'idle', at, terminal: 'shut' };
  const rows = resumable([
    { ...base, sessionId: 'closed' }, { ...base, sessionId: 'paused', paused: true }, { ...base, sessionId: 'cut-off', state: 'working' },
    { ...base, sessionId: 'open-pane', terminal: 't1' }, { ...base, sessionId: 'lost-pane', terminal: 'unknown' }, { ...base, sessionId: 'pre-restart', at: '2026-01-01T12:00:00Z' },
  ], new Set(), { now: Date.parse('2026-01-03'), closed: new Set(['shut']), bootedAt: Date.parse('2026-01-02T00:00:00Z') });
  assert.deepEqual(rows.map((r) => r.sessionId).sort(), ['cut-off', 'lost-pane', 'open-pane', 'paused', 'pre-restart']);
});
step('a resumed session is no longer marked as paused', () => {
  const record = nextRecord({ hook_event_name: 'SessionStart', session_id: id, cwd: '/r' }, { state: 'idle', paused: true, labels: { a: 'b' } }, 't1');
  assert.deepEqual([record.paused, record.labels], [undefined, { a: 'b' }]);
  assert.equal(nextRecord({ hook_event_name: 'Stop', session_id: id }, { state: 'working', paused: true }, 't1').paused, true);
});
step('only a cut-off session is told to continue', () => {
  assert.equal(resumeArgv({ sessionId: id, state: 'idle' }).length, 3);
  assert.match(resumeArgv({ sessionId: id, state: 'interrupted' })[3], /Do not repeat a step/);
});
step('a session with no saved conversation is not offered; one that never recorded it still is', () => {
  const at = new Date().toISOString();
  const records = [['saved', '/p/a.jsonl'], ['empty', '/p/b.jsonl'], ['older', undefined]].map(([sessionId, transcript]) => ({ sessionId, transcript, cwd: '/r', state: 'idle', at }));
  const offered = resumable(records, new Set(), { exists: (path) => path === '/p/a.jsonl' });
  assert.deepEqual(offered.map((r) => r.sessionId).sort(), ['older', 'saved']);
  const started = nextRecord({ hook_event_name: 'SessionStart', session_id: id, cwd: '/r', transcript_path: '/p/a.jsonl' }, null, 't1');
  assert.equal(started.transcript, '/p/a.jsonl');
  assert.equal(nextRecord({ hook_event_name: 'Stop', session_id: id }, started, 't1').transcript, '/p/a.jsonl');
  const resumed = { hook_event_name: 'SessionStart', source: 'resume', session_id: id, cwd: '/r', transcript_path: '/moved/a.jsonl' };
  assert.equal(nextRecord(resumed, started, 't1').transcript, '/p/a.jsonl');
  assert.equal(nextRecord(resumed, null, 't1').transcript, undefined);
});
step('a session reopens in the closest folder that is left', () => {
  const at = (...left) => (path) => left.includes(path);
  const worktree = '/repo/.claude/worktrees/fix-1';
  assert.deepEqual(folderFor(`${worktree}/src`, at('/repo', worktree, `${worktree}/src`)), { cwd: `${worktree}/src`, worktreeGone: false });
  assert.deepEqual(folderFor(`${worktree}/src`, at('/repo', worktree)), { cwd: worktree, worktreeGone: false });
  assert.deepEqual(folderFor(worktree, at('/repo')), { cwd: '/repo', worktreeGone: true });
  assert.equal(folderFor(worktree, at()), null);
  assert.equal(folderFor('/gone', at('/repo')), null);
});
step('a session moved to the main checkout is told so, and an idle one gets no new turn', () => {
  assert.match(resumeArgv({ sessionId: id, state: 'interrupted', worktreeGone: true })[3], /do not edit here/);
  assert.doesNotMatch(resumeArgv({ sessionId: id, state: 'interrupted', worktreeGone: false })[3], /do not edit here/);
  const idle = resumeArgv({ sessionId: id, state: 'idle', worktreeGone: true });
  assert.deepEqual(idle.slice(3, -1), ['--system-prompt-snapshot', 'off', '--append-system-prompt']);
  assert.match(idle.at(-1), /do not edit here/);
});
step('resume opens what it can, then names every session it could not', () => {
  const bin = join(box, 'bin-gone');
  mkdirSync(bin);
  const started = join(box, 'started');
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\necho "[]"\n', { mode: 0o755 });
  writeFileSync(join(bin, 'herdr-core'), `#!/bin/sh
case "$*" in
  run*refused*) echo "core refused" >&2; exit 1;;
  run*) echo "$*" >> '${started}'; echo '{"address":"t9"}';;
  *) echo '{"terminals":[]}';;
esac
`, { mode: 0o755 });
  const cli = (...args) => spawnSync('node', [join(dirname(fileURLToPath(import.meta.url)), 'fleet.mjs'), 'resume', ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  const third = '33333333-3333-4333-8333-333333333333';
  const record = { cwd: box, state: 'working' };
  store.writeSession({ ...record, sessionId: id, name: 'lost', cwd: join(box, 'gone'), at: '2099-01-03T00:00:00Z' });
  store.writeSession({ ...record, sessionId: other, name: 'refused', at: '2099-01-02T00:00:00Z' });
  store.writeSession({ ...record, sessionId: third, name: 'fine', at: '2099-01-01T00:00:00Z' });
  const all = cli('--all');
  const missing = cli('44444444-4444-4444-8444-444444444444');
  for (const sessionId of [id, other, third]) store.removeSession(sessionId);
  assert.equal(all.status, 1);
  assert.match(all.stderr, /1 reopened, 2 not: lost \(folder is gone.*refused \(.*core refused/s);
  assert.match(readFileSync(started, 'utf8'), /fine/);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /44444444.*not a stopped session/);
});
step('a turn that starts and never stops is recorded as working', () => {
  let record = nextRecord({ hook_event_name: 'SessionStart', session_id: id, cwd: '/r' }, null, 't1');
  record = nextRecord({ hook_event_name: 'UserPromptSubmit', session_id: id, cwd: '/r/sub' }, record, 't1');
  assert.deepEqual([record.state, record.cwd], ['working', '/r']);
  assert.equal(nextRecord({ hook_event_name: 'Stop', session_id: id }, record, 't1').state, 'idle');
});
step('compaction in the middle of a turn does not hide that it is running', () => {
  assert.equal(nextRecord({ hook_event_name: 'SessionStart', source: 'compact', session_id: id }, { state: 'working' }, 't1').state, 'working');
});
step('a pane with no known tab is never typed into', () => {
  assert.equal(isSamePane({ labels: {} }, { labels: {} }), false);
  assert.equal(isSamePane({ labels: { 'herdr.tab': 'a' } }, { labels: { 'herdr.tab': 'b' } }), false);
  assert.equal(isSamePane({ labels: { 'herdr.tab': 'a' } }, { labels: { 'herdr.tab': 'a' } }), true);
});
const [first, second] = await Promise.allSettled([oneAtATime(() => new Promise((done) => setTimeout(() => done('ran'), 50))), oneAtATime(() => 'ran twice')]);
step('two resumes at once do not open a session twice', () => {
  assert.equal(first.value, 'ran');
  assert.match(second.reason.message, /another resume is running/);
});
step('when the live sessions cannot be read, nothing is resumed', () => {
  const bin = join(box, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  store.writeSession({ sessionId: id, cwd: box, state: 'working', at: new Date().toISOString() });
  const r = spawnSync('node', [join(dirname(fileURLToPath(import.meta.url)), 'fleet.mjs'), 'resume', '--all'], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(r.status, 1);
  const hq = spawnSync('node', [join(dirname(fileURLToPath(import.meta.url)), 'fleet.mjs'), 'hq'], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.match(hq.stderr, /nothing was started/);
  store.removeSession(id);
});
step('the sessions command hides a closed pane, and hides nothing when herdr cannot answer', () => {
  const bin = join(box, 'bin-herdr');
  mkdirSync(bin);
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\necho "[]"\n', { mode: 0o755 });
  const listed = (core) => {
    writeFileSync(join(bin, 'herdr-core'), `#!/bin/sh\n${core}\n`, { mode: 0o755 });
    const r = spawnSync('node', [join(dirname(fileURLToPath(import.meta.url)), 'fleet.mjs'), 'sessions', '--json'], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    return JSON.parse(r.stdout).sessions.map((s) => s.sessionId).sort();
  };
  const at = new Date().toISOString();
  store.writeSession({ sessionId: id, cwd: box, state: 'idle', at, terminal: 't1' });
  store.writeSession({ sessionId: other, cwd: box, state: 'idle', at, terminal: 't2' });
  const terminals = [{ address: 't1', state: 'finished', reason: 'killed' }, { address: 't2', state: 'finished', reason: 'exited' }];
  assert.deepEqual(listed(`echo '${JSON.stringify({ terminals })}'`), [other]);
  assert.deepEqual(listed('exit 1'), [id, other]);
  store.removeSession(id);
  store.removeSession(other);
});
step('leaving on purpose forgets a session, being killed does not', () => {
  assert.equal(endedOnPurpose({ hook_event_name: 'SessionEnd', reason: 'prompt_input_exit' }), true);
  assert.equal(endedOnPurpose({ hook_event_name: 'SessionEnd', reason: 'other' }), false);
});
step('role and place labels survive, display labels do not', () => assert.deepEqual(keptLabels({ 'bench.role': 'task', 'herdr.space': 's', where: 'x', 'herdr.seen': '1' }), { 'bench.role': 'task', 'herdr.space': 's' }));
step('session records round-trip, and a path is not a session id', () => {
  store.writeSession({ sessionId: other, cwd: '/r', state: 'idle', at: 'now' });
  store.writeSession({ sessionId: '../../evil', cwd: '/r' });
  assert.deepEqual(store.readSessions().map((s) => s.sessionId), [other]);
  store.removeSession(other);
  assert.equal(store.readSessions().length, 0);
});

step('the digest timer catches up after the laptop was off', () => {
  const { service, timer } = units({ time: '09:00', command: '/home/me/.local/bin/bench-fleet', path: '/a:/b%c' });
  assert.match(timer, /OnCalendar=\*-\*-\* 09:00:00\nPersistent=true/);
  assert.match(service, /PATH=\/a:\/b%%c"/);
});

console.log('\nstatus bar');
const NOW = Date.parse('2026-01-08T12:30:00Z');
const said = (id, output, { at = '2026-01-08T12:00:00Z', model = 'claude-x' } = {}) => `${JSON.stringify({ type: 'assistant', timestamp: at, message: { id, model, usage: { input_tokens: 1, output_tokens: output, cache_read_input_tokens: 100, cache_creation_input_tokens: 10 } } })}\n`;
step('a reply written in several entries counts once, with its last numbers', () => {
  const { hours } = countLines(said('a', 5) + said('a', 9) + said('b', 1), { hours: {}, last: null });
  assert.deepEqual(Object.values(hours)[0]['claude-x'], [2, 10, 200, 20]);
});
step('a transcript is read on from where it stopped, half a line included', () => {
  const root = join(box, 'projects', 'p');
  mkdirSync(root, { recursive: true });
  const file = join(root, 's.jsonl');
  const next = said('b', 7, { at: '2026-01-05T00:00:00Z' });
  writeFileSync(file, said('a', 5) + next.slice(0, 40));
  assert.deepEqual(tokensByModel(NOW, join(box, 'projects')).map((m) => [m.week, m.fiveHours]), [[16, 16]]);
  appendFileSync(file, next.slice(40));
  assert.deepEqual(tokensByModel(NOW, join(box, 'projects')).map((m) => [m.week, m.fiveHours]), [[34, 16]]);
  assert.deepEqual(tokensByModel(NOW, join(box, 'projects')).map((m) => m.week), [34]);
});
step('limits are kept, and a window that has reset reads zero', () => {
  assert.equal(readLimits(NOW), null);
  saveLimits({ five_hour: { used_percentage: 7, resets_at: NOW / 1000 + 60 }, seven_day: { used_percentage: 14, resets_at: NOW / 1000 + 9999 } }, NOW);
  assert.equal(readLimits(NOW).five_hour.used, 7);
  assert.equal(readLimits(NOW + 120_000).five_hour.used, 0);
  assert.equal(readLimits(NOW + 120_000).seven_day.used, 14);
  saveLimits({ five_hour: { used_percentage: 3, resets_at: NOW / 1000 + 60 } }, NOW);
  assert.equal(readLimits(NOW).five_hour.used, 7, 'an idle session reports an older, lower number');
  saveLimits({ five_hour: { used_percentage: 7, resets_at: NOW / 1000 + 60 }, seven_day: { used_percentage: 14, resets_at: NOW / 1000 + 9999 } }, NOW);
  saveLimits(undefined, NOW);
  assert.equal(readLimits(NOW).seven_day.used, 14);
});
step('the main checkout and pruned folders are not open worktrees', () => {
  const list = 'worktree /r\nHEAD 1\nbranch refs/heads/main\n\nworktree /r/.claude/worktrees/a\nHEAD 2\nbranch refs/heads/feat/1_a\n\nworktree /gone\nHEAD 3\ndetached\nprunable gitdir file points to non-existent location\n\nworktree /r/b\nHEAD 4\ndetached\n';
  assert.deepEqual(parseWorktrees(list), [{ path: '/r/.claude/worktrees/a', branch: 'feat/1_a' }, { path: '/r/b', branch: null }]);
});

console.log('\nstore');
step('a finding stays open until it is closed, and a torn line is skipped', () => {
  store.appendEvent('findings', { type: 'finding', id: 'a', title: 'one' });
  store.appendEvent('findings', { type: 'finding', id: 'b', title: 'two' });
  appendFileSync(join(store.fleetDir(), 'findings.jsonl'), '{"type":"fin\n');
  store.appendEvent('findings', { type: 'closed', id: 'a' });
  assert.deepEqual(store.openFindings().map((f) => f.id), ['b']);
});
step('the owner\'s choice outlives later computed lanes', () => {
  store.appendEvent('lanes', { type: 'lane', task: 'o/r#8', lane: 'review', source: 'owner' });
  store.appendEvent('lanes', { type: 'lane', task: 'o/r#8', lane: 'ship', source: 'computed' });
  assert.equal(store.ownerLane('o/r#8'), 'review');
  assert.equal(store.ownerLane('o/r#9'), null);
});
step('a review counts for its own commit only', () => {
  store.appendEvent('lanes', { type: 'review', pr: 'o/r#1', sha: 'one', clean: true });
  assert.equal(store.reviewIsClean('o/r#1', 'one'), true);
  assert.equal(store.reviewIsClean('o/r#1', 'two'), false);
});

const CLI = join(dirname(fileURLToPath(import.meta.url)), 'fleet.mjs');
step('forty parallel sessions lose no finding', () => {
  const before = store.openFindings().length;
  execFileSync('sh', ['-c', `for i in $(seq 40); do node "${CLI}" find "finding $i" >/dev/null & done; wait`], { cwd: box });
  assert.equal(store.openFindings().length, before + 40);
});
step('an unknown command fails with one line', () => {
  const r = spawnSync('node', [CLI, 'constructor'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(), 'bench-fleet: unknown command "constructor". Run bench-fleet --help.');
});
step('pause needs --yes', () => assert.equal(spawnSync('node', [CLI, 'pause'], { encoding: 'utf8' }).status, 1));

rmSync(box, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
