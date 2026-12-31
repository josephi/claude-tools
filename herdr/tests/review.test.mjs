#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_ROWS, parsePatch, splitPatch } from '../mods/bench-review/diff.js';
import { anchorComments, formatReview, readComments, rowsWithComments, saveComment, withComments, wrapText } from '../mods/bench-review/comments.js';
import { filePatch, gitReader, loadRepository } from '../mods/bench-review/git.js';
import { chooseTarget, rotate } from '../mods/bench-review/target.js';
import { finish, step } from './harness.mjs';

const repo = mkdtempSync(join(tmpdir(), 'bench-review-'));
const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, encoding: 'utf8' });
const write = (path, content) => writeFileSync(join(repo, path), content);
const exec = async (command, args, { cwd }) => {
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  return { code: status, stdout, stderr };
};

git('init', '-q', '-b', 'main');
mkdirSync(join(repo, 'src'));
write('src/keep.js', Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n') + '\n');
write('src/old name.js', 'const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\n');
write('gone.txt', '-- a sql comment\nbye\n');
write('logo.bin', Buffer.from([0, 1, 2, 3, 0, 255]));
git('add', '-A'); git('commit', '-qm', 'base');
git('switch', '-qc', 'feature');
write('src/keep.js', Array.from({ length: 30 }, (_, i) => (i === 4 ? '\tchanged 5' : `line ${i + 1}`)).join('\n') + '\n');
git('commit', '-qam', 'change');
renameSync(join(repo, 'src/old name.js'), join(repo, 'src/new שם.js'));
rmSync(join(repo, 'gone.txt'));
write('logo.bin', Buffer.from([0, 9, 9, 9, 0]));
write('added.txt', '++ looks like a header\nsecond');
git('add', '-A');
write('src/keep.js', 'only line\n');
write('untracked.md', '# new\n');

const read = gitReader(exec, repo);
const loaded = await loadRepository(read);
const find = (mode, path) => loaded.files[mode].find((file) => file.path === path);
const rowsOf = async (mode, path) => parsePatch(await filePatch(read, mode, find(mode, path), loaded.base));

await step('staged, unstaged and branch changes are kept apart', () => {
  assert.deepEqual(loaded.files.staged.map((f) => `${f.status} ${f.path}`).sort(), ['A added.txt', 'D gone.txt', 'M logo.bin', 'R src/new שם.js']);
  assert.deepEqual(loaded.files.unstaged.map((f) => `${f.status} ${f.path}`).sort(), ['? untracked.md', 'M src/keep.js']);
  assert.deepEqual(loaded.files.branch.map((f) => f.path), ['src/keep.js']);
  assert.equal(loaded.branch, 'feature');
});

await step('line numbers match git for a change', async () => {
  const rows = await rowsOf('branch', 'src/keep.js');
  assert.deepEqual(rows.filter((r) => r.kind === 'del').map((r) => [r.line, r.quote]), [[5, 'line 5']]);
  assert.deepEqual(rows.filter((r) => r.kind === 'add').map((r) => [r.line, r.quote, r.text]), [[5, '\tchanged 5', '    changed 5']]);
});

await step('content that looks like a diff header stays content', async () => {
  assert.deepEqual((await rowsOf('staged', 'added.txt')).map((r) => [r.kind, r.text]),
    [['hunk', '@@ -0,0 +1,2 @@'], ['add', '++ looks like a header'], ['add', 'second'], ['note', 'No newline at end of file']]);
  assert.deepEqual((await rowsOf('staged', 'gone.txt')).filter((r) => r.kind === 'del').map((r) => r.quote), ['-- a sql comment', 'bye']);
});

await step('a pure rename, a binary file and an untracked file each say what they are', async () => {
  assert.equal(find('staged', 'src/new שם.js').oldPath, 'src/old name.js');
  assert.match((await rowsOf('staged', 'src/new שם.js'))[0].text, /No text changes/);
  assert.equal(find('staged', 'logo.bin').binary, true);
  assert.match((await rowsOf('staged', 'logo.bin'))[0].text, /Binary/);
  assert.deepEqual((await rowsOf('unstaged', 'untracked.md')).filter((r) => r.kind === 'add').map((r) => r.quote), ['# new']);
});

await step('a huge diff stops at the limit and says so', async () => {
  write('huge.txt', 'x\n'.repeat(MAX_ROWS + 500));
  const rows = parsePatch(await filePatch(read, 'unstaged', { status: '?', path: 'huge.txt' }));
  assert.equal(rows.length, MAX_ROWS + 1);
  assert.match(rows.at(-1).text, /Only the first/);
});

await step('a repository with no commit yet still loads', async () => {
  const fresh = mkdtempSync(join(tmpdir(), 'bench-fresh-'));
  execFileSync('git', ['init', '-q'], { cwd: fresh });
  writeFileSync(join(fresh, 'a'), 'a\n');
  execFileSync('git', ['add', 'a'], { cwd: fresh });
  const result = await loadRepository(gitReader(exec, fresh));
  assert.deepEqual(result.files.staged.map((f) => f.path), ['a']);
  assert.equal(result.base, null);
  rmSync(fresh, { recursive: true, force: true });
});

await step('a whole patch splits into the same files git lists', () => {
  const files = splitPatch(git('diff', '--cached', '-M'));
  assert.deepEqual(files.map((f) => `${f.status} ${f.path}`).sort(), ['A added.txt', 'D gone.txt', 'M logo.bin', 'R src/new שם.js']);
  assert.equal(files.find((f) => f.path === 'added.txt').added, 2);
  assert.equal(files.find((f) => f.path === 'logo.bin').binary, true);
});

const rows = parsePatch(git('diff', 'main..feature'));
const comment = { id: 'a', path: 'src/keep.js', side: 'new', line: 5, quote: '\tchanged 5', text: 'Why a tab?' };

await step('a comment follows its line when the code above it moves', () => {
  const moved = rows.map((row) => (row.line ? { ...row, line: row.line + 40 } : row));
  const { placed } = anchorComments([comment], moved);
  assert.equal(moved[[...placed.keys()][0]].quote, comment.quote);
});

await step('a comment whose line is gone is kept and marked, not lost', () => {
  const shown = rowsWithComments(rows, [{ ...comment, quote: 'deleted code' }], 80);
  assert.equal(shown[0].kind, 'comment');
  assert.equal(shown[0].stale, true);
});

await step('saving edits in place, and an emptied comment is removed', () => {
  const list = saveComment([comment, { ...comment, id: 'b' }], { ...comment, text: ' New text ' });
  assert.deepEqual(list.map((c) => [c.id, c.text]), [['a', 'New text'], ['b', 'Why a tab?']]);
  assert.deepEqual(saveComment(list, { ...comment, text: '  ' }).map((c) => c.id), ['b']);
});

await step('comments of one review never touch another', () => {
  const stored = withComments(withComments({}, 'one', [comment]), 'two', [comment]);
  assert.deepEqual(readComments(withComments(stored, 'one', []), 'two'), [comment]);
  assert.deepEqual(readComments('corrupt', 'one'), []);
});

await step('the message carries place, side, code and comment', () => {
  const text = formatReview([{ ...comment, line: 9, side: 'old', quote: '  x()', text: 'Keep this.\nIt is used.' }, comment], { subject: 'the staged changes on feature' });
  assert.equal(text, [
    'Review of the staged changes on feature: 2 comments. Address each one, and answer by number.', '',
    '1. src/keep.js:5', '   > changed 5', '   Why a tab?', '',
    '2. src/keep.js:9 (removed line)', '   > x()', '   Keep this.', '   It is used.',
  ].join('\n'));
});

await step('long comments wrap without losing characters', () => {
  const text = `${'word '.repeat(30)}${'x'.repeat(50)}`;
  const lines = wrapText(text, 20);
  assert.ok(lines.every((line) => line.length <= 20));
  assert.equal(lines.join('').replaceAll(' ', ''), text.replaceAll(' ', ''));
});

await step('comments go only to the chosen session, never to a guess', () => {
  const agents = [{ address: 't1', space_name: 'app', title: 'one' }, { address: 't2', space_name: 'app', title: 'two' }];
  assert.equal(chooseTarget(agents, 't9'), null);
  assert.equal(chooseTarget(agents, 't2').address, 't2');
  assert.equal(rotate(agents, 't2'), 't1');
  assert.equal(rotate([], null), null);
});

rmSync(repo, { recursive: true, force: true });
finish();
