#!/usr/bin/env node
// PreToolUse safety for sessions that run without permission prompts. "deny" stops what nobody wants, "ask" puts one
// question to the owner, and everything else passes.
//
// In bypassPermissions mode "deny" always holds, but Claude Code 2.1.358 drops an "ask" when the same command also
// touches a protected path such as .git or ~/.claude. `holdable` turns those questions into denials.
//
// A hook that is killed at its timeout lets the command run, so the merge check answers "ask" at its own, earlier deadline.

import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, normalize, resolve } from 'node:path';
import { argv, env, exit, stdin, stdout } from 'node:process';
import { execFileSync } from 'node:child_process';
import { maskShellSyntax, shellTokens } from './lib/shell-command.mjs';
import { bashWriteTargets, commandSubstitutions } from './lib/bash-writes.mjs';
import { branchContext, isBaseBranch } from './lib/task-context.mjs';

const DEADLINE_MS = Number(env.BENCH_SAFETY_DEADLINE_MS) || 9000;
const HOME = homedir();
const WRAPPERS = new Set(['sudo', 'command', 'nohup', 'time', 'exec', 'builtin', 'env', 'xargs', 'nice']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'fish']);
const INTERPRETERS = new Set([...SHELLS, 'python', 'python3', 'node', 'perl', 'ruby']);
const FETCHERS = new Set(['curl', 'wget']);
const CREDENTIALS = /(\.ssh\/(?!known_hosts|config\b)|\.claude\/\.credentials|\.aws\/credentials|\.config\/gh\/hosts|\.config\/gcloud|\.gnupg\/|\.netrc)/;
const SYSTEM_FOLDER = /^\/(bin|boot|dev|etc|home|lib|lib64|opt|proc|root|sbin|srv|sys|usr|var|Users|Applications|System|Library)?\/?$/;

const deny = (reason) => ({ decision: 'deny', reason });
const ask = (reason) => ({ decision: 'ask', reason });

function simpleCommands(command) {
  const commands = [];
  let words = [];
  let feeds = false;
  let redirect = false;
  const close = (separator) => {
    if (words.length) commands.push({ words, fedByPipe: feeds });
    feeds = separator === '|' || separator === '|&';
    words = [];
  };
  for (const token of shellTokens(maskShellSyntax(command), command)) {
    if (token.type === 'sep') close(token.value);
    else if (token.type === 'op') redirect = true;
    else if (redirect) redirect = false;
    else words.push(token.value);
  }
  close('');
  return commands;
}

function unwrap(words) {
  let rest = words;
  while (rest.length && (/^[A-Za-z_]\w*=/.test(rest[0]) || WRAPPERS.has(basename(rest[0])) || (rest !== words && rest[0].startsWith('-')))) rest = rest.slice(1);
  return rest.length ? [basename(rest[0]), ...rest.slice(1)] : [];
}

const expandHome = (path) => path.replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, HOME);

function isCriticalFolder(target, cwd) {
  const expanded = expandHome(target).replace(/\/\*$/, '/');
  const path = normalize(isAbsolute(expanded) ? expanded : resolve(cwd || '/', expanded)).replace(/(.)\/$/, '$1');
  return SYSTEM_FOLDER.test(path) || path === HOME || HOME.startsWith(`${path}/`) || basename(path) === '.git';
}

const flagValue = (args, ...names) => {
  for (const [i, arg] of args.entries()) {
    if (names.includes(arg)) return args[i + 1] ?? null;
    const name = names.find((n) => n.startsWith('--') && arg.startsWith(`${n}=`));
    if (name) return arg.slice(name.length + 1);
  }
  return null;
};

function positionals(args, valued) {
  const found = [];
  for (let i = 0; i < args.length; i++) {
    if (valued.has(args[i])) i++;
    else if (!args[i].startsWith('-')) found.push(args[i]);
  }
  return found;
}

function gitRule(args, ctx) {
  const words = [...args];
  while (words[0]?.startsWith('-')) words.splice(0, ['-C', '-c', '--git-dir', '--work-tree'].includes(words[0]) ? 2 : 1);
  if (words.shift() !== 'push') return null;
  const refs = positionals(words, new Set(['-o', '--push-option', '--repo', '--receive-pack'])).slice(1);
  const targets = refs.map((ref) => ref.replace(/^\+/, '').split(':').at(-1).replace(/^refs\/heads\//, ''));
  const implicit = refs.length === 0 || targets.includes('HEAD');
  const protectedTarget = targets.find(isBaseBranch) ?? (implicit && isBaseBranch(ctx.branch) ? ctx.branch : null);
  if (!protectedTarget) return null;
  const forced = refs.some((ref) => ref.startsWith('+')) || words.some((w) => /^(--force(-with-lease)?(=.*)?|--mirror|-[a-z]*f[a-z]*)$/.test(w));
  return forced
    ? deny(`a force push to ${protectedTarget} rewrites shared history.`)
    : ask(`This pushes straight to ${protectedTarget}, with no PR.`);
}

const MERGE_VALUES = new Set(['-R', '--repo', '--match-head-commit', '-b', '--body', '-F', '--body-file', '-t', '--subject', '-A', '--author-email']);

function ghRule(args) {
  const [group, action] = args;
  const line = args.join(' ');
  if (group === 'pr' && action === 'merge') {
    const rest = args.slice(2);
    if (rest.includes('--help') || rest.includes('--disable-auto')) return null;
    return { merge: { pr: positionals(rest, MERGE_VALUES)[0] ?? null, repo: flagValue(rest, '-R', '--repo'), sha: flagValue(rest, '--match-head-commit'), bypass: rest.includes('--auto') || rest.includes('--admin') } };
  }
  if (group === 'api') {
    const method = flagValue(args, '-X', '--method')?.toUpperCase();
    if (/pulls\/\d+\/(merge|ccr\/auto_merge)\b/.test(line) && method && method !== 'GET') return ask('This merges a PR through the API, without the lane check.');
    if (/\/merges\b/.test(line) || /(mergePullRequest|enablePullRequestAutoMerge|mergeBranch)/.test(line)) return ask('This merges through the API, without the lane check.');
    if (method === 'DELETE') return ask('This deletes something on GitHub.');
    if (method && method !== 'GET' && /(rulesets|\/protection|\/dispatches|\/git\/refs)/.test(line)) return ask('This changes branch protection, a branch, or starts a workflow through the API.');
    return null;
  }
  if (group === 'repo' && ['delete', 'archive', 'rename'].includes(action)) return ask(`This runs gh repo ${action}.`);
  if (group === 'repo' && action === 'edit' && /--visibility/.test(line)) return ask('This changes who can see the repository.');
  if (['secret', 'variable'].includes(group) && ['set', 'delete'].includes(action)) return ask(`This changes a GitHub ${group}.`);
  if (group === 'workflow' && action === 'run' && /(deploy|release|publish|prod|rollback|terraform)/i.test(line)) return { deploy: true, ...ask('This starts a deploy workflow.') };
  return null;
}

const DEPLOYS = [
  /^terraform\s+(.*\s)?(apply|destroy|import|state\s+(rm|mv|push))\b/, /^kubectl\s+(.*\s)?(apply|delete|scale|rollout\s+(restart|undo)|drain|patch|replace)\b/,
  /^helm\s+(install|upgrade|uninstall|rollback)\b/, /^gcloud\s+.*\b(deploy|delete|update-traffic|add-iam-policy-binding|remove-iam-policy-binding|set-iam-policy)\b/,
  /^(firebase|fly|flyctl|railway|wrangler|serverless|sls)\s+(deploy|publish|up)\b/, /^(vercel|netlify)\s.*--prod\b/,
  /^(npm|yarn|pnpm|bun)\s+publish\b/, /^(aws|az)\s+.*\b(delete|deploy|terminate|rm|rb)\b/, /^(gsutil|bq)\s+.*\brm\b/,
  /^((npx|bunx|yarn|pnpm)\s+)?prisma\s+(migrate\s+(reset|deploy)|db\s+push)\b/, /^supabase\s+(db\s+(push|reset)|functions\s+deploy)\b/,
];
const SQL_CLIENTS = new Set(['psql', 'mysql', 'mariadb', 'sqlite3', 'sqlcmd', 'mongosh', 'bq']);

function commandRule({ words, fedByPipe }, ctx, depth) {
  const [name, ...args] = unwrap(words);
  if (!name) return null;
  const line = [name, ...args].join(' ');

  if (SHELLS.has(name) && depth < 4) {
    const at = args.findIndex((a) => /^-[a-z]*c$/.test(a));
    if (at >= 0 && args[at + 1]) return classify(args[at + 1], ctx, depth + 1);
  }
  if (INTERPRETERS.has(name) && fedByPipe && ctx.fetches && !args.some((a) => !a.startsWith('-') && a !== '-')) return ask('This downloads a script and runs it at once.');
  if (name === 'rm' && args.some((a) => /^(-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)$/.test(a))) {
    const critical = args.find((a) => !a.startsWith('-') && isCriticalFolder(a, ctx.cwd));
    if (critical) return deny(`deleting ${critical} would remove a system folder, the home folder or a repository's history.`);
  }
  if (/^mkfs/.test(name) || (name === 'dd' && args.some((a) => /^of=\/dev\/(?!null|zero)/.test(a)))) return deny('this overwrites a disk.');
  if (name === 'git') return gitRule(args, ctx);
  if (name === 'gh') return ghRule(args);
  if (name === 'claude' && (args.includes('--bare') || args.some((a) => /disableAllHooks/.test(a)))) return ask('This starts a session without the safety hooks.');
  if (/^(bench-fleet|fleet\.mjs)$/.test(name) && args[0] === 'lane' && flagValue(args, '--set') === 'ship') return ask('This marks a task to go to production without your review.');
  if (name === 'node' && /fleet\.mjs$/.test(args[0] ?? '')) return commandRule({ words: ['bench-fleet', ...args.slice(1)] }, ctx, depth);
  if (SQL_CLIENTS.has(name) && /\b(drop\s+(table|database|schema)|truncate\s|delete\s+from)|\.(drop|dropDatabase|deleteMany)\(/i.test(line)) return ask('This deletes data from a database.');
  if (DEPLOYS.some((re) => re.test(line))) return { deploy: true, ...ask('This changes a live environment or publishes a package.') };
  return null;
}

const GUARDED_FILES = [/[\\/]bench-fleet[\\/]policy\.json$/, /[\\/]\.claude[^\\/]*[\\/]settings(\.local)?\.json$/];

function guardedFile(path, cwd) {
  const full = normalize(isAbsolute(path) ? path : resolve(cwd || '/', path));
  const policy = env.BENCH_FLEET_DIR ? join(env.BENCH_FLEET_DIR, 'policy.json') : null;
  const userLevel = full === policy || GUARDED_FILES[0].test(full) || (GUARDED_FILES[1].test(full) && full.startsWith(join(HOME, '.claude')));
  return userLevel ? deny(`${full} decides what sessions may do without the owner, so only the owner changes it. Show the change and let them run it with the ! prefix.`) : null;
}

const HIDDEN_PATH = /(^|[\s'"=:>/])\.(?![./\s]|$)[\w-]/;

export function holdable(verdict, command) {
  if (verdict?.decision !== 'ask' || !HIDDEN_PATH.test(command)) return verdict;
  return deny(`${verdict.reason} That question cannot be asked while the same command names a hidden file or folder. Run the risky step alone, in its own call.`);
}

const strongest = (verdicts) => verdicts.find((v) => v?.decision === 'deny') ?? verdicts.find((v) => v?.merge) ?? verdicts.find(Boolean) ?? null;

export function classify(command, ctx, depth = 0) {
  if (typeof command !== 'string' || !command.trim()) return null;
  const commands = simpleCommands(command);
  const names = commands.map((c) => unwrap(c.words)[0]);
  const fetches = names.some((n) => FETCHERS.has(n)) || /<\(\s*(curl|wget)\b/.test(maskShellSyntax(command));
  const verdicts = [];

  if ((fetches || names.includes('nc')) && commands.some((c) => c.words.some((w) => CREDENTIALS.test(w)))) {
    verdicts.push(deny('this sends a credentials file over the network.'));
  }
  if (/\b(sh|bash|zsh|source|python3?)\s+<\(\s*(curl|wget)\b/.test(maskShellSyntax(command))) verdicts.push(ask('This downloads a script and runs it at once.'));

  let cwd = ctx.cwd;
  for (const simple of commands) {
    verdicts.push(commandRule(simple, { ...ctx, cwd, fetches }, depth));
    const [name, target] = unwrap(simple.words);
    if (name === 'cd' && target) cwd = resolve(cwd || '/', expandHome(target));
  }
  if (depth < 4) {
    for (const inner of commandSubstitutions(command)) verdicts.push(classify(typeof inner === 'string' ? inner : inner.command ?? inner.body ?? '', { ...ctx, cwd }, depth + 1));
    for (const { target } of bashWriteTargets(command)) verdicts.push(guardedFile(expandHome(target), cwd));
  }
  const found = strongest(verdicts);
  return found && (found.merge || found.deploy) ? { cwd, ...found } : found;
}

async function mergeVerdict(merge, dir) {
  if (env.CLAUDE_CODE_REMOTE === 'true') return deny('a cloud session stops at an open PR. Report the PR and let a local session merge it.');
  if (!merge.pr || !/^(#?\d+|https:\/\/github\.com\/\S+)$/.test(merge.pr)) return deny('name the PR by its number, so the merge is checked against the right one: gh pr merge <number> ...');
  const [{ mergeLane }, { parseTask }, { repoOf }] = await Promise.all([
    import('../skills/fleet/scripts/fleet.mjs'), import('../skills/fleet/scripts/lib/github.mjs'), import('../skills/fleet/scripts/lib/pyramid.mjs'),
  ]);
  const task = parseTask(merge.pr, merge.repo ?? repoOf(dir));
  const lane = await mergeLane(task);
  if (lane.lane === 'review') return ask(`Merge ${task.id} into ${lane.base}? It is in the review lane: ${lane.reasons.join('; ')}.`);
  if (merge.bypass) return ask(`Merge ${task.id} with --auto or --admin? That skips the check of the exact commit.`);
  if (merge.sha !== lane.sha) return deny(`pin the merge to the commit that was checked: add --match-head-commit ${lane.sha}`);
  return null;
}

async function deployVerdict(command, verdict, dir) {
  const [{ repoPolicy }, { repoOf }] = await Promise.all([import('../skills/fleet/scripts/lib/store.mjs'), import('../skills/fleet/scripts/lib/pyramid.mjs')]);
  const allowed = repoPolicy(repoOf(dir))?.deploy ?? [];
  if (!allowed.includes(command.trim()) || !env.HC_TERMINAL_ID) return verdict;
  const terminal = JSON.parse(execFileSync('herdr-core', ['get', env.HC_TERMINAL_ID, '--json'], { encoding: 'utf8', timeout: 3000 }));
  return terminal.labels?.['bench.lane'] === 'ship' ? null : verdict;
}

async function evaluate(payload) {
  const input = payload.tool_input ?? {};
  if (payload.tool_name !== 'Bash') return guardedFile(input.file_path ?? input.notebook_path ?? '', payload.cwd);
  return holdable(await commandVerdict(input.command, payload.cwd), input.command);
}

async function commandVerdict(command, dir) {
  const verdict = classify(command, { cwd: dir, get branch() { return branchContext(dir)?.branch ?? null; } });
  if (verdict?.merge) return mergeVerdict(verdict.merge, verdict.cwd);
  return verdict?.deploy ? deployVerdict(command, verdict, verdict.cwd) : verdict;
}

function emit(verdict) {
  if (!verdict) return exit(0);
  const permissionDecisionReason = verdict.decision === 'deny' ? `bench safety: ${verdict.reason}` : verdict.reason;
  const output = JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: verdict.decision, permissionDecisionReason } });
  return stdout.write(output, () => exit(0));
}

const RISKY = /\b(merge|push|deploy|rm|terraform|kubectl|gcloud|publish|drop)\b/i;

async function main() {
  const chunks = [];
  for await (const chunk of stdin) chunks.push(chunk);
  let payload;
  try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return exit(0); }
  const unchecked = ask('The safety check could not finish, so this needs your yes.');
  const fallback = holdable(unchecked, payload.tool_input?.command ?? '');
  setTimeout(() => emit(fallback), DEADLINE_MS);
  try {
    return emit(await evaluate(payload));
  } catch {
    return emit(RISKY.test(payload.tool_input?.command ?? '') ? fallback : null);
  }
}

if (import.meta.url === pathToFileURL(argv[1] ?? '').href) main();
