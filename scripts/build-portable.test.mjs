#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { build, splitFrontmatter, validateSkill } from './build-portable.mjs';

let pass = 0;
let fail = 0;

function step(label, fn) {
  try { fn(); pass++; console.log(`  ok  ${label}`); }
  catch (e) { fail++; console.log(`  FAIL ${label}\n       ${e.message}`); }
}

const out = mkdtempSync(join(tmpdir(), 'bench-portable-'));
const result = build(out);
const skillsDir = join(out, 'cowork', 'bench-portable', 'skills');

step('folded description is joined into one line', () => {
  const { fields } = splitFrontmatter('---\nname: x\ndescription: >-\n  one\n  two\n---\nbody');
  assert.equal(fields.description, 'one two');
});

step('validation rejects bad names and angle brackets', () => {
  assert.ok(validateSkill('Bad_Name', 'ok').length);
  assert.ok(validateSkill('ok', 'has <tag>').length);
  assert.deepEqual(validateSkill('ok', 'fine'), []);
});

step('every built skill has only name and description frontmatter', () => {
  for (const name of result.skills) {
    const { fields } = splitFrontmatter(readFileSync(join(skillsDir, name, 'SKILL.md'), 'utf8'));
    assert.deepEqual(Object.keys(fields).sort(), ['description', 'name'], name);
    assert.equal(fields.name, name);
  }
});

step('shell-bound skills and hooks are not shipped', () => {
  for (const name of ['setup', 'worktree-manager', 'task-start', 'deploy-status']) {
    assert.ok(!existsSync(join(skillsDir, name)), name);
  }
  assert.ok(!existsSync(join(out, 'cowork', 'bench-portable', 'hooks')));
});

step('rules become a skill with references, minus the routing rule', () => {
  const refs = join(skillsDir, 'bench-conventions', 'references');
  assert.ok(existsSync(join(refs, 'git-per-task.md')));
  assert.ok(!existsSync(join(refs, 'bench-tools-first.md')));
});

step('one chat zip per skill, with the skill folder at the zip root', () => {
  for (const name of result.skills) {
    const zip = join(out, 'claude-ai', 'skills', `${name}.zip`);
    const listing = spawnSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).stdout;
    assert.ok(listing.split('\n').includes(`${name}/SKILL.md`), name);
  }
});

step('plugin file carries the manifest at its root', () => {
  const listing = spawnSync('unzip', ['-Z1', result.pluginFile], { encoding: 'utf8' }).stdout;
  assert.match(listing, /^\.claude-plugin\/plugin\.json$/m);
  const manifest = JSON.parse(readFileSync(join(out, 'cowork', 'bench-portable', '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(manifest.name, 'bench-portable');
});

rmSync(out, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
