#!/usr/bin/env node
import assert from 'node:assert/strict';
import { planRenames } from '../mods/bench-side/rename-plan.js';
import { finish, step } from './harness.mjs';

const session = (over) => ({ sessionId: 's1', pid: 10, name: 'fix login', ...over });
const plan = (over) => planRenames({
  changed: [session()], applied: {}, addressOf: new Map([[10, 't1']]),
  panes: [{ pane: 'p1', terminal: 't1', tab: 'tb1', app: 'claude-code', name: null }], tabs: [{ id: 'tb1', named: false }], ...over,
});

await step('a renamed session renames its tab', () => {
  assert.deepEqual(plan(), { actions: [{ command: 'tab.rename', args: { id: 'tb1', name: 'fix login' } }], seen: { s1: 'fix login' } });
});
await step('a tab someone named keeps its name until the session is renamed again', () => {
  const tabs = [{ id: 'tb1', named: true }];
  assert.deepEqual(plan({ tabs }).actions, []);
  assert.equal(plan({ tabs, applied: { s1: 'older name' } }).actions.length, 1);
});
await step('two agents in one tab name their panes, not the tab', () => {
  const panes = ['1', '2'].map((n) => ({ pane: `p${n}`, terminal: `t${n}`, tab: 'tb1', app: 'claude-code', name: null }));
  assert.deepEqual(plan({ panes }).actions, [{ command: 'pane.rename', args: { pane: 'p1', name: 'fix login' } }]);
});
await step('a shell beside the session does not count as an agent', () => {
  const panes = [{ pane: 'p1', terminal: 't1', tab: 'tb1', app: 'claude-code', name: null }, { pane: 'p2', terminal: 't2', tab: 'tb1', app: null, name: null }];
  assert.equal(plan({ panes }).actions[0].command, 'tab.rename');
});
await step('a session outside herdr is left for later', () => assert.deepEqual(plan({ addressOf: new Map() }), { actions: [], seen: {} }));
await step('control characters and very long names are cleaned', () => {
  const { name } = plan({ changed: [session({ name: `a\u001b]0;x\u0007${'b'.repeat(90)}` })] }).actions[0].args;
  assert.doesNotMatch(name, /[\u0000-\u001f]/);
  assert.equal(name.length, 60);
});

finish();
