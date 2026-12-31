#!/usr/bin/env node
import assert from 'node:assert/strict';
import { age, fleetNodes, mergeAttention, safeUrl, sessionFor } from '../mods/bench-inbox/inbox.js';
import { owningTerminal, parseReference, summarizeChecks } from '../mods/bench-gh/github.js';
import { finish, step } from './harness.mjs';

const agent = (address, status, since = 1) => ({ address, status, since, title: `title ${address}`, space_name: 'app' });
const item = (over) => ({ id: over.id ?? over.address, kind: 'question', score: 50, title: 'reported', address: null, url: null, since: 5, ...over });

await step('a blocked session shows at once, before the command reports it', () => {
  assert.deepEqual(mergeAttention([agent('t1', 'blocked')], []).questions.map((q) => q.address), ['t1']);
});

await step('a reported question is not shown twice and keeps its wording', () => {
  const { questions } = mergeAttention([agent('t1', 'blocked')], [item({ address: 't1', title: 'Deploy now?' })]);
  assert.deepEqual(questions.map((q) => q.title), ['Deploy now?']);
});

await step('a question answered since the last report disappears', () => {
  assert.deepEqual(mergeAttention([agent('t1', 'working')], [item({ address: 't1' })]).questions, []);
});

await step('a cloud question stays, since no local session can answer for it', () => {
  assert.equal(mergeAttention([], [item({ id: 'c', address: 'cloud-1', url: 'https://claude.ai/code/x' })]).questions.length, 1);
});

await step('highest score first, then the one waiting longest', () => {
  const { pulls } = mergeAttention([], [
    item({ id: 'new', kind: 'pr', score: 10, since: '2030-01-02T00:00:00Z' }),
    item({ id: 'top', kind: 'pr', score: 90 }),
    item({ id: 'old', kind: 'pr', score: 10, since: '2030-01-01T00:00:00Z' }),
  ]);
  assert.deepEqual(pulls.map((p) => p.id), ['top', 'old', 'new']);
});

const url = 'https://github.com/acme/app/pull/7';
const status = { hq: { name: 'hq', address: 't0' }, epics: [{ id: 'acme/app#1', title: 'Epic', lead: null, workers: [{ name: 'w', address: 't3', pr: { number: 7, url } }] }], loose: [{ name: 'solo', address: 't4' }] };

await step('the pyramid keeps an epic that has no lead yet', () => {
  assert.deepEqual(fleetNodes(status).map((r) => [r.depth, r.epic?.id ?? r.node.name]), [[0, 'hq'], [0, 'acme/app#1'], [1, 'w'], [0, 'solo']]);
  assert.deepEqual(fleetNodes(null), []);
});

await step('a pull request finds its session, and only a live one', () => {
  assert.deepEqual(sessionFor({ url }, status, new Set(['t3'])), { address: 't3' });
  assert.equal(sessionFor({ url }, status, new Set()), null);
});

await step('only GitHub and Claude addresses open', () => {
  assert.equal(safeUrl(url), url);
  for (const bad of ['http://github.com/a', 'https://github.com.evil.test/a', 'file:///etc/passwd', null]) assert.equal(safeUrl(bad), null);
});

await step('ages read naturally', () => {
  assert.deepEqual([0, 5, 120, 3000].map((m) => age(1, 1 + m * 60000)), ['now', '5m', '2h', '2d']);
  assert.equal(age(null, 1), '');
});

await step('pull request and issue links are recognised, deeper pages are left to the browser', () => {
  assert.deepEqual(parseReference(`${url}/`), { kind: 'pr', repo: 'acme/app', number: 7, url });
  assert.equal(parseReference('https://github.com/acme/app/issues/3').kind, 'issue');
  for (const other of [`${url}/files`, `${url}#discussion_r1`, 'https://github.com/acme/app', 'https://evil.test/acme/app/pull/7', undefined]) assert.equal(parseReference(other), null);
});

await step('checks that never ran are not a pass', () => {
  assert.equal(summarizeChecks([]).tone, 'dim');
  assert.equal(summarizeChecks([{ conclusion: 'SUCCESS' }, { conclusion: '', status: 'IN_PROGRESS' }]).tone, 'working');
  assert.equal(summarizeChecks([{ conclusion: 'SUCCESS' }, { state: 'FAILURE' }]).tone, 'blocked');
  assert.equal(summarizeChecks([{ conclusion: 'SUCCESS' }, { state: 'SUCCESS' }]).tone, 'done');
});

await step('a link jumps to the session that owns it, else to where it was clicked', () => {
  const terminals = [{ address: 't1', state: 'live', labels: {} }, { address: 't2', state: 'live', labels: { 'bench.issue': 'acme/app#7' } }, { address: 't5', state: 'finished', labels: {} }];
  const reference = parseReference(url);
  assert.equal(owningTerminal(terminals, reference, 't1'), 't2');
  assert.equal(owningTerminal(terminals.slice(0, 1), reference, 't1'), 't1');
  assert.equal(owningTerminal(terminals, { ...reference, number: 8 }, 't5'), null);
});

finish();
