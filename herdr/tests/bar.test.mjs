#!/usr/bin/env node
import assert from 'node:assert/strict';
import { CLAUDE, isReady, limitsAreOld, modelName, prState, segments, shortNumber, sortPrs, until, usageColor } from '../mods/bench-bar/summary.js';
import { finish, step } from './harness.mjs';

const pr = (over) => ({ number: 1, isDraft: false, checks: 'pass', reviewDecision: null, updatedAt: '2026-01-01', ...over });

await step('the bar counts worktrees, PRs and ready PRs', () => {
  const data = { worktrees: [{}], prs: [pr(), pr({ isDraft: true })], usage: { limits: null, models: [] } };
  assert.deepEqual(segments(data), { worktrees: '1 worktree', prs: '2 PRs to merge, 1 ready', usage: [] });
});
await step('a draft, a failed PR and one with requested changes are not ready', () => {
  assert.deepEqual([pr(), pr({ isDraft: true }), pr({ checks: 'fail' }), pr({ reviewDecision: 'CHANGES_REQUESTED' })].map(isReady), [true, false, false, false]);
});
await step('ready PRs come first, drafts last', () => {
  assert.deepEqual(sortPrs([pr({ number: 1, isDraft: true }), pr({ number: 2, checks: 'fail' }), pr({ number: 3 })]).map((p) => p.number), [3, 2, 1]);
});
await step('a check that never ran is said as such', () => assert.equal(prState(pr({ checks: 'none' })), 'ready, no check has run'));
await step('the meter is Claude coral, and red only when the limit is nearly reached', () => assert.deepEqual([7, 89, 90].map(usageColor), [CLAUDE.coral, CLAUDE.coral, CLAUDE.low]));
await step('model ids read as names', () => assert.deepEqual(['claude-opus-5-6', 'claude-sonnet-5'].map(modelName), ['Opus 5.6', 'Sonnet 5']));
await step('numbers and times are short', () => {
  assert.deepEqual([999, 12_400, 11_618_443].map(shortNumber), ['999', '12k', '11.6M']);
  assert.deepEqual([until(90 * 60_000, 0), until(5 * 86_400_000, 0), until(null, 0)], ['resets in 1 h 30 min', 'resets in 5 days', '']);
});
await step('old limits are marked', () => assert.deepEqual([limitsAreOld({ at: 0 }, 7 * 3_600_000), limitsAreOld({ at: 0 }, 1000), limitsAreOld(null, 0)], [true, false, false]));

finish();
