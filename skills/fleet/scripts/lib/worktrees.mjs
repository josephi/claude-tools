import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const git = (cwd, ...args) => run('git', ['--no-optional-locks', '-C', cwd, ...args], { timeout: 10_000, maxBuffer: 16 * 1024 * 1024 }).then((r) => r.stdout.trim(), () => null);

export function parseWorktrees(porcelain) {
  return porcelain.split('\n\n').filter(Boolean).slice(1).flatMap((block) => {
    const field = (name) => block.match(new RegExp(`^${name} (.+)$`, 'm'))?.[1] ?? null;
    return /^prunable/m.test(block) ? [] : [{ path: field('worktree'), branch: field('branch')?.replace('refs/heads/', '') ?? null }];
  });
}

export async function linkedWorktrees(root, repo) {
  const listed = parseWorktrees((await git(root, 'worktree', 'list', '--porcelain')) ?? '');
  return Promise.all(listed.map(async (tree) => {
    const [changes, last] = await Promise.all([git(tree.path, 'status', '--porcelain'), git(tree.path, 'log', '-1', '--format=%cI')]);
    return { repo, ...tree, changed: changes ? changes.split('\n').length : 0, lastCommit: last || null };
  }));
}
