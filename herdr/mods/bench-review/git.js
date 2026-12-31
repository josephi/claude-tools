import { fileList, splitPatch } from "./diff.js";

const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false", "-c", "core.quotePath=false"];
const DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--no-color", "-M"];
const BASES = ["origin/HEAD", "origin/main", "origin/master", "origin/dev", "origin/develop", "main", "master", "dev", "develop"];

export function gitReader(exec, folder) {
  return async (args, okCodes = [0]) => {
    const result = await exec("git", [...READ, ...args], { cwd: folder });
    if (!okCodes.includes(result.code)) throw new Error(result.stderr.trim() || `git ${args[0]} exited ${result.code}`);
    return result.stdout;
  };
}

async function mergeBase(git) {
  for (const base of BASES) {
    const found = await git(["merge-base", base, "HEAD"], [0, 1, 128]);
    if (found.trim()) return { sha: found.trim(), name: base.replace(/^origin\/(HEAD$)?/, "") || "the default branch" };
  }
  return null;
}

async function changedFiles(git, range) {
  const [names, stats] = await Promise.all([git([...DIFF, "--name-status", "-z", ...range]), git([...DIFF, "--numstat", "-z", ...range])]);
  return fileList(names, stats);
}

export async function loadRepository(git) {
  const [branch, untracked, staged, unstaged, base] = await Promise.all([
    git(["rev-parse", "--abbrev-ref", "HEAD"], [0, 128]),
    git(["ls-files", "--others", "--exclude-standard", "-z"]),
    changedFiles(git, ["--cached"]),
    changedFiles(git, []),
    mergeBase(git),
  ]);
  const fresh = untracked.split("\0").filter(Boolean).map((path) => ({ status: "?", oldPath: null, path, added: 0, deleted: 0, binary: false }));
  return {
    branch: branch.trim() === "HEAD" ? "a new or detached HEAD" : branch.trim(),
    base,
    files: { staged, unstaged: [...unstaged, ...fresh], branch: base ? await changedFiles(git, [`${base.sha}..HEAD`]) : [] },
  };
}

export function filePatch(git, mode, file, base) {
  if (file.patch !== undefined) return Promise.resolve(file.patch);
  if (file.status === "?") return git([...DIFF, "--no-index", "--", "/dev/null", file.path], [0, 1]);
  const range = { staged: ["--cached"], unstaged: [], branch: [`${base?.sha}..HEAD`] }[mode];
  return git([...DIFF, ...range, "--", ...(file.oldPath ? [file.oldPath] : []), file.path]);
}

export async function loadPullRequest(exec, url) {
  const result = await exec("gh", ["pr", "diff", url, "--color", "never"], { timeout: 60000 });
  if (result.code !== 0) throw new Error(result.stderr.trim() || "gh could not read the diff");
  return splitPatch(result.stdout);
}
